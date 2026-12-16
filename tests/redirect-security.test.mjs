import assert from 'node:assert/strict';
import { test } from 'node:test';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const { isPrivateOrReservedIp, validateExternalRedirectChain } = await import(
  pathToFileURL(join(process.env.AMN_TEST_BUILD_DIR, 'src/lib/redirectPolicy.js')).href
);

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

test('isPrivateOrReservedIp rejects all private, loopback, link-local, CGNAT, multicast, and IPv4-mapped IPv6 addresses', () => {
  const privateIps = [
    '127.0.0.1',
    '10.0.0.1',
    '172.16.0.1',
    '172.31.255.254',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '224.0.0.1',
    '240.0.0.1',
    '::',
    '::1',
    'fc00::1',
    'fd12:3456:789a::1',
    'fe80::1',
    'ff02::1',
    '::ffff:127.0.0.1',
    '::ffff:169.254.169.254',
    '::ffff:7f00:1',
    'not-an-ip',
  ];
  for (const ip of privateIps) {
    assert.equal(isPrivateOrReservedIp(ip), true, `Expected ${ip} to be rejected as private/reserved`);
  }

  const publicIps = ['93.184.216.34', '1.1.1.1', '8.8.8.8', '2606:4700:4700::1111'];
  for (const ip of publicIps) {
    assert.equal(isPrivateOrReservedIp(ip), false, `Expected ${ip} to be accepted as public`);
  }
});

test('redirect validation: HTTPS -> HTTPS same trusted domain succeeds and omits credentials', async () => {
  const fetchImpl = mockFetch({
    'https://supabase.com/pricing': { status: 301, headers: { location: 'https://supabase.com/pricing/' } },
    'https://supabase.com/pricing/': { status: 200 },
  });
  const res = await validateExternalRedirectChain('https://supabase.com/pricing', {
    fetchImpl,
    resolveDns: publicDns,
  });
  assert.equal(res.classification, 'VALID_TRUSTED');
  assert.equal(res.finalUrl, 'https://supabase.com/pricing/');
  assert.equal(res.httpStatus, 200);
  assert.equal(res.chain.length, 2);
  assert.equal(fetchImpl.calls[0].credentials, 'omit');
  assert.equal(fetchImpl.calls[0].headers.Cookie, undefined);
  assert.equal(fetchImpl.calls[0].headers.Authorization, undefined);
});

test('redirect validation: HTTPS -> HTTPS different trusted domain succeeds', async () => {
  const fetchImpl = mockFetch({
    'https://github.com/features/copilot': { status: 302, headers: { location: 'https://docs.github.com/en/copilot' } },
    'https://docs.github.com/en/copilot': { status: 200 },
  });
  const res = await validateExternalRedirectChain('https://github.com/features/copilot', {
    fetchImpl,
    resolveDns: publicDns,
  });
  assert.equal(res.classification, 'VALID_TRUSTED');
  assert.equal(res.finalHost, 'docs.github.com');
});

test('redirect validation: HTTPS -> untrusted domain returns REDIRECT_UNTRUSTED', async () => {
  const fetchImpl = mockFetch({
    'https://lmnr.ai/pricing': { status: 301, headers: { location: 'https://laminar.sh/pricing' } },
  });
  const res = await validateExternalRedirectChain('https://lmnr.ai/pricing', {
    fetchImpl,
    resolveDns: publicDns,
  });
  assert.equal(res.classification, 'REDIRECT_UNTRUSTED');
  assert.equal(res.finalHost, 'laminar.sh');
});

test('redirect validation: HTTPS -> HTTP returns HTTP_DOWNGRADE', async () => {
  const fetchImpl = mockFetch({
    'https://docs.zerops.io/company/payment': { status: 301, headers: { location: 'http://docs.zerops.io/billing/overview' } },
  });
  const res = await validateExternalRedirectChain('https://docs.zerops.io/company/payment', {
    fetchImpl,
    resolveDns: publicDns,
  });
  assert.equal(res.classification, 'HTTP_DOWNGRADE');
});

test('redirect validation: redirect loop returns REDIRECT_REQUIRES_REVIEW', async () => {
  const fetchImpl = mockFetch({
    'https://supabase.com/a': { status: 302, headers: { location: 'https://supabase.com/b' } },
    'https://supabase.com/b': { status: 302, headers: { location: 'https://supabase.com/a' } },
  });
  const res = await validateExternalRedirectChain('https://supabase.com/a', {
    fetchImpl,
    resolveDns: publicDns,
  });
  assert.equal(res.classification, 'REDIRECT_REQUIRES_REVIEW');
  assert.equal(res.reason, 'redirect_loop');
});

