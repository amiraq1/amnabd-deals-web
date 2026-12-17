// Fourth-pass transport proof (SEC-08..SEC-10): real TCP/TLS/HTTP on
// loopback with a local test CA. No live internet, no live DNS, and no
// production certificates or secrets. Loopback pinned records are used
// only inside these isolated tests; production audit records still pass
// through isPrivateOrReservedIp() in redirectPolicy.ts.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import https from 'node:https';
import net from 'node:net';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { pathToFileURL } from 'node:url';

const { normalizePeerIp, pinnedHttpsRequest, PinnedTransportError } = await import(
  pathToFileURL(join(process.cwd(), 'scripts/lib/pinned-https-client.mjs')).href
);

const HOST = 'supabase.com';
const loopback = [{ address: '127.0.0.1', family: 4 }];

let certDir;
let caPem;
let goodCert; // SAN supabase.com, signed by test CA
let wrongHostCert; // SAN other.example, signed by test CA
let untrustedCert; // SAN supabase.com, signed by a different CA
let expiredCert; // SAN supabase.com, notAfter == generation time

function openssl(args) {
  execFileSync('openssl', args, { cwd: certDir, stdio: 'pipe' });
}

function makeKey(name) {
  openssl(['ecparam', '-genkey', '-name', 'prime256v1', '-noout', '-out', `${name}.key`]);
  return readFileSync(join(certDir, `${name}.key`));
}

function makeCa(name) {
  const key = makeKey(name);
  openssl([
    'req', '-new', '-x509', '-key', `${name}.key`, '-out', `${name}.crt`,
    '-days', '2', '-subj', `/CN=${name} test CA`,
    '-addext', 'basicConstraints=critical,CA:TRUE',
    '-addext', 'keyUsage=critical,keyCertSign,cRLSign',
  ]);
  return { key, cert: readFileSync(join(certDir, `${name}.crt`)) };
}

function makeServerCert(name, san, caName, days = '2') {
  const key = makeKey(name);
  openssl(['req', '-new', '-key', `${name}.key`, '-out', `${name}.csr`, '-subj', `/CN=${san}`]);
  writeFileSync(join(certDir, `${name}.ext`), `subjectAltName=DNS:${san}\nbasicConstraints=CA:FALSE\nextendedKeyUsage=serverAuth\n`);
  openssl([
    'x509', '-req', '-in', `${name}.csr`, '-CA', `${caName}.crt`, '-CAkey', `${caName}.key`,
    '-CAcreateserial', '-out', `${name}.crt`, '-days', days, '-extfile', `${name}.ext`,
  ]);
  return { key, cert: readFileSync(join(certDir, `${name}.crt`)) };
}

before(() => {
  certDir = mkdtempSync(join(tmpdir(), 'amnabd-transport-test-'));
  const ca = makeCa('ca');
  caPem = ca.cert;
  makeCa('other-ca');
  goodCert = makeServerCert('good', HOST, 'ca');
  wrongHostCert = makeServerCert('wrong-host', 'other.example', 'ca');
  untrustedCert = makeServerCert('untrusted', HOST, 'other-ca');
  // -days 0 sets notAfter to generation time; the expired test waits
  // past that second before connecting.
  expiredCert = makeServerCert('expired', HOST, 'ca', '0');
});

after(() => {
  if (certDir) rmSync(certDir, { recursive: true, force: true });
});

// Start an HTTPS server, tracking SNI, requests and socket closure.
async function startHttps(handler, cert = goodCert) {
  const state = { sni: [], requests: [], sockets: new Set(), closedSockets: 0 };
  const server = https.createServer({ key: cert.key, cert: cert.cert }, (req, res) => {
    state.requests.push({ method: req.method, url: req.url, headers: req.headers });
    handler(req, res);
  });
  server.on('secureConnection', (socket) => {
    state.sni.push(socket.servername);
    state.sockets.add(socket);
    socket.on('close', () => { state.closedSockets += 1; });
  });
  server.on('tlsClientError', () => {});
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  state.port = server.address().port;
  state.close = async () => {
    for (const socket of state.sockets) socket.destroy();
    await new Promise((resolve) => server.close(resolve));
  };
  return state;
}

