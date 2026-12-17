# AMNABD.COM — Fourth-Pass Security Hardening: HTTPS Transport Correctness (2026-12-17)

## 1. Executive Summary
- **Scope:** SEC-08 (global connection timeout), SEC-09 (peer verification before HTTP transmission), SEC-10 (incomplete response handling), SEC-11 (IPv6 `2001::/23` policy) on PR #114, branch `agent/official-source-link-audit-remediation`.
- **Outcome:** The audit transport no longer lets `node:https` dial on its own. It connects TCP directly to a validated pinned IP, verifies the actual socket peer, completes a fully verified TLS handshake over that socket, and only then hands the socket to `node:https` to write the HTTP request. One global deadline covers DNS (per hop), TCP, TLS, headers and body. Response success requires a normal `end` with `res.complete === true` inside the byte limit. `2001::/23` is rejected in full.
- **Production impact:** None. Supabase Production (`gqjlseixaxjetxdyrrrv`) was not read or written in this pass; no catalog, RLS, ACL, migration or deployment change.

## 2. Preflight Results
- Local worktree was clean; `git fetch origin` confirmed branch head `5a047579e5d2a5970d3a8377b13a67fc13aeda76`, matching the reported commit. PR #114 open, not draft, not merged, no reviews; its previous CI run `49890402329` passed verify/build/validate-migrations (deploy skipped, as expected for a PR).
- `origin/main` had advanced by PR #115 (Simafri hosted link) since the branch base; this pass does not rebase or rewrite history, per instructions.
- Node: local `v24.22.1`, CI pins Node 22 (`actions/setup-node`, `node-version: 22`). `package.json` declares no `engines` field (see Residual Risks).
- Third-pass report reviewed: `docs/audits/dns-pinning-ip-security-2026-12.md`. Its peer check ran in the response callback and its `close` handler resolved success — the SEC-09/SEC-10 root causes below.

## 3. SEC-08 Root Cause and Fix — `CONFIRMED FIXED` / `TESTED`
- **Root cause:** `req.setTimeout(timeoutMs)` is a socket-inactivity timeout armed on the `ClientRequest`; it is not a wall-clock deadline that starts before connection setup, and DNS resolution in `validateExternalRedirectChain` had no bound at all. A HEAD→GET fallback also received a fresh full budget.
- **Fix:** `pinnedHttpsRequest` starts one deadline timer before the first TCP attempt; `validateExternalRedirectChain` starts one deadline per redirect hop and passes only the *remaining* budget to DNS, HEAD and the GET fallback.

## 4. Global Deadline Architecture
```text
Hop starts ── deadline = now + timeoutMs (default 8000ms)
  ├─ DNS A/AAAA (cancellable Resolver, remaining budget)
  ├─ validate ALL records against IP policy
  ├─ TCP connect to pinned IP ── verify peer
  ├─ TLS handshake (SNI/SAN/CA) ── verify peer again
  ├─ HTTP request (first HTTP bytes happen here)
  └─ bounded response read ── complete end = success
Any stage exceeding the deadline: socket + request + response destroyed.
```
- The deadline is never renewed per stage, per candidate IP, or for the GET fallback. Candidate fallback (next pinned IP after e.g. `ECONNREFUSED`) spends from the same budget.
- **DNS cancellation:** `scripts/audit-source-links.mjs` now uses `dns.promises.Resolver` (`resolve4`/`resolve6`, `tries: 1`, resolver `timeout`) and calls `resolver.cancel()` at the budget limit, instead of `dns.lookup`/getaddrinfo which cannot be cancelled. Deliberate side effect: `/etc/hosts` and search domains are bypassed — correct for auditing public provider domains. In `redirectPolicy.ts` the injected resolver is additionally raced against the hop deadline; a late result is discarded and never dialed.
- Caller abort is supported via `AbortSignal` (`REQUEST_ABORTED`) with the same socket destruction.

