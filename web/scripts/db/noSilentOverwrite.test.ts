/**
 * Migration 20261231259000 (Gemini's findings F01 and F02, 2026-12-31): two people edit one student, and a class log ends after it
 * starts. npm run test:db. Made-up names only.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, TestDb } from './harness';

const WEEK = { 0: [['17:00', '21:00']], 2: [['17:00', '21:00']] };
let t: TestDb;
let admin: string, coach: string, id: string;
const one = async (sql: string, params: unknown[] = []) => Object.values((await t.service(sql, params))[0])[0] as any;
const save = (fields: object, seen: object, who = admin, sid: string | null = id) =>
  one(`select public.student_save_checked($1, $2, $3::jsonb, $4::jsonb)`, [who, sid, JSON.stringify(fields), JSON.stringify(seen)]);
const now = (col: string) => one(`select to_jsonb(s) -> $2 from public.students s where id = $1`, [id, col]);

before(async () => {
  t = await createTestDb();
  // A day that has passed: the rule "joining date at most a month ahead" asks the real date of the database, not att_today()
  await t.db.exec(`create or replace function public.att_today() returns date language sql stable as $$ select date '2026-03-15' $$`);
  admin = await t.createAccount({ role: 'admin' });
  coach = await t.createAccount({ role: 'coach' });
  const r = await save({ full_name: 'Made Up One', level: 3, batch_type: 'G', availability: WEEK, joining_date: '2026-03-01' }, {}, admin, null);
  assert.equal(r.ok, true, JSON.stringify(r));
  id = r.id;
});
after(async () => t.close());

test('two people, two fields: both stay', async () => {
  assert.equal((await save({ chesscom_username: 'first_person' }, { chesscom_username: null })).ok, true);
  assert.equal((await save({ lichess_username: 'second_person' }, { lichess_username: null })).ok, true);
  assert.deepEqual([await now('chesscom_username'), await now('lichess_username')], ['first_person', 'second_person']);
});

test('two people, the same field: the second is stopped and sees the value of now; nothing of that save is kept', async () => {
  const r = await save({ chesscom_username: 'other', level: 4 }, { chesscom_username: null, level: 3 });
  assert.deepEqual([r.ok, r.status, r.error, r.details], [false, 409, 'stale', { current: { chesscom_username: 'first_person' } }]);
  assert.deepEqual([await now('chesscom_username'), await now('level')], ['first_person', 3]);
  // the person has seen it and decides for their own value
  assert.equal((await save({ chesscom_username: 'other' }, { chesscom_username: 'first_person' })).ok, true);
  assert.equal(await now('chesscom_username'), 'other');
});

test('no false alarm: the same new value, another spelling, the order of the days, a credit of 2.50', async () => {
  assert.equal((await save({ chesscom_username: 'other' }, { chesscom_username: 'long_ago' })).ok, true, 'both typed the same');
  assert.equal((await save({ full_name: 'Made Up Two' }, { full_name: ' Made  Up One ' })).ok, true, 'spaces');
  assert.equal((await save({ batch_type: 'I' }, { batch_type: 'g' })).ok, true, 'the type by its code');
  const other = { 2: [['17:00', '21:00']], 0: [['17:00', '21:00']] };
  assert.equal((await save({ availability: { 1: [['17:00', '21:00']] } }, { availability: other })).ok, true, 'the days in another order');
  assert.equal((await save({ clevermate_credit: '2.50' }, { clevermate_credit: null })).ok, true);
  assert.equal((await save({ clevermate_credit: '3' }, { clevermate_credit: '2.5' })).ok, true, '2.50 is 2.5');
  assert.deepEqual((await save({ clevermate_credit: '4' }, { clevermate_credit: '2.5' })).details, { current: { clevermate_credit: 3 } });
  await save({ standing_exceptions: ['Sunday 09:00 AM', 'Monday 06:00 PM', 'Sunday  09:00 AM'] }, {});
  assert.equal((await save({ standing_exceptions: ['Friday 06:00 PM'] }, { standing_exceptions: ['Sunday 09:00 AM', 'Monday 06:00 PM', 'Sunday  09:00 AM'] })).ok, true, 'as typed, stored without doubles');
  assert.equal((await save({ lichess_username: '' }, { lichess_username: 'second_person' })).ok, true, 'emptied');
  assert.equal((await save({ lichess_username: 'back' }, { lichess_username: '' })).ok, true, 'empty is empty');
});

test('a field nobody asked to compare is saved as before; a coach is refused', async () => {
  assert.equal((await save({ level: 5 }, {})).ok, true);
  assert.equal(await now('level'), 5);
  await assert.rejects(save({ level: 6 }, {}, coach));
  await assert.rejects(t.as(admin, `select public.student_save_checked($1, $2, '{}'::jsonb, '{}'::jsonb)`, [admin, id]), /permission denied/);
  assert.equal((await save({ level: 6 }, {}, admin, '00000000-0000-4000-8000-000000000000')).status, 404);
});

test('classes do not start before the joining date; an older student with such dates can still be edited', async () => {
  assert.ok((await save({ start_date: '2026-02-20' }, { start_date: null })).details.start_date);
  assert.equal(await now('start_date'), null);
  assert.equal((await save({ start_date: '2026-03-01' }, { start_date: null })).ok, true, 'the same day');
  assert.ok((await save({ joining_date: '2026-03-05' }, { joining_date: '2026-03-01' })).details.start_date, 'the joining date moved behind it');
  assert.ok((await save({ full_name: 'Made Up New', level: 3, batch_type: 'G', availability: WEEK, joining_date: '2026-03-10', start_date: '2026-03-09' }, {}, admin, null)).details.start_date);
  await t.service(`update public.students set start_date = '2026-01-01' where id = $1`, [id]);
  assert.equal((await save({ level: 4 }, { level: 5 })).ok, true);
  assert.equal((await save({ level: 5, start_date: '2026-01-01', joining_date: '2026-03-01' }, {})).ok, true, 'a window from before the update sends every field');
  assert.ok((await save({ start_date: '2026-01-02' }, {})).details.start_date);
});

test('preferred times: nobody saves over times they have not seen', async () => {
  const prefs = (starts: string[]) => JSON.stringify({ ranked_starts: starts, strictness: 'ranked', source: 'confirmed' });
  const put = (starts: string[], seen: string | null) => one(`select public.student_time_prefs_save_checked($1, $2, $3::jsonb, $4::timestamptz)`, [admin, id, prefs(starts), seen]);
  const first = await put(['17:00'], null);
  assert.equal(first.ok, true, JSON.stringify(first));
  assert.deepEqual([(await put(['18:00'], null)).status, (await put(['18:00'], '2026-01-01T00:00:00Z')).status], [409, 409]);
  assert.equal((await put(['18:00'], first.prefs.updated_at)).ok, true, 'the time as the app got it, to the last digit');
});

test('a class log ends after it starts; over midnight up to three hours; an older row can still be finished', async () => {
  const add = (start: string, end: string) => t.as(coach, `insert into public.batches (user_id, work_date, start_time, end_time, class_name, topic) values ($1, '2026-03-10', $2, $3, 'zz', 'zz') returning id`, [coach, start, end]);
  for (const [a, b] of [['07:00 PM', '06:00 PM'], ['07:00 PM', '07:00 PM'], ['09:00 PM', '12:30 AM'], ['19:00', '18:00']]) await assert.rejects(add(a, b), /end time must be after/, `${a} to ${b}`);
  for (const [a, b] of [['07:00 PM', '08:00 PM'], ['11:30 PM', '12:30 AM'], ['11:00 AM', '12:00 PM'], ['09:00 PM', '12:00 AM'], ['evening', 'late']]) await add(a, b);
  const [row] = await add('07:00 PM', '08:00 PM') as { id: string }[];
  await assert.rejects(t.as(coach, `update public.batches set end_time = '06:00 PM' where id = $1`, [row.id]), /end time must be after/);
  await t.db.exec(`alter table public.batches disable trigger batches_times`);
  await t.service(`update public.batches set end_time = '06:00 PM' where id = $1`, [row.id]);
  await t.db.exec(`alter table public.batches enable trigger batches_times`);
  await t.as(coach, `update public.batches set homework = 'zz', start_time = '7:00 PM', end_time = '18:00' where id = $1`, [row.id]); // the same times, written another way
  await assert.rejects(t.as(coach, `update public.batches set end_time = '05:00 PM' where id = $1`, [row.id]), /end time must be after/);
  await t.as(coach, `update public.batches set class_status = 'completed', start_time = '07:00 PM', end_time = '06:00 PM' where id = $1`, [row.id]);
  assert.equal(await one(`select class_status from public.batches where id = $1`, [row.id]), 'completed');
});
