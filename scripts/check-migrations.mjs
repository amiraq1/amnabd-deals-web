import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MIGRATION_FILE_RE = /^(\d{14})_([a-z0-9_]+)\.sql$/;
const HISTORICAL_COMMENT_ONLY = new Set([
  '20261017074923_create_amnabd_deals_tables.sql',
]);

/**
 * Strip SQL comments and string/dollar-quoted literals so structural checks
 * only inspect top-level SQL tokens. Returns { stripped, errors }.
 */
export function scanSqlStructure(sql, filename = 'migration.sql') {
  const errors = [];
  let out = '';
  let i = 0;
  const n = sql.length;

  while (i < n) {
    const ch = sql[i];
    const next = sql[i + 1];

    // Git merge conflict markers anywhere in file
    if (
      (i === 0 || sql[i - 1] === '\n') &&
      (sql.startsWith('<<<<<<<', i) ||
        sql.startsWith('=======', i) ||
        sql.startsWith('>>>>>>>', i))
    ) {
      errors.push(`${filename}: git conflict marker detected at offset ${i}`);
      break;
    }

    // Line comment --
    if (ch === '-' && next === '-') {
      const nl = sql.indexOf('\n', i + 2);
      i = nl === -1 ? n : nl + 1;
      out += '\n';
      continue;
    }

    // Block comment /* ... */
    if (ch === '/' && next === '*') {
      const end = sql.indexOf('*/', i + 2);
      if (end === -1) {
        errors.push(`${filename}: unclosed block comment /* starting at offset ${i}`);
        break;
      }
      i = end + 2;
      out += ' ';
      continue;
    }

    // Single-quoted string '...'
    if (ch === "'") {
      i += 1;
      let closed = false;
      while (i < n) {
        if (sql[i] === "'" && sql[i + 1] === "'") {
          i += 2;
          continue;
        }
        if (sql[i] === "'") {
          i += 1;
          closed = true;
          break;
        }
        i += 1;
      }
      if (!closed) {
        errors.push(`${filename}: unclosed single-quoted string literal`);
        break;
      }
      out += " '' ";
      continue;
    }

    // Dollar-quoted string $tag$...$tag$ or $$...$$
    if (ch === '$') {
      const tagMatch = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(i));
      if (tagMatch) {
        const tag = tagMatch[0];
        const end = sql.indexOf(tag, i + tag.length);
        if (end === -1) {
          errors.push(`${filename}: unclosed dollar-quoted block ${tag}`);
          break;
        }
        i = end + tag.length;
        out += ' $$ ';
        continue;
      }
    }

    out += ch;
    i += 1;
  }

  return { stripped: out, errors };
}

export function validateMigrationSql(sql, filename) {
  const errors = [];
  const { stripped, errors: scanErrors } = scanSqlStructure(sql, filename);
  errors.push(...scanErrors);

  // Detect stray markdown/artifact tokens such as *** or ``` outside comments/strings
  if (/\*\*\*|```/.test(stripped)) {
    errors.push(`${filename}: invalid stray artifact token (*** or \`\`\`) outside SQL comments/strings`);
  }

  const trimmed = stripped.trim();
  if (!HISTORICAL_COMMENT_ONLY.has(filename)) {
    if (!trimmed) {
      errors.push(`${filename}: migration contains no executable SQL statements`);
    } else if (!trimmed.endsWith(';')) {
      errors.push(`${filename}: executable SQL must end with a semicolon`);
    }
  }

  // Check balanced BEGIN / COMMIT transaction blocks (excluding plpgsql BEGIN inside $$)
  const beginCount = (stripped.match(/\bbegin\s*;/gi) || []).length;
  const commitCount = (stripped.match(/\bcommit\s*;/gi) || []).length;
  if (beginCount !== commitCount) {
    errors.push(
      `${filename}: unbalanced transaction statements (BEGIN: ${beginCount}, COMMIT: ${commitCount})`
    );
  }

  // Enforce safe search_path on SECURITY DEFINER functions for migrations after
  // 20261026130000 (which was later hardened by 20261119190000).
  const isLegacyClaimsMigration = filename === '20261026130000_deal_claims_and_evidence.sql';
  if (
    !isLegacyClaimsMigration &&
    /security\s+definer/i.test(stripped) &&
    /set\s+search_path\s*=\s*public\b/i.test(stripped)
  ) {
    errors.push(`${filename}: SECURITY DEFINER function must not set search_path = public`);
  }

  return errors;
}

export function validateMigrationsDirectory(dir = join(process.cwd(), 'supabase', 'migrations')) {
  const files = readdirSync(dir)
    .filter((name) => name.endsWith('.sql'))
    .sort();

  const errors = [];
  if (files.length === 0) {
    errors.push('No SQL migration files found');
    return { files, errors };
  }

  let prevTimestamp = '';
  for (const file of files) {
    const match = MIGRATION_FILE_RE.exec(file);
    if (!match) {
      errors.push(`${file}: filename must match YYYYMMDDHHMMSS_description.sql`);
      continue;
    }
    const timestamp = match[1];
    if (timestamp <= prevTimestamp) {
      errors.push(`${file}: migration timestamp ${timestamp} is not strictly greater than ${prevTimestamp}`);
    }
    prevTimestamp = timestamp;

    const sql = readFileSync(join(dir, file), 'utf8');
    errors.push(...validateMigrationSql(sql, file));
  }

  return { files, errors };
}

const isCli =
  process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isCli) {
  const { files, errors } = validateMigrationsDirectory();
  if (errors.length > 0) {
    for (const err of errors) console.error(`ERROR: ${err}`);
    process.exit(1);
  }
  console.log(`PASS migrations: ${files.length} migration file(s) validated in strict order.`);
}
