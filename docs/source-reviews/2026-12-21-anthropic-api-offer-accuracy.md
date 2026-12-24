# Anthropic API offer accuracy review — 2026-12-21

Scope: the live AMNABD offer pages `anthropic-api-starter-credit` and
`claude-api-free-trial-credits-new-users`. This is a read-only review. The
prepared owner update is
[`supabase/updates/2026-12-21-correct-anthropic-starter-credit.sql`](../../supabase/updates/2026-12-21-correct-anthropic-starter-credit.sql).
No production row was changed by this review.

## Official sources checked

| Source | URL | Accessed (UTC) | What it states |
| --- | --- | --- | --- |
| Anthropic API pricing FAQ | https://platform.claude.com/docs/en/about-claude/pricing | 2026-12-21T13:00Z | "The Claude API has no free tier or self-serve trial, and new accounts don’t include free credits." Paid credits start at a $5 USD minimum purchase. Monthly API credits may be included with a Claude Max, Ultra, or Team plan. |
| Anthropic API supported regions | https://platform.claude.com/docs/en/api/supported-regions | 2026-12-21T13:00Z | Iraq is explicitly listed among the countries, regions, and territories Anthropic can support API access from. |
| Claude phone verification | https://support.claude.com/en/articles/8287232-verify-your-phone-number | 2026-12-21T13:00Z | A phone number from a supported location is required to create a Claude account. The article does not describe a free API credit offer. |

`https://docs.anthropic.com/en/docs/about-claude/pricing` redirects to the
canonical `platform.claude.com` URL above with HTTP 200.

## Claim matrix

| Published claim (previous state) | Classification | Evidence | Disposition |
| --- | --- | --- | --- |
| "New users receive a small amount of free credits to test the API." | **CONTRADICTED** | Pricing FAQ says the Claude API has no free tier or self-serve trial and new accounts do not include free credits. | Removed from both records in the prepared update. |
| Free starter/trial credit is an active offer for new accounts. | **CONTRADICTED** | Same pricing FAQ. The page instead lists paid credit purchase, subscriber API credits, or enterprise sales. | Set `status = 'expired'`, `review.offer_status = 'expired'`, and `review.verdict = 'unsupported'`. |
| "$5" is free starter credit. | **CONTRADICTED** | The $5 USD figure is the minimum purchase amount for paid credits, not a free grant. | Recorded price is set to `null`; paid-credit minimum is stated in description only. |
| 14-day credit validity. | **UNKNOWN / NOT SUPPORTED** | No official free-credit validity period exists on the checked FAQ. | Removed earlier; no replacement value invented. |
| No credit card is required. | **NOT SUPPORTED** | The FAQ lists credit card and invoicing payment options for paid accounts. | No free-credit no-card claim is published. |
| Iraq is listed as an API-supported region. | **DIRECTLY VERIFIED** | Supported regions page lists Iraq. | Kept for API availability only; description says it does not create a credit offer. |
| Phone verification is required to create a Claude account. | **DIRECTLY VERIFIED** | Claude phone verification help article. | Kept as account-creation context only; it is not a credit-claim guarantee. |
| Amount and expiry of a free starter credit. | **UNKNOWN / CONTRADICTED** | No such free credit offer is published; the FAQ denies it for new accounts. | No amount, expiry, card claim, or claim workflow is published. |

## Structured-field representation

- `review.unknown_fields` on both corrections lists every structured field
  recorded as `unknown`: `eligibility.applicant_type`,
  `eligibility.card_required`, `eligibility.countries`,
  `eligibility.new_account`, `eligibility.open_to_all`,
  `eligibility.phone_required`, `pricing.billing_cycle`,
  `registration.credit_validity`, and `registration.deadline`. This lets the
  freshness UI show the "Some conditions unknown" badge instead of implying
  complete data.
- `eligibility.countries` is recorded as `status: "unknown"` with an empty
  `values` list. The supported-regions source lists Iraq among many supported
  countries; storing `values: ["Iraq"]` would wrongly imply that Iraq is the
  only eligible country. The source claim and conditions text keep the verified
  fact that Iraq is listed as an API-supported region.
- The SQL runs in one transaction with a `DO` guard. If the update touches any
  number other than exactly two rows, it raises an exception and the transaction
  aborts.

## Live verification snapshot

- `GET https://amnabd.com/deal/anthropic-api-starter-credit` returned HTTP 200
  and a static generic shell. The React page then rendered the previous
  database row with the contradicted starter-credit claim.
- Public Supabase read of `deals` for both slugs returned the old claim before
  this PR. The owner update must be applied before deployment for the live app
  to show the corrected record.
- Production `deal_reports` table read with the public anon key returned
  `401 / 42501 permission denied for table deal_reports`; no report data was
  read or written during this review.

## Decision

The contradicted claim must not be republished. The owner update is prepared
but not applied, merged, or deployed. Merge and production data changes remain
owner decisions.
