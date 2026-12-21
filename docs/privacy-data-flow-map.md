# AMNABD Privacy & Data Flow Map

- **Date:** 2026-12-21
- **Scope:** Public web app (`https://amnabd.com/`), its current source code, and the privacy policy shown at `/privacy-policy`.
- **Method:** Read-only source review, public production browser check, and official provider documentation. No production database writes, no RLS changes, no DNS changes.
- **Status:** Operational/engineering map. This is not a legal compliance assessment; qualified legal review is still required.

## Data flow map

| Data | Collected? | Source | Destination | Purpose | Retention | Disclosed in policy? |
|---|---|---|---|---|---|---|
| Interface language preference (`amnabd-lang`) | Yes, only when saved or already present | User choice / browser `localStorage` | Device browser storage; not sent to Supabase for synchronization | Restore Arabic/English preference | Until user clears site data | Yes |
| Saved offers (`amnabd_saved_deals_v1`, legacy `amnabd-favorites`) | Yes, when user saves an offer | User action / `localStorage` | Device browser storage; not synchronized | Local saved-offers list | Until user removes/clears site data | Yes |
| Report cooldown timestamps (`amnabd_reported_slugs_v1`, legacy `ai_deals_reported_slugs_v1`) | Yes, after a successful report or legacy migration | Client timestamp / `localStorage` | Device browser storage; not synchronized | 24-hour per-offer repeat-report cooldown | Entries older than 24 hours are ignored; stale map is cleaned on next report write or when site data is cleared | Yes |
| Report note draft (`amnabd:report-draft:<deal-slug>`) | Yes, while the user types in the form | User input / `sessionStorage` | Device browser tab session; not synchronized | Keep draft across page reload | Removed after successful submission, when input is cleared, or when the browser session ends | Yes |
| Submitted offer report: `deal_slug`, `reason`, optional `note` (max 280 characters) | Yes, only after explicit submit | Report form `POST /rest/v1/deal_reports` | Supabase project (`gqjlseixaxjetxdyrrrv.supabase.co`) | Human review of incorrect, expired, or broken offers | **Not defined in code or policy.** No automatic deletion/archival mechanism exists. A 90-day retention proposal requires owner approval. | Yes, including the undefined-retention statement |
| Technical request metadata for report submission: IP address, user agent, request headers | Yes, sent automatically by browser / network | HTTP request to Supabase | Supabase edge/network and database logs | Deliver and secure the request | Not controlled by site code; Supabase policy applies | Policy states browser sends technical connection data; provider retention not stated |
| Public catalog and site-config requests | Request, not user-authored content | App `GET` requests to Supabase PostgREST | Supabase | Load public offers, guides, and settings | Not controlled by site code; Supabase policy applies | Yes |
| Static assets served by GitHub Pages: request path, IP address, user agent, headers | Yes, at network edge | Browser request to `amnabd.com` | GitHub Pages infrastructure | Serve the site and protect the service | Not controlled by site code; GitHub policy applies | Yes, as technical connection data |
| DNS lookup for `amnabd.com` (and `www`) | Query name and resolver metadata | Visitor DNS resolver to Cloudflare DNS | Cloudflare DNS | Resolve the domain | Not controlled by site code; Cloudflare policy applies | Yes |
| Cloudflare Web Analytics: page views and performance metrics (for example path, host, referrer, country, browser, timing metrics) | Yes, aggregate measurement | Cloudflare beacon script `/beacon.min.js` loaded from `static.cloudflareinsights.com`; browser Performance API | Cloudflare Web Analytics via `POST https://cloudflareinsights.com/cdn-cgi/rum` | Aggregate traffic and page-performance measurement | Cloudflare documents unsampled beacon data for 7 days, then aggregation to roughly 10% of original volume for long-term storage ([official FAQ](https://developers.cloudflare.com/web-analytics/faq)); dashboard visibility is subject to owner account access | Yes |
| Service worker static cache (`amnabd-static-*`) | Yes, when the service worker installs or caches versioned assets | Site build / browser Cache Storage | Device browser cache | Offline shell and versioned static assets | Replaced on new deployments or removed with site data | Yes, added in PR-E |
| Outbound offer-source link click | No data until user clicks | User action / browser navigation | External provider website | Open official source or offer page | External provider policy applies | Yes |
| Cookies | No application cookies set by current site code | — | — | — | — | Yes |
| Remote icon/favicon images | No | `DealIcon` renders local initials | — | — | — | Yes |
| Google Fonts requests | No | Interface fonts are self-hosted from `/fonts/` | — | — | — | Yes |

## Code evidence

- **Language preference:** `src/lib/languageStorage.ts` reads/writes `amnabd-lang` in `localStorage`.
- **Saved offers:** `src/lib/savedDeals.ts` uses `amnabd_saved_deals_v1` and legacy `amnabd-favorites`; `src/lib/favorites.ts` mirrors the legacy/canonical keys.
- **Report flow:** `src/lib/dealReports.ts` validates `deal_slug`, reason, 24-hour cooldown, 280-character note cap, honeypot, 8-second timeout, and `POST /rest/v1/deal_reports`; it writes cooldown key `amnabd_reported_slugs_v1` only after a 2xx response.
- **Report UI:** `src/components/ReportDealBox.tsx` stores the optional draft in `sessionStorage` under `amnabd:report-draft:<deal-slug>` and removes it after success.
- **Privacy policy:** `src/pages/PrivacyPolicyPage.tsx` has Arabic and English sections for external services, browser storage, analytics, and report retention.
- **Analytics:** `index.html` includes exactly one Cloudflare Web Analytics beacon module; CSP allows `script-src 'self' https://static.cloudflareinsights.com` and `connect-src 'self' https://*.supabase.co https://cloudflareinsights.com`.
- **CSP image sources:** `index.html` now allows only `img-src 'self' data:`. External `cdn.simpleicons.org` and `www.google.com/s2/` origins were removed because cards and detail pages render local initials (`src/components/DealIcon.tsx`).
- **Service worker:** `public/sw.js` caches only same-origin versioned assets and the offline page; navigations use `cache: 'no-store'` and Supabase/external requests are not cached (see `docs/PWA.md`).
- **Cookies:** no `document.cookie` writes or cookie-setting code were found in the app source; the production browser check on 2026-12-21 recorded no cookies and only `localStorage.amnabd-lang`.

## Official provider references used

- Cloudflare Web Analytics FAQ (sampling/retention): https://developers.cloudflare.com/web-analytics/faq
- Cloudflare Web Analytics data origin and collection (beacon and RUM endpoint): https://developers.cloudflare.com/web-analytics/data-metrics/data-origin-and-collection
- Cloudflare Web Analytics privacy information (no cookies/storage/IP for RUM beacon): https://developers.cloudflare.com/web-analytics/llms-full.txt
- Cloudflare privacy policy: https://www.cloudflare.com/privacypolicy/
- GitHub privacy statement: https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement
- Supabase privacy policy: https://supabase.com/privacy
- Anthropic privacy policy (for links to Anthropic offers): https://www.anthropic.com/legal/privacy

Provider retention terms are not restated as site practices. Site code controls only the browser-storage entries and report-table behavior described above.

## Differences found and disposition

| Difference | Disposition |
|---|---|
| Service worker static cache was not explicitly named in the policy's browser-storage paragraph | Corrected in PR-E in Arabic and English; test coverage added in `tests/privacy-policy.test.mjs`. |
| CSP still allowed two remote image origins even though the UI renders local initials only | Removed in PR-E; guard added to `tests/offer-presentation.test.mjs` and `tests/privacy-data-flow.test.mjs`. |
| Report retention period is undefined while reports are stored in Supabase | Documented as an open blocker. Proposal: owner approves retention (for example 90 days) and implements an owner-authorized deletion/archival path. Not implemented by the agent because it needs production write/policy approval. |
| Cloudflare Web Analytics dashboard receipt is not observable from public checks | The beacon was present, loaded, and sent `POST /cdn-cgi/rum` with HTTP 204. Dashboard data visibility remains `BLOCKED — OWNER DASHBOARD ACCESS REQUIRED`. |
| Cloudflare/GitHub/Supabase sub-processor log retention is set by provider terms, not site code | Policy says provider terms apply; no unsupported retention period is invented. |

## Boundaries

- No analytics/tracking vendor was added beyond the existing Cloudflare Web Analytics beacon.
- No account, email, phone, or payment data is collected by the report form.
- No legal advice or full legal compliance claim is made.
- No claim is made that the Cloudflare dashboard displays data until the owner verifies it.
