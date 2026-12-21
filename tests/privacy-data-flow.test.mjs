import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const read = (path) => readFileSync(join(process.cwd(), path), 'utf8');

test('CSP permits only local and data images after removing unused remote icon hosts', () => {
  const html = read('index.html');
  const policy =
    html.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i)?.[1] ?? '';
  assert.ok(policy.includes("img-src 'self' data:;"), 'img-src stays local');
  assert.doesNotMatch(policy, /simpleicons\.org|google\.com\/s2\//);
  assert.equal(
    (html.match(/static\.cloudflareinsights\.com\/beacon\.min\.js/g) ?? []).length,
    1,
    'beacon remains present exactly once'
  );
});

test('privacy policy discloses the service worker cache in both languages', () => {
  const policy = read('src/pages/PrivacyPolicyPage.tsx');
  assert.match(policy, /يخزّن عامل الخدمة \(Service Worker\)/);
  assert.match(policy, /The service worker caches static site files/);
  assert.match(policy, /does not cache Supabase responses/);
  assert.match(policy, /لا يخزّن استجابات Supabase/);
});

test('data flow map exists with every required column and key data destinations', () => {
  const path = join(process.cwd(), 'docs/privacy-data-flow-map.md');
  assert.ok(existsSync(path));
  const map = read('docs/privacy-data-flow-map.md');
  for (const heading of [
    'Data',
    'Collected?',
    'Source',
    'Destination',
    'Purpose',
    'Retention',
    'Disclosed',
  ]) {
    assert.ok(map.includes(`| ${heading}`), `missing column ${heading}`);
  }
  for (const destination of [
    '`localStorage`',
    '`sessionStorage`',
    'Supabase',
    'GitHub Pages',
    'Cloudflare DNS',
    'cloudflareinsights.com/cdn-cgi/rum',
    'Service worker static cache',
  ]) {
    assert.ok(map.includes(destination), `missing destination ${destination}`);
  }
  assert.match(map, /Not defined in code or policy/);
  assert.match(map, /90-day retention proposal requires owner approval/);
  assert.match(map, /legal review is still required/);
});

test('stored report cooldown and draft behavior match the documented flow', () => {
  const reports = read('src/lib/dealReports.ts');
  const box = read('src/components/ReportDealBox.tsx');
  assert.ok(reports.includes("const REPORT_STORAGE_KEY = 'amnabd_reported_slugs_v1'"));
  assert.ok(reports.includes('const COOLDOWN_MS = 24 * 60 * 60 * 1000'));
  assert.ok(reports.includes('slice(0, 280)'));
  assert.ok(reports.includes('AbortSignal.timeout(8000)'));
  assert.ok(reports.includes('if (!response.ok)'));
  assert.ok(box.includes('amnabd:report-draft:${dealSlug}'));
  assert.ok(box.includes('sessionStorage.removeItem(draftKey)'));
});
