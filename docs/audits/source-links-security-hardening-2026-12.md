# AMNABD.COM — Second-Pass Security Hardening Report (2026-12-16)

## 1. Executive Summary
- **Scope:** Second-pass security hardening on PR #114 (`agent/official-source-link-audit-remediation`), building on commit `3d1978864c1d767b5f115008e55e600387c8ed10`.
- **Key Improvements:**
  1. Hardened `src/lib/trustedDomains.ts` by moving multi-tenant auth domains (`auth0.com`, `kinde.com`) and umbrella/specific-portal hosts (`startups.aws.com`, `api-dashboard.search.brave.com`) to `TRUSTED_EXACT_HOSTS`, preventing arbitrary customer-tenant subdomain trust (`*.auth0.com`, `*.kinde.com`, `*.aws.com`, `*.brave.com`).
  2. Implemented an independent hop-by-hop HTTP redirect and DNS-rebinding security validator (`src/lib/redirectPolicy.ts` + `scripts/audit-source-links.mjs`) completely decoupled from React rendering and `npm run build`.
  3. Refined UI source-state labels in `src/lib/safeUrl.ts` so domain trust is never conflated with HTTP liveness or offer availability.
  4. Added deterministic unit and integration tests in `tests/redirect-security.test.mjs` and `tests/source-link-resolution.test.mjs`.
- **Production Impact:** **Zero.** No `INSERT`, `UPDATE`, `DELETE`, `DDL`, or RLS changes on Supabase Production (`gqjlseixaxjetxdyrrrv`).

## 2. Security Findings

| ID | Finding | Severity | Classification | Outcome |
|---|---|---|---|---|
| SEC-01 | `auth0.com` and `kinde.com` in `TRUSTED_DOMAINS` allowed arbitrary multi-tenant subdomains (`<attacker>.us.auth0.com`, `<attacker>.kinde.com`) | High | Confirmed Finding | **Fixed** (moved to `TRUSTED_EXACT_HOSTS`) |
| SEC-02 | `aws.com` and `brave.com` granted blanket subdomain trust beyond the two cataloged hosts (`startups.aws.com`, `api-dashboard.search.brave.com`) | Medium | Potential Risk | **Fixed** (moved to `TRUSTED_EXACT_HOSTS`) |
| SEC-03 | `safeDealUrl()` only validated initial URLs synchronously with no independent hop-by-hop redirect / DNS-rebinding audit layer | Medium | Confirmed Finding | **Fixed** (`src/lib/redirectPolicy.ts` + `scripts/audit-source-links.mjs`) |
| SEC-04 | `isTrustedExternalHost()` lacked explicit guards against empty labels (`..`), whitespace, or raw non-ASCII input if called directly | Low | Potential Risk | **Fixed** (explicit host sanity guard in `trustedDomains.ts`) |
| SEC-05 | UI `'blocked'` state lumped untrusted-domain HTTPS URLs together with malformed/HTTP/unsafe URLs | Low | Confirmed Finding | **Fixed** (`untrusted_domain` vs `blocked` in `safeUrl.ts`) |

## 3. Root Cause
- Initial allowlist derivation reduced hosts to registrable domains without checking whether auth/SaaS vendors host third-party customer tenants on subdomains of their apex domain.
- Browser JavaScript cannot inspect cross-origin HTTP redirect chains; an independent, non-blocking audit layer (`redirectPolicy.ts` + `audit-source-links.mjs`) is required to verify final destinations, HTTPS preservation, and DNS IP safety.

## 4. Redirect Security Model (`src/lib/redirectPolicy.ts` & `scripts/audit-source-links.mjs`)
- **Architecture:** Pure Web-standard TypeScript policy module (`redirectPolicy.ts`, zero React/DOM dependencies, never bundled into browser runtime) paired with standalone CLI runner (`scripts/audit-source-links.mjs`) using `node:dns/promises` `lookup(..., { all: true, verbatim: true })`, in-memory caching, and per-host rate limiting (`250ms` minimum interval).
- **Controls Enforced Per Hop:**
  - `redirect: 'manual'` (never auto-follows redirects).
  - `credentials: 'omit'` (never sends `Cookie` or `Authorization` headers).
  - Max redirects (`5` default) + loop detection (`visited` Set).
  - Strict `timeoutMs` (`8000ms` default) via `AbortController` + response body cancellation (`Range: bytes=0-1023` on `GET` fallback).
  - DNS resolution check rejecting any private, loopback, link-local, CGNAT, multicast, reserved, or IPv4-mapped IPv6 address (including mixed IPv4 + private IPv6 responses).
  - Hop-by-hop `classifyUrlSafety()` enforcing HTTPS, no credentials, default port, no blocked/local/IP hosts, and trusted domain policy.

## 5. Trusted Domain Decisions & 6. Subdomain Risk Review

