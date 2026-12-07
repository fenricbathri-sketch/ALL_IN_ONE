/**
 * Group K, K3 — Tournament Age Segregation roster (migration 20261231040000_tournament_age_roster, docs/features/10 §4
 * items 2.2–2.4, CQ1) against real Postgres (PGlite). npm run test:db / test:offline
 *   • current students only, with a fixed list of columns: no contact detail but the date of birth (as 'YYYY-MM-DD' text)
 *   • level name, the academy's class-type name, the engine's batch name; the assigned coach, else the coach of most of
 *     this month's published classes
 *   • live: a new student, a DOB correction, a level / batch / coach change show at once, and each moves the live
 *     "audit" counter the open page follows
 *   • Admins only: a coach, a signed-in browser and an anonymous browser get nothing
 *   • no column anywhere stores an age
 * "Today" is pinned to 2026-03-15 (public.att_today()). Made-up names only.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, TestDb } from './harness';
import { segregate } from '../../shared/ageSegregation';

let t: TestDb;
let admin: string, coachA: string, coachB: string;
let kidA: string, kidB: string, kidNoDob: string, kidPast: string;
const TODAY = '2026-03-15';

const rpc = async (fn: string, args: unknown[]) => {
  const ph = args.map((_, i) => `$${i + 1}`).join(', ');
  return (await t.service(`select public.${fn}(${ph}) r`, args))[0].r;
};
const roster = (actor = admin) => t.service(`select * from public.tournament_age_roster($1)`, [actor]);
const row = async (id: string) => (await roster()).find((r: any) => r.student_id === id);
const auditVersion = async () => Number((await t.service(`select public.live_version() ->> 'audit_version' v`))[0].v);
const setDob = async (id: string, dob: string) => {
  const r = await rpc('contacts_save_student', [admin, id, JSON.stringify({ date_of_birth: dob })]);
  assert.equal(r.ok, true, JSON.stringify(r));
};

before(async () => {
  t = await createTestDb();
  await t.db.exec(`create or replace function public.att_today() returns date language sql stable set search_path = '' as $$ select date '${TODAY}' $$;`);
  admin = await t.createAccount({ role: 'admin' });
  coachA = await t.createAccount({ role: 'coach', fullName: 'Coach Alpha Test' });
  coachB = await t.createAccount({ role: 'coach', fullName: 'Coach Beta Test' });
  await t.service(`insert into scheduler.batches (batch_id, batch_name, level, batch_type, data_json) values ('ZZB-1', 'G Level 3 Batch Test', '3', 'G', '{}')`);
  const mk = async (name: string, code: string, o: { coach?: string | null; type?: string; batch?: string | null } = {}) =>
    (await t.service(`insert into public.students (full_name, level, assigned_coach_id, joining_date, student_code, batch_type, batch_id)
                      values ($1, 3, $2, '2025-01-01', $3, $4, $5) returning id`, [name, o.coach ?? null, code, o.type ?? 'G', o.batch ?? null]))[0].id;
  kidA = await mk('Test Kid Assigned', 'ZZA00001', { coach: coachA, batch: 'ZZB-1' });
  kidB = await mk('Test Kid Scheduled', 'ZZA00002', { type: 'L' });
  kidNoDob = await mk('Test Kid No Dob', 'ZZA00003', { coach: coachA });
  kidPast = await mk('Test Kid Left', 'ZZA00004', { coach: coachA });
  await setDob(kidA, '2016-03-15'); // turns 10 today
  await setDob(kidB, '2016-03-16'); // turns 10 tomorrow
  await setDob(kidPast, '2015-05-05');
  await t.service(`update public.students set status = 'past' where id = $1`, [kidPast]);
  // kidB has no assigned coach: two March classes with coach B, one with coach A
  const g = { batch_type: 'L', level: 3, level_name: 'Level 3', student_ids: [kidB] };
  await t.service(`select public.publish_class_sessions($1, $2::jsonb)`, ['2026-03', JSON.stringify([
    { session_key: 'AG-1', date: '2026-03-03', start_time: '17:00', end_time: '18:00', coach_id: coachB, coach_name: 'COACH BETA', batch_label: 'S Level 3', ...g },
    { session_key: 'AG-2', date: '2026-03-10', start_time: '17:00', end_time: '18:00', coach_id: coachB, coach_name: 'COACH BETA', batch_label: 'S Level 3', ...g },
    { session_key: 'AG-3', date: '2026-03-12', start_time: '17:00', end_time: '18:00', coach_id: coachA, coach_name: 'COACH ALPHA', batch_label: 'S Level 3', ...g },
  ])]);
});
after(async () => t.close());

test('current students only, a fixed list of columns, the date of birth as calendar text', async () => {
  const rows = await roster();
  assert.deepEqual(rows.map((r: any) => r.full_name), ['Test Kid Assigned', 'Test Kid No Dob', 'Test Kid Scheduled'], 'the student who left is not listed');
  assert.deepEqual(Object.keys(rows[0]).sort(), [
    'batch_id', 'batch_name', 'batch_type', 'batch_type_name', 'coach_id', 'coach_name', 'coach_source', 'date_of_birth', 'full_name',
    'level', 'level_name', 'name_keep_exact', 'student_code', 'student_id',
  ]);
  const a = await row(kidA);
  assert.equal(a.date_of_birth, '2016-03-15');
  assert.equal(typeof a.date_of_birth, 'string', 'never a Date (no time zone touches it)');
  assert.equal((await row(kidNoDob)).date_of_birth, null);
});

test('level, class type, batch and coach come live from the existing records (assigned coach, else this month\'s classes)', async () => {
  const a = await row(kidA);
  assert.deepEqual([a.level, a.batch_type, a.batch_type_name, a.batch_id, a.batch_name], [3, 'G', 'Group', 'ZZB-1', 'G Level 3 Batch Test']);
  assert.ok(a.level_name, 'the curriculum name of level 3');
  assert.deepEqual([a.coach_id, a.coach_name, a.coach_source], [coachA, 'Coach Alpha Test', 'assigned']);
  const b = await row(kidB);
  assert.deepEqual([b.batch_type, b.batch_type_name, b.batch_name], ['S', 'Squad', null], "saved as L (the engine's code), read as the academy's Squad");
  assert.deepEqual([b.coach_id, b.coach_name, b.coach_source], [coachB, 'Coach Beta Test', 'schedule'], 'the coach of most of their March classes');
});

test('the roster through the shared rules: turning 10 today vs tomorrow, missing DOB set apart', async () => {
  const s = segregate(await roster(), { today: TODAY, cutoff: TODAY, rule: 'exact' });
  assert.deepEqual([s.total, s.valid.length, s.invalid.length], [3, 2, 1]);
  const by = (id: string) => s.valid.find((x) => x.student_id === id)!;
  assert.deepEqual([by(kidA).age, by(kidA).eligible_from], [10, 11]);
  assert.deepEqual([by(kidB).age, by(kidB).eligible_from], [9, 10]);
  assert.equal(s.invalid[0].student_id, kidNoDob);
  assert.equal(s.categories.find((c) => c.n === 10)!.count, 1);
  assert.equal(s.categories.find((c) => c.n === 11)!.count, 2);
});

test('live: a DOB correction, a level / batch / coach change and a new student show at once — each moves the audit counter', async () => {
  let v = await auditVersion();
  const moved = async (what: string) => {
    const now = await auditVersion();
    assert.ok(now > v, `${what} moves the live "audit" counter (open pages reload)`);
    v = now;
  };
  await setDob(kidNoDob, '2019-07-01');
  assert.equal((await row(kidNoDob)).date_of_birth, '2019-07-01');
  await moved('a DOB correction');
  await setDob(kidA, '2016-03-14');
  assert.equal((await row(kidA)).date_of_birth, '2016-03-14');
  await moved('a second DOB correction');
  await t.service(`update public.students set level = 4, batch_id = null where id = $1`, [kidA]);
  const a = await row(kidA);
  assert.deepEqual([a.level, a.batch_name], [4, null]);
  await moved('a level / batch change');
  await t.service(`update public.students set assigned_coach_id = $2 where id = $1`, [kidB, coachA]);
  assert.deepEqual([(await row(kidB)).coach_name, (await row(kidB)).coach_source], ['Coach Alpha Test', 'assigned']);
  await moved('a coach reassignment');
  const fresh = (await t.service(`insert into public.students (full_name, level, joining_date, student_code, batch_type) values ('Test Kid New', 2, '2026-03-15', 'ZZA00005', 'I') returning id`))[0].id;
  assert.ok(await row(fresh), 'a new student is listed at once');
  await moved('a new student');
});

test('Admins only: a coach, a signed-in browser and an anonymous browser are refused', async () => {
  await assert.rejects(roster(coachA), /admin|staff|permission|not allowed/i);
  await assert.rejects(t.as(admin, `select * from public.tournament_age_roster($1)`, [admin]), /permission denied/i);
  await assert.rejects(t.as(coachA, `select * from public.tournament_age_roster($1)`, [coachA]), /permission denied/i);
  await assert.rejects(t.anon(`select * from public.tournament_age_roster($1)`, [admin]), /permission denied/i);
});

test('no column anywhere stores an age (it is always worked out from the date of birth)', async () => {
  const cols = await t.service(`select table_schema || '.' || table_name || '.' || column_name c from information_schema.columns
                                where table_schema in ('public', 'scheduler', 'app_private') and column_name ~* '(^|_)age(_|$)'`);
  assert.deepEqual(cols.map((x: any) => x.c), []);
});
