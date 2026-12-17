import { classifyUrlSafety } from './safeUrl.js';

export type HttpAuditClassification =
  | 'VALID_TRUSTED'
  | 'VALID_BUT_UNTRUSTED'
  | 'HTTP_404'
  | 'HTTP_410'
  | 'ACCESS_DENIED'
  | 'RATE_LIMITED'
  | 'TEMPORARY_NETWORK_FAILURE'
  | 'DNS_NOT_FOUND'
  | 'DNS_NO_RECORD'
  | 'DNS_SERVER_FAILURE'
  | 'TLS_CERTIFICATE_ERROR'
  | 'TLS_HANDSHAKE_FAILURE'
  | 'REDIRECT_REQUIRES_REVIEW'
  | 'HTTP_DOWNGRADE'
  | 'REDIRECT_UNTRUSTED'
  | 'INVALID_TARGET'
  | 'TIMEOUT'
  | 'INCOMPLETE_RESPONSE'
  | 'RESPONSE_TOO_LARGE'
  | 'REQUEST_ABORTED'
  | 'UNKNOWN';

export interface RedirectHopRecord {
  url: string;
  status: number;
  location?: string;
}

export interface DnsRecord {
  address: string;
  family: 4 | 6;
}

// The resolver receives the hop's remaining deadline budget and the
// caller's abort signal, and must cancel its underlying query when
// either fires (see audit-source-links). Classification of the outcome
// stays with validateExternalRedirectChain, the single deadline
// authority: a cancellation caused by the deadline is TIMEOUT, a
// cancellation caused by the caller is REQUEST_ABORTED.
export type DnsResolver = (
  hostname: string,
  timeoutMs?: number,
  signal?: AbortSignal
) => Promise<DnsRecord[]>;

export interface PinnedTransportRequest {
  url: string;
  pinnedRecords: DnsRecord[];
  method: 'HEAD' | 'GET';
  timeoutMs: number;
  maxResponseBytes: number;
  signal?: AbortSignal;
}

export interface PinnedTransportResponse {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  peerAddress: string;
}

export type PinnedTransport = (req: PinnedTransportRequest) => Promise<PinnedTransportResponse>;

export interface RedirectValidationOptions {
  fetchImpl?: typeof globalThis.fetch;
  pinnedTransport?: PinnedTransport;
  resolveDns?: DnsResolver;
  requireDnsPinning?: boolean;
  maxRedirects?: number;
  timeoutMs?: number;
  maxResponseBytes?: number;
  signal?: AbortSignal;
}

export interface RedirectValidationResult {
  initialUrl: string;
  finalUrl: string;
  finalHost: string;
  httpStatus: number | null;
  classification: HttpAuditClassification;
  chain: RedirectHopRecord[];
  reason?: string;
}

// IANA IPv4 & IPv6 Special-Purpose Address Registry policy (reviewed 2026-12-16).
// Fails closed on any malformed, transitional, zone-scoped, or non-global IP.