## 5. TCP and TLS Cancellation Evidence — `TESTED`
Real loopback servers in `tests/pinned-transport-security.test.mjs` prove, with short deadlines:
- TCP connection stall (socket never connects): `TIMEOUT` at the deadline, pending socket `destroyed === true`.
- TLS handshake stall (server accepts TCP, never speaks TLS): `TIMEOUT`, server observes socket close.
- Headers stall and body stall: `TIMEOUT`, never success, server socket closed.
- Slow endless drip: cut by the deadline, promise settles exactly once, no late completion.
- Caller abort during headers stall: `REQUEST_ABORTED`, server socket closed.

## 6. SEC-09 Peer Verification Timing — `CONFIRMED FIXED` / `TESTED`
- **Before:** `res.socket.remoteAddress` was checked inside the HTTP response callback — after request headers had already been transmitted.
- **Now:** `net.connect({ host: pinnedIp, family })` dials the pinned IP directly (no DNS lookup at connect time at all). On TCP `connect`, `remoteAddress`/`remoteFamily` are normalized (IPv4, IPv6 canonical compression, IPv4-mapped decoding) and compared to the pinned record. Then `tls.connect({ socket, servername: hostname, rejectUnauthorized: true, ALPNProtocols: ['http/1.1'] })` runs over that exact socket; on `secureConnect`, `authorized` and the peer are verified again. Only then is the socket handed to `node:https` through a one-shot `https.Agent` whose `createConnection` can only return this pre-verified socket — `https` cannot dial anywhere else, and no socket reuse is possible (`keepAlive: false`, `maxSockets: 1`, `Connection: close`).
- Peer mismatch and TLS failure are hard failures: no fallthrough to another candidate IP.

## 7. HTTP Transmission Proof — `TESTED`
`PEER_MISMATCH_BEFORE_HTTP_TRANSMISSION` test: pinned record is a public IP, the dial is forced (test-only seam `_createTcpConnectionForTest`, never passed by the audit CLI, and still subject to peer verification) to a local raw TCP server. Result: `PEER_IP_MISMATCH`, connection closed, and the server received **zero bytes** — not even a TLS ClientHello, let alone HTTP headers or body. The same zero-HTTP-request assertion holds for wrong-SAN, untrusted-CA and expired certificates (server request count stays 0).

## 8. TLS Full Handshake Verification — `TESTED`
Local test CA generated at test runtime with OpenSSL (no committed keys, no production certificates):
- Valid SAN certificate for the original hostname: handshake succeeds, server observes SNI = original hostname, `Host` header = original hostname, no Cookie/Authorization headers, peer = pinned loopback (test-only record).
- Wrong-host SAN, certificate from an untrusted CA, and expired certificate: all rejected before any HTTP request (classified `TLS_CERTIFICATE_ERROR` since the fifth pass).
- `rejectUnauthorized: true` is unconditional; there is no code path that disables verification.

## 9. SEC-10 Response State Machine — `CONFIRMED FIXED` / `TESTED`
```text
HEADERS_RECEIVED → BODY_READING
  ├─ end + res.complete + within limit ──→ SUCCESS
  ├─ close before end ───────────────────→ INCOMPLETE_RESPONSE
  ├─ declared/actual bytes > limit ──────→ RESPONSE_TOO_LARGE
  ├─ deadline ───────────────────────────→ TIMEOUT
  ├─ caller abort ───────────────────────→ REQUEST_ABORTED
  └─ stream/socket error after headers ──→ INCOMPLETE_RESPONSE
```
- `close` is never a success path. Declared `Content-Length` over the limit fails fast for body-bearing methods (HEAD keeps its hypothetical-length semantics); actual received bytes are always counted, so chunked or Range-ignoring bodies are stopped at the hard limit and the socket is destroyed. The body is counted, not retained.
- New classifications `INCOMPLETE_RESPONSE`, `RESPONSE_TOO_LARGE`, `REQUEST_ABORTED` propagate through `validateExternalRedirectChain`; they are never `VALID_TRUSTED` and never `HTTP_404`.

