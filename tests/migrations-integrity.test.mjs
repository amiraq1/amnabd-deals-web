import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  validateMigrationSql,
  validateMigrationsDirectory,
} from '../scripts/check-migrations.mjs';

test('all repository supabase migrations pass syntax, ordering, and security checks', () => {
  const { files, errors } = validateMigrationsDirectory();
  assert.ok(files.length >= 10, 'expected at least 10 migration files');
  assert.deepEqual(errors, []);
});

test('migration validator rejects trailing *** artifact tokens', () => {
  const badSql = `
    alter function public.claim_is_publishable(uuid)
      set search_path = pg_catalog;
    ***
  `;
  const errors = validateMigrationSql(badSql, '20261119190000_bad.sql');
  assert.ok(errors.some((e) => e.includes('***')));
});

test('migration validator rejects unclosed dollar quotes and conflict markers', () => {
  const unclosed = `create function f() returns void language sql as $$ select 1;`;
  assert.ok(validateMigrationSql(unclosed, '20261120000000_unclosed.sql').length > 0);

  const conflict = `<<<<<<< HEAD\nselect 1;\n=======\nselect 2;\n>>>>>>> branch\n`;
  assert.ok(
    validateMigrationSql(conflict, '20261120000001_conflict.sql').some((e) =>
      e.includes('conflict marker')
    )
  );
});

test('migration validator rejects SECURITY DEFINER with search_path = public', () => {
  const unsafe = `
    create function public.bad() returns trigger language plpgsql
    security definer set search_path = public as $$ begin return new; end; $$;
  `;
  assert.ok(
    validateMigrationSql(unsafe, '20261120000002_unsafe.sql').some((e) =>
      e.includes('search_path = public')
    )
  );
});
