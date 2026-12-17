// Pinned HTTPS transport for the external source-link audit (SEC-08..SEC-10).
//
// Security property: no HTTP request bytes are transmitted until
//   1. a TCP connection to an approved pinned IP exists,
//   2. the actual socket peer (remoteAddress/remoteFamily) matches that
//      pinned record, and
//   3. the TLS handshake completes with full certificate + hostname
//      verification against the original hostname (SNI + SAN).
// Only then is the verified TLS socket handed to node:https.
//
// One global deadline (default 8000ms) starts before the first TCP
// connection attempt and covers TCP connect, TLS handshake, HTTP request,
// response headers and response body. It is never renewed per stage or
// per candidate IP. On expiry/abort the TCP/TLS socket, HTTP request and
// response stream are destroyed, not merely abandoned.
//
// This module is Node-only audit tooling. It is never imported by the
// Vite browser bundle.
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';

export class PinnedTransportError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'PinnedTransportError';
    this.code = code;
    // Underlying Node/OpenSSL error code, when one exists, so callers
    // and reports can see the precise failure without parsing messages.
    if (details.tlsErrorCode) this.tlsErrorCode = details.tlsErrorCode;
  }
}

// Node/OpenSSL codes that prove a certificate verification failure
// (F-01). Anything else during the handshake is a protocol/transport
// failure, not a certificate verdict.
const TLS_CERTIFICATE_ERROR_CODES = new Set([
  'ERR_TLS_CERT_ALTNAME_INVALID', // hostname / SAN mismatch
  'CERT_HAS_EXPIRED',
  'CERT_NOT_YET_VALID',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'UNABLE_TO_GET_ISSUER_CERT',
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  'UNABLE_TO_GET_CRL',
  'CERT_UNTRUSTED',
  'CERT_REJECTED',
  'CERT_SIGNATURE_FAILURE',
  'CERT_CHAIN_TOO_LONG',
  'INVALID_CA',
  'INVALID_PURPOSE',
  'ERR_TLS_CERT_SIGNATURE_ALGORITHM_UNSUPPORTED',
]);

// Normalize a raw TLS failure into TLS_CERTIFICATE_ERROR (certificate
// evidence in the error code) or TLS_HANDSHAKE_FAILURE (everything
// else). Never guesses certificate failure from message text alone.
const TCP_RESET_ERROR_CODES = new Set([
  'ECONNRESET',
  'ECONNABORTED',
  'EPIPE',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'ENETUNREACH',
]);

export function classifyTlsError(err) {
  const rawCode = typeof err?.code === 'string' ? err.code : undefined;
  // A TCP reset/abort surfacing during the handshake is a network
  // failure, not a TLS verdict; certificate codes are certificate
  // failures; everything else is a handshake/protocol failure.
  const code =
    rawCode && TLS_CERTIFICATE_ERROR_CODES.has(rawCode)
      ? 'TLS_CERTIFICATE_ERROR'
      : rawCode && TCP_RESET_ERROR_CODES.has(rawCode)
        ? 'NETWORK_ERROR'
        : 'TLS_HANDSHAKE_FAILURE';
  return new PinnedTransportError(code, err?.message ?? 'TLS handshake failed', {
    tlsErrorCode: rawCode,
  });
}