async function startRawTcp(onSocket) {
  const state = { bytes: 0, sockets: new Set(), closedSockets: 0 };
  const server = net.createServer((socket) => {
    state.sockets.add(socket);
    socket.on('data', (chunk) => { state.bytes += chunk.length; });
    socket.on('close', () => { state.closedSockets += 1; });
    socket.on('error', () => {});
    onSocket?.(socket, state);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  state.port = server.address().port;
  state.close = async () => {
    for (const socket of state.sockets) socket.destroy();
    await new Promise((resolve) => server.close(resolve));
  };
  return state;
}

const waitFor = async (predicate, timeoutMs = 2000) => {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > timeoutMs) throw new Error('waitFor timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};

function requestTo(port, overrides = {}) {
  return pinnedHttpsRequest({
    url: `https://${HOST}/pricing`,
    pinnedRecords: loopback,
    port,
    ca: caPem,
    timeoutMs: 3000,
    ...overrides,
  });
}

// --- SEC-09: peer verification before HTTP transmission -------------------
test('SEC-09 PEER_MISMATCH_BEFORE_HTTP_TRANSMISSION: zero bytes reach a mismatched peer', async () => {
  const server = await startRawTcp();
  try {
    await assert.rejects(
      () =>
        pinnedHttpsRequest({
          url: `https://${HOST}/pricing`,
          // Approved pinned IP is a public address, but the dial is
          // forced to the local server: the actual peer (127.0.0.1)
          // does not match the pinned record.
          pinnedRecords: [{ address: '93.184.216.34', family: 4 }],
          port: server.port,
          ca: caPem,
          timeoutMs: 3000,
          _createTcpConnectionForTest: ({ port }) => net.connect({ host: '127.0.0.1', port, family: 4 }),
        }),
      (err) => err instanceof PinnedTransportError && err.code === 'PEER_IP_MISMATCH'
    );
    await waitFor(() => server.closedSockets >= 1);
    // Not even a TLS ClientHello was sent, let alone HTTP headers/body.
    assert.equal(server.bytes, 0, 'mismatched peer must receive zero bytes');
  } finally {
    await server.close();
  }
});

test('SEC-09/TLS: full handshake with valid SAN, correct SNI and Host, verified peer', async () => {
  const server = await startHttps((req, res) => {
    res.writeHead(200, { 'content-length': '2' });
    res.end(req.method === 'HEAD' ? undefined : 'ok');
  });
  try {
    const head = await requestTo(server.port);
    assert.equal(head.status, 200);
    assert.equal(head.peerAddress, '127.0.0.1');
    assert.equal(head.servername, HOST);
    assert.deepEqual(server.sni, [HOST]);
    assert.equal(server.requests[0].headers.host, HOST);
    assert.equal(server.requests[0].headers.cookie, undefined);
    assert.equal(server.requests[0].headers.authorization, undefined);

    const get = await requestTo(server.port, { method: 'GET' });
    assert.equal(get.status, 200);
    assert.equal(get.bytesReceived, 2);
  } finally {
    await server.close();
  }
});

test('TLS: wrong-host SAN, untrusted CA and expired certificates are rejected with zero HTTP requests', async () => {
  for (const cert of [wrongHostCert, untrustedCert]) {
    const server = await startHttps((req, res) => res.end('must not be reached'), cert);
    try {
      await assert.rejects(
        () => requestTo(server.port),
        (err) => err instanceof PinnedTransportError && err.code === 'TLS_ERROR'
      );
      assert.equal(server.requests.length, 0, 'no HTTP request may be sent when TLS verification fails');
    } finally {
      await server.close();
    }
  }

  await new Promise((r) => setTimeout(r, 1100)); // past expiredCert notAfter
  const server = await startHttps((req, res) => res.end('must not be reached'), expiredCert);
  try {
    await assert.rejects(
      () => requestTo(server.port),
      (err) => err instanceof PinnedTransportError && err.code === 'TLS_ERROR'
    );
    assert.equal(server.requests.length, 0);
  } finally {
    await server.close();
  }
});

test('peer normalization: IPv6 spellings and IPv4-mapped forms compare equal', () => {
  assert.equal(normalizePeerIp('2606:4700:4700:0:0:0:0:1111'), '2606:4700:4700::1111');
  assert.equal(normalizePeerIp('2606:4700:4700::1111'), '2606:4700:4700::1111');
  assert.equal(normalizePeerIp('::ffff:93.184.216.34'), '93.184.216.34');
  assert.equal(normalizePeerIp('::ffff:5db8:d822'), '93.184.216.34');
  assert.equal(normalizePeerIp('[2001:4860:4860::8888]'), '2001:4860:4860::8888');
  assert.equal(normalizePeerIp('fe80::1%eth0'), '');
  assert.equal(normalizePeerIp('not-an-ip'), '');
});

test('candidate fallback: refused pinned IP falls through to the next pinned IP within the deadline', async () => {
  const server = await startHttps((req, res) => {
    res.writeHead(200, { 'content-length': '0' });
    res.end();
  });
  try {
    const res = await requestTo(server.port, {
      pinnedRecords: [
        { address: '127.0.0.2', family: 4 }, // nothing listens here on this port
        { address: '127.0.0.1', family: 4 },
      ],
    });
    assert.equal(res.status, 200);
    assert.equal(res.peerAddress, '127.0.0.1');
  } finally {
    await server.close();
  }
});

// --- SEC-08: one global deadline, real socket cleanup ---------------------
test('SEC-08: TCP connection stall hits the global deadline and destroys the socket', async () => {
  let dialedSocket = null;
  const started = Date.now();
  await assert.rejects(
    () =>
      requestTo(443, {
        timeoutMs: 200,
        _createTcpConnectionForTest: () => {
          dialedSocket = new net.Socket(); // never connects
          return dialedSocket;
        },
      }),
    (err) => err.code === 'TIMEOUT'
  );
  const elapsed = Date.now() - started;
  assert.ok(elapsed >= 180 && elapsed < 2000, `elapsed ${elapsed}ms`);
  assert.equal(dialedSocket.destroyed, true, 'pending TCP socket must be destroyed on deadline');
});

test('SEC-08: TLS handshake stall (server accepts, never speaks TLS) times out and closes', async () => {
  const server = await startRawTcp();
  try {
    const started = Date.now();
    await assert.rejects(() => requestTo(server.port, { timeoutMs: 250 }), (err) => err.code === 'TIMEOUT');
    assert.ok(Date.now() - started < 2000);
    await waitFor(() => server.closedSockets >= 1);
  } finally {
    await server.close();
  }
});

test('SEC-08: response-headers stall and body stall time out, never succeed', async () => {
  const headersStall = await startHttps(() => { /* never respond */ });
  try {
    await assert.rejects(
      () => requestTo(headersStall.port, { timeoutMs: 250 }),
      (err) => err.code === 'TIMEOUT'
    );
    await waitFor(() => headersStall.closedSockets >= 1);
  } finally {
    await headersStall.close();
  }

  const bodyStall = await startHttps((req, res) => {
    res.writeHead(200, { 'content-length': '100' });
    res.write('partial'); // then stall forever
  });
  try {
    await assert.rejects(
      () => requestTo(bodyStall.port, { method: 'GET', timeoutMs: 250 }),
      (err) => err.code === 'TIMEOUT'
    );
    await waitFor(() => bodyStall.closedSockets >= 1);
  } finally {
    await bodyStall.close();
  }
});

test('SEC-08: slow endless response is cut by the deadline; promise settles exactly once', async () => {
  const server = await startHttps((req, res) => {
    res.writeHead(200, { 'content-type': 'text/plain' });
    const timer = setInterval(() => res.write('x'), 30);
    res.on('close', () => clearInterval(timer));
  });
  try {
    let settlements = 0;
    const started = Date.now();
    await requestTo(server.port, { method: 'GET', timeoutMs: 300, maxResponseBytes: 1_000_000 }).then(
      () => { settlements += 1; },
      (err) => {
        settlements += 1;
        assert.equal(err.code, 'TIMEOUT');
      }
    );
    assert.ok(Date.now() - started < 2000);
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(settlements, 1, 'no duplicate or late completion after deadline');
    await waitFor(() => server.closedSockets >= 1);
  } finally {
    await server.close();
  }
});

test('SEC-08/10: caller abort destroys the connection and reports REQUEST_ABORTED', async () => {
  const server = await startHttps(() => { /* stall headers */ });
  try {
    const controller = new AbortController();
    const pending = requestTo(server.port, { timeoutMs: 5000, signal: controller.signal });
    await waitFor(() => server.requests.length >= 1);
    controller.abort();
    await assert.rejects(() => pending, (err) => err.code === 'REQUEST_ABORTED');
    await waitFor(() => server.closedSockets >= 1);
  } finally {
    await server.close();
  }
});

// --- SEC-10: response completion and size enforcement ---------------------
test('SEC-10: complete empty, HEAD and GET responses succeed', async () => {
  const server = await startHttps((req, res) => {
    if (req.url === '/empty') {
      res.writeHead(204);
      res.end();
    } else if (req.method === 'HEAD') {
      res.writeHead(200, { 'content-length': '123456' }); // hypothetical GET size
      res.end();
    } else {
      res.writeHead(200, { 'content-length': '5' });
      res.end('hello');
    }
  });
  try {
    assert.equal((await requestTo(server.port, { url: `https://${HOST}/empty` })).status, 204);
    assert.equal((await requestTo(server.port)).status, 200);
    const get = await requestTo(server.port, { method: 'GET' });
    assert.equal(get.bytesReceived, 5);
  } finally {
    await server.close();
  }
});

test('SEC-10: premature close (no body and partial body) is INCOMPLETE_RESPONSE, never success', async () => {
  for (const partial of ['', 'only-ten!!']) {
    const server = await startHttps((req, res) => {
      res.writeHead(200, { 'content-length': '100' });
      res.flushHeaders();
      if (partial) res.write(partial);
      setTimeout(() => res.socket.destroy(), 20);
    });
    try {
      await assert.rejects(
        () => requestTo(server.port, { method: 'GET' }),
        (err) => err.code === 'INCOMPLETE_RESPONSE',
        `partial=${JSON.stringify(partial)} must not be treated as success`
      );
    } finally {
      await server.close();
    }
  }
});

test('SEC-10: declared Content-Length, actual body and Range-ignoring bodies over the limit are RESPONSE_TOO_LARGE', async () => {
  const declared = await startHttps((req, res) => {
    res.writeHead(200, { 'content-length': '100000' });
    res.end('x'.repeat(100000));
  });
  try {
    await assert.rejects(
      () => requestTo(declared.port, { method: 'GET', maxResponseBytes: 4096 }),
      (err) => err.code === 'RESPONSE_TOO_LARGE'
    );
  } finally {
    await declared.close();
  }

  const chunked = await startHttps((req, res) => {
    // Ignores the Range header and streams without Content-Length.
    assert.match(req.headers.range ?? '', /^bytes=0-/);
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end('y'.repeat(20000));
  });
  try {
    await assert.rejects(
      () => requestTo(chunked.port, { method: 'GET', maxResponseBytes: 4096 }),
      (err) => err.code === 'RESPONSE_TOO_LARGE'
    );
    await waitFor(() => chunked.closedSockets >= 1);
  } finally {
    await chunked.close();
  }
});
