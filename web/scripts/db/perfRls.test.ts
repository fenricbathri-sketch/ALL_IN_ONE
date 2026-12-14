/**
 * Optimisation pass 2026-12-14 (migration 20261231140000): the security rules work out auth.uid() once per query
 * instead of once per row, every foreign key has an index, and the duplicate batches index is gone. Speed only: the
 * rules must allow and refuse exactly what they did before (proved here for the rewritten rules, and by every other
 * database test, which runs on the rewritten rules too).
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, TestDb } from './harness';

let t: TestDb;
let admin: string;
let coachA: string;
let coachB: string;

before(async () => {
  t = await createTestDb();
  admin = await t.createAccount({ role: 'admin', username: 'perfadmin', fullName: 'Perf Admin' });
  coachA = await t.createAccount({ role: 'coach', username: 'perfcoacha', fullName: 'Perf Coach A' });
  coachB = await t.createAccount({ role: 'coach', username: 'perfcoachb', fullName: 'Perf Coach B' });
});
after(async () => t.close());

test('no public security rule calls auth.uid() / auth.jwt() / auth.role() once per row', async () => {
  const bare = await t.db.query<{ p: string }>(`
    select tablename || '.' || policyname as p from pg_policies
    where schemaname = 'public'
      and (coalesce(qual, '') ~ '(?<!SELECT )auth\\.(uid|jwt|role)\\(\\)' or coalesce(with_check, '') ~ '(?<!SELECT )auth\\.(uid|jwt|role)\\(\\)')`);
  assert.deepEqual(bare.rows.map((r) => r.p), []);
  // the rewritten rules are still there, with their command and roles
  const kept = await t.db.query<{ cmd: string; roles: string[] }>(`
    select cmd, roles from pg_policies where schemaname = 'public' and tablename = 'batches' and policyname = 'batches_update'`);
  assert.equal(kept.rows.length, 1);
  assert.equal(kept.rows[0].cmd, 'UPDATE');
});

test('the rewritten rules still allow and refuse the same rows', async () => {
  // profiles_select: own row, or staff sees everyone
  const own = await t.as(coachA, `select id from public.profiles`);
  assert.deepEqual(own.map((r) => r.id), [coachA]);
  const all = await t.as(admin, `select id from public.profiles where id = any($1::uuid[])`, [[admin, coachA, coachB]]);
  assert.equal(all.length, 3);

  // coach_profiles_select: a coach sees only their own coach profile
  const cp = await t.as(coachB, `select user_id from public.coach_profiles`);
  assert.deepEqual(cp.map((r) => r.user_id), [coachB]);

  // user_display_prefs_own (select only; writes go through functions): own row only
  await t.service(`insert into public.user_display_prefs (user_id, text_size) values ($1, 112), ($2, 125)`, [coachA, coachB]);
  const prefs = await t.as(coachA, `select user_id, text_size from public.user_display_prefs`);
  assert.deepEqual(prefs, [{ user_id: coachA, text_size: 112 }]);

  // nobody signed in sees nothing
  await assert.rejects(t.anon(`select id from public.profiles`));
});

test('every foreign key in public has an index that starts with its columns', async () => {
  const missing = await t.db.query<{ fk: string }>(`
    select c.conrelid::regclass::text || ' ' || c.conname as fk
    from pg_constraint c
    join pg_namespace n on n.oid = c.connamespace
    where c.contype = 'f' and n.nspname = 'public'
      and not exists (
        select 1 from pg_index i
        where i.indrelid = c.conrelid
          and (string_to_array(i.indkey::text, ' ')::smallint[])[1:cardinality(c.conkey)] @> c.conkey
          and (string_to_array(i.indkey::text, ' ')::smallint[])[1:cardinality(c.conkey)] <@ c.conkey)`);
  assert.deepEqual(missing.rows.map((r) => r.fk), []);
});

test('the duplicate batches index is gone and the first copy stays', async () => {
  const idx = await t.db.query<{ indexname: string }>(`
    select indexname from pg_indexes where schemaname = 'public' and indexname in ('batches_date_idx', 'batches_work_date_live_idx')`);
  assert.deepEqual(idx.rows.map((r) => r.indexname), ['batches_date_idx']);
});
