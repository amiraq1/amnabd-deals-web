import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const root = process.cwd();
const updateSql = readFileSync(
  join(root, 'supabase/updates/2026-12-21-correct-anthropic-starter-credit.sql'),
  'utf8'
);
const catalog = JSON.parse(readFileSync(join(root, 'scripts/deals-catalog.json'), 'utf8'));
const items = catalog['@graph'].find((entry) => entry['@type'] === 'ItemList').itemListElement;

function parseCorrections(sql) {
  const match = sql.match(/\$corrections\$\s*([\s\S]*?)\s*\$corrections\$::jsonb/);
  assert.ok(match, 'owner update must include the corrections JSON payload');
  return JSON.parse(match[1]);
}

const rows = parseCorrections(updateSql);
const bySlug = new Map(rows.map((row) => [row.slug, row]));

test('owner update corrects both Anthropic records against the official pricing FAQ', () => {
  for (const slug of ['anthropic-api-starter-credit', 'claude-api-free-trial-credits-new-users']) {
    const row = bySlug.get(slug);
    assert.ok(row, `missing correction for ${slug}`);
    assert.equal(row.status, 'expired');
    assert.equal(row.review.offer_status, 'expired');
    assert.equal(row.review.verdict, 'unsupported');
    assert.equal(row.review.verification_status, 'unsupported');
    assert.equal(row.review.verified_on, null);
    assert.equal(row.review.reviewed_on, '2026-12-21');
    assert.equal(row.pricing.offer_price, null);
    assert.deepEqual(row.benefits, []);
    assert.deepEqual(row.eligibility.countries, { status: 'unknown', values: [] });
    assert.deepEqual([...row.review.unknown_fields].sort(), [
      'eligibility.applicant_type',
      'eligibility.card_required',
      'eligibility.countries',
      'eligibility.new_account',
      'eligibility.open_to_all',
      'eligibility.phone_required',
      'pricing.billing_cycle',
      'registration.credit_validity',
      'registration.deadline',
    ]);
    assert.match(row.description_en, /no free tier or self-serve trial/i);
    assert.match(row.description_en, /new accounts do not include free credits/i);
    assert.match(row.description_en, /Iraq is listed among API-supported regions/i);
    assert.match(row.description_en, /\$5 USD minimum purchase/i);
    assert.doesNotMatch(row.description_en, /new users receive/i);
    assert.doesNotMatch(row.description_ar, /يحصلون على قدر صغير/i);

    const urls = row.official_sources.map((source) => source.url);
    assert.ok(urls.includes('https://platform.claude.com/docs/en/about-claude/pricing'));
    assert.ok(urls.includes('https://platform.claude.com/docs/en/api/supported-regions'));
    assert.ok(urls.every((url) => url.startsWith('https://')));
    const pricingEvidence = row.official_sources
      .flatMap((source) => source.claims.map((claim) => claim.evidence))
      .join('\n');
    assert.match(pricingEvidence, /no free tier or self-serve trial/i);
    assert.match(pricingEvidence, /don’t include free credits/i);
    assert.match(pricingEvidence, /Accessed 2026-12-21/);
  }
});

test('owner update only updates existing rows and performs no insert or delete', () => {
  assert.match(updateSql, /update\s+public\.deals\s+as\s+d/i);
  assert.match(updateSql, /where\s+d\.slug\s*=\s*c\.slug\s+returning\s+d\.slug/i);
  assert.doesNotMatch(updateSql, /\binsert\s+into\b/i);
  assert.doesNotMatch(updateSql, /\bdelete\s+from\b/i);
  assert.doesNotMatch(updateSql, /\btruncate\b/i);
  assert.doesNotMatch(updateSql, /\balter\s+table\b/i);
});

test('owner update aborts unless it updates exactly the two existing rows', () => {
  assert.equal(rows.length, 2);
  assert.equal(bySlug.size, 2);
  assert.deepEqual([...bySlug.keys()].sort(), [
    'anthropic-api-starter-credit',
    'claude-api-free-trial-credits-new-users',
  ]);
  assert.match(updateSql, /\bbegin\s*;/i);
  assert.match(updateSql, /\bdo\s+\$guard\$/i);
  assert.match(updateSql, /updated as\s*\([\s\S]*\breturning\s+d\.slug/i);
  assert.match(updateSql, /updated_rows\s*<>\s*2/i);
  assert.match(updateSql, /raise exception/i);
  assert.match(updateSql, /\bcommit\s*;/i);
  assert.ok(updateSql.indexOf('do $guard$') < updateSql.indexOf('update public.deals'));
  assert.ok(updateSql.indexOf('raise exception') < updateSql.indexOf('end\n$guard$'));
});

test('reviewed SEO catalog no longer publishes the contradicted free-trial claim', () => {
  const item = items.find((entry) =>
    entry.url.endsWith('/deal/claude-api-free-trial-credits-new-users')
  );
  assert.ok(item, 'catalog item must remain present so parity checks stay stable');
  assert.match(item.name, /No Free Trial Credits/i);
  assert.match(item.description, /no free tier or self-serve trial/i);
  assert.match(item.description, /new accounts do not include free credits/i);
  assert.match(item.description, /Paid credits start at a \$5 USD minimum purchase/i);
  assert.match(item.description, /Checked 2026-12-21/);
  assert.doesNotMatch(item.description, /new users receive a small amount/i);
});
