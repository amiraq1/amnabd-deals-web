# Claims / Evidence — Production Status & Architecture Note

- **Status:** **Not enabled in Supabase Production** (disabled / unactivated feature)
- **Last Verified Against:** `main` (`3dff620`) and post-audit Supabase Production verification (2026-12-16)

---

## 1. Design & Related SQL Files

The Claims / Evidence layer was designed in the repository to replace coarse per-deal source links with structured, per-claim records and non-destructive evidence history:

- **`supabase/migrations/20261026130000_deal_claims_and_evidence.sql`**
  - **Tables:**
    - `public.deal_claims`: stores one row per `(deal_slug, claim_key, variant_key)` with `deal_slug` referencing `public.deals(slug)` (`ON UPDATE CASCADE ON DELETE RESTRICT`), closed `CHECK` vocabularies (`deal_claims_key_vocabulary`, `deal_claims_type_vocabulary`, `deal_claims_decision_vocabulary`, `deal_claims_value_shape`), and `review_decision` (`pending`, `accepted`, `rejected`, `withdrawn`).
    - `public.deal_claim_evidence`: stores immutable evidence rows referencing `public.deal_claims(id)` (`ON UPDATE CASCADE ON DELETE RESTRICT`), `https://` URL constraint, excerpt length constraint (10–500 chars), `result` (`supports`, `contradicts`, `unclear`), and `superseded_at` for non-destructive replacement.
  - **Trigger & Functions:**
    - `public.touch_updated_at()` + `deal_claims_touch_updated_at` trigger on `public.deal_claims`.
    - `public.claim_evidence_status(uuid)` (`SECURITY DEFINER`): evaluates non-superseded evidence within a 90-day freshness window (`contradicted`, `supported`, `unclear`, or `no_evidence`).
    - `public.claim_is_publishable(uuid)` (`SECURITY DEFINER`): returns `true` only when `review_decision = 'accepted'` and `claim_evidence_status(id) = 'supported'`.
    - `EXECUTE` on both functions is revoked from `public` and granted to `anon`, `authenticated`, and `service_role`.
  - **View & RLS:**
    - `public.publishable_claims` (`with (security_invoker = true)`), with `SELECT` granted to `anon` and `authenticated`.
    - Row-level security enabled on both tables with `SELECT` policies for `anon` and `authenticated` gated by `public.claim_is_publishable(...)`, and no public `INSERT`/`UPDATE`/`DELETE` policies (service role only).
- **`supabase/migrations/20261119190000_harden_deal_claim_function_search_path.sql`**
  - Hardens `search_path = pg_catalog` on `public.claim_evidence_status(uuid)` and `public.claim_is_publishable(uuid)` (superseding `set search_path = public, pg_temp` in `20261026130000`).
- **`supabase/seeds/blitz-cloud.seed.sql`**
  - Reference seed script for `blitz-cloud` claims (not applied in production).

---

## 2. Supabase Production Audit Findings

Post-audit verification of Supabase Production confirmed that the Claims / Evidence layer **does not exist in production**:

| Object Type | Object Name | Production Status |
| --- | --- | --- |
| Table | `public.deal_claims` | **Not present** |
| Table | `public.deal_claim_evidence` | **Not present** |
| View | `public.publishable_claims` | **Not present** |
| Function | `public.claim_evidence_status(uuid)` | **Not present** |
| Function | `public.claim_is_publishable(uuid)` | **Not present** |

---

## 3. Application Usage & Current Feature State

- **Not used in the app loading path:** `src/lib/loadResources.ts` only queries `deals` (`loadDeals`), `usage_guides` (`loadGuides`), and `site_config` (`loadConfig`). User reports in `src/lib/dealReports.ts` only insert into `deal_reports`.
- **Zero frontend references:** There are no references to `deal_claims`, `deal_claim_evidence`, `publishable_claims`, `claim_evidence_status`, or `claim_is_publishable` anywhere in `src/`.
- **Feature status:** Claims / Evidence is **not enabled** and is **not part of current production functionality**.

---

## 4. Risks of Unreviewed Migration Execution

1. **Running a single hardening migration alone:** Executing `20261119190000_harden_deal_claim_function_search_path.sql` by itself on production will fail because `public.claim_evidence_status(uuid)` and `public.claim_is_publishable(uuid)` do not exist in production.
2. **Running the full migration chain blindly (`supabase db push` or unverified replay):**
   - Production's `supabase_migrations.schema_migrations` history does not match the repository's migration files (for example, Phase 0 was applied manually and `deal_reports_created_at_hardening` was recorded under a different version).
   - Replaying unrecorded migrations without schema-by-schema verification risks failing on already-applied objects, overwriting or re-running historical `UPDATE` statements (such as data updates in `20261020150000_phase0_deals_schema_and_classification.sql`), or introducing unintended RLS/grant changes on live data.

---

## 5. Staging Requirement & CI Interpretation

- **Staging is mandatory before any activation:** Consistent with the header note in `supabase/migrations/20261026130000_deal_claims_and_evidence.sql` (*"Not applied. Review, then run against a staging project first."*), any future decision to enable Claims / Evidence must first:
  1. Reconcile production's schema and migration history safely (read-only verification first; never blind `db push` or unverified `migration repair`).
  2. Apply and validate the Claims / Evidence schema, RLS policies, grants, and application integration on an isolated **Staging** Supabase project.
  3. Obtain explicit owner approval before any production database change.
- **PostgreSQL CI is NOT proof of production state:** The `validate-migrations` job in `.github/workflows/deploy.yml` runs against an ephemeral, isolated `postgres:16-alpine` service container in GitHub Actions. Its success proves only that the repository's `supabase/migrations/*.sql` files are syntactically valid, apply in order on a blank PostgreSQL 16 instance, and satisfy `search_path=pg_catalog` and `EXECUTE` assertions in CI—it does **not** indicate that any migration has been applied to Supabase Production.
