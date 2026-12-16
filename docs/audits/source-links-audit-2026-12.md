# Official Source Links Audit & Remediation Report (2026-12-16)

## 1. Executive Summary

- **Audit Date:** 2026-12-16
- **Catalog Snapshot:** Live read-only `SELECT` from `public.deals` (`333` deals, `863` recorded source entries across `official_sources[]` and `get_offer.url`, `559` unique URLs).
- **Production Database Changes:** **None.** Zero `INSERT`, `UPDATE`, `DELETE`, `DDL`, or RLS changes were executed.
- **Root Cause of `"رابط المصدر غير متاح"`:**
  1. `src/lib/trustedDomains.ts` was last derived on 2026-11-24 from 298 deals. When 35 new deals were added (reaching 333 deals), **23 active, verified deals** used legitimate first-party provider domains (22 registrable domains / 23 hosts) that were not yet in `TRUSTED_DOMAINS`, causing `safeDealUrl()` to reject every source on those 23 deals.
  2. `resolveDealOfficialUrl(deal)` in `src/lib/safeUrl.ts` only inspected `official_sources[0]?.url` before falling back to `get_offer?.url`, skipping `official_sources[1..n]`.
  3. `DealDetailPage.tsx` collapsed all unresolved states into a single generic `"رابط المصدر غير متاح"` / `"Source link unavailable"` message, and `DealCard.tsx` silently omitted the source indicator when `officialUrl` was `null`.
  4. `dealFacts()` in `src/lib/seoFacts.ts` did not suppress `InStock` / `LimitedAvailability` Schema.org availability when a deal with source fields had no valid trusted official source.

## 2. Catalog Audit Metrics

| Metric | Count (Pre-Fix) | Count (Post-Code-Fix) | Notes |
|---|---:|---:|---|
| Total Deals Audited | 333 | 333 | Live `public.deals` read-only snapshot |
| Total Recorded Sources (`official_sources` + `get_offer.url`) | 863 | 863 | 559 unique URLs |
| Deals with `resolveDealOfficialUrl === null` | 23 | 0 | All 23 resolved after adding 22 verified provider domains |
| Statically `VALID_TRUSTED` | 817 | 863 | HTTPS, no credentials, default port, trusted domain |
| Statically `VALID_BUT_UNTRUSTED` | 46 | 0 | 23 deals × 2 entries each |
| Missing Source URLs | 0 | 0 | Every deal has at least one recorded URL |
| External HTTP `VALID_TRUSTED` (2xx) | 676 | — | Verified via HEAD/GET with manual redirect checks |
| External `ACCESS_DENIED_OR_RATE_LIMITED` (401/403/429) | 22 | — | Bot protection / auth walls; not treated as expired |
| External `TEMPORARY_NETWORK_FAILURE` | 95 | — | Timeouts / transient 5xx |
| External `REDIRECT_REQUIRES_REVIEW` | 12 | — | 1 HTTP downgrade redirect, 11 cross-domain redirects |
| External `HTTP_404` | 12 | — | Across 5 deals; require owner data review |

## 3. Newly Verified Trusted Domains Added (`src/lib/trustedDomains.ts`)

All 22 domains below are first-party provider domains for active, verified deals in the 333-deal catalog. None are multi-tenant user-content hosting platforms.

| Domain | Provider | Affected Deal Slugs | Multi-Tenant? | Decision |
|---|---|---|---|---|
| `appwrite.io` | Appwrite | `appwrite-cloud-free-plan` | No | Registrable domain |
| `auth0.com` | Auth0 (Okta) | `auth0-free-25k-mau` | No | Registrable domain |
| `aws.com` | Amazon Web Services (`startups.aws.com`) | `aws-activate-founders-1000-credits` | No (`amazonaws.com` remains excluded) | Registrable domain |
| `brave.com` | Brave Software (`api-dashboard.search.brave.com`) | `brave-search-api-5-free-credits-monthly` | No | Registrable domain |
| `cerebras.ai` | Cerebras Systems | `cerebras-5-promotional-credit` | No | Registrable domain |
| `cockroachlabs.com` | Cockroach Labs (`docs.cockroachlabs.com`) | `cockroachdb-cloud-400-free-credits` | No | Registrable domain |
| `convex.dev` | Convex | `convex-free-plan-1m-function-calls` | No | Registrable domain |
| `firecrawl.dev` | Firecrawl | `firecrawl-free-1000-credits-monthly` | No | Registrable domain |
| `grafana.com` | Grafana Labs | `grafana-cloud-free-tier` | No | Registrable domain |
| `inngest.com` | Inngest | `inngest-free-50k-executions` | No | Registrable domain |
| `kinde.com` | Kinde | `kinde-free-10500-mau` | No | Registrable domain |
| `langchain.com` | LangChain / LangSmith | `langsmith-developer-free-5k-traces` | No | Registrable domain |
| `neon.com` | Neon | `neon-free-plan-100-projects`, `neon-databricks-startup-program-credits` | No | Registrable domain |
| `openhands.dev` | OpenHands | `openhands-cloud-oss-credits-500` | No | Registrable domain |
| `pingcap.com` | PingCAP / TiDB (`docs.pingcap.com`) | `tidb-cloud-starter-free-5gib` | No | Registrable domain |
| `qdrant.tech` | Qdrant | `qdrant-cloud-free-tier-1gb` | No | Registrable domain |
| `redis.io` | Redis | `redis-cloud-free-30mb` | No | Registrable domain |
| `sambanova.ai` | SambaNova (`docs.sambanova.ai`, `cloud.sambanova.ai`) | `sambanova-cloud-free-tier` | No | Registrable domain |
| `snowflake.com` | Snowflake | `snowflake-trial-400-credits-30-days` | No | Registrable domain |
| `supabase.com` | Supabase | `supabase-free-plan-2-projects` | No | Registrable domain |
| `together.ai` | Together AI | `together-ai-startup-accelerator-50k-credits` | No | Registrable domain |
| `trigger.dev` | Trigger.dev | `trigger-dev-free-5-credits-monthly` | No | Registrable domain |