function parseIpv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    // Reject empty, non-digit, or leading-zero octets (e.g. "0177") to prevent octal ambiguity.
    if (!/^(?:0|[1-9]\d{0,2})$/.test(part)) return null;
    const octet = Number(part);
    if (!Number.isInteger(octet) || octet < 0 || octet > 255) return null;
    value = (value << 8) | octet;
  }
  return value >>> 0;
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const n = parseIpv4ToInt(ip);
  if (n === null) return true;
  const inCidr = (base: string, maskBits: number): boolean => {
    const baseInt = parseIpv4ToInt(base);
    if (baseInt === null) return true;
    const mask = maskBits === 0 ? 0 : (~0 << (32 - maskBits)) >>> 0;
    return (n & mask) === (baseInt & mask);
  };
  return (
    inCidr('0.0.0.0', 8) ||       // RFC 1122: This host on this network
    inCidr('10.0.0.0', 8) ||      // RFC 1918: Private-Use
    inCidr('100.64.0.0', 10) ||   // RFC 6598: Shared Address Space (CGNAT)
    inCidr('127.0.0.0', 8) ||     // RFC 1122: Loopback
    inCidr('169.254.0.0', 16) ||  // RFC 3927: Link-Local / Cloud Metadata
    inCidr('172.16.0.0', 12) ||   // RFC 1918: Private-Use
    inCidr('192.0.0.0', 24) ||    // RFC 6890: IETF Protocol Assignments
    inCidr('192.0.2.0', 24) ||    // RFC 5737: Documentation (TEST-NET-1)
    inCidr('192.31.196.0', 24) || // RFC 7535: AS112-v4
    inCidr('192.52.193.0', 24) || // RFC 7450: AMT
    inCidr('192.88.99.0', 24) ||  // RFC 7526: Deprecated 6to4 Relay Anycast
    inCidr('192.168.0.0', 16) ||  // RFC 1918: Private-Use
    inCidr('192.175.48.0', 24) || // RFC 7534: Direct Delegation AS112
    inCidr('198.18.0.0', 15) ||   // RFC 2544: Benchmarking
    inCidr('198.51.100.0', 24) || // RFC 5737: Documentation (TEST-NET-2)
    inCidr('203.0.113.0', 24) ||  // RFC 5737: Documentation (TEST-NET-3)
    inCidr('224.0.0.0', 4) ||     // RFC 5771: Multicast
    inCidr('240.0.0.0', 4)        // RFC 1112 / RFC 919: Reserved & Broadcast 255.255.255.255
  );
}

function expandIpv6(raw: string): number[] | null {
  // Reject any IPv6 zone identifier (e.g. fe80::1%eth0)
  if (raw.includes('%')) return null;
  const cleaned = raw.replace(/^\[|\]$/g, '').toLowerCase();
  if (!cleaned) return null;

  // Handle embedded IPv4 suffix like ::ffff:127.0.0.1
  let ipv6Part = cleaned;
  let embeddedIpv4Groups: number[] | null = null;
  const lastColon = cleaned.lastIndexOf(':');
  if (lastColon !== -1 && cleaned.slice(lastColon + 1).includes('.')) {
    const v4Int = parseIpv4ToInt(cleaned.slice(lastColon + 1));
    if (v4Int === null) return null;
    embeddedIpv4Groups = [(v4Int >>> 16) & 0xffff, v4Int & 0xffff];
    ipv6Part = cleaned.slice(0, lastColon);
  }

  const halves = ipv6Part.split('::');
  if (halves.length > 2) return null;

  const parseGroups = (segment: string): number[] | null => {
    if (!segment) return [];
    const parts = segment.split(':');
    const out: number[] = [];
    for (const p of parts) {
      if (!/^[0-9a-f]{1,4}$/.test(p)) return null;
      out.push(Number.parseInt(p, 16));
    }
    return out;
  };

  const left = parseGroups(halves[0] ?? '');
  const right = halves.length === 2 ? parseGroups(halves[1] ?? '') : [];
  if (left === null || right === null) return null;

  const targetGroups = embeddedIpv4Groups ? 6 : 8;
  const used = left.length + right.length;
  if (halves.length === 1 && used !== targetGroups) return null;
  if (halves.length === 2 && used >= targetGroups) return null;

  const zeros = Array.from({ length: targetGroups - used }, () => 0);
  const full = [...left, ...zeros, ...right, ...(embeddedIpv4Groups ?? [])];
  return full.length === 8 ? full : null;
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const trimmed = ip.trim().replace(/^\[|\]$/g, '');
  if (!trimmed) return true;
  if (trimmed.includes('.')) {
    if (!trimmed.includes(':')) {
      return isPrivateOrReservedIpv4(trimmed);
    }
  }
  const groups = expandIpv6(trimmed);
  if (!groups) return true;

  const [g0 = 0, g1 = 0, g2 = 0, g3 = 0, g4 = 0, g5 = 0, g6 = 0, g7 = 0] = groups;

  // IPv4-mapped IPv6 ::ffff:0:0/96 — decode embedded IPv4 and enforce IPv4 policy
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0xffff) {
    const v4 = `${(g6 >>> 8) & 0xff}.${g6 & 0xff}.${(g7 >>> 8) & 0xff}.${g7 & 0xff}`;
    return isPrivateOrReservedIpv4(v4);
  }

  // Only Global Unicast space (2000::/3) is eligible for external connections.
  // This automatically rejects ::/128, ::1/128, ::/96, 64:ff9b::/96 (NAT64),
  // 64:ff9b:1::/48, 100::/64 (Discard), fc00::/7 (ULA), fe80::/10 (Link-local),
  // fec0::/10 (Site-local), and ff00::/8 (Multicast).
  if ((g0 & 0xe000) !== 0x2000) return true;

  // Within Global Unicast 2000::/3, reject IANA special-purpose allocations.
  // 2001::/23 (IETF Protocol Assignments, RFC 2928) is rejected in full:
  // the IANA registry (reviewed 2026-12-17) marks the block not globally
  // reachable except for more-specific allocations (Teredo, benchmarking,
  // ORCHIDv2, AMT, AS112, anycast services, ...), none of which an
  // external offer source legitimately needs. Conservative policy: no
  // more-specific exceptions. /23 = first 16 bits 0x2001 plus the next
  // 7 bits zero, i.e. second group < 0x0200.
  if (g0 === 0x2001 && (g1 & 0xfe00) === 0x0000) return true;
  // 2001:db8::/32 (Documentation)
  if (g0 === 0x2001 && g1 === 0x0db8) return true;
  // 2002::/16 (6to4 — conservative reject to prevent embedded IPv4 SSRF)
  if (g0 === 0x2002) return true;
  // 3fff::/20 (Documentation, RFC 9637)
  if (g0 === 0x3fff && (g1 & 0xf000) === 0x0000) return true;
  // 5f00::/16 (Segment Routing SIDs, RFC 9602)
  if (g0 === 0x5f00) return true;

  return false;
}

