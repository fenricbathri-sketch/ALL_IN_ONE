/**
 * Group K, K1 — Coach Attendance records (migration 20261231030000_coach_attendance, docs/features/10 §4 items 1.2–1.4)
 * against real Postgres (PGlite). npm run test:db / test:offline
 *   • the sync captures every published class of a coach as a snapshot row; nothing is ever suggested ABSENT
 *   • students officially present → PRESENT (STUDENT_INFERRED); every student absent → PENDING + "verify"; a cancelled
 *     class → CANCELLED; a coach-leave cancellation → PENDING + "confirm" (CQ5)
 *   • EXTRA = class_sessions.is_compensation (at least one make-up "C" student in the class) or kind extra
 *   • verify → ADMIN_VERIFIED, audited, never overwritten by the sync; a future class can't be marked Present
 *   • a class still to come follows the schedule; a class that took place keeps its snapshot; a past month is never
 *     rewritten (only its first capture); the database itself refuses direct changes and deletes
 *   • browsers and coaches get nothing; a force-deleted student's name leaves every snapshot; Clear all empties it
 * "Today" is pinned to 2026-03-15 in this test database (public.att_today()), so the dates below never drift.
 * Made-up names only.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, TestDb } from './harness';

let t: TestDb;
let owner: string, admin: string, coachA: string, coachB: string;
let k1: string, k2: string, k3: string, k4: string;
const TODAY = '2026-03-15';
const MONTH = '2026-03';
const PAST = '2026-02';
const PIN = '4826';

const rpc = async (fn: string, args: unknown[]) => {
  const ph = args.map((_, i) => `$${i + 1}`).join(', ');
  return (await t.service(`select public.${fn}(${ph}) r`, args))[0].r;
};
const sync = (month = MONTH, coach: string | null = null, actor: string | null = admin) => rpc('coach_attendance_sync', [actor, month, coach]);
const verify = (record: string, status: string, notes: string | null = null, actor = admin) => rpc('coach_attendance_verify', [actor, record, status, notes]);
const publish = (month: string, sessions: unknown[]) => t.service(`select public.publish_class_sessions($1, $2::jsonb)`, [month, JSON.stringify(sessions)]);
const sessionId = async (key: string) => (await t.service(`select id from public.class_sessions where session_key = $1`, [key]))[0]?.id;
const rec = async (key: string, coach = coachA) =>
  (await t.service(`select * from public.coach_attendance_records where session_key = $1 and coach_id = $2 order by created_at`, [key, coach]));
const one = async (key: string, coach = coachA) => {
  const r = await rec(key, coach);
  assert.equal(r.length, 1, `${key}: one record`);
  return r[0];
};
const counter = async () => Number((await t.service(`select version from public.live_counters where name = 'coach_attendance'`))[0].version);

/** March: a mix of past (≤ 15th) and future classes for coach A, one for coach B. */
let march: any[];

