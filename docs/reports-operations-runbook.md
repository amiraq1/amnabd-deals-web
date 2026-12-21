# Deal reports — safe reviewer workflow and retention status

This runbook covers the full lifecycle of `public.deal_reports`: submission,
storage, reviewer access, triage, and retention. It is a design and verification
record; it does not change production RLS, schema, or data.

## 1. Submission (verified in repository)

- Public route: `ReportDealBox` on deal detail pages.
- Request: `POST /rest/v1/deal_reports` with only `deal_slug`, `reason`, `note`.
- Reasons: `expired`, `card_changed`, `terms_changed`, `broken_link`.
- Slug: trimmed, 2–120 characters.
- Note: optional, trimmed and limited to 280 characters; the UI warns against
  personal information and keeps a session-only draft.
- Honeypot: hidden `org_ref` field; non-empty value returns `blocked_bot` without
  a request and without setting a cooldown.
- Cooldown: 24 hours per deal in local browser storage
  (`amnabd_reported_slugs_v1`, migrated from the legacy key).
- Timeout: `AbortSignal.timeout(8000)` when available.
- HTTP failure or network failure: no success message and no cooldown write.
- Duplicate inside the cooldown: no second request; the UI now says that no
  duplicate report was sent instead of claiming a new row was stored.
- Localization: Arabic and English success, duplicate, unconfigured, and failure
  messages exist; raw SQL errors are not shown.

## 2. Storage (production verification is partial)

Safe read checks on 2026-12-21 using the public anon/publishable key:

- A read against `GET /rest/v1/deal_reports` returned HTTP 401 with SQLSTATE
  `42501`: `permission denied for table deal_reports`.
- That proves the exposed relation exists and public SELECT is denied. It does
  not prove column definitions, constraints, RLS policy expressions, grants, or
  trigger behavior in production.
- The repository migrations define `note <= 280`, a four-value reason check,
  RLS insert policy, a `SECURITY DEFINER` throttle trigger with
  `search_path = pg_catalog`, server-side `created_at`, per-slug and global
  limits, and column-level insert grants.
- Earlier audit reports in `docs/audits/2026-12-supabase-migration-drift-report.md`
  report production drift: `note <= 500`, no reason check, `WITH CHECK (true)`,
  no FK, and an older throttle function (`REPORTED`). No repair, migration, or
  RLS change is authorized or performed by this workflow.

No test INSERT was performed in production. Submission-to-row delivery therefore
remains `PARTIAL` until an owner-approved, non-destructive verification method
or a real report observed on the owner side confirms storage.

## 3. Reviewer access (safe, no public read)

The public frontend must never receive SELECT on `deal_reports`. Reviewers use
an owner-authorized export from the Supabase dashboard or an approved read-only
role. The repository includes a local triage tool that accepts only metadata:

```sh
# Export only these columns (never include note for broad triage):
# select deal_slug, reason, created_at from public.deal_reports order by created_at asc;
npm run reports:triage -- --input ./reports-export.json --as-of 2026-12-21 --json
```

`scripts/reports-triage.mjs`:

- makes no network or database connection;
- ignores and never prints `note` or any extra user-supplied field;
- flags invalid slug, reason, timestamp, and future timestamps;
- groups reports by deal and reason, oldest first, and never changes a deal;
- must be run on a local file that is not committed or pasted into an issue.

The owner can inspect a specific optional note inside the restricted dashboard
only when needed for that report's review. Do not place notes in Actions logs,
commit history, or public issues.

## 4. Review and resolution

1. Run the triage tool and inspect `deals_with_reports` and `invalid_rows_detail`.
2. For each deal, verify the current official source before changing any offer.
3. Do not auto-expire, auto-delete, or auto-edit a deal from report counts.
4. Record the evidence and decision in a PR or owner-approved data update.
5. Delete the local export after the review session.

## 5. Retention and deletion (not defined)

The current site code defines **no retention period** and implements **no
automatic purge or archive**. The privacy policy says so explicitly. A proposal
for owner decision:

- Proposed retention: **90 days** for report rows, then delete or anonymize.
- Proposed operational review: weekly triage of the current export.
- Implementation would require a separately reviewed migration or scheduled
  owner-side cleanup with a backup/rollback plan and privacy review.

This 90-day period is a proposal only, not an implemented or approved policy.
Until the owner approves and implements a period, the actual retention is
indefinite.

## 6. Required owner read-only checks

Run these in the Supabase SQL editor with a read-only role or owner session, and
store results outside the repository if they contain sensitive metadata:

```sql
-- Columns and constraints
select column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public' and table_name = 'deal_reports'
order by ordinal_position;

select conname, contype, pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid = 'public.deal_reports'::regclass
order by conname;

-- RLS policies
select policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public' and tablename = 'deal_reports';

-- Trigger/function metadata only; do not print secrets
select tgname, tgenabled, pg_get_triggerdef(oid) as definition
from pg_trigger
where tgrelid = 'public.deal_reports'::regclass and not tgisinternal;

-- Counts only; do not export note text
select count(*) as total_rows, min(created_at) as oldest, max(created_at) as newest
from public.deal_reports;
```

If production reports an older throttle function or weaker RLS policy, do not
apply a repair here. Prepare a separate staging-tested migration and owner
approval.

## 7. Current closure status

| Stage | Status | Evidence |
| --- | --- | --- |
| Submission | VERIFIED | `src/lib/dealReports.ts`, `ReportDealBox.tsx`, tests |
| Storage exists / public read denied | VERIFIED | Live 401 / SQLSTATE 42501 on 2026-12-21 |
| Production schema/RLS/trigger integrity | BLOCKED / PARTIAL | Needs owner read-only SQL output; prior audit reports drift |
| Reviewer access | VERIFIED (design + local tool) | `scripts/reports-triage.mjs`, tests; no public SELECT added |
| Review/resolution | PARTIAL | Runbook defined; no reviewer assigned |
| Retention | BLOCKED — OWNER DECISION REQUIRED | No retention policy in code or policy; 90-day proposal pending |
