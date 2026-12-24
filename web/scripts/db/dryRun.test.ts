/**
 * The dry run of the migrations (npm run db:migrate:dry) says what they really do and keeps nothing — npm run test:db
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { PGlite } from '@electric-sql/pglite';
import { createTestDb, MIGRATIONS_DIR, TestDb } from './harness';
import { Connection, describe, dryRun, DryRunReport } from './dryRun';

const MIGRATION = '20261231180000_dynamic_config_model.sql';
const connection = (db: PGlite): Connection => ({ query: (sql) => db.query(sql) as any, exec: (sql) => db.exec(sql) });

let t: TestDb;
let dir: string;
let tried: DryRunReport;
let again: DryRunReport;

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dry-run-'));
  t = await createTestDb({
    migration: MIGRATION,
    run: async (db) => {
      await db.exec(`update public.curriculum_levels set tournament_day = 'friday' where level_number = 8;`);
      tried = await dryRun(connection(db), MIGRATIONS_DIR, [MIGRATION]);
      again = await dryRun(connection(db), MIGRATIONS_DIR, [MIGRATION]);
    },
  });
});
after(async () => {
  await t.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

/** A migration file of this test only. */
function file(name: string, sql: string): string {
  fs.writeFileSync(path.join(dir, name), sql);
  return name;
}
const count = async (table: string) => (await t.db.query<{ n: number }>(`select count(*)::int n from ${table}`)).rows[0].n;

test('it reports what the migration then really did', async () => {
  const rows = Object.fromEntries(tried.rowChanges.map((c) => [c.table, c.after]));
  assert.deepEqual(Object.keys(rows).sort(), ['public.academy_config_versions', 'public.audit_logs']);
  // the database then gets every later migration too: class kind (20261231250000, 2026-12-23) adds one version and its audit row
  const later: Record<string, number> = { 'public.academy_config_versions': 1, 'public.audit_logs': 1 };
  for (const [table, expected] of Object.entries(rows)) assert.equal(await count(table), Number(expected) + (later[table] ?? 0), table);

  const engine = (await t.db.query<{ c: any }>(`select public.engine_config_json() c`)).rows[0].c;
  const change = (at: string) => tried.config.find((c) => c.path === at);
  assert.equal(change('version')!.after, String(Number(engine.version) - 1));        // (class kind's version came after it)
  assert.deepEqual(change('levels.8.tournament_day'), { path: 'levels.8.tournament_day', before: '"friday"', after: '"none"' });
  assert.equal(change('coach_rules.max_parallel_classes')!.before, undefined, 'a new setting');
  assert.equal(tried.config.filter((c) => c.after === undefined).length, 0, 'no setting goes away');
  assert.deepEqual(tried.valueChanges['public.curriculum_levels'], ['tournament_day']);
  assert.ok(tried.newColumns['public.curriculum_levels'].includes('short_code'));
  assert.deepEqual(tried.problems, {});
});

test('it keeps nothing: a second dry run finds everything as it was', () => {
  assert.deepEqual(again, tried);
});

test('in plain words, one line for the same setting of every level, and never a person', async () => {
  const coach = await t.createAccount({ role: 'coach', username: 'zz_dry_run', fullName: 'Zz dry run' });
  const key = (await t.db.query<{ k: string }>(`select engine_key k from public.coach_scheduling where profile_id = $1`, [coach])).rows[0]?.k;
  assert.ok(key, 'the coach has a key in the engine');
  const report = await dryRun(connection(t.db), dir, [file('1.sql', `
    update public.academy_settings set coordinator_profile_id = '${coach}', monthly_quota = 8 where id = 1;
    update public.curriculum_levels set isolated = not isolated;
    create table public.zz_new (id int); insert into public.zz_new values (1), (2);
    alter table public.academy_config_versions drop column academy_id;
  `)]);
  const text = describe(report).join('\n');
  assert.match(text, /New tables:\n {2}public\.zz_new/);
  assert.match(text, /REMOVED columns:\n {2}public\.academy_config_versions: academy_id/);
  assert.match(text, /changed {2}scheduling\.monthly_quota = 12 → 8/);
  assert.equal(text.match(/levels\.\*\.isolated/g)?.length, 1);
  assert.match(text, /coordinator_key = \(not shown\)/);
  assert.ok(!text.includes(key) && !text.includes(coach), 'the report shows a person');
  assert.equal(report.rowsAfter - report.rowsBefore >= 2, true);
  assert.equal((await t.db.query<{ yes: boolean }>(`select to_regclass('public.zz_new') is null yes`)).rows[0].yes, true);
});

