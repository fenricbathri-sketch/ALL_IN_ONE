/**
 * Attendance goes by the class date (owner 2026-12-21, docs/PLAN_deletion_quota_attendance_2026-12-21.md) — npm run test:db
 * Who left, was deleted or went on a break after a class can still be marked in it; who was on a break that day cannot.
 * "Today" is fixed at 2030-03-15. Made-up names only.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, TestDb } from './harness';

let t: TestDb;
let owner: string, admin: string, coach: string, cover: string;
const kids: Record<string, string> = {};
const session: Record<string, string> = {};
const uuids = (names: string[]) => '{' + names.map((n) => kids[n]).join(',') + '}';
const rpc = async (fn: string, args: unknown[]) => (await t.service(`select public.${fn}(${args.map((_, i) => '$' + (i + 1)).join(', ')}) r`, args))[0].r;
const submit = (who: string, key: string | null, names: string[], manual: object | null = null) =>
  rpc('attendance_submit', [who, key && session[key], manual && JSON.stringify(manual), uuids(names), null]);
const breaks = (name: string, list: object[]) =>
  t.service(`insert into scheduler.student_prefs (student_id, data_json) values ($1, $2) on conflict (student_id) do update set data_json = excluded.data_json`,
    [kids[name], JSON.stringify({ breaks: list })]);
const counted = async (name: string) => (await t.service(`select 1 from public.attendance_records where student_id = $1 and status = 'active'`, [kids[name]])).length;

before(async () => {
  t = await createTestDb();
  await t.db.exec(`create or replace function public.att_today() returns date language sql stable as $$ select date '2030-03-15' $$`);
  owner = await t.createAccount({ role: 'super_admin' });
  admin = await t.createAccount({ role: 'admin' });
  coach = await t.createAccount({ role: 'coach' });
  cover = await t.createAccount({ role: 'coach' });
  await rpc('attendance_set_approvers', [owner, '{' + admin + '}']);
  for (const n of ['stays', 'left', 'gone', 'away', 'stranger']) {
    const [r] = await t.service(`insert into public.students (full_name, level, assigned_coach_id, joining_date) values ($1, 3, $2, '2026-01-01') returning id`, ['Made Up ' + n, coach]);
    kids[n] = r.id;
  }
  const all = ['stays', 'left', 'gone', 'away'].map((n) => kids[n]);
  await rpc('publish_class_sessions', ['2030-03', JSON.stringify([
    { session_key: 'D10', date: '2030-03-10', start_time: '17:00', coach_id: coach, coach_name: 'C', student_ids: all },
    { session_key: 'D12', date: '2030-03-12', start_time: '17:00', coach_id: cover, coach_name: 'V', student_ids: all },
    { session_key: 'D14', date: '2030-03-14', start_time: '17:00', coach_id: coach, coach_name: 'C', student_ids: all },
  ])]);
  for (const r of await t.service(`select id, session_key from public.class_sessions`)) session[r.session_key] = r.id;
  // Left on the 13th; deleted on the 13th; on a break from the 13th
  await rpc('student_left_recorded', [admin, kids.left, '2030-03-13', 'Moved away', null]);
  await rpc('student_left_recorded', [admin, kids.stranger, '2030-03-13', 'Moved away', null]);
  await rpc('students_soft_delete', [owner, uuids(['gone']), null]);
  await t.service(`update public.students set deleted_at = '2030-03-13 12:00+05:30', left_at = '2030-03-13 12:00+05:30', left_on = '2030-03-13' where id = $1`, [kids.gone]);
  await breaks('away', [{ break_id: 'B1', start_date: '2030-03-13', status: 'active', applied_on: '2030-03-13' }]);
});
after(async () => t.close());

test('a class before the day they left, were deleted or went on a break: marked, approved and counted once', async () => {
  const names = ['stays', 'left', 'gone', 'away'];
  const r = await submit(coach, 'D10', names);
  assert.equal(r.ok, true, JSON.stringify(r));
  const again = await submit(coach, 'D10', names);
  assert.deepEqual([again.ok, again.replaced, again.request_id], [true, true, r.request_id], 'a double click changes the same request');
  assert.equal((await rpc('attendance_review', [admin, r.request_id, uuids(names), '[]', null])).ok, true);
  assert.equal((await rpc('attendance_review', [admin, r.request_id, uuids(names), '[]', null])).error, 'already_reviewed');
  assert.deepEqual([await counted('stays'), await counted('left'), await counted('gone'), await counted('away')], [1, 1, 1, 1]);
});

test('from that day on they are refused, and the answer says who is on a break', async () => {
  for (const n of ['left', 'gone']) assert.match((await submit(coach, 'D14', ['stays', n])).message, /Only current students/);
  const r = await submit(coach, 'D14', ['stays', 'away']);
  assert.equal(r.ok, false);
  assert.match(r.message, /On a break on that day: Made Up away\./);
  assert.equal((await submit(coach, 'D14', ['stays'])).ok, true);
});

test('a student who left and was not in the class is refused; so is one in a class entered by hand', async () => {
  assert.match((await submit(coach, 'D10', ['stranger'])).message, /Only current students/);
  assert.match((await submit(coach, null, ['left'], { date: '2030-03-09', start_time: '09:00' })).message, /Only current students/);
  assert.match((await submit(coach, null, ['away'], { date: '2030-03-14', start_time: '09:00' })).message, /On a break/);
  assert.equal((await submit(coach, null, ['away'], { date: '2030-03-09', start_time: '09:00' })).ok, true, 'before the break');
});

test('a break entered late does not take back a class already held; one that ended lets them come again', async () => {
  const on = (d: string) => rpc('student_on_break', [kids.away, d]);
  await breaks('away', [{ break_id: 'B1', start_date: '2030-03-05', status: 'active', applied_on: '2030-03-13' }]);
  assert.deepEqual([await on('2030-03-12'), await on('2030-03-13'), await on('2030-04-20')], [false, true, true]);
  await breaks('away', [{ break_id: 'B1', start_date: '2030-03-01', end_date: '2030-03-12', status: 'resumed', resumed_on: '2030-03-10', applied_on: '2030-03-01' }]);
  assert.deepEqual([await on('2030-03-09'), await on('2030-03-10')], [true, false]);
});

test('a cover coach submits the class they gave: the student and the cover coach are credited; the usual coach cannot', async () => {
  assert.equal((await submit(coach, 'D12', ['stays'])).error, 'not_found');
  const r = await submit(cover, 'D12', ['stays']);
  assert.equal(r.ok, true, JSON.stringify(r));
  await rpc('attendance_review', [admin, r.request_id, uuids(['stays']), '[]', null]);
  assert.deepEqual(await t.service(`select student_id, coach_id from public.attendance_records where session_key = 'D12' and status = 'active'`),
    [{ student_id: kids.stays, coach_id: cover }]);
});

test('an admin can record the student who came during a break', async () => {
  await breaks('away', [{ break_id: 'B1', start_date: '2030-03-13', status: 'active', applied_on: '2030-03-13' }]);
  assert.equal((await rpc('attendance_direct', [admin, uuids(['away']), session.D14, null, 'Came anyway'])).added, 1);
});
