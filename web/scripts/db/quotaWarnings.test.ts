/**
 * DB-02 (full fix 2026-12-23): the "over quota" integrity notice counts a month's allowance the way the quota rows do
 * (public.attendance_quota_rows): the month's number, plus one for each attended class given by a compensation request (an
 * explicit extra, owner Q94), plus a make-up moved in from another month, minus one moved out. Before, it counted every
 * attended class against the bare number, so an extra seat or a moved make-up showed as "over quota" in the report while
 * Attendance said it was not. "Today" is fixed at 2030-03-20. Made-up names only.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, TestDb } from './harness';
import { runChecks } from '../integrity/checks';

let t: TestDb;
let owner: string, admin: string, coach: string, kid: string, other: string;
const session: Record<string, string> = {};
const rpc = async (fn: string, args: unknown[]) => (await t.service(`select public.${fn}(${args.map((_, i) => '$' + (i + 1)).join(', ')}) r`, args))[0].r;
const record = (key: string, who = kid) => rpc('attendance_direct', [admin, `{${who}}`, session[key], null, 'Test']);
const flagged = async () => {
  const [r] = await runChecks(async (sql) => (await t.service(sql)) as { row: string }[], ['over_quota_attended']);
  return r.samples;
};
const quotaRow = async (who = kid) => (await t.service(`select * from public.attendance_quota_rows($1, '2030-03', $2)`, [admin, who]))[0];

before(async () => {
  t = await createTestDb();
  await t.db.exec(`create or replace function public.att_today() returns date language sql stable as $$ select date '2030-03-20' $$`);
  owner = await t.createAccount({ role: 'super_admin' });
  admin = await t.createAccount({ role: 'admin' });
  coach = await t.createAccount({ role: 'coach' });
  await rpc('attendance_set_approvers', [owner, '{' + admin + '}']);
  for (const n of ['seat', 'other']) {
    const [r] = await t.service(`insert into public.students (full_name, level, assigned_coach_id, joining_date) values ($1, 3, $2, '2026-01-01') returning id`, ['Made Up ' + n, coach]);
    if (n === 'seat') kid = r.id; else other = r.id;
  }
  const s = (key: string, date: string, comp?: object) => ({ session_key: key, date, start_time: '17:00', coach_id: coach, coach_name: 'C',
    student_ids: [kid, other], ...(comp ? { compensation_for: { [kid]: comp } } : {}) });
  await rpc('publish_class_sessions', ['2030-03', JSON.stringify([
    s('R1', '2030-03-10'), s('X1', '2030-03-11', { kind: 'request', request_id: 'made-up' }), s('R2', '2030-03-12'), s('R3', '2030-03-13'),
  ])]);
  for (const r of await t.service(`select id, session_key from public.class_sessions`)) session[r.session_key] = r.id;
  for (const who of [kid, other]) {
    await t.service(`insert into public.monthly_quotas (student_id, month, quota, source) values ($1, '2030-03', 1, 'manual')
                     on conflict (student_id, month) do update set quota = 1, source = 'manual'`, [who]);
  }
});
after(async () => t.close());

test('an attended extra seat brings its own allowance: not over quota in Attendance nor in the report', async () => {
  await record('R1');
  await record('X1');
  const q = await quotaRow();
  assert.deepEqual([q.completed, q.remaining, q.over_quota], [2, 0, false]);
  assert.deepEqual(await flagged(), []);
});

test('inverse: one more regular class is over quota in both, counted once', async () => {
  await record('R2');
  const q = await quotaRow();
  assert.deepEqual([q.completed, q.remaining, q.over_quota], [3, -1, true]);
  const rows = await flagged();
  assert.equal(rows.length, 1);
  assert.match(rows[0], / · 2030-03 · 3 attended$/);
});

test('a make-up moved in from February adds one; moved out to April takes one away (same as the quota rows)', async () => {
  // A February absence whose make-up was placed in March (raw insert: the case itself is not what is tested here)
  await t.service(`insert into public.absence_cases (student_id, session_key, class_date, status, compensation)
                   values ($1, 'FEB-1', '2030-02-20', 'rescheduled', '{"month": "2030-03"}')`, [kid]);
  assert.deepEqual([(await quotaRow()).over_quota, (await flagged()).length], [false, 0], '3 attended, allowance 1 + 1 extra + 1 moved in');
  // The other student: two regular classes and one March absence made up in April → allowance 0, over in both
  await record('R1', other);
  await t.service(`insert into public.absence_cases (student_id, session_key, class_date, status, compensation)
                   values ($1, 'MAR-1', '2030-03-12', 'rescheduled', '{"month": "2030-04"}')`, [other]);
  const q = await quotaRow(other);
  assert.deepEqual([q.completed, q.remaining, q.over_quota], [1, -1, true]);
  assert.equal((await flagged()).length, 1, 'only the other student');
  assert.match((await flagged())[0], / · 2030-03 · 1 attended$/);
});