## 10. Premature Close Handling — `TESTED`
Servers that flush headers (with or without a partial body) and then destroy the socket produce `INCOMPLETE_RESPONSE`. Complete empty (204), HEAD and GET responses succeed; socket close after a successful `end` does not change the result.

## 11. Response Size Limit Evidence — `TESTED`
Declared `Content-Length` over limit, chunked body over limit, and a Range-ignoring full body over limit all return `RESPONSE_TOO_LARGE` and close the connection.

## 12. SEC-11 IPv6 `2001::/23` Analysis — `CONFIRMED FIXED` / `TESTED`
- **Policy decision:** reject `2001::/23` in full for external connections, with no more-specific exceptions. Correct CIDR match: first group `0x2001` and `(secondGroup & 0xfe00) === 0` (first 23 bits), not a second-group-equals-zero check.
- **Rationale:** the block is IETF Protocol Assignments; the registry marks it not globally reachable except where a more-specific allocation allows (Teredo, benchmarking, ORCHIDv2, AMT, AS112, PCP/TURN/DNS-SD anycast, DETs). None of those is a legitimate offer-source destination, and several are tunneling/transition mechanisms. No operational need for an exception was found; the catalog and audit sources contain no `2001:` destinations.
- **Matrix:** `2001::1`, `2001:0:1::1`, `2001:1::1`, `2001:5::1`, `2001:ff::1`, `2001:100::1`, `2001:1ff:ffff::1` rejected; `2001:200::1` (first value outside the /23) and `2001:4860:4860::8888` not rejected by this rule. All previous IPv4/IPv6 rules remain covered by the regression matrix.

## 13. IANA References and Review Date
- IANA IPv6 Special-Purpose Address Registry, reviewed **2026-12-17** (registry last updated 2025-10-09): `2001::/23` IETF Protocol Assignments (RFC 2928), Source/Destination/Forwardable/Globally Reachable all False with footnote "Unless allowed by a more specific allocation"; more-specific entries `2001::/32` Teredo, `2001:1::1/128`, `2001:1::2/128`, `2001:1::3/128`, `2001:2::/48`, `2001:3::/32`, `2001:4:112::/48`, `2001:10::/28`, `2001:20::/28`, `2001:30::/28`.
- IANA IPv6 Unicast Address Assignments (global unicast `2000::/3` context), same review date.

## 14. Regression Coverage — `TESTED`
- Previous passes preserved: multi-source resolver, trusted-domain allowlist (unchanged), redirect validation (HTTPS-only, no downgrade, loop/max-hop, credentials rejected, per-hop revalidation), DNS pinning (now direct-dial, stronger), IPv4/IPv6 filtering, TLS/SNI, production isolation.
- New: `tests/pinned-transport-security.test.mjs` (13 real-socket tests) plus SEC-08/SEC-10/SEC-11 cases in `tests/redirect-security.test.mjs`. Targeted run: 24/24. Full suite: **725/725** (`npm test`), no live internet or live DNS required (loopback + runtime-generated test CA only).

## 15. Node Compatibility
- APIs used are stable in CI's Node 22 and local Node 24: `net.connect` with `family`, `tls.connect` with existing `socket`/`servername`/`ALPNProtocols`, `https.Agent` `createConnection` override, `dns.promises.Resolver` with `timeout`/`tries`/`cancel()`, `AbortSignal`. No new dependency; nothing added to the browser bundle (transport stays in `scripts/`, policy stays pure TypeScript).