before(async () => {
  t = await createTestDb();
  await t.db.exec(`create or replace function public.att_today() returns date language sql stable set search_path = '' as $$ select date '${TODAY}' $$;`);
  owner = await t.createAccount({ role: 'super_admin' });
  await t.db.query(`update public.app_settings set recovery_owner_id = $1 where id = 1`, [owner]);
  admin = await t.createAccount({ role: 'admin' });
  coachA = await t.createAccount({ role: 'coach', fullName: 'Coach Alpha Test' });
  coachB = await t.createAccount({ role: 'coach', fullName: 'Coach Beta Test' });
  await rpc('attendance_set_approvers', [owner, `{${admin}}`]);
  const mk = async (name: string, code: string) =>
    (await t.service(`insert into public.students (full_name, level, assigned_coach_id, joining_date, student_code) values ($1, 3, $2, '2026-01-01', $3) returning id`, [name, coachA, code]))[0].id;
  k1 = await mk('Test Kid One', 'ZZK00001');
  k2 = await mk('Test Kid Two', 'ZZK00002');
  k3 = await mk('Test Kid Three', 'ZZK00003');
  k4 = await mk('Test Kid Four', 'ZZK00004');
  const g = { coach_id: coachA, coach_name: 'COACH ALPHA', batch_type: 'G', level: 3, level_name: 'Level 3' };
  march = [
    { session_key: 'CA-1', date: '2026-03-10', start_time: '18:00', end_time: '19:00', ...g, batch_label: 'G Level 3 Batch 1', student_ids: [k1, k2] },
    { session_key: 'CA-2', date: '2026-03-11', start_time: '18:00', end_time: '19:00', ...g, batch_type: 'I', batch_label: 'I Level 3', student_ids: [k3] },
    { session_key: 'CA-3', date: '2026-03-12', start_time: '17:00', end_time: '18:00', ...g, batch_label: 'G Level 3 Batch 2', student_ids: [k1, k2],
      compensation_for: { [k1]: { reason: 'make-up' } } },
    { session_key: 'CA-4', date: '2026-03-13', start_time: '17:00', end_time: '18:00', ...g, batch_type: 'I', batch_label: 'I Level 3 make-up', student_ids: [k4],
      compensation_for: { [k4]: { reason: 'make-up' } } },
    { session_key: 'CA-5', date: '2026-03-20', start_time: '18:00', end_time: '19:00', ...g, batch_label: 'G Level 3 Batch 1', student_ids: [k1, k2] },
    { session_key: 'CA-6', date: '2026-03-21', start_time: '18:00', end_time: '19:00', ...g, batch_label: 'G Level 3 Batch 1', student_ids: [k1, k2] },
    { session_key: 'CA-7', date: '2026-03-22', start_time: '18:00', end_time: '19:00', ...g, batch_label: 'G Level 3 Batch 1', student_ids: [k1, k2] },
    { session_key: 'CA-8', date: '2026-03-26', start_time: '18:00', end_time: '19:00', ...g, batch_type: 'L', batch_label: 'S Level 3', student_ids: [k3, k4] },
    { session_key: 'CA-9', date: '2026-03-14', start_time: '10:00', end_time: '12:00', ...g, kind: 'tournament', batch_label: 'Tournament',
      tournament: { label: 'Spring Rapid (test)' }, student_ids: [k1] },
    { session_key: 'CB-1', date: '2026-03-10', start_time: '19:00', end_time: '20:00', ...g, coach_id: coachB, coach_name: 'COACH BETA', batch_label: 'G Level 3 Batch 3', student_ids: [k3] },
  ];
  await publish(MONTH, march);
});
after(async () => t.close());

test('the sync captures every published class once, as a snapshot; nothing is ever suggested ABSENT', async () => {
  const before = await counter();
  const r = await sync();
  assert.equal(r.ok, true);
  assert.equal(r.frozen, false);
  assert.equal(r.inserted, 10);
  assert.ok((await counter()) > before, 'open pages are told (live counter)');
  const again = await sync();
  assert.deepEqual([again.inserted, again.updated, again.no_longer_scheduled], [0, 0, 0], 'idempotent');
  const all = await t.service(`select status, status_source from public.coach_attendance_records`);
  assert.equal(all.length, 10);
  assert.ok(all.every((x: any) => x.status !== 'ABSENT'), 'never ABSENT from the schedule');

  const a1 = await one('CA-1');
  assert.equal(a1.coach_name_snapshot, 'Coach Alpha Test', 'the account name, not the engine label');
  assert.equal(a1.class_type_snapshot, 'Group', "the academy's own class-type name");
  assert.equal(a1.class_type_code, 'G');
  assert.equal(a1.level_snapshot, 'Level 3');
  assert.equal(a1.level_number, 3);
  assert.equal(a1.month, MONTH);
  assert.equal(a1.class_origin, 'REGULAR');
  assert.equal(a1.batch_or_student_snapshot.title, 'G Level 3 Batch 1');
  assert.deepEqual(a1.batch_or_student_snapshot.students.map((s: any) => [s.name, s.code, s.makeup]), [['Test Kid One', 'ZZK00001', false], ['Test Kid Two', 'ZZK00002', false]]);
  assert.deepEqual([...a1.roster_student_ids].sort(), [k1, k2].sort());
  assert.deepEqual([a1.status, a1.status_source, a1.student_attendance_summary.hint], ['PENDING', 'SCHEDULE_SYNC', 'Attendance not submitted']);
  const a5 = await one('CA-5');
  assert.deepEqual([a5.status, a5.student_attendance_summary.hint], ['PENDING', 'Upcoming class']);
  // engine "L" is the academy's Squad (S); a tournament is flagged and titled by its name
  const a8 = await one('CA-8');
  assert.deepEqual([a8.class_type_code, a8.class_type_snapshot], ['S', 'Squad']);
  const a9 = await one('CA-9');
  assert.deepEqual([a9.is_tournament, a9.batch_or_student_snapshot.title], [true, 'Spring Rapid (test)']);
  assert.equal((await one('CB-1', coachB)).coach_name_snapshot, 'Coach Beta Test');
});

