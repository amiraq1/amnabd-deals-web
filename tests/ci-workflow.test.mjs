import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const read = (path) => readFileSync(join(process.cwd(), path), 'utf8');
const workflow = read('.github/workflows/deploy.yml');
const packageJson = JSON.parse(read('package.json'));

test('workflow runs verify/migrations on PRs and only main deploys production', () => {
  assert.match(workflow, /^on:\s*$/m);
  assert.match(workflow, /pull_request:/);
  assert.match(workflow, /branches: \[main\]/);
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /schedule:/);
  assert.match(workflow, /^permissions:\s*\n\s+contents: read/m);
  assert.match(
    workflow,
    /deploy:\s*\n\s+needs: build\s*\n\s+if: github\.ref == 'refs\/heads\/main' && github\.event_name != 'pull_request'/
  );
  assert.match(
    workflow,
    /upload-pages-artifact@[^\n]+\n\s+if: github\.ref == 'refs\/heads\/main' && github\.event_name != 'pull_request'/
  );
  assert.doesNotMatch(workflow, /continue-on-error|pull_request_target/);
});

test('verify gate covers typecheck, lint, tests, migrations, build env, audit and whitespace', () => {
  for (const command of [
    'npm ci',
    'npm run typecheck',
    'npm run lint',
    'npm test',
    'npm run test:migrations',
    'npm run test:build-env',
    'npm audit --audit-level=high',
    'git diff --check HEAD^1 HEAD',
    'git show --check --format= HEAD',
  ]) {
    assert.ok(workflow.includes(command), `verify/critical step missing: ${command}`);
  }
  assert.match(workflow, /fetch-depth: 0/);
});

test('PR builds use synthetic fixtures while production secrets stay on main', () => {
  for (const fixture of [
    'https://audit-fixture.supabase.co',
    'sb_publishable_AUDIT_FIXTURE_NOT_A_REAL_KEY_0001',
    'SEO_PARITY_SOURCE',
    "'snapshot'",
    'npm run build && node scripts/verify-dist.mjs',
    'npm run test:bundle',
  ]) {
    assert.ok(workflow.includes(fixture), `fixture/build guard missing: ${fixture}`);
  }
  assert.match(
    workflow,
    /Validate production secrets on main\s*\n\s+if: github\.ref == 'refs\/heads\/main' && github\.event_name != 'pull_request'/
  );
  assert.match(workflow, /VITE_SUPABASE_URL: \$\{\{ github\.event_name == 'pull_request' && 'https:\/\/audit-fixture\.supabase\.co' \|\| secrets\.VITE_SUPABASE_URL \}\}/);
  assert.match(workflow, /VITE_SUPABASE_ANON_KEY: \$\{\{ github\.event_name == 'pull_request' && 'sb_publishable_AUDIT_FIXTURE_NOT_A_REAL_KEY_0001' \|\| secrets\.VITE_SUPABASE_ANON_KEY \}\}/);
  assert.match(packageJson.scripts.postbuild, /verify-pwa\.mjs/);
  assert.match(packageJson.scripts.build, /vite build/);
});

test('migrations apply in an isolated PostgreSQL service and function hardening is checked', () => {
  assert.match(workflow, /image: postgres:16-alpine/);
  assert.match(workflow, /ON_ERROR_STOP=1/);
  assert.match(workflow, /for f in \$\(ls -1 supabase\/migrations\/\*\.sql \| sort\)/);
  assert.match(workflow, /deal_reports_throttle/);
  assert.match(workflow, /search_path=pg_catalog/);
  assert.match(workflow, /anon must not have EXECUTE on deal_reports_throttle/);
});

test('deployment checks real routes after deploy and all actions are SHA-pinned', () => {
  assert.match(
    workflow,
    /uses: actions\/deploy-pages@[^\n]+\n[\s\S]*Verify direct deployed routes[\s\S]*node scripts\/check-deployed-routes\.mjs/
  );
  for (const line of workflow.split('\n').filter((line) => /^\s*-?\s*uses:/.test(line))) {
    assert.match(line, /uses:\s+[\w.-]+\/[\w.-]+@[a-f0-9]{40}(\s+#.*)?$/, `unpinned action: ${line.trim()}`);
  }
});
