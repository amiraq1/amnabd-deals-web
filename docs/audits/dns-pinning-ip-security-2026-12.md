# AMNABD.COM — Third-Pass Security Hardening: DNS Pinning & IANA IP Security (2026-12-16)

## 1. Executive Summary
- **Scope:** Third-pass security hardening on PR #114 (`agent/official-source-link-audit-remediation`), closing `SEC-06` (DNS TOCTOU / DNS rebinding) and `SEC-07` (incomplete IANA IPv4 & IPv6 special-purpose address validation).
- **Outcome:** Server-side audit transport now pins validated DNS results directly onto `node:https` sockets via `createPinnedLookup` + `agent: false` + `remoteAddress` verification, while preserving TLS `rejectUnauthorized: true`, SNI, and `Host` header verification. IANA IPv4 & IPv6 special-purpose registries (reviewed `2026-12-16`) are enforced fail-closed.
- **Browser Limitation:** Client-side browser navigation after a user clicks an external link cannot be intercepted by a static SPA; this is documented explicitly in Residual Risks.

## 2. Original DNS TOCTOU Root Cause
- Previously, `validateExternalRedirectChain()` resolved DNS via `resolveDns(hostname)` and then called `fetchImpl(url)`.
- Because `globalThis.fetch` (Undici) performs its own independent DNS resolution, an attacker-controlled DNS server with a short TTL could return a public IP during `resolveDns()` and a private/loopback IP (`127.0.0.1`, `169.254.169.254`) during `fetch()` (DNS TOCTOU / rebinding).

## 3. New Pinned Transport Architecture
1. **Policy (`src/lib/redirectPolicy.ts`):** Pure Web-standard TypeScript (never imported by browser React components): URL validation, hostname normalization, IANA IPv4/IPv6 classification, hop-by-hop redirect policy, and peer IP verification.
2. **Pinned Transport (`scripts/lib/pinned-https-client.mjs`):** Node.js `https.request` with `agent: false`, custom `lookup`, `servername: hostname`, `rejectUnauthorized: true`, `Host: hostname`, zero cookies/auth headers, response byte limits, and socket `remoteAddress` verification.
3. **Audit Runner (`scripts/audit-source-links.mjs`):** Resolves all `A` and `AAAA` records via `lookup(hostname, { all: true, verbatim: true })`, enforces `requireDnsPinning: true`, and passes `pinnedHttpsRequest` into `validateExternalRedirectChain()`.

## 4. Socket-Level IP Pinning & 5. TLS / SNI Verification
- `agent: false` prevents socket reuse or proxy bypass.
- `createPinnedLookup(expectedHost, pinnedRecords)` rejects any unexpected hostname (`HOST_MISMATCH`), handles both `options.all === true` (Happy Eyeballs) and `options.all === false`, and never calls system `dns.lookup`.
- On `'response'`, `normalizePeerIp(res.socket.remoteAddress)` is compared against the validated `pinnedRecords` set; any mismatch destroys the socket and returns `INVALID_TARGET` (`socket_peer_mismatch`).
- TLS uses `servername: hostname`, `rejectUnauthorized: true`, and `Host: hostname` so certificates are verified against the original hostname rather than the IP.

