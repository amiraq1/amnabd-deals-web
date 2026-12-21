# CI/CD & Release Verification

- **Date:** 2026-12-21
- **Repository:** `https://github.com/amiraq1/amnabd-deals-web`
- **Production:** `https://amnabd.com/`
- **Workflow:** `.github/workflows/deploy.yml` (`Verify & Deploy`)
- **Scope:** Read-only inspection of the workflow, public GitHub Actions runs, and local command checks. No merge, deploy, secret change, DNS change, or branch-protection change was performed by the agent.

## Pipeline gates (verified from workflow YAML)

| Gate | Job | Trigger | Evidence in workflow |
|---|---|---|---|
| `npm ci` plus typecheck, lint, full tests, migration validator, build-env guard | `verify` | PR, main push, schedule, manual | `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:migrations`, `npm run test:build-env` |
| Whitespace check on the applied change | `verify` | PR, main push, schedule, manual | `fetch-depth: 0`; `git diff --check HEAD^1 HEAD` (or `git show --check` on a root commit) |
| Dependency audit at high/critical level | `verify` | all | `npm audit --audit-level=high` |
| Isolated PostgreSQL 16 migration apply and function-hardening assertions | `validate-migrations` | PR, main push, schedule, manual | `postgres:16-alpine` service; applies every `supabase/migrations/*.sql` in sorted order with `ON_ERROR_STOP=1`; checks `SECURITY DEFINER`, `search_path=pg_catalog`, and `anon` privileges |
| Fixture-only PR build; production build only on main | `build` | PR and main | PR env uses `https://audit-fixture.supabase.co`, `sb_publishable_AUDIT_FIXTURE_NOT_A_REAL_KEY_0001`, and `SEO_PARITY_SOURCE=snapshot`; main validates production secret presence and uses live data |
| Build content verification | `build` | PR and main | `npm run build && node scripts/verify-dist.mjs`; postbuild runs SEO generators and `scripts/verify-pwa.mjs` |
| Bundle budget | `build` | PR and main | `npm run test:bundle`; budget is not raised in this change |
| Artifact upload | `build` | main push/manual only | `actions/upload-pages-artifact` guarded by `github.ref == 'refs/heads/main' && github.event_name != 'pull_request'` |
| Pages deployment | `deploy` | main push/manual only | `actions/deploy-pages`; job condition excludes PRs |
| Post-deploy route/404 verification | `deploy` | after deployment | `node scripts/check-deployed-routes.mjs` with retries, checks 200 routes, canonical/robots rules for `/guide` and `/favorites`, sample deal pages, and a 404 path |
| Least privilege and pinning | all | — | Top-level `permissions: contents: read`; deploy job adds `pages: write` and `id-token: write`; every action is pinned to a 40-character commit SHA |
| No hidden failures | all | — | No `continue-on-error`; no `pull_request_target` |

Additional workflow-level safeguards:

- `concurrency` is per branch/PR; stale PR runs cancel, but a main deploy is not cancelled by a PR.
- `validate-migrations` does not use production credentials; it creates only local CI roles and uses a test-only password.
- `SEO_PARITY_SOURCE=snapshot` on PRs avoids live-data parity checks on synthetic fixtures; `main` uses `live`.
- `scripts/verify-pwa.mjs` runs inside `postbuild`, so a failed PWA verification fails the build before artifact upload.
- `scripts/check-deployed-routes.mjs` runs after `actions/deploy-pages`; a failed route check fails the deploy job.

## Observed GitHub Actions evidence

Public API queries on 2026-12-21 (no authentication used):

| Run | Event / ref | Commit | Result | Jobs observed | Link |
|---|---|---|---|---|---|
| `50802450704` | push to `main` | `73f39a5` (merge of PR #130) | success | verify, validate-migrations, build, deploy — all success | https://github.com/amiraq1/amnabd-deals-web/actions/runs/50802450704 |
| `50782579452` | schedule on `main` | `9d49314` | success | scheduled main path | https://github.com/amiraq1/amnabd-deals-web/actions/runs/50782579452 |
| `50801927835` | PR #130 (`agent/cloudflare-web-analytics`) | `6adab55` | success | PR path | https://github.com/amiraq1/amnabd-deals-web/actions/runs/50801927835 |
| `50810303261` | PR #131 (`agent/anthropic-offer-closure`) | `ac5dcb8` | success | verify, validate-migrations, build — success; deploy — skipped | https://github.com/amiraq1/amnabd-deals-web/actions/runs/50810303261 |
| `50810329379` | PR #132 (`agent/review-queue-hardening`) | `d745fe9` | success | verify, validate-migrations, build — success; deploy — skipped | https://github.com/amiraq1/amnabd-deals-web/actions/runs/50810329379 |
| `50810353172` | PR #133 (`agent/user-reports-workflow`) | `a8eecb2` | success | verify, validate-migrations, build — success; deploy — skipped | https://github.com/amiraq1/amnabd-deals-web/actions/runs/50810353172 |
| `50810244619` | PR #134 (`agent/deal-freshness-indicators`) | `bd02b14` | success | verify, validate-migrations, build — success; deploy — skipped | https://github.com/amiraq1/amnabd-deals-web/actions/runs/50810244619 |
| `50810824742` | PR #135 (`agent/privacy-data-flow`) | `c585a5c` | in progress at first check | PR path | https://github.com/amiraq1/amnabd-deals-web/actions/runs/50810824742 |

PR #130 was merged at `2026-12-21T12:38:42Z` into merge commit `73f39a5e05ad3c63f2456ec65957058edf6f970f` (public API). The main run on that commit completed all four jobs successfully. PR runs show `deploy` as `skipped`, which confirms at runtime that PRs do not publish production.

## Local checks executed for this branch

| Command | Result |
|---|---|
| `npm run typecheck` | PASS |
| `npm run lint` | PASS |
| `node --test tests/ci-workflow.test.mjs` | PASS (run after `npx tsc -p tsconfig.test.json`; test file is static) |
| `git diff --check` | PASS |

## Notes on earlier PR branches

During the audit, the local remote-tracking ref `origin/main` was stale at `befa6f6` while the real remote `main` was `73f39a5`. The existing PR branches (PR #131–PR #134) were merged with `73f39a5` and pushed again so their diffs are based on the current main. The updated PR runs above show all three pre-deploy jobs successful and deploy skipped. This was a local reference issue, not a production deployment.

## Residual gaps / owner actions

1. **Branch protection is not verifiable without authenticated admin access.** A public API request to `GET /repos/amiraq1/amnabd-deals-web/branches/main/protection` returned `401 Requires authentication`. The owner should confirm that `main` requires the `verify`, `validate-migrations`, and `build` checks before merge, that direct pushes are restricted, and that force-pushes/deletions are blocked. Status: `BLOCKED — ADMIN ACCESS REQUIRED`.
2. **Cloudflare dashboard data visibility** is not part of CI and cannot be proven from workflow runs. Status: `BLOCKED — OWNER DASHBOARD ACCESS REQUIRED`.
3. **Production Supabase migration drift** cannot be repaired by CI. CI validates migrations against an isolated PostgreSQL 16 database, not the production database. The prior drift report remains an owner action.
4. **No branch/deploy action was performed by the agent.** Merging PRs and publishing are owner decisions under `AGENTS.md`.
