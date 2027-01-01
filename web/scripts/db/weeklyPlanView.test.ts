/**
 * Absolute Weekly Schedule, step L3f (migration 20261231260000; docs/features/17_absolute_weekly_schedule.md, section 16,
 * "Built for L3f") — npm run test:db
 *   - only the engine's login and the server's key read the view; the tables behind it stay closed to the engine
 *   - one row for each place beside each term, in the engine's names, with the ids that say what belongs together
 *   - nothing is left out without a word: no students, no coach, no term, a tournament, ended rows, rows that never ran, a student without a code
 *   - no name and no reason an Admin wrote; the migration may run twice
 * Made-up names only.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createTestDb, MIGRATIONS_DIR, TestDb } from './harness';

const COLUMNS = [
  'class_id', 'kind', 'batch_type', 'batch_id', 'revision', 'term_id', 'weekday', 'start', 'minutes', 'coach_id', 'coach', 'level_from', 'level_to',
  'term_first', 'term_last', 'place_id', 'student_id', 'weeks', 'place_first', 'place_last', 'started_as', 'ended_as', 'previous_place_id',
];
let t: TestDb;
let admin: string, coach: string, coachKey: string, a: string, b: string, noCode: string, squad: string;

const one = async (sql: string, params: unknown[] = []) => Object.values((await t.service(sql, params))[0] ?? { x: undefined })[0] as any;

/** What the engine's own login gets. */
async function engine<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
  await t.db.exec('set role scheduler_engine; set search_path = scheduler, public;');
  try {
    return (await t.db.query<T>(sql, params)).rows;
  } finally {
    await t.db.exec('reset role; reset search_path;');
  }
}
const rowsOf = (c: string) => engine(`select * from scheduler.weekly_plan where class_id = $1 order by term_first, term_id, student_id, place_first`, [c]);

const student = (name: string, code: string | null) =>
  one(`insert into public.students (full_name, level, assigned_coach_id, joining_date, student_code, batch_type) values ($1, 3, $2, '2026-01-01', $3, $4) returning id`,
    [name, coach, code, code && 'S']);                                       // without a batch type the app gives no code yet
const weekClass = (kind = 'regular') =>
  one(`insert into public.weekly_classes (kind, batch_type, source) values ($1, $2, 'person') returning id`, [kind, kind === 'regular' ? 'S' : null]) as Promise<string>;
const term = (c: string, weekday: number, start: string, coachId: string | null, from: string, to: string | null = null, minutes = 60) =>
  one(`insert into public.weekly_class_terms (class_id, weekday, start_time, minutes, coach_id, level_from, level_to, valid_from, valid_to, allowed)
       values ($1, $2, $3, $4, $5, 3, 4, $6, $7, '[{"rule":"COACH_QUALIFIED","reason":"Test reason of an Admin"}]') returning id`, [c, weekday, start, minutes, coachId, from, to]) as Promise<string>;