- **Why existing allowlist rejected them:** `TRUSTED_DOMAINS` had not been updated since 2026-11-24 (298 deals).
- **Security impact:** Low/safe — all 22 are first-party vendor domains; `amazonaws.com` and multi-tenant user hosting domains remain excluded; suffix spoofing (`<domain>.attacker.test`) is rejected by label walking and covered in `tests/source-link-resolution.test.mjs`.

## 4. External Source Links Requiring Data Review (`HTTP_404` & `REDIRECT_REQUIRES_REVIEW`)

> No database updates were executed. The table below is for owner review only.

| Slug | Deal | Current URL | Failure Type | Verified Official URL | Evidence | Action |
|---|---|---|---|---|---|---|
| `google-flow-50-daily-credits` | Google Flow | `https://support.google.com/flow/answer/16526234` (`official_sources[0]`, `get_offer.url`) | `HTTP_404` | `NO VERIFIED REPLACEMENT FOUND` | Returned HTTP 404 on 2026-12-16 | Owner review required |
| `orcarouter-free-models` | OrcaRouter | `https://www.orcarouter.ai/models/deepseek/deepseek-v4-flash-free`, `https://www.orcarouter.ai/models/tencent/hy3-free` (`official_sources[1..2]`) | `HTTP_404` | `NO VERIFIED REPLACEMENT FOUND` | Returned HTTP 404 on 2026-12-16 (`official_sources[0]` is HTTP 200) | Owner review of secondary model URLs |
| `cloudflare-free` | Cloudflare | `https://www.cloudflare.com/plans/network-cdn/` (`official_sources[0]`) | `HTTP_404` | `NO VERIFIED REPLACEMENT FOUND` | Returned HTTP 404 on 2026-12-16 (secondary sources exist) | Owner review; multi-source resolver can use valid secondary source |
| `kaggle-gpu-weekly` | Kaggle | `https://www.kaggle.com/docs/efficient-gpu-usage`, `https://www.kaggle.com/docs/tpu`, `https://www.kaggle.com/code` | `HTTP_404` | `NO VERIFIED REPLACEMENT FOUND` | Returned HTTP 404 on 2026-12-16 | Owner review required |
| `nexconn-free-chat-10k` | NexConn | `https://www.nexconn.ai/free-chat-api`, `https://www.nexconn.ai/blog/startup-growth-pack` | `HTTP_404` | `NO VERIFIED REPLACEMENT FOUND` | Returned HTTP 404 on 2026-12-16 | Owner review required |
| `figma` | Figma | `https://help.figma.com/hc/en-us/articles/26657721502871` (`get_offer.url`) | `HTTP_404` | `NO VERIFIED REPLACEMENT FOUND` | Returned HTTP 404 on 2026-12-16 (`official_sources` remain valid) | Owner review of `get_offer.url` |
| `zerops-signup-65-credit` | Zerops | `https://docs.zerops.io/company/payment` (`official_sources[1]`) | `REDIRECT_REQUIRES_REVIEW` | `NO VERIFIED REPLACEMENT FOUND` | HTTP 301 to `http://docs.zerops.io/billing/overview` (HTTPS→HTTP downgrade) | Update to HTTPS destination if confirmed |
| `turso-free` | Turso | `https://turso.tech/terms-of-use` (`official_sources[2]`) | `REDIRECT_REQUIRES_REVIEW` | `NO VERIFIED REPLACEMENT FOUND` | HTTP 307 to `supabase.com` | Owner review required |
| `laminar-free-plan` | Laminar | `https://lmnr.ai/pricing` (`official_sources[0]`, `get_offer.url`) | `REDIRECT_REQUIRES_REVIEW` | `NO VERIFIED REPLACEMENT FOUND` | HTTP 301 to `https://laminar.sh/...` | Verify `laminar.sh` ownership before updating |
| `livekit-free-build-plan` | LiveKit | `https://livekit.io/pricing` (`official_sources[0]`, `get_offer.url`) | `REDIRECT_REQUIRES_REVIEW` | `NO VERIFIED REPLACEMENT FOUND` | HTTP 308 to `https://livekit.com/...` | Verify `livekit.com` ownership before updating |
| `cto-new-free-forever` | cto.new | `https://cto.new/pricing` (`official_sources[0]`, `get_offer.url`) | `REDIRECT_REQUIRES_REVIEW` | `NO VERIFIED REPLACEMENT FOUND` | HTTP 308 to `https://co.new/...` | Verify `co.new` ownership before updating |
| `runway-free-125-credits` | Runway | `https://runwayml.com/pricing`, `https://runwayml.com/terms-of-use` | `REDIRECT_REQUIRES_REVIEW` | `NO VERIFIED REPLACEMENT FOUND` | HTTP 308 to `https://runway.com/...` | Verify `runway.com` ownership before updating |
| `openai-codex-oss` | OpenAI Codex OSS | `https://developers.openai.com/codex/codex-for-oss-terms` (`official_sources[1]`) | `REDIRECT_REQUIRES_REVIEW` | `NO VERIFIED REPLACEMENT FOUND` | HTTP 308 to `https://learn.chatgpt.com/...` | Verify `chatgpt.com` ownership if needed |