## 6. IPv4 Address Policy & 7. IPv6 Address Policy & 8. IANA Registry References
Reviewed against **IANA IPv4 Special-Purpose Address Registry** and **IANA IPv6 Special-Purpose Address Registry** (`2026-12-16`):
- **IPv4 Rejected:** `0.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10`, `127.0.0.0/8`, `169.254.0.0/16`, `172.16.0.0/12`, `192.0.0.0/24`, `192.0.2.0/24`, `192.31.196.0/24`, `192.52.193.0/24`, `192.88.99.0/24`, `192.168.0.0/16`, `192.175.48.0/24`, `198.18.0.0/15`, `198.51.100.0/24`, `203.0.113.0/24`, `224.0.0.0/4`, `240.0.0.0/4`, `255.255.255.255/32`, plus leading-zero/octal/shorthand/integer/hex representations.
- **IPv6 Policy:** Decodes `::ffff:0:0/96` to enforce IPv4 policy; requires all other addresses to fall within Global Unicast `2000::/3` (rejecting `::/128`, `::1/128`, `::/96`, `64:ff9b::/96`, `64:ff9b:1::/48`, `100::/64`, `fc00::/7`, `fe80::/10`, `fec0::/10`, `ff00::/8`); within `2000::/3` rejects `2001::/32` (Teredo), `2001:2::/48` (Benchmarking), `2001:10::/28` & `2001:20::/28` (ORCHID/v2), `2001:db8::/32` (Documentation), `2002::/16` (6to4), `3fff::/20`, `5f00::/16`, and any zone-scoped (`%`) or malformed address.

## 9. Redirect Chain Enforcement, 10. DNS Rebinding & 11. Socket Peer Evidence
- Every redirect hop re-runs: URL safety → DNS `A`/`AAAA` resolution → IPv4/IPv6 policy → pinned socket connection → `remoteAddress` check → TLS verification → `Location` validation.
- Proven in `tests/redirect-security.test.mjs` using both real local `net.createServer` socket/SNI inspection (dialing `127.0.0.1` for `https://supabase.com/pricing` without touching system DNS and verifying `supabase.com` in raw TLS ClientHello SNI bytes) and controlled mock transports for Tests A–F.

## 12. Threat Model

| Threat | Mitigation | Status |
|---|---|---|
| Attacker-controlled DNS / DNS rebinding | `lookup` pinned to pre-validated `pinnedRecords`, `agent: false`, `remoteAddress` verified | **Confirmed Fixed** / **Tested** |
| Multiple / mixed A & AAAA answers | `lookup(..., { all: true, verbatim: true })`; any unsafe IP fails the entire hop | **Confirmed Fixed** / **Tested** |
| CNAME / DNS changes between hops | Re-resolved and re-pinned independently on every redirect hop | **Confirmed Fixed** / **Tested** |
| Private / special-purpose IPv4 & IPv6 access | Complete IANA special-purpose IPv4 & IPv6 + `2000::/3` allowlist | **Confirmed Fixed** / **Tested** |
| IPv4-mapped IPv6, NAT64, 6to4, Teredo | `::ffff:0:0/96` decoded & checked; NAT64/6to4/Teredo rejected conservatively | **Confirmed Fixed** / **Tested** |
| Redirect-based SSRF / HTTP downgrade | `redirect: 'manual'`, hop-by-hop validation, `HTTP_DOWNGRADE` / `REDIRECT_UNTRUSTED` | **Confirmed Fixed** / **Tested** |
| Proxy bypass | `agent: false` ignores `HTTP_PROXY`/`HTTPS_PROXY` | **Confirmed Fixed** |
| TLS hostname confusion | `servername: hostname`, `rejectUnauthorized: true`, `Host: hostname` | **Confirmed Fixed** / **Tested** |
| Socket address mismatch | `normalizePeerIp(socket.remoteAddress)` verified against pinned set | **Confirmed Fixed** / **Tested** |
| Post-click browser redirects | Static SPA cannot intercept cross-origin browser 3xx redirects | **Residual Risk** (Requires Owner Review if a server Redirect Gateway is ever desired) |

## 13. Residual Risks, 14. Production Impact & 15. Rollback
- **Residual Risks:** End-user browser redirects after clicking an external link cannot be intercepted by client-side JS; a server-side Redirect Gateway is noted as a separate architectural recommendation only (not implemented in this pass).
- **Production Impact:** **None.** Zero writes, migrations, or RLS changes on Supabase Production (`gqjlseixaxjetxdyrrrv`).
- **Rollback:** Revert the third-pass commit on `agent/official-source-link-audit-remediation` (no database rollback needed).