function mapInitialSafetyToClassification(safety: ReturnType<typeof classifyUrlSafety>): HttpAuditClassification {
  if (safety === 'valid_but_untrusted') return 'VALID_BUT_UNTRUSTED';
  if (safety === 'http_not_https') return 'HTTP_DOWNGRADE';
  return 'INVALID_TARGET';
}

function mapRedirectSafetyToClassification(safety: ReturnType<typeof classifyUrlSafety>): HttpAuditClassification {
  if (safety === 'valid_but_untrusted') return 'REDIRECT_UNTRUSTED';
  if (safety === 'http_not_https') return 'HTTP_DOWNGRADE';
  return 'INVALID_TARGET';
}

function extractHost(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return '';
  }
}

function normalizePeerAddress(ip: string): string {
  const trimmed = ip.trim().replace(/^\[|\]$/g, '').toLowerCase();
  if (!trimmed.includes(':')) return trimmed;
  const groups = expandIpv6(trimmed);
  if (!groups) return trimmed;
  const [g0 = 0, g1 = 0, g2 = 0, g3 = 0, g4 = 0, g5 = 0, g6 = 0, g7 = 0] = groups;
  // IPv4-mapped IPv6 decodes to dotted IPv4 for comparison.
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0xffff) {
    return `${(g6 >>> 8) & 0xff}.${g6 & 0xff}.${(g7 >>> 8) & 0xff}.${g7 & 0xff}`;
  }
  // Expanded canonical form so equivalent IPv6 spellings compare equal.
  return groups.map((g) => g.toString(16)).join(':');
}

function readHeaderValue(
  headers: Headers | Record<string, string | string[] | undefined>,
  name: string
): string | undefined {
  if (typeof (headers as Headers).get === 'function') {
    return (headers as Headers).get(name) ?? undefined;
  }
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(headers as Record<string, string | string[] | undefined>)) {
    if (k.toLowerCase() === lower) {
      return Array.isArray(v) ? v[0] : v;
    }
  }
  return undefined;
}