## 16. CI Results
- Local verification on this pass: `npm ci` ok; `npm test` 725/725; `npm run typecheck` ok; `npm run lint` ok; `npm run test:migrations` ok (10 files); `npm run test:build-env` ok (7/7); fixture-config `npm run build` ok; `npm run test:bundle` ok (JS 108.43 KB gzip / 130 KB budget — unchanged, transport is not bundled).
- `npm audit --audit-level=high` could not run in the local sandbox (registry audit endpoint returns `403 policy_denied` from the egress policy — an environment limit, not a vulnerability result): `NOT VERIFIED` locally, covered by the CI verify job.
- GitHub Actions for the fourth-pass commit are reported in the PR #114 description/comment after push; this file intentionally does not claim a CI result for its own commit.

## 17. Residual Risks
- `RESIDUAL RISK`: post-click browser redirects remain outside a static SPA's control (unchanged from pass three; a server redirect gateway would be a separate owner decision).
- `RESIDUAL RISK`: rejecting all of `2001::/23` also rejects its globally reachable anycast allocations; if a future provider legitimately publishes only such an address, the audit will report `INVALID_TARGET` and the exception decision returns to the owner with evidence.
- `PARTIALLY VERIFIED`: the non-pinned `fetch` fallback path in `redirectPolicy.ts` (not used by the audit CLI, which requires pinning) shares the hop deadline but has no peer verification by construction.
- `REQUIRES OWNER REVIEW`: `package.json` has no `engines` field; CI pins Node 22 but nothing stops a future local/CI drift. Adding `engines` was left out of this pass to keep the change minimal.
- Test dependency: transport tests shell out to `openssl` (present on GitHub's ubuntu runners and locally) to mint the test CA; no keys are committed.

## 18. Production Impact
None. No Supabase reads or writes, no catalog change (333 offers untouched), no deployment, no merge. Concurrency (8) and per-host rate limiting (250ms) in the audit CLI are unchanged; no cookies, authorization headers or credentials are sent to external sources.

## 19. Rollback Instructions
Revert the fourth-pass commit on `agent/official-source-link-audit-remediation` (single commit, no schema or data coupling). The third-pass transport returns as-is; no database rollback exists or is needed.

---

# Fifth-Pass Remediation — F-01 / F-02 (2026-12-17)

## F-01 — TLS Error Classification — `CONFIRMED FIXED` / `TESTED`
- **Root cause:** the transport collapsed every TLS failure into `TLS_ERROR`, and `validateExternalRedirectChain` had no mapping for it, so certificate failures surfaced as `TEMPORARY_NETWORK_FAILURE`.
- **Normalization:** `classifyTlsError()` in `scripts/lib/pinned-https-client.mjs` maps by Node/OpenSSL error code, never message text: certificate codes (`ERR_TLS_CERT_ALTNAME_INVALID`, `CERT_HAS_EXPIRED`, `CERT_NOT_YET_VALID`, `DEPTH_ZERO_SELF_SIGNED_CERT`, `SELF_SIGNED_CERT_IN_CHAIN`, `UNABLE_TO_VERIFY_LEAF_SIGNATURE`, `UNABLE_TO_GET_ISSUER_CERT(_LOCALLY)`, `CERT_UNTRUSTED`, `INVALID_CA`, …) → `TLS_CERTIFICATE_ERROR`; TCP reset/abort codes (`ECONNRESET`, `EPIPE`, …) surfacing during the handshake → `NETWORK_ERROR`; everything else → `TLS_HANDSHAKE_FAILURE`. The raw code is preserved as `tlsErrorCode`. An `authorizationError` is itself a certificate verdict.
- **Policy mapping:** `TLS_CERTIFICATE_ERROR` and `TLS_HANDSHAKE_FAILURE` are first-class `HttpAuditClassification` values; legacy `TLS_ERROR` maps to `TLS_HANDSHAKE_FAILURE`. Certificate/handshake failure remains a hard failure with no candidate-IP retry and no insecure fallback; `rejectUnauthorized: true` unchanged.
- **Chain-level proof:** real local TLS servers through `validateExternalRedirectChain` — valid SAN → `VALID_TRUSTED`; wrong SAN, untrusted CA, invalid chain (leaf signed by an unpresented intermediate) and expired certificate → `TLS_CERTIFICATE_ERROR` with zero HTTP requests and the socket observed closed; TCP refused and reset-before-TLS → `TEMPORARY_NETWORK_FAILURE`; peer mismatch → `INVALID_TARGET` with zero bytes.

## F-02 — DNS Cancellation Race — `CONFIRMED FIXED` / `TESTED`
- **Root cause:** two timers raced — the hop deadline in `redirectPolicy.ts` and the resolver cancel timer in `audit-source-links.mjs`. A raw cancellation rejection (`ECANCELLED`) could win and be classified as a generic network failure instead of `TIMEOUT`.
- **Single deadline authority:** `validateExternalRedirectChain` alone classifies expiry. Deadline cancellation (typed `DNS_TIMEOUT`, `ETIMEOUT`, raw `ECANCELLED` at/after budget expiry, or any error surfacing after the budget) → `TIMEOUT`; caller abort → `REQUEST_ABORTED`; the audit resolver types its cancellation at the source (`DNS_TIMEOUT` vs `REQUEST_ABORTED`) so it cannot win the race with an ambiguous error. Late resolver outcomes are discarded by the race and never reach the pinned transport; settlement is exactly once; there is no `dns.lookup` fallback anywhere in the audit path.
- **Caller abort:** `validateExternalRedirectChain` accepts an `AbortSignal`, forwards it to the resolver and the pinned transport, and classifies abort during DNS as `REQUEST_ABORTED`.
- **DNS error mapping:** `ENOTFOUND` → `DNS_NOT_FOUND`; `ENODATA`/empty answer → `DNS_NO_RECORD`; `ESERVFAIL`/`EREFUSED`/`ECONNREFUSED` → `DNS_SERVER_FAILURE`; malformed/private answers remain `INVALID_TARGET`; DNS failure alone never proves a target unsafe.
- **Race tests:** deadline-wins, cancellation-wins (`ECANCELLED`/`DNS_TIMEOUT`/`ETIMEOUT` at the deadline), completes-just-before-deadline with remaining budget, late valid answer discarded with zero dials, late rejection discarded, caller abort, server-error matrix, no-fallback spies. A blackhole UDP DNS server proves the audit resolver queries A+AAAA in parallel under one budget, cancels both together, and types deadline vs abort cancellation.

## Regression
- Previous suite: 725 tests. Fifth pass adds 10 (5 policy-level in `tests/redirect-security.test.mjs`, 5 transport/chain/resolver in `tests/pinned-transport-security.test.mjs`): **735 total**, targeted security files 34/34.
- All fourth-pass safeguards unchanged: peer verification before HTTP, global deadline, bounded complete responses, `2001::/23` rejection, redirect policy, allowlist.

## Branch Synchronization
- Old PR base: `f3ae1889cbdb1ea0c7838a81ea98222f8cf55227`. New `origin/main`: `a566d07f229c8708c3e4a92e78b213017bc144e7`, which is the PR #115 merge commit.
- Strategy: merge `origin/main` into the PR branch (no rebase, no force push, published history preserved), executed server-side via GitHub's update-branch so the merge commit has both parents.
- PR #115 touched only `index.html` and `src/index.css`; no overlap with this branch's files, so no conflicts were expected or encountered. Its changes are retained verbatim.

## Residual Risks
- `PARTIALLY VERIFIED`: certificate-code coverage depends on Node/OpenSSL surfacing a recognized code; an unrecognized certificate failure without `authorizationError` would classify as `TLS_HANDSHAKE_FAILURE` (still a hard TLS failure, never network failure or success).
- Previous residual risks (browser post-click redirects, `2001::/23` anycast rejection, non-pinned fetch fallback, missing `engines` field) are unchanged.