// Canonicalize an IP for peer comparison: lowercase, strip brackets/zone,
// decode IPv4-mapped IPv6 to dotted IPv4, and compress IPv6 zero runs so
// equivalent spellings (e.g. 2606:4700:4700:0:0:0:0:1111 vs
// 2606:4700:4700::1111) compare equal. Returns '' for non-IP input.
export function normalizePeerIp(ip) {
  if (typeof ip !== 'string') return '';
  const trimmed = ip.trim().replace(/^\[|\]$/g, '').toLowerCase();
  if (!trimmed || trimmed.includes('%')) return '';
  if (net.isIPv4(trimmed)) return trimmed;
  if (!net.isIPv6(trimmed)) return '';

  // Expand to 8 groups (handles embedded IPv4 suffix via group parsing).
  let body = trimmed;
  let embedded = null;
  const lastColon = body.lastIndexOf(':');
  if (body.slice(lastColon + 1).includes('.')) {
    const v4 = body.slice(lastColon + 1);
    if (!net.isIPv4(v4)) return '';
    const octets = v4.split('.').map(Number);
    embedded = [(octets[0] << 8) | octets[1], (octets[2] << 8) | octets[3]];
    body = body.slice(0, lastColon);
  }
  const halves = body.split('::');
  if (halves.length > 2) return '';
  const parse = (segment) => (segment ? segment.split(':').map((g) => parseInt(g, 16)) : []);
  const left = parse(halves[0]);
  const right = halves.length === 2 ? parse(halves[1]) : [];
  const target = embedded ? 6 : 8;
  const groups = [...left, ...Array(target - left.length - right.length).fill(0), ...right, ...(embedded ?? [])];
  if (groups.length !== 8 || groups.some((g) => !Number.isInteger(g) || g < 0 || g > 0xffff)) return '';

  // IPv4-mapped ::ffff:a.b.c.d -> a.b.c.d
  if (groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff) {
    return `${groups[6] >> 8}.${groups[6] & 0xff}.${groups[7] >> 8}.${groups[7] & 0xff}`;
  }

  // Compress the longest run of >=2 zero groups (first such run wins).
  let bestStart = -1;
  let bestLen = 0;
  for (let i = 0; i < 8; ) {
    if (groups[i] !== 0) { i += 1; continue; }
    let j = i;
    while (j < 8 && groups[j] === 0) j += 1;
    if (j - i > bestLen) { bestStart = i; bestLen = j - i; }
    i = j;
  }
  const hex = groups.map((g) => g.toString(16));
  if (bestLen < 2) return hex.join(':');
  const head = hex.slice(0, bestStart).join(':');
  const tail = hex.slice(bestStart + bestLen).join(':');
  return `${head}::${tail}`;
}

// Retained for API compatibility and unit tests. The transport below no
// longer relies on a DNS lookup callback at connect time: it dials the
// pinned IP directly, so no system resolver is consulted for the socket.
export function createPinnedLookup(expectedHost, pinnedRecords) {
  const normalizedExpected = expectedHost.toLowerCase().replace(/\.$/, '');
  return function pinnedLookup(hostname, options, callback) {
    let cb = callback;
    let opts = options;
    if (typeof opts === 'function') {
      cb = opts;
      opts = {};
    }
    const normalizedReq = String(hostname ?? '').toLowerCase().replace(/\.$/, '');
    if (normalizedReq !== normalizedExpected) {
      cb(new PinnedTransportError('HOST_MISMATCH', `Unexpected lookup host: ${normalizedReq}`));
      return;
    }
    const familyFilter = opts && (opts.family === 4 || opts.family === 6) ? opts.family : null;
    const candidates = familyFilter
      ? pinnedRecords.filter((r) => r.family === familyFilter)
      : pinnedRecords;

    if (!candidates || candidates.length === 0) {
      const err = new Error(`No pinned DNS record for ${normalizedExpected}`);
      err.code = 'ENOTFOUND';
      cb(err);
      return;
    }

    if (opts && opts.all) {
      cb(
        null,
        candidates.map((r) => ({ address: r.address, family: r.family }))
      );
      return;
    }
    cb(null, candidates[0].address, candidates[0].family);
  };
}

function validatePinnedRecords(pinnedRecords) {
  if (!Array.isArray(pinnedRecords) || pinnedRecords.length === 0) {
    throw new PinnedTransportError('NO_PINNED_RECORDS', 'Pinned DNS records are required');
  }
  const seen = new Set();
  const records = [];
  for (const record of pinnedRecords) {
    const address = typeof record?.address === 'string' ? record.address.trim() : '';
    const family = record?.family;
    const normalized = normalizePeerIp(address);
    const familyMatches =
      (family === 4 && net.isIPv4(address)) || (family === 6 && net.isIPv6(address));
    if (!normalized || !familyMatches) {
      throw new PinnedTransportError(
        'NO_PINNED_RECORDS',
        `Invalid pinned DNS record: ${address || 'empty'} family=${family}`
      );
    }
    const key = `${family}:${normalized}`;
    if (seen.has(key)) continue;
    seen.add(key);
    records.push({ address, family, normalized });
  }
  return records;
}