test('EXTRA follows class_sessions.is_compensation: one make-up student in the class is enough; none → REGULAR', async () => {
  assert.equal((await one('CA-1')).class_origin, 'REGULAR');
  const a3 = await one('CA-3');
  assert.equal(a3.class_origin, 'EXTRA');
  assert.deepEqual(a3.batch_or_student_snapshot.students.map((s: any) => s.makeup).sort(), [false, true]);
  const a4 = await one('CA-4');
  assert.equal(a4.class_origin, 'EXTRA');
  assert.equal(a4.batch_or_student_snapshot.students[0].makeup, true);
});

test('students present → PRESENT (suggested); pending request → waiting; every student absent → PENDING + "verify", never ABSENT', async () => {
  // CA-1: one of two present, approved
  const s1 = await rpc('attendance_submit', [coachA, await sessionId('CA-1'), null, `{${k1}}`, null]);
  assert.equal(s1.ok, true, JSON.stringify(s1));
  await sync();
  assert.equal((await one('CA-1')).student_attendance_summary.hint, 'Attendance submitted — waiting for approval');
  const req1 = (await t.service(`select id from public.attendance_requests where session_key = 'CA-1'`))[0].id;
  assert.equal((await rpc('attendance_review', [admin, req1, `{${k1}}`, '[]', null])).ok, true);
  await sync();
  const a1 = await one('CA-1');
  assert.deepEqual([a1.status, a1.status_source, a1.student_attendance_summary.label], ['PRESENT', 'STUDENT_INFERRED', '1/2 students present']);

  // CA-2: the only student was rejected (absent) → the coach is NOT marked absent, only a hint
  const s2 = await rpc('attendance_submit', [coachA, await sessionId('CA-2'), null, `{${k3}}`, null]);
  const req2 = s2.request_id || (await t.service(`select id from public.attendance_requests where session_key = 'CA-2'`))[0].id;
  assert.equal((await rpc('attendance_review', [admin, req2, '{}', JSON.stringify([{ student_id: k3, reason: 'Was absent' }]), null])).ok, true);
  await sync();
  const a2 = await one('CA-2');
  assert.deepEqual([a2.status, a2.status_source], ['PENDING', 'STUDENT_INFERRED']);
  assert.equal(a2.student_attendance_summary.hint, 'Student(s) absent — verify coach presence');
  assert.equal(a2.student_attendance_summary.label, '0/1 student present');
});

test('a cancelled class → CANCELLED; a coach-leave cancellation → PENDING with "confirm" (CQ5), never ABSENT', async () => {
  // CA-6 (coach leave) and CA-7 (holiday) leave the published plan; the engine tells why
  await publish(MONTH, march.filter((s) => s.session_key !== 'CA-6' && s.session_key !== 'CA-7'));
  await t.service(`select public.sessions_mark_cancelled($1::jsonb)`, [JSON.stringify([{ session_key: 'CA-6', reason: 'coach_leave' }, { session_key: 'CA-7', reason: 'holiday' }])]);
  await sync();
  const a6 = await one('CA-6');
  assert.deepEqual([a6.status, a6.status_source], ['PENDING', 'SCHEDULE_SYNC']);
  assert.match(a6.student_attendance_summary.hint, /Coach leave was declared .* confirm Absent \/ Leave/);
  const a7 = await one('CA-7');
  assert.deepEqual([a7.status, a7.student_attendance_summary.cancel_reason, a7.student_attendance_summary.hint], ['CANCELLED', 'holiday', 'Class cancelled (holiday)']);
  // the class comes back → it follows the schedule again
  await publish(MONTH, march);
  await sync();
  assert.equal((await one('CA-7')).status, 'PENDING');
  assert.equal((await one('CA-6')).status, 'PENDING');
  assert.equal((await one('CA-6')).student_attendance_summary.hint, 'Upcoming class');
});

