import assert from 'node:assert/strict';
import net from 'node:net';
import { test } from 'node:test';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const { isPrivateOrReservedIp, validateExternalRedirectChain } = await import(
  pathToFileURL(join(process.env.AMN_TEST_BUILD_DIR, 'src/lib/redirectPolicy.js')).href
);

const { createPinnedLookup, normalizePeerIp, pinnedHttpsRequest, PinnedTransportError } =
  await import(pathToFileURL(join(process.cwd(), 'scripts/lib/pinned-https-client.mjs')).href);

const publicDns = async () => [{ address: '93.184.216.34', family: 4 }];

function mockFetch(routes) {
  const calls = [];
  const fn = async (url, init = {}) => {
    calls.push({ url, method: init.method, credentials: init.credentials, headers: init.headers });
    const handler = routes[url];
    if (!handler) {
      return new Response(null, { status: 404 });
    }
    if (typeof handler === 'function') {
      return handler(url, init);
    }
    return new Response(null, {
      status: handler.status,
      headers: handler.headers ?? {},
    });
  };
  fn.calls = calls;
  return fn;
}

// --- 1. Complete IANA IPv4 & IPv6 Special-Purpose Registry Policy -----------
test('isPrivateOrReservedIp rejects all IANA IPv4 special-purpose ranges and malformed/unusual representations', () => {
  const rejectedIpv4 = [
    '0.0.0.1',        // 0.0.0.0/8
    '10.0.0.1',       // 10.0.0.0/8
    '100.64.0.1',     // 100.64.0.0/10 CGNAT
    '127.0.0.1',      // 127.0.0.0/8 Loopback
    '169.254.169.254',// 169.254.0.0/16 Link-local
    '172.16.0.1',     // 172.16.0.0/12
    '172.31.255.254', // 172.16.0.0/12
    '192.0.0.1',      // 192.0.0.0/24 IETF protocol assignments
    '192.0.2.1',      // 192.0.2.0/24 TEST-NET-1
    '192.31.196.1',   // 192.31.196.0/24 AS112-v4
    '192.52.193.1',   // 192.52.193.0/24 AMT
    '192.88.99.1',    // 192.88.99.0/24 6to4 relay anycast
    '192.168.1.1',    // 192.168.0.0/16
    '192.175.48.1',   // 192.175.48.0/24 Direct Delegation AS112
    '198.18.0.1',     // 198.18.0.0/15 Benchmarking
    '198.51.100.1',   // 198.51.100.0/24 TEST-NET-2
    '203.0.113.1',    // 203.0.113.0/24 TEST-NET-3
    '224.0.0.1',      // 224.0.0.0/4 Multicast
    '240.0.0.1',      // 240.0.0.0/4 Reserved
    '255.255.255.255',// Broadcast
    '0177.0.0.1',     // Octal-like leading zero
    '127.1',          // Shorthand
    '2130706433',     // Integer
    '0x7f000001',     // Hexadecimal
    '999.1.1.1',      // Invalid octet
    'not-an-ip',
  ];
  for (const ip of rejectedIpv4) {
    assert.equal(isPrivateOrReservedIp(ip), true, `Expected IPv4 ${ip} to be rejected`);
  }
});