test('a table this login can not read completely is named, not counted wrongly and not a reason to stop', async () => {
  await t.db.exec(`
    create role zz_login nologin bypassrls;
    grant usage on schema public, scheduler, app_private to zz_login;
    grant select on all tables in schema public, scheduler, app_private to zz_login;
    revoke select on public.private_notes from zz_login;
    grant execute on all functions in schema public to zz_login;
  `);
  try {
    await t.db.exec('set role zz_login');
    assert.deepEqual((await dryRun(connection(t.db), dir, [file('1.sql', 'select 1;')])).notCompared, ['public.private_notes']);
    await t.db.exec('reset role; alter role zz_login nobypassrls; grant select on public.private_notes to zz_login; set role zz_login');
    const report = await dryRun(connection(t.db), dir, [file('1.sql', 'select 1;')]);
    assert.ok(report.notCompared.includes('public.private_notes'), 'row security would hide notes from the count');
    assert.match(describe(report).join('\n'), /NOT compared, this login can not read all of it:\n(.*\n)* {2}public\.private_notes/);
    assert.deepEqual([report.rowChanges, report.newTables, report.removedTables], [[], [], []]);
  } finally {
    await t.db.exec('reset role; drop owned by zz_login; drop role zz_login;');
  }
  assert.deepEqual(tried.notCompared, []);
});

test('a file that would fail is named, and nothing is kept', async () => {
  const levels = await count('public.curriculum_levels');
  await assert.rejects(dryRun(connection(t.db), dir, [
    file('1.sql', `create table public.zz_first (id int);`), file('2.sql', `delete from public.curriculum_levels; select 1 / 0;`),
  ]), /^Error: 2\.sql would fail: /);
  assert.equal(await count('public.curriculum_levels'), levels);
  assert.equal((await t.db.query<{ yes: boolean }>(`select to_regclass('public.zz_first') is null yes`)).rows[0].yes, true);
});

test('a migration after which the configuration can not be read is reported, and nothing is kept', async () => {
  const sql = `alter table public.academy_slot_windows drop column academy_id;`;
  await assert.rejects(dryRun(connection(t.db), dir, [file('1.sql', sql)]), /can't be read afterwards: .*academy_id/);
  assert.ok((await t.db.query<{ c: any }>(`select public.engine_config_json() c`)).rows[0].c.hours.length, 'it can be read again');
});

test('two opening windows of one weekday are two settings, and the same change of every weekday is one line', async () => {
  const r = await dryRun(connection(t.db), dir, [file('1.sql', `update public.academy_slot_windows set active = true where name = 'Morning';`)]);
  assert.equal(r.config.filter((c) => /^windows\.\d Morning\.active$/.test(c.path)).length, 6);
  assert.ok(describe(r).includes('  changed  windows.*.active = false → true'), describe(r).join('\n'));
});

test('a file that saves by itself is refused before anything runs', async () => {
  await assert.rejects(dryRun(connection(t.db), dir, [
    file('1.sql', `create table public.zz_kept (id int);`), file('2.sql', `select 1;\ncommit;`),
  ]), /2\.sql saves by itself/);
  assert.equal((await t.db.query<{ yes: boolean }>(`select to_regclass('public.zz_kept') is null yes`)).rows[0].yes, true);
});
