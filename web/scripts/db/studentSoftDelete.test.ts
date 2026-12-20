/**
 * Student delete that can be undone (migration 20261231090000_student_soft_delete, MASTER_ENGINEERING_PROMPT Part A5,
 * owner decision 1 of 2026-12-13) — npm run test:db
 *   - Super Admin only; an Admin and a Coach are refused by the database
 *   - delete is a pure hide: batch seat, quotas and published class rosters stay as they were; the engine reads the
 *     student as Left on the delete day (past classes kept); an audit row per student
 *   - coaches no longer read the row; Past Students and the person picker leave the student out; staff see 'deleted'
 *   - Restore brings back the same status; a second Restore changes nothing (count 0); a deleted student who had left
 *     comes back as left
 * Made-up names only.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, TestDb } from './harness';

let t: TestDb;
let owner: string, admin: string, coach: string;
let ana: string, ben: string, cleo: string;
// The academy's day (the students trigger uses public.ist_today()), not the computer's UTC day: from 00:00 to 05:30 IST
// the two differ (report 2026-12-21). Set in before().
let MONTH: string, TODAY: string;

const rpc = async (fn: string, args: unknown[], casts: string[] = []) => {
  const ph = args.map((_, i) => `$${i + 1}${casts[i] ? '::' + casts[i] : ''}`).join(', ');
  return (await t.service(`select public.${fn}(${ph}) r`, args))[0].r;
};
const student = async (name: string, code: string) =>
  (await t.service(`insert into public.students (full_name, level, assigned_coach_id, joining_date, student_code, batch_id)
                    values ($1, 3, $2, '2026-01-01', $3, 'B-TEST-1') returning id`, [name, coach, code]))[0].id as string;
const row = async (id: string) => (await t.service(`select status::text, batch_id, deleted_at, left_on::text left_on from public.students where id = $1`, [id]))[0];
const engineStatus = async (code: string) =>
  (await t.service(`select data_json::jsonb ->> 'status' s, data_json::jsonb ->> 'left_date' d from scheduler.students where student_id = $1`, [code]))[0];
const refused = async (p: Promise<unknown>) => assert.rejects(p, (e: any) => /Super Admin/.test(String(e?.message)));

before(async () => {
  t = await createTestDb();
  TODAY = (await t.service(`select public.ist_today()::text d`))[0].d;
  MONTH = TODAY.slice(0, 7);
  owner = await t.createAccount({ role: 'super_admin' });
  admin = await t.createAccount({ role: 'admin' });
  coach = await t.createAccount({ role: 'coach' });
  ana = await student('Test Pupil Ana', 'ZZD00001');
  ben = await student('Test Pupil Ben', 'ZZD00002');
  cleo = await student('Test Pupil Cleo', 'ZZD00003');
  await t.service(`select public.publish_class_sessions($1, $2::jsonb)`, [MONTH, JSON.stringify([
    { session_key: 'SD-1', date: TODAY, start_time: '07:00', coach_id: coach, coach_name: 'CA', batch_label: 'GA', student_ids: [ana, ben] },
  ])]);
  for (const s of [ana, ben]) await rpc('set_monthly_quota', [admin, s, MONTH, 8]);
});
after(async () => t.close());

test('only a Super Admin deletes, restores or lists deleted students', async () => {
  await refused(rpc('students_soft_delete', [admin, [ana], 'x'], ['', 'uuid[]', '']));
  await refused(rpc('students_soft_delete', [coach, [ana], 'x'], ['', 'uuid[]', '']));
  await refused(rpc('students_restore', [admin, [ana]], ['', 'uuid[]']));
  await refused(rpc('students_deleted_list', [coach]));
  // browsers cannot call them at all
  await assert.rejects(t.as(owner, `select public.students_soft_delete($1, $2::uuid[], null)`, [owner, `{${ana}}`]));
  assert.equal((await row(ana)).deleted_at, null, 'nothing changed');
});

test('delete hides the student and keeps every link; Restore brings back the same student once', async () => {
  const quotaBefore = await t.service(`select quota from public.monthly_quotas where student_id = $1 and month = $2`, [ana, MONTH]);
  const rosterBefore = await t.service(`select count(*)::int n from public.class_session_students where student_id = $1`, [ana]);
  const auditBefore = (await t.service(`select count(*)::int n from public.audit_logs where action in ('student.deleted', 'student.delete_undone')`))[0].n;

  const del = await rpc('students_soft_delete', [owner, [ana], 'Added by mistake'], ['', 'uuid[]', '']);
  assert.equal(del.ok, true);
  assert.equal(del.count, 1);
  const r = await row(ana);
  assert.equal(r.status, 'past');
  assert.ok(r.deleted_at);
  assert.equal(r.batch_id, 'B-TEST-1', 'the batch seat stays (restore is exact)');
  assert.equal(r.left_on, TODAY, 'Left on the delete day (the students trigger), so past classes stay as history');
  assert.deepEqual(await t.service(`select quota from public.monthly_quotas where student_id = $1 and month = $2`, [ana, MONTH]), quotaBefore);
  assert.deepEqual(await t.service(`select count(*)::int n from public.class_session_students where student_id = $1`, [ana]), rosterBefore);
  const eng = await engineStatus('ZZD00001');
  assert.equal(eng.s, 'LEFT', 'the engine drops the student from later classes and keeps past ones');
  assert.equal(eng.d, TODAY);

  // who sees what
  assert.equal((await t.as(coach, `select count(*)::int n from public.students where id = $1`, [ana]))[0].n, 0, 'coach: no row');
  assert.equal((await t.as(coach, `select count(*)::int n from public.students where id = $1`, [ben]))[0].n, 1, 'coach: others still there');
  assert.equal((await t.as(admin, `select count(*)::int n from public.students where id = $1`, [ana]))[0].n, 1, 'staff still read it');
  const coachStatus = await t.service(`select * from public.student_status_list($1, null) where student_id = $2`, [coach, ana]);
  assert.equal(coachStatus.length, 0);
  const staffStatus = await t.service(`select lifecycle from public.student_status_list($1, null) where student_id = $2`, [admin, ana]);
  assert.equal(staffStatus[0].lifecycle, 'deleted');
  assert.equal((await t.service(`select count(*)::int n from public.students_past_list($1) where id = $2`, [admin, ana]))[0].n, 0, 'not a Past student');
  assert.equal((await t.service(`select count(*)::int n from public.people_search($1, 'ana', 'student', null, null, 'all', 20) where id = $2`, [admin, ana]))[0].n, 0);
  const listed = await t.service(`select id, status_before from public.students_deleted_list($1)`, [owner]);
  assert.deepEqual(listed.map((x: any) => [x.id, x.status_before]), [[ana, 'current']]);

  // a second delete of the same student changes nothing
  assert.equal((await rpc('students_soft_delete', [owner, [ana], null], ['', 'uuid[]', ''])).count, 0);

  const back = await rpc('students_restore', [owner, [ana]], ['', 'uuid[]']);
  assert.equal(back.count, 1);
  assert.equal(back.from, TODAY);
  const after = await row(ana);
  assert.equal(after.status, 'current');
  assert.equal(after.deleted_at, null);
  assert.equal(after.batch_id, 'B-TEST-1');
  assert.equal(after.left_on, null, 'the leaving date goes with the restore');
  assert.equal((await engineStatus('ZZD00001')).s, 'ACTIVE');
  assert.equal((await t.as(coach, `select count(*)::int n from public.students where id = $1`, [ana]))[0].n, 1, 'coach sees them again');
  assert.equal((await rpc('students_restore', [owner, [ana]], ['', 'uuid[]'])).count, 0, 'idempotent');
  const audits = (await t.service(`select count(*)::int n from public.audit_logs where action in ('student.deleted', 'student.delete_undone')`))[0].n;
  assert.equal(audits - auditBefore, 2, 'one audit row for the delete, one for the restore');
});

test('a deleted student who had already left comes back as left', async () => {
  await t.service(`update public.students set status = 'past', left_on = $2 where id = $1`, [cleo, '2026-02-01']);
  assert.equal((await rpc('students_soft_delete', [owner, [cleo], null], ['', 'uuid[]', ''])).count, 1);
  assert.equal((await rpc('students_restore', [owner, [cleo]], ['', 'uuid[]'])).count, 1);
  const r = await row(cleo);
  assert.equal(r.status, 'past');
  assert.equal(r.left_on, '2026-02-01', 'their own leaving date is kept');
  assert.equal((await t.service(`select count(*)::int n from public.students_past_list($1) where id = $2`, [admin, cleo]))[0].n, 1);
});

test('a deleted student cannot be reactivated, marked left or edited into another status until restored', async () => {
  const dana = await student('Test Pupil Dana', 'ZZD00004');
  assert.equal((await rpc('students_soft_delete', [owner, [dana], null], ['', 'uuid[]', ''])).count, 1);
  await assert.rejects(rpc('student_reactivated', [admin, dana, null], ['', '', 'uuid']), /Restore them first/);
  const ctx = await rpc('student_action_context', [admin, dana]);
  assert.equal(ctx.ok, false);
  assert.equal(ctx.error, 'student_deleted', 'every lifecycle action is refused with a clear message');
  await assert.rejects(t.service(`update public.students set status = 'current' where id = $1`, [dana]), /Restore them first/);
  assert.equal((await row(dana)).status, 'past');
  // other fields may still change (the engine's seat mirror)
  await t.service(`update public.students set batch_id = 'B-TEST-2' where id = $1`, [dana]);
  assert.equal((await rpc('students_restore', [owner, [dana]], ['', 'uuid[]'])).count, 1);
  assert.equal((await row(dana)).status, 'current');
});