test('isPrivateOrReservedIp rejects all IANA IPv6 special-purpose, transition, and zone-scoped ranges', () => {
  const rejectedIpv6 = [
    '::',                       // ::/128 Unspecified
    '::1',                      // ::1/128 Loopback
    '::192.0.2.128',            // ::/96 IPv4-compatible legacy
    'fc00::1',                  // fc00::/7 ULA
    'fd12:3456:789a::1',        // fc00::/7 ULA
    'fe80::1',                  // fe80::/10 Link-local
    'fec0::1',                  // fec0::/10 Site-local
    'ff02::1',                  // ff00::/8 Multicast
    '100::1',                   // 100::/64 Discard-only
    '64:ff9b::127.0.0.1',       // 64:ff9b::/96 NAT64
    '64:ff9b:1::1',             // 64:ff9b:1::/48 NAT64 local-use
    '2001::1',                  // 2001::/23 IETF Protocol Assignments (incl. Teredo /32)
    '2001:0:1::1',              // 2001::/23
    '2001:1::1',                // 2001::/23 (PCP anycast /128 inside the block)
    '2001:2::1',                // 2001::/23 (Benchmarking /48)
    '2001:5::1',                // 2001::/23
    '2001:10::1',               // 2001::/23 (deprecated ORCHID /28)
    '2001:20::1',               // 2001::/23 (ORCHIDv2 /28)
    '2001:ff::1',               // 2001::/23
    '2001:100::1',              // 2001::/23
    '2001:1ff:ffff::1',         // 2001::/23 last second-group value
    '2001:db8::1',              // 2001:db8::/32 Documentation
    '2002:7f00:0001::',         // 2002::/16 6to4
    '3fff::1',                  // 3fff::/20 Documentation
    '5f00::1',                  // 5f00::/16 Segment Routing
    '::ffff:127.0.0.1',         // IPv4-mapped loopback
    '::ffff:169.254.169.254',   // IPv4-mapped metadata
    '::ffff:7f00:1',            // IPv4-mapped hex loopback
    'fe80::1%eth0',             // Zone identifier
    '2606:4700:4700::1111%eth0',// Zone identifier on global IP
    '2001:db8:::1',             // Malformed double ::
  ];
  for (const ip of rejectedIpv6) {
    assert.equal(isPrivateOrReservedIp(ip), true, `Expected IPv6 ${ip} to be rejected`);
  }

  const publicIps = [
    '93.184.216.34',
    '1.1.1.1',
    '8.8.8.8',
    '2606:4700:4700::1111',
    '2001:200::1',              // first second-group value outside 2001::/23
    '2001:4860:4860::8888',     // public DNS outside 2001::/23
    '::ffff:93.184.216.34',
  ];
  for (const ip of publicIps) {
    assert.equal(isPrivateOrReservedIp(ip), false, `Expected ${ip} to be accepted as public`);
  }
});

// --- 2. DNS Pinning Transport & Socket Verification (Tests A-F) -------------
test('createPinnedLookup pins exact host, handles options.all, and rejects mismatched hostnames', (_, done) => {
  const lookup = createPinnedLookup('supabase.com', [
    { address: '93.184.216.34', family: 4 },
    { address: '2606:4700:4700::1111', family: 6 },
  ]);

  lookup('supabase.com', { all: true }, (err, records) => {
    assert.equal(err, null);
    assert.deepEqual(records, [
      { address: '93.184.216.34', family: 4 },
      { address: '2606:4700:4700::1111', family: 6 },
    ]);

    lookup('evil.example', { all: false }, (err2) => {
      assert.ok(err2 instanceof PinnedTransportError);
      assert.equal(err2.code, 'HOST_MISMATCH');
      done();
    });
  });
});

