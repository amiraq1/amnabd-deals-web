import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

const { getReviewFreshness } = await import(
  pathToFileURL(join(process.env.AMN_TEST_BUILD_DIR, 'src/lib/reviewFreshness.js'))
);

const now = new Date('2026-12-21T12:00:00Z');

test('fresh verified review gets recently verified only with real review evidence', () => {
  const result = getReviewFreshness(
    { verdict: 'verified', reviewed_on: '2026-12-10' },
    { now }
  );
  assert.equal(result.state, 'recently_verified');
  assert.equal(result.verified, true);
  assert.equal(result.daysSinceReview, 11);
  assert.equal(result.reviewDate, '2026-12-10');
});

test('verified review older than 30 days is marked overdue, while exactly 30 days stays fresh', () => {
  assert.equal(
    getReviewFreshness({ verdict: 'verified', reviewed_on: '2026-11-21' }, { now }).state,
    'recently_verified'
  );
  const overdue = getReviewFreshness(
    { verdict: 'verified', reviewed_on: '2026-11-20' },
    { now }
  );
  assert.equal(overdue.state, 'verification_overdue');
  assert.equal(overdue.daysSinceReview, 31);
});

test('explicit negative or unsupported review never becomes verified', () => {
  const result = getReviewFreshness(
    {
      verdict: 'unsupported',
      verification_status: 'supported',
      reviewed_on: '2026-12-20',
      verified_on: '2026-12-20',
    },
    { now }
  );
  assert.equal(result.state, 'under_review');
  assert.equal(result.verified, false);
  assert.equal(result.daysSinceReview, 1);
});

test('missing, invalid, or future review dates stay under review without invented recency', () => {
  for (const reviewed_on of ['', '2026-02-30', 'not-a-date', '2026-12-25']) {
    const result = getReviewFreshness(
      { verdict: 'verified', reviewed_on, verified_on: null },
      { now }
    );
    assert.equal(result.state, 'under_review');
    assert.equal(result.daysSinceReview, null);
  }
});

test('older rows with no verified_on can still use a recent reviewed_on', () => {
  for (const verified_on of [null, undefined]) {
    const result = getReviewFreshness(
      { verdict: 'verified', reviewed_on: '2026-12-10', verified_on },
      { now }
    );
    assert.equal(result.state, 'recently_verified');
    assert.equal(result.reviewDate, '2026-12-10');
  }
});

test('malformed verified_on is not bypassed by a recent reviewed_on', () => {
  for (const verified_on of ['2026-02-30', 'not-a-date', '']) {
    const result = getReviewFreshness(
      { verdict: 'verified', reviewed_on: '2026-12-20', verified_on },
      { now }
    );
    assert.equal(result.state, 'under_review');
    assert.equal(result.verified, true);
    assert.equal(result.reviewDate, null);
    assert.equal(result.daysSinceReview, null);
  }
});

test('unknown conditions are surfaced without turning them into verified claims', () => {
  const result = getReviewFreshness(
    { verdict: 'verified', reviewed_on: '2026-12-10' },
    { now, unknownFields: ['eligibility.countries'] }
  );
  assert.equal(result.state, 'recently_verified');
  assert.equal(result.unknownConditions, true);
  assert.equal(
    getReviewFreshness(
      { verdict: 'verified', reviewed_on: '2026-12-10' },
      { now, unknownFields: [] }
    ).unknownConditions,
    false
  );
});

test('detail page renders review freshness badges with bilingual labels', () => {
  const page = readFileSync(join(process.cwd(), 'src/pages/DealDetailPage.tsx'), 'utf8');
  const component = readFileSync(
    join(process.cwd(), 'src/components/ReviewFreshnessBadges.tsx'),
    'utf8'
  );
  assert.match(page, /<ReviewFreshnessBadges[\s\S]*?review=\{deal\.review\}/);
  assert.match(page, /unknownFields=\{deal\.review\.unknown_fields\}/);
  for (const phrase of [
    'Recently verified',
    'Verification overdue',
    'Information under review',
    'Some conditions unknown',
    'تم التحقق مؤخرًا',
    'التحقق متأخر',
    'المعلومات قيد المراجعة',
    'بعض الشروط غير معلومة',
  ]) {
    assert.ok(component.includes(phrase), `missing badge label: ${phrase}`);
  }
});