const place = (c: string, who: string, from: string, to: string | null = null, how = 'joined', ended: string | null = null, weeks = 15, previous: string | null = null) =>
  one(`insert into public.weekly_times (class_id, student_id, valid_from, valid_to, started_as, ended_as, weeks, previous_id) values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
    [c, who, from, to, how, ended, weeks, previous]) as Promise<string>;

before(async () => {
  t = await createTestDb();
  admin = await t.createAccount({ role: 'super_admin' });
  coach = await t.createAccount({ role: 'coach', fullName: 'Test Trainer View' });
  a = await student('Test Pupil View A', 'ZZV00001');
  b = await student('Test Pupil View B', 'ZZV00002');
  noCode = await student('Test Pupil View C', null);
  assert.equal(await one(`select student_code from public.students where id = $1`, [noCode]), null, 'this test needs a student without a code');
  squad = await one(`select engine_code from public.academy_batch_types where code = 'S'`);
  // The coach's place in the engine: made by the app with the account, or made here
  await t.db.query(`insert into public.coach_scheduling (profile_id, engine_key) values ($1, 'ZZ VIEW') on conflict (profile_id) do nothing`, [coach]);
  coachKey = await one(`select engine_key from public.coach_scheduling where profile_id = $1`, [coach]);
});
after(() => t.close());

test('the engine reads the view and none of the tables, and it cannot write', async () => {
  assert.deepEqual(await engine(`select count(*)::int as n from scheduler.weekly_plan`), [{ n: 0 }]);
  for (const table of ['weekly_classes', 'weekly_class_terms', 'weekly_times', 'weekly_choices', 'weekly_months', 'weekly_proposals', 'weekly_plan_state'])
    await assert.rejects(engine(`select 1 from public.${table}`), /permission denied/, table);
  await assert.rejects(engine(`delete from scheduler.weekly_plan`), /permission denied|cannot delete/);
});

test('no browser reaches it, not even a Super Admin', async () => {
  await assert.rejects(t.as(admin, `select 1 from scheduler.weekly_plan`), /permission denied/);
  await assert.rejects(t.as(coach, `select 1 from scheduler.weekly_plan`), /permission denied/);
  await assert.rejects(t.anon(`select 1 from scheduler.weekly_plan`), /permission denied/);
});

test('two terms and two places: four rows, in the names of the engine', async () => {
  const c = await weekClass();
  const first = await term(c, 1, '17:00', coach, '2027-01-01', '2027-01-31');
  const second = await term(c, 3, '18:30', coach, '2027-02-01', null, 90);
  const pa = await place(c, a, '2027-01-01');
  const old = await place(c, b, '2027-01-01', '2027-01-14', 'joined', 'weeks');
  const pb = await place(c, b, '2027-01-15', null, 'replaced', null, 5, old);
  const rows = await rowsOf(c);
  assert.deepEqual(Object.keys(rows[0]).sort(), [...COLUMNS].sort());
  assert.equal(rows.length, 6);
  assert.deepEqual([...new Set(rows.map((r) => `${r.term_id} ${r.weekday} ${r.start} ${r.minutes} ${r.term_first} ${r.term_last}`))], [
    `${first} 1 17:00 60 2027-01-01 2027-01-31`, `${second} 3 18:30 90 2027-02-01 null`]);
  assert.ok(rows.every((r) => r.class_id === c && r.kind === 'regular' && r.batch_type === squad && r.coach === coachKey && r.coach_id === coach && r.level_from === 3 && r.level_to === 4));
  const places = rows.filter((r) => r.term_id === second).map((r) => [r.place_id, r.student_id, r.weeks, r.place_first, r.place_last, r.started_as, r.ended_as, r.previous_place_id]);
  assert.deepEqual(places, [
    [pa, 'ZZV00001', 15, '2027-01-01', null, 'joined', null, null],
    [old, 'ZZV00002', 15, '2027-01-01', '2027-01-14', 'joined', 'weeks', null],
    [pb, 'ZZV00002', 5, '2027-01-15', null, 'replaced', null, old],
  ]);
});

test('a class without students and one without a coach stay visible', async () => {
  const c = await weekClass();
  await term(c, 2, '09:00', null, '2027-01-01');
  const rows = await rowsOf(c);
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].start, rows[0].coach, rows[0].coach_id, rows[0].place_id, rows[0].student_id, rows[0].weeks], ['09:00', null, null, null, null, null]);
});

test('a class that lost its only term stays visible with its students', async () => {
  const c = await weekClass();
  const p = await place(c, a, '2027-01-01');
  const rows = await rowsOf(c);
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].class_id, rows[0].batch_type, rows[0].term_id, rows[0].weekday, rows[0].start, rows[0].term_first, rows[0].place_id, rows[0].student_id],
    [c, squad, null, null, null, null, p, 'ZZV00001']);
});

test('a tournament has no batch type and no coach', async () => {
  const c = await weekClass('tournament');
  await term(c, 6, '10:00', null, '2027-01-01', null, 120);
  await place(c, a, '2027-01-01');
  const [row] = await rowsOf(c);
  assert.deepEqual([row.kind, row.batch_type, row.weekday, row.minutes, row.coach, row.student_id], ['tournament', null, 6, 120, null, 'ZZV00001']);
});

test('a row that was changed on its first day stays: the maker knows that it never ran', async () => {
  const c = await weekClass();
  await term(c, 4, '17:00', coach, '2027-01-01');
  await place(c, a, '2027-01-10', '2027-01-09', 'joined', 'moved');
  const [row] = await rowsOf(c);
  assert.deepEqual([row.place_first, row.place_last, row.ended_as], ['2027-01-10', '2027-01-09', 'moved']);
});

test('whom the engine cannot know is there and can be told from an empty place', async () => {
  const stranger = await t.createAccount({ role: 'admin' });                 // an account without a place in the engine
  const c = await weekClass();
  await term(c, 0, '17:00', stranger, '2027-01-01');
  const p = await place(c, noCode, '2027-01-01');
  const [row] = await rowsOf(c);
  assert.deepEqual([row.place_id, row.student_id], [p, null]);
  assert.deepEqual([row.coach_id, row.coach], [stranger, null]);
});

test('no name and no reason gets out', async () => {
  const text = JSON.stringify(await engine(`select * from scheduler.weekly_plan`));
  assert.ok(text.includes('ZZV00001'));
  for (const word of ['Test Pupil', 'Test Trainer', 'Test reason']) assert.ok(!text.includes(word), word);
});

test('the migration may run a second time', async () => {
  const count = async () => (await engine(`select count(*)::int as n from scheduler.weekly_plan`))[0].n;
  const n = await count();
  await t.db.exec(fs.readFileSync(path.join(MIGRATIONS_DIR, '20261231260000_weekly_plan_view.sql'), 'utf8'));
  assert.equal(await count(), n);
  assert.ok(n > 0);
  // The harness gives the server's key everything after the migrations; now the view has only the rights of its own file
  const rights = await t.db.query<any>(`
    select r.who, p.what from (values ('scheduler_engine'), ('service_role'), ('anon'), ('authenticated')) r(who),
      (values ('select'), ('insert'), ('update'), ('delete')) p(what)
    where has_table_privilege(r.who, 'scheduler.weekly_plan', p.what) order by 1, 2`);
  assert.deepEqual(rights.rows, [{ who: 'scheduler_engine', what: 'select' }, { who: 'service_role', what: 'select' }]);
});
