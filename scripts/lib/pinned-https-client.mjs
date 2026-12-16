import https from 'node:https';

export class PinnedTransportError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'PinnedTransportError';
    this.code = code;
  }
}

export function normalizePeerIp(ip) {
  if (typeof ip !== 'string') return '';
  const trimmed = ip.trim().replace(/^\[|\]$/g, '').toLowerCase();
  if (trimmed.startsWith('::ffff:')) {
    return trimmed.slice(7);
  }
  return trimmed;
}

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

export function pinnedHttpsRequest({
  url,
  pinnedRecords,
  method = 'HEAD',
  timeoutMs = 8000,
  maxResponseBytes = 65536,
  ca,
  port,
}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');
    if (!Array.isArray(pinnedRecords) || pinnedRecords.length === 0) {
      reject(new PinnedTransportError('NO_PINNED_RECORDS', 'Pinned DNS records are required'));
      return;
    }

    const allowedIps = new Set(pinnedRecords.map((r) => normalizePeerIp(r.address)));
    const lookup = createPinnedLookup(hostname, pinnedRecords);

    const headers = {
      Host: hostname,
      'User-Agent': 'amnabd-source-audit/1.0 (+https://amnabd.com)',
    };
    if (method === 'GET') {
      headers.Range = `bytes=0-${Math.min(1023, maxResponseBytes - 1)}`;
    }

    let settled = false;
    const finish = (err, value) => {
      if (settled) return;
      settled = true;
      if (err) reject(err);
      else resolve(value);
    };

    const req = https.request(
      {
        protocol: 'https:',
        hostname,
        port: port ?? 443,
        path: `${parsed.pathname}${parsed.search}`,
        method,
        agent: false,
        lookup,
        servername: hostname,
        rejectUnauthorized: true,
        ...(ca ? { ca } : {}),
        headers,
      },
      (res) => {
        const peerAddress = normalizePeerIp(res.socket?.remoteAddress ?? '');
        if (!peerAddress || !allowedIps.has(peerAddress)) {
          res.destroy();
          req.destroy();
          finish(
            new PinnedTransportError(
              'PEER_IP_MISMATCH',
              `Socket remoteAddress "${peerAddress}" is not in pinned IP set`
            )
          );
          return;
        }

        let bytes = 0;
        res.on('data', (chunk) => {
          bytes += chunk.length;
          if (bytes > maxResponseBytes) {
            res.destroy();
          }
        });
        res.on('end', () => {
          finish(null, {
            status: res.statusCode ?? 0,
            headers: res.headers,
            peerAddress,
            servername: hostname,
          });
        });
        res.on('close', () => {
          finish(null, {
            status: res.statusCode ?? 0,
            headers: res.headers,
            peerAddress,
            servername: hostname,
          });
        });
        res.on('error', (err) => {
          finish(new PinnedTransportError('NETWORK_ERROR', err.message));
        });
      }
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy(new PinnedTransportError('TIMEOUT', `Request timed out after ${timeoutMs}ms`));
    });

    req.on('error', (err) => {
      if (err instanceof PinnedTransportError) {
        finish(err);
      } else {
        finish(new PinnedTransportError('NETWORK_ERROR', err.message));
      }
    });

    req.end();
  });
}