test('redirect validation: too many redirects returns REDIRECT_REQUIRES_REVIEW', async () => {
  const fetchImpl = mockFetch({
    'https://supabase.com/1': { status: 302, headers: { location: 'https://supabase.com/2' } },
    'https://supabase.com/2': { status: 302, headers: { location: 'https://supabase.com/3' } },
    'https://supabase.com/3': { status: 302, headers: { location: 'https://supabase.com/4' } },
  });
  const res = await validateExternalRedirectChain('https://supabase.com/1', {
    fetchImpl,
    resolveDns: publicDns,
    maxRedirects: 2,
  });
  assert.equal(res.classification, 'REDIRECT_REQUIRES_REVIEW');
  assert.equal(res.reason, 'too_many_redirects');
});

test('redirect validation: private IP redirect and localhost redirect return INVALID_TARGET', async () => {
  const fetchPrivate = mockFetch({
    'https://supabase.com/start': { status: 302, headers: { location: 'https://169.254.169.254/latest/meta-data' } },
  });
  const resPrivate = await validateExternalRedirectChain('https://supabase.com/start', {
    fetchImpl: fetchPrivate,
    resolveDns: publicDns,
  });
  assert.equal(resPrivate.classification, 'INVALID_TARGET');

  const fetchLocal = mockFetch({
    'https://supabase.com/start': { status: 302, headers: { location: 'https://localhost/admin' } },
  });
  const resLocal = await validateExternalRedirectChain('https://supabase.com/start', {
    fetchImpl: fetchLocal,
    resolveDns: publicDns,
  });
  assert.equal(resLocal.classification, 'INVALID_TARGET');
});

test('redirect validation: timeout returns TIMEOUT', async () => {
  const fetchTimeout = mockFetch({
    'https://supabase.com/slow': (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => {
          const err = new Error('Aborted');
          err.name = 'AbortError';
          reject(err);
        });
      }),
  });
  const res = await validateExternalRedirectChain('https://supabase.com/slow', {
    fetchImpl: fetchTimeout,
    resolveDns: publicDns,
    timeoutMs: 20,
  });
  assert.equal(res.classification, 'TIMEOUT');
});

test('redirect validation: missing or malformed Location header returns REDIRECT_REQUIRES_REVIEW', async () => {
  const fetchMissing = mockFetch({
    'https://supabase.com/missing': { status: 302, headers: {} },
  });
  const resMissing = await validateExternalRedirectChain('https://supabase.com/missing', {
    fetchImpl: fetchMissing,
    resolveDns: publicDns,
  });
  assert.equal(resMissing.classification, 'REDIRECT_REQUIRES_REVIEW');
  assert.equal(resMissing.reason, 'missing_location_header');
});

test('redirect validation: DNS resolution failure and mixed IPv4/IPv6 private IP results are blocked', async () => {
  const fetchImpl = mockFetch({ 'https://supabase.com/pricing': { status: 200 } });
  const resDnsFail = await validateExternalRedirectChain('https://supabase.com/pricing', {
    fetchImpl,
    resolveDns: async () => {
      throw new Error('ENOTFOUND');
    },
  });
  assert.equal(resDnsFail.classification, 'TEMPORARY_NETWORK_FAILURE');

  const resMixedRebind = await validateExternalRedirectChain('https://supabase.com/pricing', {
    fetchImpl,
    resolveDns: async () => [
      { address: '93.184.216.34', family: 4 },
      { address: '::ffff:127.0.0.1', family: 6 },
    ],
  });
  assert.equal(resMixedRebind.classification, 'INVALID_TARGET');
});

test('redirect validation: distinguishes 404, 410, 403, 429, 5xx, and HEAD->GET fallback', async () => {
  const fetchStatuses = mockFetch({
    'https://supabase.com/404': { status: 404 },
    'https://supabase.com/410': { status: 410 },
    'https://supabase.com/403': { status: 403 },
    'https://supabase.com/429': { status: 429 },
    'https://supabase.com/503': { status: 503 },
    'https://supabase.com/head-405': (_url, init) =>
      new Response(null, { status: init.method === 'HEAD' ? 405 : 200 }),
  });

  assert.equal((await validateExternalRedirectChain('https://supabase.com/404', { fetchImpl: fetchStatuses, resolveDns: publicDns })).classification, 'HTTP_404');
  assert.equal((await validateExternalRedirectChain('https://supabase.com/410', { fetchImpl: fetchStatuses, resolveDns: publicDns })).classification, 'HTTP_410');
  assert.equal((await validateExternalRedirectChain('https://supabase.com/403', { fetchImpl: fetchStatuses, resolveDns: publicDns })).classification, 'ACCESS_DENIED');
  assert.equal((await validateExternalRedirectChain('https://supabase.com/429', { fetchImpl: fetchStatuses, resolveDns: publicDns })).classification, 'RATE_LIMITED');
  assert.equal((await validateExternalRedirectChain('https://supabase.com/503', { fetchImpl: fetchStatuses, resolveDns: publicDns })).classification, 'TEMPORARY_NETWORK_FAILURE');
  assert.equal((await validateExternalRedirectChain('https://supabase.com/head-405', { fetchImpl: fetchStatuses, resolveDns: publicDns })).classification, 'VALID_TRUSTED');
});
