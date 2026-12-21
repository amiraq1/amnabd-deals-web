// Local, read-only triage for an owner-authorized deal_reports export.
// It never connects to the network, never reads credentials, and never prints
// report note text or other user-supplied fields. Keep the export out of git.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const DAY_MS = 24 * 60 * 60 * 1000;
const VALID_REASONS = new Set(['expired', 'card_changed', 'terms_changed', 'broken_link']);
const ALLOWED_FIELDS = new Set(['deal_slug', 'reason', 'created_at']);

function asOfDate(value) {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const ms = Date.parse(`${value}T00:00:00.000Z`);
    if (Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value) return value;
  }
  throw new TypeError('asOf must be a valid YYYY-MM-DD calendar day.');
}

function validSlug(value) {
  return (
    typeof value === 'string' &&
    value.trim().length >= 2 &&
    value.trim().length <= 120 &&
    !/[/\\?#]/.test(value) &&
    !Array.from(value).some((char) => char.charCodeAt(0) <= 32 || char.charCodeAt(0) === 127)
  );
}

function validCreatedAt(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const text = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(text)) {
    return null;
  }
  const ms = Date.parse(text);
  return Number.isFinite(ms) ? ms : null;
}

/** Build a metadata-only triage summary. Notes are ignored and never echoed. */
export function buildReportsTriage(input, { asOf = new Date().toISOString().slice(0, 10) } = {}) {
  if (!Array.isArray(input)) throw new TypeError('Reports export must be a JSON array.');
  const reportDay = asOfDate(asOf);
  const reportDayMs = Date.parse(`${reportDay}T00:00:00.000Z`);
  const byDeal = new Map();
  const invalid = [];
  const byReason = Object.fromEntries([...VALID_REASONS].map((reason) => [reason, 0]));
  let validRows = 0;
  let unexpectedFieldRows = 0;

  for (const row of input) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      invalid.push({ reason: 'invalid_row' });
      continue;
    }
    if (Object.keys(row).some((key) => !ALLOWED_FIELDS.has(key))) unexpectedFieldRows += 1;

    const slug = typeof row.deal_slug === 'string' ? row.deal_slug.trim() : '';
    if (!validSlug(slug)) {
      invalid.push({ reason: 'invalid_deal_slug' });
      continue;
    }
    if (!VALID_REASONS.has(row.reason)) {
      invalid.push({ reason: 'invalid_reason', deal_slug: slug });
      continue;
    }
    const createdMs = validCreatedAt(row.created_at);
    if (createdMs === null) {
      invalid.push({ reason: 'invalid_created_at', deal_slug: slug });
      continue;
    }
    if (createdMs > reportDayMs + DAY_MS) {
      invalid.push({ reason: 'future_created_at', deal_slug: slug });
      continue;
    }

    validRows += 1;
    byReason[row.reason] += 1;
    const current = byDeal.get(slug) ?? {
      deal_slug: slug,
      total_reports: 0,
      reasons: Object.fromEntries([...VALID_REASONS].map((reason) => [reason, 0])),
      oldest_created_at: row.created_at.trim(),
      newest_created_at: row.created_at.trim(),
      age_days_of_oldest: 0,
      status: 'review needed',
    };
    current.total_reports += 1;
    current.reasons[row.reason] += 1;
    if (createdMs < Date.parse(current.oldest_created_at)) current.oldest_created_at = row.created_at.trim();
    if (createdMs > Date.parse(current.newest_created_at)) current.newest_created_at = row.created_at.trim();
    current.age_days_of_oldest = Math.max(
      0,
      Math.floor((reportDayMs - Date.parse(current.oldest_created_at)) / DAY_MS)
    );
    byDeal.set(slug, current);
  }

  const deals = [...byDeal.values()].sort(
    (a, b) =>
      b.total_reports - a.total_reports ||
      Date.parse(a.oldest_created_at) - Date.parse(b.oldest_created_at) ||
      a.deal_slug.localeCompare(b.deal_slug)
  );

  return {
    generated_for: reportDay,
    read_only: true,
    writes_performed: false,
    notes_included: false,
    checked_rows: input.length,
    valid_rows: validRows,
    invalid_rows: invalid.length,
    rows_with_unexpected_or_ignored_fields: unexpectedFieldRows,
    by_reason: byReason,
    deals_with_reports: deals.length,
    deals,
    invalid_rows_detail: invalid,
    safety_note:
      'Notes and other user-supplied fields are ignored and never echoed. This tool does not connect to Supabase and does not change offer or report data.',
  };
}

function readArgs(args) {
  let inputPath = null;
  let asOf = new Date().toISOString().slice(0, 10);
  const jsonIndex = args.indexOf('--json');
  const clean = jsonIndex >= 0 ? args.filter((arg) => arg !== '--json') : args;
  for (let index = 0; index < clean.length; index += 1) {
    const arg = clean[index];
    if (arg === '--input') {
      inputPath = clean[index + 1] ?? null;
      index += 1;
    } else if (arg === '--as-of') {
      asOf = clean[index + 1] ?? '';
      index += 1;
    } else {
      throw new Error('Usage: npm run reports:triage -- --input <export.json> [--as-of YYYY-MM-DD]');
    }
  }
  if (!inputPath) throw new Error('Usage: npm run reports:triage -- --input <export.json> [--as-of YYYY-MM-DD]');
  return { inputPath, asOf };
}

async function main() {
  try {
    const { inputPath, asOf } = readArgs(process.argv.slice(2));
    const parsed = JSON.parse(readFileSync(resolve(inputPath), 'utf8'));
    const report = buildReportsTriage(parsed, { asOf });
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } catch (error) {
    console.error(`reports:triage: ${error?.message ?? 'invalid input'}`);
    process.exitCode = 1;
  }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isMain) main();

export { DAY_MS };