export function pinnedHttpsRequest({
  url,
  pinnedRecords,
  method = 'HEAD',
  timeoutMs = 8000,
  maxResponseBytes = 65536,
  ca,
  port,
  signal,
  // Test-only seam: replaces the raw TCP dial so tests can prove peer
  // verification happens before any TLS/HTTP bytes. The audit CLI never
  // passes it, and peer verification still applies to whatever socket
  // it returns, so it cannot bypass the pinned-peer check.
  _createTcpConnectionForTest,
}) {
  return new Promise((resolve, reject) => {
    let parsed;
    let hostname;
    let records;
    try {
      parsed = new URL(url);
      if (parsed.protocol !== 'https:') {
        throw new PinnedTransportError('INVALID_URL', `Only https URLs are allowed: ${url}`);
      }
      if (parsed.username || parsed.password) {
        throw new PinnedTransportError('INVALID_URL', 'URLs with credentials are rejected');
      }
      hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');
      if (!hostname) throw new PinnedTransportError('INVALID_URL', `Missing hostname: ${url}`);
      if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
        throw new PinnedTransportError('INVALID_URL', `Invalid timeoutMs: ${timeoutMs}`);
      }
      if (!Number.isFinite(maxResponseBytes) || maxResponseBytes <= 0) {
        throw new PinnedTransportError('INVALID_URL', `Invalid maxResponseBytes: ${maxResponseBytes}`);
      }
      records = validatePinnedRecords(pinnedRecords);
    } catch (err) {
      reject(err);
      return;
    }

    const targetPort = port ?? 443;
    const headers = {
      Host: hostname,
      'User-Agent': 'amnabd-source-audit/1.0 (+https://amnabd.com)',
      Connection: 'close',
    };
    if (method === 'GET') {
      headers.Range = `bytes=0-${Math.min(1023, maxResponseBytes - 1)}`;
    }

    // --- Global deadline + lifecycle state (SEC-08) ---------------------
    const deadlineAt = Date.now() + timeoutMs;
    let settled = false;
    let activeSocket = null; // TCP socket, later the TLS socket wrapping it
    let req = null;
    let res = null;
    let agent = null;

    const destroyTransport = () => {
      try { res?.destroy(); } catch { /* already gone */ }
      try { req?.destroy(); } catch { /* already gone */ }
      try { agent?.destroy(); } catch { /* already gone */ }
      try { activeSocket?.destroy(); } catch { /* already gone */ }
    };

    const onAbort = () => {
      destroyTransport();
      finish(new PinnedTransportError('REQUEST_ABORTED', 'Request aborted by caller'));
    };

    const deadlineTimer = setTimeout(() => {
      destroyTransport();
      finish(new PinnedTransportError('TIMEOUT', `Request timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    function finish(err, value) {
      if (settled) return;
      settled = true;
      clearTimeout(deadlineTimer);
      if (signal) signal.removeEventListener('abort', onAbort);
      if (err) {
        destroyTransport();
        reject(err);
      } else {
        // Response fully read; close the one-shot connection explicitly
        // so no socket outlives the audit request.
        destroyTransport();
        resolve(value);
      }
    }

    if (signal) {
      if (signal.aborted) {
        finish(new PinnedTransportError('REQUEST_ABORTED', 'Request aborted by caller'));
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    const verifyPeer = (socket, record, stage) => {
      const peerAddress = normalizePeerIp(socket?.remoteAddress ?? '');
      const peerFamily = socket?.remoteFamily === 'IPv6' ? 6 : socket?.remoteFamily === 'IPv4' ? 4 : null;
      if (!peerAddress || peerAddress !== record.normalized || peerFamily !== record.family) {
        throw new PinnedTransportError(
          'PEER_IP_MISMATCH',
          `Socket peer "${peerAddress || 'unknown'}" family=${peerFamily} at ${stage} ` +
            `does not match pinned ${record.normalized} family=${record.family}`
        );
      }
      return peerAddress;
    };

    // Connect TCP to one pinned record, verify the peer, then complete
    // the TLS handshake over that exact socket and verify again.
    // Resolves with the verified TLS socket; HTTP has not been sent yet.
    const connectVerifiedTls = (record) =>
      new Promise((resolveTls, rejectTls) => {
        let tcpSocket;
        try {
          tcpSocket = _createTcpConnectionForTest
            ? _createTcpConnectionForTest({ host: record.address, port: targetPort, family: record.family })
            : net.connect({ host: record.address, port: targetPort, family: record.family });
        } catch (err) {
          rejectTls(new PinnedTransportError('NETWORK_ERROR', err.message));
          return;
        }
        activeSocket = tcpSocket;

        let stageSettled = false;
        const fail = (err) => {
          if (stageSettled) return;
          stageSettled = true;
          try { tcpSocket.destroy(); } catch { /* already gone */ }
          rejectTls(err);
        };

        tcpSocket.once('error', (err) => {
          // Deadline/abort destroy the socket too; the global handler
          // has already settled the outer promise in that case.
          if (settled) { fail(new PinnedTransportError('NETWORK_ERROR', err.message)); return; }
          fail(new PinnedTransportError('NETWORK_ERROR', err.message));
        });
        tcpSocket.once('close', () => {
          if (!stageSettled) {
            fail(new PinnedTransportError('NETWORK_ERROR', 'TCP connection closed before TLS handshake'));
          }
        });

        tcpSocket.once('connect', () => {
          let peerAddress;
          try {
            // SEC-09: verify the actual TCP peer BEFORE TLS or HTTP.
            peerAddress = verifyPeer(tcpSocket, record, 'tcp-connect');
          } catch (err) {
            fail(err);
            return;
          }

          const tlsSocket = tls.connect({
            socket: tcpSocket,
            // SNI + certificate hostname verification use the original
            // hostname, never the pinned IP. IP-literal hosts get no SNI.
            ...(net.isIP(hostname) ? {} : { servername: hostname }),
            rejectUnauthorized: true,
            ALPNProtocols: ['http/1.1'],
            ...(ca ? { ca } : {}),
          });
          activeSocket = tlsSocket;

          tlsSocket.once('error', (err) => {
            fail(classifyTlsError(err));
          });
          tlsSocket.once('close', () => {
            if (!stageSettled) {
              fail(
                new PinnedTransportError(
                  'TLS_HANDSHAKE_FAILURE',
                  'TLS connection closed during handshake'
                )
              );
            }
          });
          tlsSocket.once('secureConnect', () => {
            if (stageSettled) return;
            try {
              if (!tlsSocket.authorized) {
                const authError = tlsSocket.authorizationError;
                const classified = classifyTlsError(
                  authError ?? new Error('certificate not authorized')
                );
                // authorizationError is itself a certificate verdict
                // from the TLS stack, even if its code is unrecognized.
                throw new PinnedTransportError(
                  'TLS_CERTIFICATE_ERROR',
                  `TLS authorization failed: ${authError?.message ?? 'certificate not authorized'}`,
                  { tlsErrorCode: classified.tlsErrorCode }
                );
              }
              // Final peer check on the TLS socket before HTTP exists.
              verifyPeer(tlsSocket, record, 'tls-secure-connect');
            } catch (err) {
              fail(err);
              return;
            }
            stageSettled = true;
            resolveTls({ tlsSocket, peerAddress });
          });
        });
      });

    const run = async () => {
      let lastNetworkError = null;
      let verified = null;
      for (const record of records) {
        if (settled) return;
        if (Date.now() >= deadlineAt) {
          finish(new PinnedTransportError('TIMEOUT', `Request timed out after ${timeoutMs}ms`));
          return;
        }
        try {
          verified = await connectVerifiedTls(record);
          break;
        } catch (err) {
          if (settled) return; // deadline/abort already reported
          // Peer mismatch and TLS failures are hard security failures:
          // never fall through to another candidate after them.
          if (
            err.code === 'PEER_IP_MISMATCH' ||
            err.code === 'TLS_CERTIFICATE_ERROR' ||
            err.code === 'TLS_HANDSHAKE_FAILURE'
          ) {
            // Hard security failure: never try another pinned IP as a
            // way around a TLS or peer verdict.
            throw err;
          }
          lastNetworkError = err; // e.g. ECONNREFUSED: try next pinned IP
        }
      }
      if (!verified) {
        throw lastNetworkError ?? new PinnedTransportError('NETWORK_ERROR', 'All pinned connections failed');
      }
      if (settled) {
        try { verified.tlsSocket.destroy(); } catch { /* already gone */ }
        return;
      }

      // Hand the pre-verified TLS socket to node:https. The agent can
      // only return this socket, so https cannot dial anywhere else,
      // and request headers are written only from this point on.
      agent = new https.Agent({ keepAlive: false, maxSockets: 1 });
      agent.createConnection = (_options, callback) => callback(null, verified.tlsSocket);

      req = https.request(
        {
          protocol: 'https:',
          hostname,
          port: targetPort,
          path: `${parsed.pathname}${parsed.search}`,
          method,
          agent,
          servername: hostname,
          rejectUnauthorized: true,
          ...(ca ? { ca } : {}),
          headers,
        },
        (response) => {
          res = response;
          // Defense in depth: the response socket must still be the
          // verified peer (it is the same socket by construction).
          let peerAddress;
          try {
            peerAddress = normalizePeerIp(res.socket?.remoteAddress ?? '');
            if (!peerAddress || !records.some((r) => r.normalized === peerAddress)) {
              throw new PinnedTransportError(
                'PEER_IP_MISMATCH',
                `Response socket peer "${peerAddress}" is not in pinned IP set`
              );
            }
          } catch (err) {
            finish(err);
            return;
          }

          // --- Response state machine (SEC-10) -----------------------
          // Success requires a normal 'end' with res.complete === true
          // within the byte limit. 'close' before 'end' is an
          // incomplete response, never a success.
          let bytes = 0;
          let ended = false;
          const declaredLength = Number.parseInt(res.headers['content-length'] ?? '', 10);
          const hasDeclaredLength = Number.isInteger(declaredLength) && declaredLength >= 0;
          const bodyExpected = method !== 'HEAD' && res.statusCode !== 204 && res.statusCode !== 304;

          if (bodyExpected && hasDeclaredLength && declaredLength > maxResponseBytes) {
            finish(
              new PinnedTransportError(
                'RESPONSE_TOO_LARGE',
                `Declared Content-Length ${declaredLength} exceeds limit ${maxResponseBytes}`
              )
            );
            return;
          }

          res.on('data', (chunk) => {
            bytes += chunk.length;
            if (bytes > maxResponseBytes) {
              finish(
                new PinnedTransportError(
                  'RESPONSE_TOO_LARGE',
                  `Response body exceeded limit ${maxResponseBytes} bytes`
                )
              );
            }
          });
          res.on('end', () => {
            ended = true;
            if (!res.complete) {
              finish(
                new PinnedTransportError('INCOMPLETE_RESPONSE', 'Response ended without completing')
              );
              return;
            }
            if (bodyExpected && hasDeclaredLength && bytes < declaredLength) {
              finish(
                new PinnedTransportError(
                  'INCOMPLETE_RESPONSE',
                  `Response body ${bytes} bytes is shorter than Content-Length ${declaredLength}`
                )
              );
              return;
            }
            finish(null, {
              status: res.statusCode ?? 0,
              headers: res.headers,
              peerAddress,
              servername: hostname,
              bytesReceived: bytes,
            });
          });
          res.on('close', () => {
            if (!ended && !settled) {
              finish(
                new PinnedTransportError(
                  'INCOMPLETE_RESPONSE',
                  'Response stream closed before completion'
                )
              );
            }
          });
          res.on('error', (err) => {
            if (!settled) {
              finish(new PinnedTransportError('INCOMPLETE_RESPONSE', err.message));
            }
          });
        }
      );

      req.on('error', (err) => {
        if (settled) return;
        if (err instanceof PinnedTransportError) {
          finish(err);
        } else if (res) {
          finish(new PinnedTransportError('INCOMPLETE_RESPONSE', err.message));
        } else {
          finish(new PinnedTransportError('NETWORK_ERROR', err.message));
        }
      });

      req.end();
    };

    run().catch((err) => finish(err));
  });
}