test('Test E & Real Socket: pinnedHttpsRequest dials pinned IP and sends original hostname in TLS SNI', async () => {
  let receivedClientHello = Buffer.alloc(0);
  const server = net.createServer((socket) => {
    socket.once('data', (chunk) => {
      receivedClientHello = Buffer.concat([receivedClientHello, chunk]);
      socket.destroy(); // Terminate TLS handshake cleanly to test rejection & SNI
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    await assert.rejects(
      () =>
        pinnedHttpsRequest({
          url: 'https://supabase.com/pricing',
          pinnedRecords: [{ address: '127.0.0.1', family: 4 }],
          port,
          timeoutMs: 2000,
        }),
      (err) => err instanceof PinnedTransportError && err.code === 'NETWORK_ERROR'
    );
    // Verify the raw TLS ClientHello bytes sent to 127.0.0.1 contain SNI = "supabase.com"
    assert.ok(
      receivedClientHello.includes(Buffer.from('supabase.com', 'ascii')),
      'TLS ClientHello must preserve original hostname in SNI'
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Test A & B: DNS rebinding and socket peer mismatch are rejected as INVALID_TARGET', async () => {
  // Test A: DNS resolver returns public IP, then mutates to private IP on a subsequent query,
  // but pinnedTransport only receives the validated public IP from the hop resolution.
  let dnsCalls = 0;
  const mutatingDns = async () => {
    dnsCalls += 1;
    if (dnsCalls === 1) return [{ address: '93.184.216.34', family: 4 }];
    return [{ address: '127.0.0.1', family: 4 }];
  };

  let dialedIps = [];
  const resRebind = await validateExternalRedirectChain('https://supabase.com/pricing', {
    resolveDns: mutatingDns,
    requireDnsPinning: true,
    pinnedTransport: async ({ pinnedRecords }) => {
      dialedIps = pinnedRecords.map((r) => r.address);
      return { status: 200, headers: {}, peerAddress: '93.184.216.34' };
    },
  });
  assert.equal(resRebind.classification, 'VALID_TRUSTED');
  assert.deepEqual(dialedIps, ['93.184.216.34']);

  // Test B: Socket remoteAddress does not match pinned IP -> INVALID_TARGET
  const resMismatch = await validateExternalRedirectChain('https://supabase.com/pricing', {
    resolveDns: publicDns,
    requireDnsPinning: true,
    pinnedTransport: async () => ({
      status: 200,
      headers: {},
      peerAddress: '::ffff:10.0.0.5',
    }),
  });
  assert.equal(resMismatch.classification, 'INVALID_TARGET');
  assert.match(resMismatch.reason, /socket_peer_mismatch/);
  assert.equal(normalizePeerIp('::ffff:10.0.0.5'), '10.0.0.5');
});

test('Test C & D & F: mixed DNS answers, per-hop re-resolution, and pinned connection failure without DNS fallback', async () => {
  // Test C: Mixed public IPv4 + private IPv4 + public IPv6 + private IPv6 -> INVALID_TARGET
  const resMixed = await validateExternalRedirectChain('https://supabase.com/pricing', {
    resolveDns: async () => [
      { address: '93.184.216.34', family: 4 },
      { address: '192.168.1.10', family: 4 },
      { address: '2606:4700:4700::1111', family: 6 },
      { address: 'fe80::1', family: 6 },
    ],
    requireDnsPinning: true,
    pinnedTransport: async () => {
      throw new Error('Transport must not be called for mixed unsafe DNS');
    },
  });
  assert.equal(resMixed.classification, 'INVALID_TARGET');

  // Test D: DNS changed between hops (hop 1 safe, hop 2 resolves to private IP -> rejected)
  const resHop2Private = await validateExternalRedirectChain('https://github.com/features/copilot', {
    resolveDns: async (host) => {
      if (host === 'github.com') return [{ address: '140.82.121.4', family: 4 }];
      if (host === 'docs.github.com') return [{ address: '127.0.0.1', family: 4 }];
      return [];
    },
    requireDnsPinning: true,
    pinnedTransport: async ({ url }) => {
      if (url === 'https://github.com/features/copilot') {
        return {
          status: 302,
          headers: { location: 'https://docs.github.com/en/copilot' },
          peerAddress: '140.82.121.4',
        };
      }
      throw new Error('Hop 2 must not connect when DNS resolves to private IP');
    },
  });
  assert.equal(resHop2Private.classification, 'INVALID_TARGET');
  assert.match(resHop2Private.reason, /private_or_reserved_dns/);

  // Test F: Connection failure on pinned IP -> TEMPORARY_NETWORK_FAILURE, no fallback to unpinned DNS
  let dnsCount = 0;
  const resConnFail = await validateExternalRedirectChain('https://supabase.com/pricing', {
    resolveDns: async () => {
      dnsCount += 1;
      return [{ address: '93.184.216.34', family: 4 }];
    },
    requireDnsPinning: true,
    pinnedTransport: async () => {
      throw new PinnedTransportError('NETWORK_ERROR', 'ECONNREFUSED');
    },
  });
  assert.equal(resConnFail.classification, 'TEMPORARY_NETWORK_FAILURE');
  assert.equal(dnsCount, 1);

  // Missing pinning when requireDnsPinning is true -> fail closed
  const resMissingPin = await validateExternalRedirectChain('https://supabase.com/pricing', {
    requireDnsPinning: true,
  });
  assert.equal(resMissingPin.classification, 'INVALID_TARGET');
  assert.equal(resMissingPin.reason, 'dns_pinning_required');
});

// --- 3. Redirect Chain Policy & Classification Matrix ---------------------
test('redirect validation: HTTPS -> HTTPS same and different trusted domains succeed and omit credentials', async () => {
  const fetchImpl = mockFetch({
    'https://supabase.com/pricing': { status: 301, headers: { location: 'https://supabase.com/pricing/' } },
    'https://supabase.com/pricing/': { status: 200 },
    'https://github.com/features/copilot': { status: 302, headers: { location: 'https://docs.github.com/en/copilot' } },
    'https://docs.github.com/en/copilot': { status: 200 },
  });
  const resSame = await validateExternalRedirectChain('https://supabase.com/pricing', {
    fetchImpl,
    resolveDns: publicDns,
  });
  assert.equal(resSame.classification, 'VALID_TRUSTED');
  assert.equal(resSame.finalUrl, 'https://supabase.com/pricing/');
  assert.equal(fetchImpl.calls[0].credentials, 'omit');
  assert.equal(fetchImpl.calls[0].headers.Cookie, undefined);
  assert.equal(fetchImpl.calls[0].headers.Authorization, undefined);

  const resDiff = await validateExternalRedirectChain('https://github.com/features/copilot', {
    fetchImpl,
    resolveDns: publicDns,
  });
  assert.equal(resDiff.classification, 'VALID_TRUSTED');
  assert.equal(resDiff.finalHost, 'docs.github.com');
});

test('redirect validation: untrusted, downgrade, loops, max redirects, private/localhost redirects, timeout, and status matrix', async () => {
  const fetchUntrusted = mockFetch({
    'https://lmnr.ai/pricing': { status: 301, headers: { location: 'https://laminar.sh/pricing' } },
    'https://docs.zerops.io/company/payment': { status: 301, headers: { location: 'http://docs.zerops.io/billing/overview' } },
    'https://supabase.com/a': { status: 302, headers: { location: 'https://supabase.com/b' } },
    'https://supabase.com/b': { status: 302, headers: { location: 'https://supabase.com/a' } },
    'https://supabase.com/1': { status: 302, headers: { location: 'https://supabase.com/2' } },
    'https://supabase.com/2': { status: 302, headers: { location: 'https://supabase.com/3' } },
    'https://supabase.com/3': { status: 302, headers: { location: 'https://supabase.com/4' } },
    'https://supabase.com/priv': { status: 302, headers: { location: 'https://169.254.169.254/latest/meta-data' } },
    'https://supabase.com/local': { status: 302, headers: { location: 'https://localhost/admin' } },
    'https://supabase.com/missing-loc': { status: 302, headers: {} },
    'https://supabase.com/404': { status: 404 },
    'https://supabase.com/410': { status: 410 },
    'https://supabase.com/403': { status: 403 },
    'https://supabase.com/429': { status: 429 },
    'https://supabase.com/503': { status: 503 },
    'https://supabase.com/head-405': (_url, init) =>
      new Response(null, { status: init.method === 'HEAD' ? 405 : 200 }),
    'https://supabase.com/slow': (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => {
          const err = new Error('Aborted');
          err.name = 'AbortError';
          reject(err);
        });
      }),
  });

  assert.equal((await validateExternalRedirectChain('https://lmnr.ai/pricing', { fetchImpl: fetchUntrusted, resolveDns: publicDns })).classification, 'REDIRECT_UNTRUSTED');
  assert.equal((await validateExternalRedirectChain('https://docs.zerops.io/company/payment', { fetchImpl: fetchUntrusted, resolveDns: publicDns })).classification, 'HTTP_DOWNGRADE');
  assert.equal((await validateExternalRedirectChain('https://supabase.com/a', { fetchImpl: fetchUntrusted, resolveDns: publicDns })).reason, 'redirect_loop');
  assert.equal((await validateExternalRedirectChain('https://supabase.com/1', { fetchImpl: fetchUntrusted, resolveDns: publicDns, maxRedirects: 2 })).reason, 'too_many_redirects');
  assert.equal((await validateExternalRedirectChain('https://supabase.com/priv', { fetchImpl: fetchUntrusted, resolveDns: publicDns })).classification, 'INVALID_TARGET');
  assert.equal((await validateExternalRedirectChain('https://supabase.com/local', { fetchImpl: fetchUntrusted, resolveDns: publicDns })).classification, 'INVALID_TARGET');
  assert.equal((await validateExternalRedirectChain('https://supabase.com/missing-loc', { fetchImpl: fetchUntrusted, resolveDns: publicDns })).reason, 'missing_location_header');
  assert.equal((await validateExternalRedirectChain('https://supabase.com/404', { fetchImpl: fetchUntrusted, resolveDns: publicDns })).classification, 'HTTP_404');
  assert.equal((await validateExternalRedirectChain('https://supabase.com/410', { fetchImpl: fetchUntrusted, resolveDns: publicDns })).classification, 'HTTP_410');
  assert.equal((await validateExternalRedirectChain('https://supabase.com/403', { fetchImpl: fetchUntrusted, resolveDns: publicDns })).classification, 'ACCESS_DENIED');
  assert.equal((await validateExternalRedirectChain('https://supabase.com/429', { fetchImpl: fetchUntrusted, resolveDns: publicDns })).classification, 'RATE_LIMITED');
  assert.equal((await validateExternalRedirectChain('https://supabase.com/503', { fetchImpl: fetchUntrusted, resolveDns: publicDns })).classification, 'TEMPORARY_NETWORK_FAILURE');
  assert.equal((await validateExternalRedirectChain('https://supabase.com/head-405', { fetchImpl: fetchUntrusted, resolveDns: publicDns })).classification, 'VALID_TRUSTED');
  assert.equal((await validateExternalRedirectChain('https://supabase.com/slow', { fetchImpl: fetchUntrusted, resolveDns: publicDns, timeoutMs: 20 })).classification, 'TIMEOUT');
});


// --- 4. Fourth pass: SEC-08 hop deadline + SEC-10 classifications --------
test('SEC-10: transport integrity failures keep their own classification', async () => {
  for (const code of ['INCOMPLETE_RESPONSE', 'RESPONSE_TOO_LARGE', 'REQUEST_ABORTED']) {
    const res = await validateExternalRedirectChain('https://supabase.com/pricing', {
      resolveDns: publicDns,
      requireDnsPinning: true,
      pinnedTransport: async () => {
        throw new PinnedTransportError(code, code);
      },
    });
    assert.equal(res.classification, code);
    assert.notEqual(res.classification, 'VALID_TRUSTED');
    assert.notEqual(res.classification, 'HTTP_404');
  }
});

test('SEC-08: DNS resolution is bounded by the hop deadline', async () => {
  const started = Date.now();
  const res = await validateExternalRedirectChain('https://supabase.com/pricing', {
    resolveDns: () => new Promise(() => {}), // never resolves
    requireDnsPinning: true,
    pinnedTransport: async () => {
      throw new Error('Transport must not run after DNS timeout');
    },
    timeoutMs: 40,
  });
  assert.equal(res.classification, 'TIMEOUT');
  assert.equal(res.reason, 'dns_timeout');
  assert.ok(Date.now() - started < 2000, 'DNS wait must end at the hop deadline');
});

test('SEC-08: HEAD and GET fallback share one hop deadline (no renewal)', async () => {
  const budgets = [];
  const res = await validateExternalRedirectChain('https://supabase.com/pricing', {
    resolveDns: publicDns,
    requireDnsPinning: true,
    timeoutMs: 120,
    pinnedTransport: async ({ method, timeoutMs }) => {
      budgets.push({ method, timeoutMs });
      if (method === 'HEAD') {
        await new Promise((r) => setTimeout(r, 70));
        return { status: 405, headers: {}, peerAddress: '93.184.216.34' };
      }
      return { status: 200, headers: {}, peerAddress: '93.184.216.34' };
    },
  });
  assert.equal(res.classification, 'VALID_TRUSTED');
  assert.equal(budgets.length, 2);
  assert.ok(budgets[0].timeoutMs <= 120);
  assert.ok(
    budgets[1].timeoutMs <= 60,
    `GET fallback budget ${budgets[1].timeoutMs}ms must be the remaining hop budget, not a fresh 120ms`
  );
});

// --- 5. Fifth pass F-01: TLS classification at policy level ---------------
test('F-01: TLS certificate/handshake failures keep their own classification, never network failure', async () => {
  for (const code of ['TLS_CERTIFICATE_ERROR', 'TLS_HANDSHAKE_FAILURE']) {
    const res = await validateExternalRedirectChain('https://supabase.com/pricing', {
      resolveDns: publicDns,
      requireDnsPinning: true,
      pinnedTransport: async () => {
        throw new PinnedTransportError(code, code);
      },
    });
    assert.equal(res.classification, code);
    assert.notEqual(res.classification, 'TEMPORARY_NETWORK_FAILURE');
    assert.notEqual(res.classification, 'VALID_TRUSTED');
  }
  // Legacy transport code still maps, as handshake failure.
  const legacy = await validateExternalRedirectChain('https://supabase.com/pricing', {
    resolveDns: publicDns,
    requireDnsPinning: true,
    pinnedTransport: async () => {
      throw new PinnedTransportError('TLS_ERROR', 'legacy');
    },
  });
  assert.equal(legacy.classification, 'TLS_HANDSHAKE_FAILURE');
});

// --- 6. Fifth pass F-02: DNS cancellation race ----------------------------
function dnsError(code) {
  const err = new Error(code);
  err.code = code;
  return err;
}

test('F-02 A/B/D/G/H: deadline wins, cancellation wins, late answers discarded, exactly once, no fallback', async () => {
  // A: resolver never settles; deadline must classify TIMEOUT and the
  // transport/fetch fallbacks must never run.
  let transportCalls = 0;
  let fetchCalls = 0;
  const resA = await validateExternalRedirectChain('https://supabase.com/pricing', {
    resolveDns: () => new Promise(() => {}),
    requireDnsPinning: true,
    timeoutMs: 40,
    pinnedTransport: async () => { transportCalls += 1; throw new Error('must not dial'); },
    fetchImpl: async () => { fetchCalls += 1; throw new Error('must not fetch'); },
  });
  assert.equal(resA.classification, 'TIMEOUT');
  assert.equal(resA.reason, 'dns_timeout');
  assert.equal(transportCalls, 0);
  assert.equal(fetchCalls, 0);

  // B: resolver cancellation error lands at the deadline and beats the
  // policy timer: still TIMEOUT, never TEMPORARY_NETWORK_FAILURE.
  for (const code of ['ECANCELLED', 'DNS_TIMEOUT', 'ETIMEOUT']) {
    const resB = await validateExternalRedirectChain('https://supabase.com/pricing', {
      resolveDns: (_host, budgetMs) =>
        new Promise((_resolve, reject) => setTimeout(() => reject(dnsError(code)), budgetMs)),
      requireDnsPinning: true,
      timeoutMs: 40,
      pinnedTransport: async () => { throw new Error('must not dial'); },
    });
    assert.equal(resB.classification, 'TIMEOUT', `${code} at deadline must be TIMEOUT`);
  }

  // D+G: late valid answer after the deadline is discarded; a late
  // rejection likewise changes nothing and crashes nothing.
  let lateTransportCalls = 0;
  const resD = await validateExternalRedirectChain('https://supabase.com/pricing', {
    resolveDns: () =>
      new Promise((resolve) => setTimeout(() => resolve([{ address: '93.184.216.34', family: 4 }]), 90)),
    requireDnsPinning: true,
    timeoutMs: 40,
    pinnedTransport: async () => { lateTransportCalls += 1; throw new Error('must not dial'); },
  });
  assert.equal(resD.classification, 'TIMEOUT');
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(lateTransportCalls, 0, 'late DNS answer must never initiate a connection');

  const resLateReject = await validateExternalRedirectChain('https://supabase.com/pricing', {
    resolveDns: () =>
      new Promise((_resolve, reject) => setTimeout(() => reject(dnsError('ESERVFAIL')), 90)),
    requireDnsPinning: true,
    timeoutMs: 40,
    pinnedTransport: async () => { throw new Error('must not dial'); },
  });
  assert.equal(resLateReject.classification, 'TIMEOUT');
  await new Promise((r) => setTimeout(r, 120));
});

test('F-02 C: resolver completing just before the deadline proceeds with the remaining budget', async () => {
  let transportBudget = null;
  const res = await validateExternalRedirectChain('https://supabase.com/pricing', {
    resolveDns: () =>
      new Promise((resolve) => setTimeout(() => resolve([{ address: '93.184.216.34', family: 4 }]), 60)),
    requireDnsPinning: true,
    timeoutMs: 250,
    pinnedTransport: async ({ timeoutMs }) => {
      transportBudget = timeoutMs;
      return { status: 200, headers: {}, peerAddress: '93.184.216.34' };
    },
  });
  assert.equal(res.classification, 'VALID_TRUSTED');
  assert.ok(transportBudget !== null && transportBudget <= 200 && transportBudget > 0,
    `transport budget ${transportBudget}ms must be the remaining hop budget`);
});

test('F-02 E: caller abort during DNS is REQUEST_ABORTED, signal reaches the resolver, no dial', async () => {
  const controller = new AbortController();
  let resolverSignal = null;
  let transportCalls = 0;
  const pending = validateExternalRedirectChain('https://supabase.com/pricing', {
    resolveDns: (_host, _budgetMs, signal) => {
      resolverSignal = signal;
      return new Promise(() => {});
    },
    requireDnsPinning: true,
    timeoutMs: 5000,
    signal: controller.signal,
    pinnedTransport: async () => { transportCalls += 1; throw new Error('must not dial'); },
  });
  await new Promise((r) => setTimeout(r, 30));
  controller.abort();
  const res = await pending;
  assert.equal(res.classification, 'REQUEST_ABORTED');
  assert.equal(resolverSignal, controller.signal);
  assert.equal(transportCalls, 0);
});

test('F-02 F: DNS server/absence errors map to precise classifications', async () => {
  const cases = [
    ['ENOTFOUND', 'DNS_NOT_FOUND'],
    ['ENODATA', 'DNS_NO_RECORD'],
    ['ESERVFAIL', 'DNS_SERVER_FAILURE'],
    ['ECONNREFUSED', 'DNS_SERVER_FAILURE'],
  ];
  for (const [code, expected] of cases) {
    const res = await validateExternalRedirectChain('https://supabase.com/pricing', {
      resolveDns: async () => { throw dnsError(code); },
      requireDnsPinning: true,
      pinnedTransport: async () => { throw new Error('must not dial'); },
    });
    assert.equal(res.classification, expected, `${code} -> ${expected}`);
    assert.notEqual(res.classification, 'INVALID_TARGET');
  }
  const empty = await validateExternalRedirectChain('https://supabase.com/pricing', {
    resolveDns: async () => [],
    requireDnsPinning: true,
    pinnedTransport: async () => { throw new Error('must not dial'); },
  });
  assert.equal(empty.classification, 'DNS_NO_RECORD');
});
