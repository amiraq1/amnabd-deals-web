import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildReportsTriage } from '../scripts/reports-triage.mjs';

test('reports triage groups valid rows and never echoes notes', () => {
  const secretNote = 'PRIVATE_NOTE_SHOULD_NEVER_APPEAR';
  const report = buildReportsTriage(
    [
      { deal_slug: 'deal-a', reason: 'expired', created_at: '2026-12-20T10:00:00Z', note: secretNote },
      { deal_slug: 'deal-a', reason: 'expired', created_at: '2026-12-19T10:00:00Z' },
      { deal_slug: 'deal-b', reason: 'broken_link', created_at: '2026-12-18T10:00:00Z' },
    ],
    { asOf: '2026-12-21' }
  );
  assert.equal(report.read_only, true);
  assert.equal(report.writes_performed, false);
  assert.equal(report.notes_included, false);
  assert.equal(report.checked_rows, 3);
  assert.equal(report.valid_rows, 3);
  assert.equal(report.invalid_rows, 0);
  assert.equal(report.rows_with_unexpected_or_ignored_fields, 1);
  assert.equal(report.by_reason.expired, 2);
  assert.equal(report.by_reason.broken_link, 1);
  assert.equal(report.deals_with_reports, 2);
  assert.equal(report.deals[0].deal_slug, 'deal-a');
  assert.equal(report.deals[0].total_reports, 2);
  assert.equal(report.deals[0].age_days_of_oldest, 1);
  assert.equal(report.deals[0].status, 'review needed');
  assert.doesNotMatch(JSON.stringify(report), new RegExp(secretNote));
});

test('reports triage flags invalid rows without inventing a deal or reason', () => {
  const report = buildReportsTriage(
    [
      { deal_slug: '../bad', reason: 'expired', created_at: '2026-12-20T10:00:00Z' },
      { deal_slug: 'deal-a', reason: 'other', created_at: '2026-12-20T10:00:00Z' },
      { deal_slug: 'deal-b', reason: 'expired', created_at: 'not-a-date' },
      { deal_slug: 'deal-c', reason: 'expired', created_at: '2027-01-20T10:00:00Z' },
      null,
    ],
    { asOf: '2026-12-21' }
  );
  assert.equal(report.valid_rows, 0);
  assert.equal(report.deals_with_reports, 0);
  assert.deepEqual(
    report.invalid_rows_detail.map((row) => row.reason),
    ['invalid_deal_slug', 'invalid_reason', 'invalid_created_at', 'future_created_at', 'invalid_row']
  );
  assert.equal(report.invalid_rows, 5);
});

test('reports triage rejects non-array input and invalid as-of dates', () => {
  assert.throws(() => buildReportsTriage({}, { asOf: '2026-12-21' }), /JSON array/);
  assert.throws(() => buildReportsTriage([], { asOf: '2026-02-30' }), /valid YYYY-MM-DD/);
});