test('verify → ADMIN_VERIFIED with who / when / note, one audit row; the sync never overwrites it', async () => {
  const a2 = await one('CA-2');
  const auditBefore = (await t.service(`select count(*)::int n from public.audit_logs where action = 'coach.attendance_verified'`))[0].n;
  const v = await verify(a2.id, 'absent', '  Coach was on leave  ');
  assert.equal(v.ok, true, JSON.stringify(v));
  assert.equal(v.unchanged, false);
  const after = await one('CA-2');
  assert.deepEqual([after.status, after.status_source, after.verified_by, after.notes], ['ABSENT', 'ADMIN_VERIFIED', admin, 'Coach was on leave']);
  assert.ok(after.verified_at);
  const audit = await t.service(`select * from public.audit_logs where action = 'coach.attendance_verified' order by id desc limit 1`);
  assert.equal(audit.length, 1);
  assert.equal((await t.service(`select count(*)::int n from public.audit_logs where action = 'coach.attendance_verified'`))[0].n, auditBefore + 1);
  assert.equal(audit[0].actor_user_id, admin);
  assert.equal(audit[0].target_id, a2.id);
  assert.deepEqual([audit[0].metadata.before.status, audit[0].metadata.after.status, audit[0].metadata.after.source], ['PENDING', 'ABSENT', 'ADMIN_VERIFIED']);

  // students' official attendance arrives AFTER an admin said Absent: the sync would suggest PRESENT, but the verified
  // row stays exactly as the admin left it
  const a3 = await one('CA-3');
  assert.equal(a3.status, 'PENDING');
  assert.equal((await verify(a3.id, 'ABSENT', 'Substitute took the class')).ok, true);
  const s3 = await rpc('attendance_submit', [coachA, await sessionId('CA-3'), null, `{${k1},${k2}}`, null]);
  assert.equal(s3.ok, true, JSON.stringify(s3));
  const req3 = (await t.service(`select id from public.attendance_requests where session_key = 'CA-3'`))[0].id;
  assert.equal((await rpc('attendance_review', [admin, req3, `{${k1},${k2}}`, '[]', null])).ok, true);
  const r = await sync();
  assert.ok(r.kept >= 2);
  const a3b = await one('CA-3');
  assert.deepEqual([a3b.status, a3b.status_source, a3b.notes], ['ABSENT', 'ADMIN_VERIFIED', 'Substitute took the class']);
  const still = await one('CA-2');
  assert.deepEqual([still.status, still.status_source, still.notes], ['ABSENT', 'ADMIN_VERIFIED', 'Coach was on leave']);
  const auditBefore2 = auditBefore + 2;

  // the same answer again: nothing written, no second audit row; no note given keeps the note, '' clears it
  assert.equal((await verify(a2.id, 'ABSENT')).unchanged, true);
  assert.equal((await t.service(`select count(*)::int n from public.audit_logs where action = 'coach.attendance_verified'`))[0].n, auditBefore2);
  await verify(a2.id, 'PRESENT');
  assert.equal((await one('CA-2')).notes, 'Coach was on leave');
  await verify(a2.id, 'PRESENT', '');
  assert.equal((await one('CA-2')).notes, null);
  // an admin can confirm a coach-leave class as Absent, ahead of the date
  assert.equal((await verify((await one('CA-6')).id, 'ABSENT', 'Leave')).ok, true);
});

test('verify refuses: a future class as Present (422), a bad status, an unknown record, a coach, a browser', async () => {
  const a5 = await one('CA-5');
  const fut = await verify(a5.id, 'PRESENT');
  assert.deepEqual([fut.ok, fut.status], [false, 422]);
  assert.equal((await verify(a5.id, 'LEAVE')).status, 400);
  assert.equal((await verify(a5.id, 'ABSENT', 'x'.repeat(501))).status, 400);
  assert.equal((await verify('00000000-0000-4000-8000-0000000000ff', 'ABSENT')).status, 404);
  await assert.rejects(verify(a5.id, 'ABSENT', null, coachA), /Admins only/);
  await assert.rejects(sync(MONTH, null, coachA), /Admins only/);
  await assert.rejects(rpc('coach_attendance_months', [coachA, coachA]), /Admins only/);
  assert.equal((await one('CA-5')).status_source, 'SCHEDULE_SYNC', 'nothing changed');
  for (const who of [coachA, admin]) {
    await assert.rejects(t.as(who, `select * from public.coach_attendance_records`), /permission denied/);
    await assert.rejects(t.as(who, `select public.coach_attendance_verify('${who}', '${a5.id}', 'ABSENT', null)`), /permission denied/);
    await assert.rejects(t.as(who, `select public.coach_attendance_sync('${who}', '${MONTH}', null)`), /permission denied/);
  }
  await assert.rejects(t.anon(`select * from public.coach_attendance_records`), /permission denied/);
});

