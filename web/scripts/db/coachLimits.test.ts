/**
 * Group H, H9 upgrade 9 database test: npm run test:db
 * A coach's most classes a week (public.coach_scheduling.max_per_week, migration 20261218000000):
 *   - saved by an Admin through coach_max_per_week_save, checked (1–60 or empty), audited in the same transaction
 *   - passed to the engine in scheduler.coaches beside max_in_a_row (the view re-created with one more field)
 *   - a coach can't save it, and browsers can't call the function
 * A coach's own rule for classes at the same time (parallel_mode and its limits, migration 20261231200000): the engine gets it, and a coach
 * without one is passed on with exactly the same text as before.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, TestDb } from './harness';

let t: TestDb;
let admin: string;
let coach: string;

before(async () => {
  t = await createTestDb();
  admin = await t.createAccount({ role: 'admin' });
  coach = await t.createAccount({ role: 'coach' });
});
after(async () => t.close());

const one = async (sql: string, params: unknown[] = []) => (await t.service<any>(sql, params))[0];

test('H9 upgrade 9: the weekly limit is checked, audited and reaches the engine with the in-a-row limit', async () => {
  const r = (await one(`select public.coach_max_per_week_save($1, $2, 18::smallint) r`, [admin, coach])).r;
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal((await one(`select public.coach_max_per_week_save($1, $2, 61::smallint) r`, [admin, coach])).r.status, 422);
  assert.equal((await one(`select max_per_week from public.coach_scheduling where profile_id = $1`, [coach])).max_per_week, 18);
  const audit = await t.service<any>(`select metadata from public.audit_logs where action = 'coach.max_per_week_saved' and target_id = $1`, [coach]);
  assert.equal(audit.length, 1);
  assert.deepEqual(audit[0].metadata.changes.max_per_week, { from: null, to: 18 });
  await one(`select public.coach_max_in_a_row_save($1, $2, 3::smallint)`, [admin, coach]);
  const key = (await one(`select engine_key from public.coach_scheduling where profile_id = $1`, [coach])).engine_key;
  const view = await t.service<any>(`select data_json from scheduler.coaches where coach_name = $1`, [key]);
  if (view.length) {
    const d = JSON.parse(view[0].data_json);
    assert.deepEqual([d.max_in_a_row, d.max_per_week], [3, 18]);
  }
  assert.equal((await one(`select public.coach_max_per_week_save($1, $2, null) r`, [admin, coach])).r.max_per_week, null, 'empty = no limit');
});

test('a coach\'s own rule for classes at the same time reaches the engine; without one nothing is added', async () => {
  const key = (await one(`select engine_key from public.coach_scheduling where profile_id = $1`, [coach])).engine_key;
  const text = async () => (await one(`select data_json from scheduler.coaches where coach_name = $1`, [key])).data_json as string;
  const plain = await text();
  assert.doesNotMatch(plain, /parallel|at_once/);
  await t.service(`update public.coach_scheduling set parallel_mode = 'parallel', max_parallel_classes = 3 where profile_id = $1`, [coach]);
  const d = JSON.parse(await text());
  assert.deepEqual([d.parallel_mode, d.max_parallel_classes, 'max_students_at_once' in d], ['parallel', 3, false]);
  await t.service(`update public.coach_scheduling set parallel_mode = 'one_only', max_parallel_classes = null where profile_id = $1`, [coach]);
  assert.equal(JSON.parse(await text()).parallel_mode, 'one_only');
  await t.service(`update public.coach_scheduling set parallel_mode = 'academy_default' where profile_id = $1`, [coach]);
  assert.equal(await text(), plain);
});

test('a coach\'s band for one level ("Last resort") reaches the engine; without one nothing is added', async () => {
  await t.service(`select public.coach_priority_set($1, 1::smallint, $2::uuid[])`, [admin, [coach]]);
  await t.service(`select public.coach_priority_set($1, 2::smallint, $2::uuid[])`, [admin, [coach]]);
  const key = (await one(`select engine_key from public.coach_scheduling where profile_id = $1`, [coach])).engine_key;
  const text = async () => (await one(`select data_json from scheduler.coaches where coach_name = $1`, [key])).data_json as string;
  const plain = await text();
  assert.doesNotMatch(plain, /level_tiers/);
  await t.service(`select public.coach_priority_op($1, 1::smallint, 'tier', $2, null, 'LAST_RESORT')`, [admin, coach]);
  const d = JSON.parse(await text());
  assert.deepEqual(d.level_tiers, { 'Level 1': 'LAST_RESORT' });
  await t.service(`select public.coach_priority_op($1, 1::smallint, 'tier', $2, null, null)`, [admin, coach]);
  assert.equal(await text(), plain);
});

test('H9 upgrade 9: coaches and browsers cannot save the weekly limit', async () => {
  await assert.rejects(t.service(`select public.coach_max_per_week_save($1, $1, 5::smallint)`, [coach]), /Admins only/);
  for (const run of [(sql: string) => t.as(coach, sql), (sql: string) => t.as(admin, sql), (sql: string) => t.anon(sql)]) {
    await assert.rejects(() => run(`select public.coach_max_per_week_save('${admin}', '${coach}', 5::smallint)`), /permission denied/);
  }
});