// Map a resolver failure to its classification using the error code,
// never message text. Deadline/caller cancellation are decided by the
// caller of this helper (single deadline authority), not here.
function mapDnsError(error: unknown): { classification: HttpAuditClassification; reason: string } {
  const code = (error as { code?: string } | null)?.code;
  switch (code) {
    case 'ENOTFOUND':
      return { classification: 'DNS_NOT_FOUND', reason: 'dns_not_found' };
    case 'ENODATA':
      return { classification: 'DNS_NO_RECORD', reason: 'dns_no_record' };
    case 'ESERVFAIL':
    case 'EREFUSED':
    case 'ECONNREFUSED':
      return { classification: 'DNS_SERVER_FAILURE', reason: `dns_server_failure:${code}` };
    case 'ETIMEOUT':
    case 'DNS_TIMEOUT':
      return { classification: 'TIMEOUT', reason: 'dns_timeout' };
    case 'REQUEST_ABORTED':
      return { classification: 'REQUEST_ABORTED', reason: 'request_aborted' };
    default:
      return {
        classification: 'TEMPORARY_NETWORK_FAILURE',
        reason: `dns_error:${error instanceof Error ? error.message : String(error)}`,
      };
  }
}

export async function validateExternalRedirectChain(
  initialUrl: string,
  options: RedirectValidationOptions = {}
): Promise<RedirectValidationResult> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const maxRedirects = options.maxRedirects ?? 5;
  const timeoutMs = options.timeoutMs ?? 8000;
  const maxResponseBytes = options.maxResponseBytes ?? 65536;

  if (options.requireDnsPinning && (!options.resolveDns || !options.pinnedTransport)) {
    return {
      initialUrl,
      finalUrl: initialUrl,
      finalHost: extractHost(initialUrl),
      httpStatus: null,
      classification: 'INVALID_TARGET',
      chain: [],
      reason: 'dns_pinning_required',
    };
  }

  const initialSafety = classifyUrlSafety(initialUrl);
  if (initialSafety !== 'valid_trusted') {
    return {
      initialUrl,
      finalUrl: initialUrl,
      finalHost: extractHost(initialUrl),
      httpStatus: null,
      classification: mapInitialSafetyToClassification(initialSafety),
      chain: [],
      reason: `initial_${initialSafety}`,
    };
  }

  let currentUrl = initialUrl;
  const visited = new Set<string>([currentUrl]);
  const chain: RedirectHopRecord[] = [];

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const currentHost = extractHost(currentUrl);
    let validatedRecords: DnsRecord[] = [];
    // One deadline per hop (SEC-08): DNS, the HEAD request and any GET
    // fallback share the same budget; it is never renewed mid-hop.
    const hopDeadlineAt = Date.now() + timeoutMs;
    const remainingMs = () => hopDeadlineAt - Date.now();
    const hopResult = (
      classification: HttpAuditClassification,
      reason: string
    ): RedirectValidationResult => ({
      initialUrl,
      finalUrl: currentUrl,
      finalHost: currentHost,
      httpStatus: null,
      classification,
      chain,
      reason,
    });
    const hopTimeout = (reason: string) => hopResult('TIMEOUT', reason);

    if (options.signal?.aborted) {
      return hopResult('REQUEST_ABORTED', 'request_aborted');
    }

    if (options.resolveDns) {
      // DNS lifecycle (F-02): this hop deadline is the single authority
      // for classifying expiry. The resolver only cancels its query;
      // whether that cancellation means TIMEOUT or REQUEST_ABORTED is
      // decided here from deadline/abort state, so a cancellation error
      // racing the deadline can never become a generic network failure.
      // Late resolver outcomes after settlement are discarded by the
      // race and never reach the pinned transport.
      let records: DnsRecord[];
      let dnsTimer: ReturnType<typeof setTimeout> | undefined;
      let onAbort: (() => void) | undefined;
      try {
        records = await Promise.race([
          options.resolveDns(currentHost, Math.max(1, remainingMs()), options.signal),
          new Promise<never>((_resolve, reject) => {
            dnsTimer = setTimeout(() => {
              const err = new Error('DNS resolution timed out') as Error & { code?: string };
              err.code = 'DNS_TIMEOUT';
              reject(err);
            }, Math.max(1, remainingMs()));
            if (options.signal) {
              onAbort = () => {
                const err = new Error('Request aborted by caller') as Error & { code?: string };
                err.code = 'REQUEST_ABORTED';
                reject(err);
              };
              options.signal.addEventListener('abort', onAbort, { once: true });
            }
          }),
        ]);
      } catch (error) {
        const code = (error as { code?: string } | null)?.code;
        // Caller abort wins only if it actually happened; a deadline
        // cancellation (typed DNS_TIMEOUT, raw ECANCELLED from a
        // resolver, or any error surfacing after the budget expired)
        // is TIMEOUT, never TEMPORARY_NETWORK_FAILURE.
        if (options.signal?.aborted || code === 'REQUEST_ABORTED') {
          return hopResult('REQUEST_ABORTED', 'request_aborted');
        }
        if (code === 'DNS_TIMEOUT' || code === 'ETIMEOUT' || remainingMs() <= 0) {
          return hopTimeout('dns_timeout');
        }
        if (code === 'ECANCELLED') {
          // Cancelled without deadline or caller abort: the resolver
          // was torn down externally; treat as abort, not network.
          return hopResult('REQUEST_ABORTED', 'dns_cancelled');
        }
        const mapped = mapDnsError(error);
        return hopResult(mapped.classification, mapped.reason);
      } finally {
        if (dnsTimer) clearTimeout(dnsTimer);
        if (options.signal && onAbort) {
          options.signal.removeEventListener('abort', onAbort);
        }
      }
      if (remainingMs() <= 0) {
        // Resolved, but too late to dial within the hop budget.
        return hopTimeout('dns_timeout');
      }
      if (!Array.isArray(records) || records.length === 0) {
        return hopResult('DNS_NO_RECORD', 'dns_empty');
      }
      for (const rec of records) {
        if (
          !rec ||
          (rec.family !== 4 && rec.family !== 6) ||
          typeof rec.address !== 'string' ||
          isPrivateOrReservedIp(rec.address)
        ) {
          return {
            initialUrl,
            finalUrl: currentUrl,
            finalHost: currentHost,
            httpStatus: null,
            classification: 'INVALID_TARGET',
            chain,
            reason: `private_or_reserved_dns:${rec?.address ?? 'unknown'}`,
          };
        }
      }
      validatedRecords = records;
    }

    let responseStatus: number;
    let locationHeader: string | undefined;

    if (options.pinnedTransport) {
      const allowedPeers = new Set(validatedRecords.map((r) => normalizePeerAddress(r.address)));
      try {
        if (remainingMs() <= 0) return hopTimeout('request_timeout');
        let pinnedRes = await options.pinnedTransport({
          url: currentUrl,
          pinnedRecords: validatedRecords,
          method: 'HEAD',
          timeoutMs: remainingMs(),
          maxResponseBytes,
          signal: options.signal,
        });
        if (pinnedRes.status === 400 || pinnedRes.status === 405 || pinnedRes.status === 501) {
          if (remainingMs() <= 0) return hopTimeout('request_timeout');
          pinnedRes = await options.pinnedTransport({
            url: currentUrl,
            pinnedRecords: validatedRecords,
            method: 'GET',
            timeoutMs: remainingMs(),
            maxResponseBytes,
            signal: options.signal,
          });
        }
        const normalizedPeer = normalizePeerAddress(pinnedRes.peerAddress ?? '');
        if (!normalizedPeer || !allowedPeers.has(normalizedPeer)) {
          return {
            initialUrl,
            finalUrl: currentUrl,
            finalHost: currentHost,
            httpStatus: null,
            classification: 'INVALID_TARGET',
            chain,
            reason: `socket_peer_mismatch:${normalizedPeer || 'empty'}`,
          };
        }
        responseStatus = pinnedRes.status;
        locationHeader = readHeaderValue(pinnedRes.headers, 'location');
      } catch (error) {
        const errCode = (error as { code?: string } | null)?.code;
        if (errCode === 'PEER_IP_MISMATCH' || errCode === 'HOST_MISMATCH' || errCode === 'NO_PINNED_RECORDS') {
          return {
            initialUrl,
            finalUrl: currentUrl,
            finalHost: currentHost,
            httpStatus: null,
            classification: 'INVALID_TARGET',
            chain,
            reason: `pinned_transport_${errCode.toLowerCase()}`,
          };
        }
        if (errCode === 'TIMEOUT') {
          return hopTimeout('request_timeout');
        }
        // Transport integrity failures keep their own classification;
        // they are never VALID_TRUSTED and never HTTP_404 (SEC-10).
        if (
          errCode === 'INCOMPLETE_RESPONSE' ||
          errCode === 'RESPONSE_TOO_LARGE' ||
          errCode === 'REQUEST_ABORTED' ||
          errCode === 'TLS_CERTIFICATE_ERROR' ||
          errCode === 'TLS_HANDSHAKE_FAILURE'
        ) {
          return {
            initialUrl,
            finalUrl: currentUrl,
            finalHost: currentHost,
            httpStatus: null,
            classification: errCode,
            chain,
            reason: `pinned_transport_${errCode.toLowerCase()}`,
          };
        }
        if (errCode === 'TLS_ERROR') {
          return hopResult('TLS_HANDSHAKE_FAILURE', 'pinned_transport_tls_error');
        }
        return {
          initialUrl,
          finalUrl: currentUrl,
          finalHost: currentHost,
          httpStatus: null,
          classification: 'TEMPORARY_NETWORK_FAILURE',
          chain,
          reason: `network_error:${error instanceof Error ? error.message : String(error)}`,
        };
      }
    } else {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), Math.max(1, remainingMs()));
      let response: Response;
      try {
        const requestInit: RequestInit = {
          method: 'HEAD',
          redirect: 'manual',
          credentials: 'omit',
          signal: controller.signal,
          headers: {
            'User-Agent': 'amnabd-source-audit/1.0 (+https://amnabd.com)',
          },
        };
        response = await fetchImpl(currentUrl, requestInit);
        if (response.status === 400 || response.status === 405 || response.status === 501) {
          await response.body?.cancel?.();
          response = await fetchImpl(currentUrl, {
            ...requestInit,
            method: 'GET',
            headers: {
              'User-Agent': 'amnabd-source-audit/1.0 (+https://amnabd.com)',
              Range: `bytes=0-${Math.min(1023, maxResponseBytes - 1)}`,
            },
          });
        }
        await response.body?.cancel?.();
      } catch (error) {
        clearTimeout(timer);
        const isTimeout =
          (error instanceof Error && error.name === 'AbortError') || controller.signal.aborted;
        return {
          initialUrl,
          finalUrl: currentUrl,
          finalHost: currentHost,
          httpStatus: null,
          classification: isTimeout ? 'TIMEOUT' : 'TEMPORARY_NETWORK_FAILURE',
          chain,
          reason: isTimeout
            ? 'request_timeout'
            : `network_error:${error instanceof Error ? error.message : String(error)}`,
        };
      } finally {
        clearTimeout(timer);
      }
      responseStatus = response.status;
      locationHeader = response.headers.get('location') ?? undefined;
    }

    chain.push({
      url: currentUrl,
      status: responseStatus,
      ...(locationHeader ? { location: locationHeader } : {}),
    });

    if (responseStatus >= 300 && responseStatus < 400) {
      if (!locationHeader || !locationHeader.trim()) {
        return {
          initialUrl,
          finalUrl: currentUrl,
          finalHost: currentHost,
          httpStatus: responseStatus,
          classification: 'REDIRECT_REQUIRES_REVIEW',
          chain,
          reason: 'missing_location_header',
        };
      }
      let nextUrl: string;
      try {
        nextUrl = new URL(locationHeader, currentUrl).href;
      } catch {
        return {
          initialUrl,
          finalUrl: currentUrl,
          finalHost: currentHost,
          httpStatus: responseStatus,
          classification: 'REDIRECT_REQUIRES_REVIEW',
          chain,
          reason: 'malformed_location_header',
        };
      }

      const nextSafety = classifyUrlSafety(nextUrl);
      if (nextSafety !== 'valid_trusted') {
        return {
          initialUrl,
          finalUrl: nextUrl,
          finalHost: extractHost(nextUrl),
          httpStatus: responseStatus,
          classification: mapRedirectSafetyToClassification(nextSafety),
          chain,
          reason: `redirect_${nextSafety}`,
        };
      }

      if (visited.has(nextUrl)) {
        return {
          initialUrl,
          finalUrl: nextUrl,
          finalHost: extractHost(nextUrl),
          httpStatus: responseStatus,
          classification: 'REDIRECT_REQUIRES_REVIEW',
          chain,
          reason: 'redirect_loop',
        };
      }

      if (hop >= maxRedirects) {
        return {
          initialUrl,
          finalUrl: nextUrl,
          finalHost: extractHost(nextUrl),
          httpStatus: responseStatus,
          classification: 'REDIRECT_REQUIRES_REVIEW',
          chain,
          reason: 'too_many_redirects',
        };
      }

      visited.add(nextUrl);
      currentUrl = nextUrl;
      continue;
    }

    if (responseStatus >= 200 && responseStatus < 300) {
      return {
        initialUrl,
        finalUrl: currentUrl,
        finalHost: currentHost,
        httpStatus: responseStatus,
        classification: 'VALID_TRUSTED',
        chain,
      };
    }
    if (responseStatus === 404) {
      return {
        initialUrl,
        finalUrl: currentUrl,
        finalHost: currentHost,
        httpStatus: 404,
        classification: 'HTTP_404',
        chain,
      };
    }
    if (responseStatus === 410) {
      return {
        initialUrl,
        finalUrl: currentUrl,
        finalHost: currentHost,
        httpStatus: 410,
        classification: 'HTTP_410',
        chain,
      };
    }
    if (responseStatus === 401 || responseStatus === 403) {
      return {
        initialUrl,
        finalUrl: currentUrl,
        finalHost: currentHost,
        httpStatus: responseStatus,
        classification: 'ACCESS_DENIED',
        chain,
      };
    }
    if (responseStatus === 429) {
      return {
        initialUrl,
        finalUrl: currentUrl,
        finalHost: currentHost,
        httpStatus: 429,
        classification: 'RATE_LIMITED',
        chain,
      };
    }
    if (responseStatus >= 500 && responseStatus < 600) {
      return {
        initialUrl,
        finalUrl: currentUrl,
        finalHost: currentHost,
        httpStatus: responseStatus,
        classification: 'TEMPORARY_NETWORK_FAILURE',
        chain,
      };
    }
    return {
      initialUrl,
      finalUrl: currentUrl,
      finalHost: currentHost,
      httpStatus: responseStatus,
      classification: 'UNKNOWN',
      chain,
      reason: `unexpected_http_${responseStatus}`,
    };
  }

  return {
    initialUrl,
    finalUrl: currentUrl,
    finalHost: extractHost(currentUrl),
    httpStatus: null,
    classification: 'REDIRECT_REQUIRES_REVIEW',
    chain,
    reason: 'too_many_redirects',
  };
}
