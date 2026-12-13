/**
 * The Coach Priority Table (migration 20261231110000_coach_priority_table, MASTER_ENGINEERING_PROMPT Part B2 §5, tests
 * T16–T19) — npm run test:db
 *   T16 move one place up in one level: only that level changes, ranks stay 1..n
 *   T17 remove a coach with 3 future classes of that level: no class is touched, the 3 come back flagged COACH_NOT_QUALIFIED
 *   T18 a new coach added to two levels goes last in both, NORMAL; nobody else moves
 *   T19 a coordinator cannot be listed for a level (clear message); duplicates and inactive coaches are refused too
 *   plus: a Coach is refused; every change writes one audit row; a tier override changes the engine's order, not the rank
 * Made-up names only.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, TestDb } from './harness';

let t: TestDb;
let admin: string, coachUser: string;
let ann: string, bob: string, cat: string, dan: string, eve: string, fay: string;
const MONTH = new Date().toISOString().slice(0, 7);

const op = async (actor: string, level: number, o: string, profile: string, position: number | null = null, tier: string | null = null) =>
  (await t.service(`select public.coach_priority_op($1, $2::smallint, $3, $4, $5, $6) r`, [actor, level, o, profile, position, tier]))[0].r;
const list = async (level: number) =>
  (await t.service(`select profile_id, rank from public.coach_level_priority where level = $1 order by rank`, [level])).map((r: any) => r.profile_id);
const ranks = async (level: number) =>
  (await t.service(`select rank from public.coach_level_priority where level = $1 order by rank`, [level])).map((r: any) => r.rank);
const audits = async () => Number((await t.service(`select count(*) n from public.audit_logs where action = 'coach.level_priority_op'`))[0].n);

before(async () => {
  t = await createTestDb();
  admin = await t.createAccount({ role: 'admin' });
  coachUser = await t.createAccount({ role: 'coach', fullName: 'Coach Viewer' });
  ann = await t.createAccount({ role: 'coach', fullName: 'Coach Ann' });
  bob = await t.createAccount({ role: 'coach', fullName: 'Coach Bob' });
  cat = await t.createAccount({ role: 'coach', fullName: 'Coach Cat' });
  dan = await t.createAccount({ role: 'coach', fullName: 'Coach Dan' });
  eve = await t.createAccount({ role: 'coach', fullName: 'Coach Eve' });
  fay = await t.createAccount({ role: 'coach', fullName: 'Coach Fay' });
  await t.service(`select public.coach_priority_set($1, 1::smallint, $2::uuid[])`, [admin, [ann, bob]]);
  await t.service(`select public.coach_priority_set($1, 2::smallint, $2::uuid[])`, [admin, [ann, bob, cat]]);
});
after(async () => t.close());

test('a Coach cannot change the table', async () => {
  await assert.rejects(op(coachUser, 2, 'move', cat, 1));
  await assert.rejects(t.as(admin, `select public.coach_priority_op($1, 2::smallint, 'move', $2, 1, null)`, [admin, cat]), 'browsers cannot call it');
  assert.deepEqual(await list(2), [ann, bob, cat]);
});

test('T16: moving a coach up one place changes only that level; ranks stay 1..n', async () => {
  const level1 = await list(1);
  const before = await audits();
  const r = await op(admin, 2, 'move', cat, 2);
  assert.equal(r.ok, true);
  assert.equal(r.changed, true);
  assert.deepEqual(await list(2), [ann, cat, bob]);
  assert.deepEqual(await ranks(2), [1, 2, 3]);
  assert.deepEqual(await list(1), level1, 'level 1 untouched');
  assert.equal(await audits(), before + 1, 'one audit row');
  const a = (await t.service(`select metadata from public.audit_logs where action = 'coach.level_priority_op' order by id desc limit 1`))[0].metadata;
  assert.deepEqual(a.from, ['Coach Ann', 'Coach Bob', 'Coach Cat']);
  assert.deepEqual(a.to, ['Coach Ann', 'Coach Cat', 'Coach Bob']);
  // the same place again changes nothing and writes nothing
  assert.equal((await op(admin, 2, 'move', cat, 2)).changed, false);
  assert.equal(await audits(), before + 1);
});

test('T17: removing a coach touches no class and returns their future classes of that level flagged', async () => {
  const day = (n: number) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const future = [3, 4, 5].map(day).filter((d) => d.slice(0, 7) === MONTH);
  const sessions = future.map((d, i) => ({ session_key: `CP-${i}`, date: d, start_time: '17:00', coach_id: bob, coach_name: 'BOB',
    batch_label: 'G L2', level: 2, student_ids: [] }));
  // the other level's class is not flagged
  if (future[0]) sessions.push({ session_key: 'CP-L1', date: future[0], start_time: '18:00', coach_id: bob, coach_name: 'BOB', batch_label: 'G L1', level: 1, student_ids: [] });
  await t.service(`select public.publish_class_sessions($1, $2::jsonb)`, [MONTH, JSON.stringify(sessions)]);
  const before = await t.service(`select id, coach_id, status from public.class_sessions order by session_key`);
  const r = await op(admin, 2, 'remove', bob);
  assert.equal(r.ok, true);
  assert.equal(r.flagged.length, future.length, 'one flagged item per future level-2 class');
  assert.ok(r.flagged.every((f: any) => f.issue === 'COACH_NOT_QUALIFIED'));
  assert.deepEqual(await t.service(`select id, coach_id, status from public.class_sessions order by session_key`), before, 'no class changed');
  assert.deepEqual(await list(2), [ann, cat]);
  assert.deepEqual(await ranks(2), [1, 2]);
  assert.equal((await op(admin, 2, 'remove', bob).catch((e) => ({ ok: false, e })) as any).ok, false, 'not listed any more');
});

test('T18: a new coach is appended last, NORMAL, in each level; existing ranks intact', async () => {
  const l1 = await list(1);
  const l2 = await list(2);
  assert.equal((await op(admin, 1, 'add', dan)).ok, true);
  assert.equal((await op(admin, 2, 'add', dan)).ok, true);
  assert.deepEqual(await list(1), [...l1, dan]);
  assert.deepEqual(await list(2), [...l2, dan]);
  const eff = await t.service(`select level, effective_tier from public.coach_level_priority_effective where profile_id = $1 order by level`, [dan]);
  assert.deepEqual(eff.map((r: any) => r.effective_tier), ['NORMAL', 'NORMAL']);
});

test('T19: coordinators, duplicates and inactive coaches are refused with a clear message', async () => {
  await t.service(`update public.academy_settings set coordinator_profile_id = $1`, [eve]);
  const c = await op(admin, 1, 'add', eve);
  assert.equal(c.ok, false);
  assert.match(c.message, /coordinator/i);
  const d = await op(admin, 1, 'add', ann);
  assert.equal(d.ok, false);
  assert.match(d.message, /already listed/);
  await t.service(`update public.coach_profiles set coach_status = 'inactive' where user_id = $1`, [fay]);
  const f = await op(admin, 1, 'add', fay);
  assert.equal(f.ok, false);
  assert.match(f.message, /not an active coach/);
  assert.ok(!(await list(1)).includes(eve) && !(await list(1)).includes(fay));
});

test('a tier changes the engine order without changing the rank', async () => {
  // level 1: ann, bob, dan → dan PRIMARY for level 1 only
  assert.equal((await op(admin, 1, 'tier', dan, null, 'PRIMARY')).changed, true);
  assert.deepEqual(await list(1), [ann, bob, dan], 'ranks unchanged');
  const eff = (await t.service(`select profile_id from public.coach_level_priority_effective where level = 1 order by effective_rank`)).map((r: any) => r.profile_id);
  assert.deepEqual(eff, [dan, ann, bob]);
  // the engine reads the effective order
  const dj = (await t.service(`select data_json::jsonb -> 'qualified_levels_priority' ->> 'Level 1' r from scheduler.coaches where data_json::jsonb ->> 'clevermate_profile_id' = $1`, [dan]))[0];
  assert.equal(Number(dj.r), 1);
  // a coach-wide band: ann LAST_RESORT → after everyone else in every level without an override
  assert.equal((await t.service(`select public.coach_default_tier_set($1, $2, 'LAST_RESORT') r`, [admin, ann]))[0].r.changed, true);
  const eff2 = (await t.service(`select profile_id from public.coach_level_priority_effective where level = 2 order by effective_rank`)).map((r: any) => r.profile_id);
  assert.deepEqual(eff2, [cat, dan, ann]);
  assert.equal((await op(admin, 1, 'tier', dan, null, 'BEST')).ok, false, 'unknown tier refused');
});

test('Coach departure: off every list (ranks stay 1..n), coaching inactive, classes untouched and returned, audited, reversible', async () => {
  const gus = await t.createAccount({ role: 'coach', fullName: 'Coach Gus' });
  const hal = await t.createAccount({ role: 'coach', fullName: 'Coach Hal' });
  const ivy = await t.createAccount({ role: 'coach', fullName: 'Coach Ivy' });
  await t.service(`select public.coach_priority_set($1, 3::smallint, $2::uuid[])`, [admin, [gus, hal, ivy]]);
  await t.service(`select public.coach_priority_set($1, 4::smallint, $2::uuid[])`, [admin, [hal, gus]]);
  const d = new Date();
  d.setDate(d.getDate() + 2);
  const future = d.toISOString().slice(0, 10);
  if (future.slice(0, 7) === MONTH) {
    await t.service(`select public.publish_class_sessions($1, $2::jsonb)`, [MONTH, JSON.stringify([
      { session_key: 'DEP-1', date: future, start_time: '16:00', coach_id: hal, coach_name: 'HAL', batch_label: 'G L3', level: 3, student_ids: [] }])]);
  }
  const before = await t.service(`select id, coach_id, status from public.class_sessions order by session_key`);
  const depart = async (actor: string, who: string) => (await t.service(`select public.coach_depart($1, $2, 'Moved city') r`, [actor, who]))[0].r;

  await assert.rejects(depart(coachUser, hal), 'a Coach is refused');
  await assert.rejects(t.as(admin, `select public.coach_depart($1, $2, null)`, [admin, hal]), 'browsers cannot call it');

  const r = await depart(admin, hal);
  assert.equal(r.ok, true);
  assert.equal(r.changed, true);
  assert.deepEqual(r.levels, [3, 4]);
  assert.equal(r.flagged.length, future.slice(0, 7) === MONTH ? 1 : 0);
  assert.ok(r.flagged.every((f: any) => f.issue === 'COACH_INACTIVE'));
  assert.deepEqual(await list(3), [gus, ivy]);
  assert.deepEqual(await ranks(3), [1, 2]);
  assert.deepEqual(await list(4), [gus]);
  assert.deepEqual(await ranks(4), [1]);
  assert.deepEqual(await t.service(`select id, coach_id, status from public.class_sessions order by session_key`), before, 'no class changed');
  const row = (await t.service(`select c.coach_status::text s, cs.departed_at from public.coach_profiles c join public.coach_scheduling cs on cs.profile_id = c.user_id where c.user_id = $1`, [hal]))[0];
  assert.equal(row.s, 'inactive');
  assert.ok(row.departed_at, 'departed_at stamped');
  const a = (await t.service(`select metadata from public.audit_logs where action = 'coach.departed' and target_id = $1`, [hal]));
  assert.equal(a.length, 1);
  assert.deepEqual(a[0].metadata.levels_removed, [3, 4]);
  assert.equal(a[0].metadata.reason, 'Moved city');

  assert.equal((await depart(admin, hal)).changed, false, 'a second departure changes nothing');
  assert.equal((await op(admin, 3, 'add', hal)).ok, false, 'a departed coach cannot be added back while inactive');

  await t.service(`update public.coach_profiles set coach_status = 'active' where user_id = $1`, [hal]);
  const back = (await t.service(`select departed_at from public.coach_scheduling where profile_id = $1`, [hal]))[0];
  assert.equal(back.departed_at, null, 'turning coaching back on clears departed');
  assert.equal((await op(admin, 3, 'add', hal)).ok, true, 'and the coach can be listed again');
});