test('a class still to come follows the schedule (same row); a class that took place keeps its snapshot', async () => {
  const a5 = await one('CA-5');
  const a1 = await one('CA-1');
  const moved = march.map((s) => {
    if (s.session_key === 'CA-5') return { ...s, date: '2026-03-27', start_time: '19:30', end_time: '20:30', level: 4, level_name: 'Level 4', student_ids: [k1, k2, k3] };
    if (s.session_key === 'CA-1') return { ...s, level: 5, level_name: 'Level 5', batch_label: 'Renamed batch', student_ids: [k1, k2, k3, k4] };
    return s;
  });
  await publish(MONTH, moved);
  const r = await sync();
  assert.ok(r.moved >= 1);
  const a5b = await one('CA-5');
  assert.equal(a5b.id, a5.id, 'the same record follows its class');
  const day = (await t.service(`select class_date::text d from public.coach_attendance_records where id = $1`, [a5.id]))[0].d;
  assert.deepEqual([day, a5b.start_time, a5b.level_snapshot, a5b.roster_student_ids.length], ['2026-03-27', '19:30:00', 'Level 4', 3]);
  const a1b = await one('CA-1');
  assert.deepEqual([a1b.level_snapshot, a1b.batch_or_student_snapshot.title, a1b.roster_student_ids.length], [a1.level_snapshot, 'G Level 3 Batch 1', 2], 'history is not rewritten');
  assert.equal(a1b.status, 'PRESENT', 'its suggested status still comes from the students who attended');
  await publish(MONTH, march);
  await sync();
});

test('a class given to another coach: the first coach keeps a CANCELLED row, the new coach gets a new one', async () => {
  await publish(MONTH, march.map((s) => (s.session_key === 'CA-8' ? { ...s, coach_id: coachB, coach_name: 'COACH BETA' } : s)));
  const r = await sync();
  assert.ok(r.no_longer_scheduled >= 1);
  const a = await one('CA-8', coachA);
  assert.deepEqual([a.status, a.student_attendance_summary.cancel_reason], ['CANCELLED', 'moved']);
  const b = await one('CA-8', coachB);
  assert.deepEqual([b.status, b.coach_name_snapshot], ['PENDING', 'Coach Beta Test']);
  // and back again: coach A's row follows the class again, coach B's is cancelled — no row is ever deleted
  await publish(MONTH, march);
  await sync();
  assert.equal((await one('CA-8', coachA)).status, 'PENDING');
  assert.equal((await one('CA-8', coachB)).status, 'CANCELLED');
});

test('a past month is history: only its first capture is written; later schedule changes never rewrite it', async () => {
  const feb = [
    { session_key: 'PF-1', date: '2026-02-10', start_time: '18:00', end_time: '19:00', coach_id: coachA, coach_name: 'COACH ALPHA', batch_type: 'G', level: 3, level_name: 'Level 3', batch_label: 'G Level 3 Batch 1', student_ids: [k1, k2] },
    { session_key: 'PF-2', date: '2026-02-12', start_time: '18:00', end_time: '19:00', coach_id: coachA, coach_name: 'COACH ALPHA', batch_type: 'I', level: 3, level_name: 'Level 3', batch_label: 'I Level 3', student_ids: [k3] },
  ];
  await publish(PAST, feb);
  const first = await sync(PAST);
  assert.deepEqual([first.frozen, first.inserted], [true, 2]);
  const pf1 = await one('PF-1');
  // February changes afterwards: a class moves, a student is added, a class is added — February's rows stay as they were
  await publish(PAST, [{ ...feb[0], date: '2026-02-11', student_ids: [k1, k2, k3] }, feb[1],
    { ...feb[1], session_key: 'PF-3', date: '2026-02-19' }]);
  const again = await sync(PAST);
  assert.deepEqual([again.inserted, again.updated, again.no_longer_scheduled], [0, 0, 0]);
  const pf1b = await one('PF-1');
  assert.deepEqual([pf1b.class_date, pf1b.roster_student_ids.length, pf1b.updated_at.toString()], [pf1.class_date, 2, pf1.updated_at.toString()]);
  assert.equal((await rec('PF-3')).length, 0);
  // another coach's first capture of that month still happens (months before this feature existed)
  await publish(PAST, [...feb, { ...feb[1], session_key: 'PF-B', coach_id: coachB, coach_name: 'COACH BETA' }]);
  assert.equal((await sync(PAST)).inserted, 1);
  assert.equal((await rec('PF-B', coachB)).length, 1);
  // an admin may still verify a past class: the status changes, the snapshot does not
  assert.equal((await verify(pf1.id, 'PRESENT', 'Confirmed from the class log')).ok, true);
  const pf1c = await one('PF-1');
  assert.deepEqual([pf1c.status, pf1c.status_source, pf1c.class_date], ['PRESENT', 'ADMIN_VERIFIED', pf1.class_date]);
  // the month picker lists both months, newest first
  assert.deepEqual(await rpc('coach_attendance_months', [admin, coachA]), [MONTH, PAST]);
});

