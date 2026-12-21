# Operational review queue

This is a read-only report tool, not a public page or browser feature. Run it locally when an operator chooses to check the current catalogue:

```sh
npm --silent run review:queue
# Optional deterministic review date:
npm --silent run review:queue -- --as-of 2026-10-24
```

It reads a bounded public projection of `public.deals` using only the Supabase anon/publishable key and checks the recorded official-source URLs with bounded, unauthenticated HTTPS requests. It does not query or write moderation/report records, update `status`, or persist report output. Its output stays in the invoking terminal unless the operator redirects it elsewhere.

The report flags:

- review dates more than 30 calendar days old, missing, invalid, or in the future;
- source URLs that could not be fetched, with the HTTP status or network reason;
- text that states a closing date/window while `ends_at` is absent or invalid;
- deadline conflicts: a recorded `ends_at` that is malformed, already elapsed while the recorded status is not `expired`, or still in the future while the recorded status is `expired`.

A failed source request is labeled `could not fetch / review needed`; it is never interpreted as expiration. Date-window and deadline-conflict findings are review signals only; a human must check the official evidence and decide whether to update the offer. The tool never edits the deal objects and never changes offer state.

## User reports

User reports are not included in this public-key tool. A safe anon read of
`public.deal_reports` returned HTTP 401 with SQLSTATE `42501`
(`permission denied for table deal_reports`). The table is present, but public
SELECT is denied, so this tool does not try an elevated credential or expose
report data. Reviewer access is handled separately through the owner-authorized
export workflow in [`docs/reports-operations-runbook.md`](reports-operations-runbook.md).

## Scheduled reminder

[`.github/workflows/review-queue.yml`](../.github/workflows/review-queue.yml)
runs weekly on Monday and on manual dispatch. It uses the public Supabase
configuration from repository secrets, writes the report to the Actions step
summary, and has `contents: read` permission only. It does not commit, upload a
production artifact, or write to Supabase.

A scheduled run can fail if the public read secret is missing or the network is
unavailable; the failure is visible in Actions and must not be hidden. The
workflow does not change offer status automatically.

## Latest recorded manual run

Run on 2026-12-21 with `--as-of 2026-12-21` against the public projection:

| Metric | Result |
| --- | --- |
| Checked deals | 368 |
| Source entries checked / fetched | 565 / 509 |
| Stale or missing review dates | 298 (137 missing/invalid, 161 older than 30 days) |
| Source fetch failures | 56 |
| Date-window findings | 9 |
| Deadline conflicts | 5 (`ends_at` elapsed while recorded status is not `expired`) |
| Writes performed | 0 |

These counts are a point-in-time snapshot, not a claim that every item has been
fixed.

## Ownership and cadence (AMN-010)

| Field | Value |
| --- | --- |
| Owner | **unassigned** |
| Cadence | Weekly scheduled reminder; operator follow-up still needs an owner |
| Last recorded manual run | 2026-12-21 |
| Escalation | Review the Actions step summary and assign each finding to a human reviewer |

The schedule makes the check visible, but it does not choose who resolves a
finding. That remains an owner decision.