| Host / Domain | Multi-Tenant Subdomains? | Decision | Status |
|---|---|---|---|
| `auth0.com`, `www.auth0.com` | Yes (`*.auth0.com`, `*.us.auth0.com`) | Exact-host only (`TRUSTED_EXACT_HOSTS`) | **Fixed** |
| `kinde.com`, `www.kinde.com` | Yes (`*.kinde.com`) | Exact-host only (`TRUSTED_EXACT_HOSTS`) | **Fixed** |
| `startups.aws.com` | Umbrella domain (`aws.com`) | Exact-host only (`TRUSTED_EXACT_HOSTS`); `amazonaws.com` excluded | **Fixed** |
| `api-dashboard.search.brave.com` | Umbrella domain (`brave.com`) | Exact-host only (`TRUSTED_EXACT_HOSTS`) | **Fixed** |
| Remaining 18 newly added domains (`appwrite.io`, `cerebras.ai`, `cockroachlabs.com`, `convex.dev`, `firecrawl.dev`, `grafana.com`, `inngest.com`, `langchain.com`, `neon.com`, `openhands.dev`, `pingcap.com`, `qdrant.tech`, `redis.io`, `sambanova.ai`, `snowflake.com`, `supabase.com`, `together.ai`, `trigger.dev`) | No (customer tenants live on separate apexes such as `*.supabase.co`, `*.neon.tech`, `*.convex.cloud`, `*.grafana.net`) | Retained in `TRUSTED_DOMAINS` | **Fixed** |

## 7. HTTP Classification Matrix
`src/lib/redirectPolicy.ts` implements all 13 distinct classifications:
`VALID_TRUSTED`, `VALID_BUT_UNTRUSTED`, `HTTP_404`, `HTTP_410`, `ACCESS_DENIED`, `RATE_LIMITED`, `TEMPORARY_NETWORK_FAILURE`, `REDIRECT_REQUIRES_REVIEW`, `HTTP_DOWNGRADE`, `REDIRECT_UNTRUSTED`, `INVALID_TARGET`, `TIMEOUT`, `UNKNOWN`.

## 8. 404 and Redirect Review (From `source-links-audit-2026-12.md`)
All 12 `HTTP_404` entries (5 deals) and 12 `REDIRECT_REQUIRES_REVIEW` entries (6 deals) remain documented for **Requires Owner Review** without inventing replacement URLs (`NO VERIFIED REPLACEMENT FOUND`) and without modifying Supabase Production:
- `HTTP_404` (Requires Owner Review): `google-flow-50-daily-credits`, `orcarouter-free-models` (`[1..2]`), `cloudflare-free` (`[0]`), `kaggle-gpu-weekly`, `nexconn-free-chat-10k`, `figma` (`get_offer.url`).
- `REDIRECT_REQUIRES_REVIEW` (Requires Owner Review):
  - `zerops-signup-65-credit` (`official_sources[1]`): `HTTP_DOWNGRADE` (`https://docs.zerops.io/company/payment` → `http://docs.zerops.io/billing/overview`).
  - `turso-free` (`official_sources[2]`): `https://turso.tech/terms-of-use` → `supabase.com`.
  - `laminar-free-plan`: `https://lmnr.ai/pricing` → `https://laminar.sh/...` (Requires Owner Review of `laminar.sh` ownership).
  - `livekit-free-build-plan`: `https://livekit.io/pricing` → `https://livekit.com/...` (Requires Owner Review of `livekit.com` ownership).
  - `cto-new-free-forever`: `https://cto.new/pricing` → `https://co.new/...` (Requires Owner Review of `co.new` ownership).
  - `runway-free-125-credits`: `https://runwayml.com/...` → `https://runway.com/...` (Requires Owner Review of `runway.com` ownership).
  - `openai-codex-oss` (`official_sources[1]`): `https://developers.openai.com/codex/codex-for-oss-terms` → `https://learn.chatgpt.com/...` (Requires Owner Review).

## 9. Test Coverage & 10. CI Results
- Deterministic unit/integration tests added in `tests/redirect-security.test.mjs` and expanded in `tests/source-link-resolution.test.mjs` (zero live network calls during `npm test`).
- Verified locally via `npm test`, `npm run typecheck`, `npm run lint`, `npm run test:migrations`, `npm run test:build-env`, `npm audit --audit-level=high`, and `npm run build` (snapshot mode), plus GitHub Actions `Verify & Deploy` on PR #114.

## 11. Residual Risks
- **Client-side redirects:** Static/SPA client code cannot intercept cross-origin HTTP 3xx redirects executed by the user's browser; mitigation relies on periodic execution of `scripts/audit-source-links.mjs` against the catalog.
- **Unreviewed 404/Redirect data rows:** The 11 deals with `HTTP_404` or `REDIRECT_REQUIRES_REVIEW` entries in `public.deals` remain **Requires Owner Review** until the owner approves data corrections.
- **Unverified external reachability in CI:** `npm test` intentionally mocks network/DNS so external provider downtime does not break CI; live reachability is **Not Verified** inside CI build gates.

## 12. Production Impact
- **None.** Zero writes, migrations, or RLS changes on Supabase Production (`gqjlseixaxjetxdyrrrv`).

## 13. Rollback Instructions
- Revert the commits on `agent/official-source-link-audit-remediation` (or revert PR #114 on `main` if merged). No database rollback is required.