test('the database itself refuses: deleting a record, rewriting a past month, editing a held class, un-verifying', async () => {
  const pf2 = await one('PF-2');
  await assert.rejects(t.service(`delete from public.coach_attendance_records where id = $1`, [pf2.id]), /never deleted/);
  await assert.rejects(t.service(`update public.coach_attendance_records set status = 'ABSENT' where id = $1`, [pf2.id]), /past month is history/);
  const a1 = await one('CA-1');
  await assert.rejects(t.service(`update public.coach_attendance_records set level_snapshot = 'Level 9' where id = $1`, [a1.id]), /keeps its snapshot/);
  await assert.rejects(t.service(`update public.coach_attendance_records set roster_student_ids = '{}' where id = $1`, [a1.id]), /keeps its snapshot/);
  const a2 = await one('CA-2');
  await assert.rejects(t.service(`update public.coach_attendance_records set status_source = 'SCHEDULE_SYNC', verified_at = null where id = $1`, [a2.id]), /admin-verified/);
  // the natural key: one row per coach, date, start time and class
  await assert.rejects(t.service(
    `insert into public.coach_attendance_records (coach_id, schedule_session_id, class_date, start_time) select coach_id, schedule_session_id, class_date, start_time from public.coach_attendance_records where id = $1`, [a1.id]), /coach_attendance_natural_key/);
  // ADMIN_VERIFIED and verified_at go together
  await assert.rejects(t.service(`insert into public.coach_attendance_records (coach_id, class_date, start_time, status_source) values ($1, '2026-03-30', '09:00', 'ADMIN_VERIFIED')`, [coachA]), /coach_attendance_verified/);
});

test("a force-deleted student's name leaves every snapshot; a class that had only them goes; Clear all empties the table", async () => {
  assert.equal((await rpc('force_pin_set', [owner, null, PIN])).ok, true);
  const a2 = await one('CA-2'); // k3 only
  const a8 = await one('CA-8'); // k3 + k4
  const pf2 = await one('PF-2'); // k3 only, a past month
  const r = await rpc('students_force_delete', [owner, PIN, `{${k3}}`]);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal((await t.service(`select count(*)::int n from public.coach_attendance_records where id = any($1)`, [[a2.id, pf2.id]]))[0].n, 0, 'classes that had only this student go with them');
  const a8b = (await t.service(`select * from public.coach_attendance_records where id = $1`, [a8.id]))[0];
  assert.ok(a8b, 'a class with other students stays');
  assert.ok(!a8b.roster_student_ids.includes(k3));
  assert.ok(!JSON.stringify(a8b.batch_or_student_snapshot).includes('Test Kid Three'), 'no name left behind');
  assert.ok(!JSON.stringify(a8b.batch_or_student_snapshot).includes('ZZK00003'), 'no code left behind');
  assert.ok(JSON.stringify(a8b.batch_or_student_snapshot).includes('Deleted student'));
  assert.equal((await t.service(`select count(*)::int n from public.coach_attendance_records where $1 = any(roster_student_ids)`, [k3]))[0].n, 0);

  // a coach deleted for good takes their attendance history along
  const bBefore = (await t.service(`select count(*)::int n from public.coach_attendance_records where coach_id = $1`, [coachB]))[0].n;
  assert.ok(bBefore > 0);
  assert.equal((await rpc('account_force_delete', [owner, PIN, coachB])).ok, true);
  assert.equal((await t.service(`select count(*)::int n from public.coach_attendance_records where coach_id = $1`, [coachB]))[0].n, 0);
  assert.equal((await t.service(`select count(*)::int n from public.coach_attendance_records where coach_id is null`))[0].n, 0, 'no orphan rows');

  assert.ok((await t.service(`select count(*)::int n from public.coach_attendance_records`))[0].n > 0);
  assert.equal((await rpc('data_clear_all', [owner, PIN])).ok, true);
  assert.equal((await t.service(`select count(*)::int n from public.coach_attendance_records`))[0].n, 0);
});
