/**
 * Applies supabase/migrations/*.sql to the NEW Supabase database, in order, once each.
 *   npm run db:migrate
 *   npm run db:migrate:dry     what the ones not applied yet would change; nothing is saved (scripts/db/dryRun.ts)
 * Requires SUPABASE_DB_URL in .env (Project Settings → Database → Connection string).
 */
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import pg from 'pg';
import { describe, dryRun } from './db/dryRun';

dotenv.config();

// `npm run db:migrate --dry-run` (without a lone --) reaches a script only as an npm setting; it must never run for real
const DRY_RUN = process.argv.includes('--dry-run') || process.env.npm_config_dry_run === 'true';

const ORIGINAL_PROJECT_GUARD = process.env.ORIGINAL_SUPABASE_PROJECT_REF?.trim();

async function main() {
  const dbUrl = (process.env.SUPABASE_DB_URL || '').trim();
  if (!dbUrl || dbUrl.includes('[YOUR-PASSWORD]')) {
    throw new Error('SUPABASE_DB_URL is missing in .env (or still contains [YOUR-PASSWORD]).');
  }
  const apiUrl = (process.env.VITE_SUPABASE_URL || '').trim();
  const ref = apiUrl.match(/https:\/\/([a-z0-9]+)\.supabase\.co/)?.[1];
  if (ref && !dbUrl.includes(ref)) {
    throw new Error(`SUPABASE_DB_URL does not point at project "${ref}" from VITE_SUPABASE_URL. Refusing to run.`);
  }
  if (ORIGINAL_PROJECT_GUARD && dbUrl.includes(ORIGINAL_PROJECT_GUARD)) {
    throw new Error('SUPABASE_DB_URL points at the ORIGINAL project. Refusing to run.');
  }

  const dir = path.resolve('supabase/migrations');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();

  const local = /@(127\.0\.0\.1|localhost)[:/]/.test(dbUrl);   // a throw-away server (npm run db:test-server) has no SSL
  const client = new pg.Client({ connectionString: dbUrl, ssl: local ? false : { rejectUnauthorized: false } });
  await client.connect();
  console.log(`Connected to project ${ref ?? '(unknown)'}.`);

  if (DRY_RUN) {
    try {
      await showDryRun(client, dir, files);
    } finally {
      await client.end();
    }
    return;
  }

  await client.query(`
    create schema if not exists app_private;
    create table if not exists app_private.schema_migrations (
      name text primary key,
      applied_at timestamptz not null default now()
    );
  `);
  const { rows } = await client.query<{ name: string }>('select name from app_private.schema_migrations');
  const applied = new Set(rows.map((r) => r.name));

  for (const file of files) {
    if (applied.has(file)) {
      console.log(`  ✓ ${file} (already applied)`);
      continue;
    }
    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    process.stdout.write(`  → applying ${file} ... `);
    try {
      await client.query('begin');
      await client.query(sql);
      await client.query('insert into app_private.schema_migrations (name) values ($1)', [file]);
      await client.query('commit');
      console.log('done');
    } catch (err) {
      await client.query('rollback');
      console.log('FAILED');
      throw err;
    }
  }

  await client.end();
  console.log('All migrations applied.');
}

async function showDryRun(client: pg.Client, dir: string, files: string[]) {
  const { rows: [known] } = await client.query<{ yes: boolean }>(`select to_regclass('app_private.schema_migrations') is not null as yes`);
  const applied = new Set(known.yes ? (await client.query<{ name: string }>('select name from app_private.schema_migrations')).rows.map((r) => r.name) : []);
  const pending = files.filter((f) => !applied.has(f));
  if (!pending.length) {
    console.log('Every migration is already applied: nothing to try.');
    return;
  }
  console.log(`DRY RUN, nothing is saved. Not applied yet: ${pending.length}`);
  for (const f of pending) console.log(`  → ${f}`);
  const report = await dryRun({ query: (sql) => client.query(sql) as any, exec: (sql) => client.query(sql) }, dir, pending);
  console.log(`\n${describe(report).join('\n')}`);
  console.log('\nEverything was rolled back. Nothing changed. To apply: npm run db:migrate');
}

main().catch((err) => {
  console.error('\nMigration failed:', err.message || err);
  if (/ENOTFOUND|ENETUNREACH|EHOSTUNREACH/.test(String(err?.message))) {
    console.error(
      'Tip: the direct "db.<ref>.supabase.co" host is IPv6-only. Use the "Session pooler" connection\n' +
        'string instead (Project Settings → Database → Connection string → Session pooler).'
    );
  }
  process.exit(1);
});
