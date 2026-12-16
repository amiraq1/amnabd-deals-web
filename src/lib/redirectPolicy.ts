import { classifyUrlSafety } from './safeUrl.js';

export type HttpAuditClassification =
  | 'VALID_TRUSTED'
  | 'VALID_BUT_UNTRUSTED'
  | 'HTTP_404'
  | 'HTTP_410'
  | 'ACCESS_DENIED'
  | 'RATE_LIMITED'
  | 'TEMPORARY_NETWORK_FAILURE'
  | 'REDIRECT_REQUIRES_REVIEW'
  | 'HTTP_DOWNGRADE'
  | 'REDIRECT_UNTRUSTED'
  | 'INVALID_TARGET'
  | 'TIMEOUT'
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

export type DnsResolver = (hostname: string) => Promise<DnsRecord[]>;

export interface RedirectValidationOptions {
  fetchImpl?: typeof globalThis.fetch;
  resolveDns?: DnsResolver;
  maxRedirects?: number;
  timeoutMs?: number;
  maxResponseBytes?: number;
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

function parseIpv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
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
    if (baseInt === null) return false;
    const mask = maskBits === 0 ? 0 : (~0 << (32 - maskBits)) >>> 0;
    return (n & mask) === (baseInt & mask);
  };
  return (
    inCidr('0.0.0.0', 8) ||
    inCidr('10.0.0.0', 8) ||
    inCidr('100.64.0.0', 10) ||
    inCidr('127.0.0.0', 8) ||
    inCidr('169.254.0.0', 16) ||
    inCidr('172.16.0.0', 12) ||
    inCidr('192.0.0.0', 24) ||
    inCidr('192.0.2.0', 24) ||
    inCidr('192.168.0.0', 16) ||
    inCidr('198.18.0.0', 15) ||
    inCidr('198.51.100.0', 24) ||
    inCidr('203.0.113.0', 24) ||
    inCidr('224.0.0.0', 4) ||
    inCidr('240.0.0.0', 4)
  );
}

function expandIpv6(raw: string): number[] | null {
  const cleaned = (raw.replace(/^\[|\]$/g, '').split('%')[0] ?? '').toLowerCase();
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

  const isAllZero = groups.every((g) => g === 0);
  if (isAllZero) return true; // ::
  if (groups.slice(0, 7).every((g) => g === 0) && g7 === 1) return true; // ::1

  // IPv4-mapped IPv6 ::ffff:0:0/96
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0xffff) {
    const v4 = `${(g6 >>> 8) & 0xff}.${g6 & 0xff}.${(g7 >>> 8) & 0xff}.${g7 & 0xff}`;
    return isPrivateOrReservedIpv4(v4);
  }

  // Unique local fc00::/7
  if ((g0 & 0xfe00) === 0xfc00) return true;
  // Link-local fe80::/10
  if ((g0 & 0xffc0) === 0xfe80) return true;
  // Multicast ff00::/8
  if ((g0 & 0xff00) === 0xff00) return true;
  // Discard-only 100::/64
  if (g0 === 0x0100 && g1 === 0 && g2 === 0 && g3 === 0) return true;
  // Documentation 2001:db8::/32
  if (g0 === 0x2001 && g1 === 0x0db8) return true;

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

export async function validateExternalRedirectChain(
  initialUrl: string,
  options: RedirectValidationOptions = {}
): Promise<RedirectValidationResult> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const maxRedirects = options.maxRedirects ?? 5;
  const timeoutMs = options.timeoutMs ?? 8000;
  const maxResponseBytes = options.maxResponseBytes ?? 65536;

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

    if (options.resolveDns) {
      let records: DnsRecord[];
      try {
        records = await options.resolveDns(currentHost);
      } catch (error) {
        return {
          initialUrl,
          finalUrl: currentUrl,
          finalHost: currentHost,
          httpStatus: null,
          classification: 'TEMPORARY_NETWORK_FAILURE',
          chain,
          reason: `dns_error:${error instanceof Error ? error.message : String(error)}`,
        };
      }
      if (!Array.isArray(records) || records.length === 0) {
        return {
          initialUrl,
          finalUrl: currentUrl,
          finalHost: currentHost,
          httpStatus: null,
          classification: 'TEMPORARY_NETWORK_FAILURE',
          chain,
          reason: 'dns_empty',
        };
      }
      for (const rec of records) {
        if (!rec || typeof rec.address !== 'string' || isPrivateOrReservedIp(rec.address)) {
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
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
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
      const contentLength = Number(response.headers.get('content-length'));
      if (Number.isFinite(contentLength) && contentLength > maxResponseBytes) {
        await response.body?.cancel?.();
      } else {
        await response.body?.cancel?.();
      }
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

    const locationHeader = response.headers.get('location') ?? undefined;
    chain.push({
      url: currentUrl,
      status: response.status,
      ...(locationHeader ? { location: locationHeader } : {}),
    });

    if (response.status >= 300 && response.status < 400) {
      if (!locationHeader || !locationHeader.trim()) {
        return {
          initialUrl,
          finalUrl: currentUrl,
          finalHost: currentHost,
          httpStatus: response.status,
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
          httpStatus: response.status,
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
          httpStatus: response.status,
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
          httpStatus: response.status,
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
          httpStatus: response.status,
          classification: 'REDIRECT_REQUIRES_REVIEW',
          chain,
          reason: 'too_many_redirects',
        };
      }

      visited.add(nextUrl);
      currentUrl = nextUrl;
      continue;
    }

    if (response.status >= 200 && response.status < 300) {
      return {
        initialUrl,
        finalUrl: currentUrl,
        finalHost: currentHost,
        httpStatus: response.status,
        classification: 'VALID_TRUSTED',
        chain,
      };
    }
    if (response.status === 404) {
      return {
        initialUrl,
        finalUrl: currentUrl,
        finalHost: currentHost,
        httpStatus: 404,
        classification: 'HTTP_404',
        chain,
      };
    }
    if (response.status === 410) {
      return {
        initialUrl,
        finalUrl: currentUrl,
        finalHost: currentHost,
        httpStatus: 410,
        classification: 'HTTP_410',
        chain,
      };
    }
    if (response.status === 401 || response.status === 403) {
      return {
        initialUrl,
        finalUrl: currentUrl,
        finalHost: currentHost,
        httpStatus: response.status,
        classification: 'ACCESS_DENIED',
        chain,
      };
    }
    if (response.status === 429) {
      return {
        initialUrl,
        finalUrl: currentUrl,
        finalHost: currentHost,
        httpStatus: 429,
        classification: 'RATE_LIMITED',
        chain,
      };
    }
    if (response.status >= 500 && response.status < 600) {
      return {
        initialUrl,
        finalUrl: currentUrl,
        finalHost: currentHost,
        httpStatus: response.status,
        classification: 'TEMPORARY_NETWORK_FAILURE',
        chain,
      };
    }
    return {
      initialUrl,
      finalUrl: currentUrl,
      finalHost: currentHost,
      httpStatus: response.status,
      classification: 'UNKNOWN',
      chain,
      reason: `unexpected_http_${response.status}`,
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
