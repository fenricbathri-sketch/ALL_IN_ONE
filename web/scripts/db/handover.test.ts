/**
 * Coach break handover (migration 20261231120000_coach_break_handover, BREAK_HANDOVER_BUILD_PROMPT Parts 3–6) against
 * real Postgres (PGlite). npm run test:db / test:offline
 *   • a break: staff only, audited, overlapping / past / > 2 months refused; cancel needs a reason
 *   • a handover change set: applied → one class_handovers row per class + ONE audit row (overrides with their reason);
 *     a class with a time warning and no reason is refused (nothing applied); outside the break refused
 *   • coach attendance: the class of the coach on break → ABSENT "Absent (Break)"; the cover coach's class → EXTRA
 *     (never in Absolute Attendance); a short leave → "Absent (Leave)"; Undo → both go back to their schedule
 *   • the month's baseline is captured once (regular classes) and never changes, also not after a handover
 *   • Undo refused once the cover coach recorded attendance; coaches and browsers get nothing
 * "Today" is pinned to 2026-03-15. Made-up names only.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, TestDb } from './harness';

let t: TestDb;
let owner: string, admin: string, coachA: string, coachB: string;
let k1: string, k2: string;
const TODAY = '2026-03-15';
const MONTH = '2026-03';

const rpc = async (fn: string, args: unknown[]) => {
  const ph = args.map((_, i) => `$${i + 1}`).join(', ');
  return (await t.service(`select public.${fn}(${ph}) r`, args))[0].r;
};
const sync = () => rpc('coach_attendance_sync', [admin, MONTH, null]);
const publish = (sessions: unknown[]) => t.service(`select public.publish_class_sessions($1, $2::jsonb)`, [MONTH, JSON.stringify(sessions)]);
const row = async (key: string, coach: string) =>
  (await t.service(`select * from public.coach_attendance_records where session_key = $1 and coach_id = $2`, [key, coach]))[0];
const audits = async (action: string) => (await t.service(`select * from public.audit_logs where action = $1 order by id`, [action]));
const changeSet = async (plan: object) =>
  (await t.service(`select public.change_set_create($1, 'coach_handover', 'Handover (test)', '{${MONTH}}', '{}'::jsonb, $2::jsonb, null) r`,
    [admin, JSON.stringify(plan)]))[0].r as string;
const applied = (id: string) => rpc('coach_handover_change_applied', [admin, id, '{EX-1}', JSON.stringify({ results: [] })]);

const g = (coach: string, name: string) => ({ coach_id: coach, coach_name: name, batch_type: 'G', level: 3, level_name: 'Level 3' });
let base: any[];

before(async () => {
  t = await createTestDb();
  await t.db.exec(`create or replace function public.att_today() returns date language sql stable set search_path = '' as $$ select date '${TODAY}' $$;`);
  owner = await t.createAccount({ role: 'super_admin' });
  admin = await t.createAccount({ role: 'admin' });
  coachA = await t.createAccount({ role: 'coach', fullName: 'Coach Alpha Test' });
  coachB = await t.createAccount({ role: 'coach', fullName: 'Coach Beta Test' });
  const mk = async (name: string, code: string) =>
    (await t.service(`insert into public.students (full_name, level, assigned_coach_id, joining_date, student_code) values ($1, 3, $2, '2026-01-01', $3) returning id`, [name, coachA, code]))[0].id;
  k1 = await mk('Test Kid One', 'ZZH00001');
  k2 = await mk('Test Kid Two', 'ZZH00002');
  base = [
    { session_key: 'HA-1', date: '2026-03-10', start_time: '18:00', end_time: '19:00', ...g(coachA, 'COACH ALPHA'), batch_label: 'G L3 A', student_ids: [k1] },
    { session_key: 'HA-2', date: '2026-03-20', start_time: '18:00', end_time: '19:00', ...g(coachA, 'COACH ALPHA'), batch_label: 'G L3 A', student_ids: [k1] },
    { session_key: 'HA-3', date: '2026-03-21', start_time: '18:00', end_time: '19:00', ...g(coachA, 'COACH ALPHA'), batch_label: 'G L3 A', student_ids: [k1] },
    { session_key: 'HA-4', date: '2026-03-27', start_time: '18:00', end_time: '19:00', ...g(coachA, 'COACH ALPHA'), batch_label: 'G L3 A', student_ids: [k1] },
    { session_key: 'HB-1', date: '2026-03-20', start_time: '17:00', end_time: '18:00', ...g(coachB, 'COACH BETA'), batch_label: 'G L3 B', student_ids: [k2] },
  ];
  await publish(base);
  await sync();
});
after(async () => t.close());

let breakId: string;

test('a break: staff only, audited; overlapping, past and too long refused', async () => {
  const r = await rpc('coach_break_create', [admin, coachA, '2026-03-18', '2026-03-24', 'Family trip']);
  assert.equal(r.ok, true, JSON.stringify(r));
  breakId = r.id;
  assert.equal((await audits('coach.break_created')).length, 1);
  assert.equal((await rpc('coach_break_create', [admin, coachA, '2026-03-24', '2026-03-30', null])).status, 409, 'overlap');
  assert.equal((await rpc('coach_break_create', [admin, coachA, '2026-03-01', '2026-03-05', null])).status, 422, 'past');
  assert.equal((await rpc('coach_break_create', [admin, coachA, '2026-04-01', '2026-06-30', null])).status, 422, 'too long');
  await assert.rejects(rpc('coach_break_create', [coachB, coachA, '2026-04-01', '2026-04-02', null]), /Admins only/);
  for (const who of [coachA, admin]) {
    await assert.rejects(t.as(who, `select * from public.coach_breaks`), /permission denied/);
    await assert.rejects(t.as(who, `select * from public.class_handovers`), /permission denied/);
    await assert.rejects(t.as(who, `select * from public.coach_month_baselines`), /permission denied/);
    await assert.rejects(t.as(who, `select public.coach_break_create('${who}', '${coachA}', '2026-04-01', '2026-04-02', null)`), /permission denied/);
  }
  await assert.rejects(t.anon(`select * from public.class_handovers`), /permission denied/);
});

test('the engine hears of an active break (first and last day, never the note) and of its end', async () => {
  const engine = async () => (await t.service(`select public.engine_config_json() c`))[0].c;
  const version = async () => Number((await t.service(`select version from scheduler.data_version`))[0].version);
  await t.service(`insert into public.coach_scheduling (profile_id, engine_key) values ($1, 'COACH ALPHA')
                   on conflict (profile_id) do update set engine_key = excluded.engine_key`, [coachA]);
  assert.deepEqual((await engine()).coach_breaks, [{ coach: 'COACH ALPHA', from: '2026-03-18', to: '2026-03-24' }]);
  assert.deepEqual((await engine()).closures, [], 'a break is not a leave: the coach keeps their classes until they are handed over');
  const before = await version();
  const second = await rpc('coach_break_create', [admin, coachA, '2026-05-04', '2026-05-05', null]);
  assert.equal(second.ok, true, JSON.stringify(second));
  assert.ok((await version()) > before, 'the engine reads its configuration again');
  assert.equal((await engine()).coach_breaks.length, 2);
  const recorded = await version();
  assert.equal((await rpc('coach_break_cancel', [admin, second.id, 'Not needed'])).ok, true);
  assert.ok((await version()) > recorded);
  assert.deepEqual((await engine()).coach_breaks.map((b: any) => b.from), ['2026-03-18'], 'an ended break is gone');
});

test('the baseline is captured once from the regular classes', async () => {
  const b = await t.service(`select coach_id, baseline_classes from public.coach_month_baselines where month = $1 order by baseline_classes desc`, [MONTH]);
  assert.deepEqual(b.map((x: any) => [x.coach_id, x.baseline_classes]), [[coachA, 4], [coachB, 1]]);
  await assert.rejects(t.service(`update public.coach_month_baselines set baseline_classes = 99`), /fixed once captured/);
});

test('a month synced ahead (published early) gets no baseline; the first sync on or after the 1st captures it', async () => {
  const pin = (d: string) => t.db.exec(`create or replace function public.att_today() returns date language sql stable set search_path = '' as $$ select date '${d}' $$;`);
  const APRIL = '2026-04';
  await t.service(`select public.publish_class_sessions($1, $2::jsonb)`, [APRIL, JSON.stringify([
    { session_key: 'HA-APR-1', date: '2026-04-06', start_time: '18:00', end_time: '19:00', ...g(coachA, 'COACH ALPHA'), batch_label: 'G L3 A', student_ids: [k1] },
  ])]);
  await rpc('coach_attendance_sync', [admin, APRIL, null]);
  const count = async () => (await t.service(`select count(*)::int n from public.coach_month_baselines where month = $1`, [APRIL]))[0].n;
  assert.equal(await count(), 0, 'synced in March: April is not captured yet');
  try {
    await pin('2026-04-01');
    await rpc('coach_attendance_sync', [admin, APRIL, null]);
    const b = await t.service(`select coach_id, baseline_classes from public.coach_month_baselines where month = $1`, [APRIL]);
    assert.deepEqual(b.map((x: any) => [x.coach_id, x.baseline_classes]), [[coachA, 1]]);
  } finally {
    await pin(TODAY);
  }
});

const plan = (over: Partial<Record<string, unknown>> = {}, h: Partial<Record<string, unknown>> = {}) => ({
  leave_type: 'break', break_id: breakId, original_coach_id: coachA, original_coach_key: 'COACH ALPHA',
  handovers: [
    { session_key: 'HA-2', class_date: '2026-03-20', start_time: '18:00', time_slot: '06:00 PM', cover_coach_id: coachB, cover_coach_key: 'COACH BETA',
      batch_type: 'G', level_number: 3, warnings: [], ...h },
    { session_key: 'HA-3', class_date: '2026-03-21', start_time: '18:00', time_slot: '06:00 PM', cover_coach_id: coachB, cover_coach_key: 'COACH BETA',
      batch_type: 'G', level_number: 3, warnings: [{ kind: 'time', text: 'outside hours' }], preference_override_reason: 'Coach agreed on the phone' },
  ],
  ops: [], ...over,
});

let csId: string;

test('a class with a time warning needs the reason; a class outside the break is refused; nothing applied', async () => {
  const noReason = await changeSet(plan({}, { warnings: [{ kind: 'time', text: 'outside' }] }));
  await assert.rejects(applied(noReason), /override reason/);
  const outside = await changeSet(plan({}, { class_date: '2026-03-27', session_key: 'HA-4' }));
  await assert.rejects(applied(outside), /outside the break/);
  assert.equal((await t.service(`select count(*)::int n from public.class_handovers`))[0].n, 0);
  assert.equal((await t.service(`select count(*)::int n from public.change_sets where status = 'applied'`))[0].n, 0);
});

test('applied: one row per class, one audit row with the override reason; attendance follows', async () => {
  csId = await changeSet(plan());
  const r = await applied(csId);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.handovers, 2);
  const rows = await t.service(`select * from public.class_handovers where change_set_id = $1 order by class_date`, [csId]);
  assert.deepEqual(rows.map((x: any) => [x.session_key, x.original_coach_id, x.cover_coach_id, x.leave_type, x.is_cover_class, x.status]),
    [['HA-2', coachA, coachB, 'break', true, 'active'], ['HA-3', coachA, coachB, 'break', true, 'active']]);
  assert.equal(rows[1].preference_override_reason, 'Coach agreed on the phone');
  const a = await audits('coach.handover_applied');
  assert.equal(a.length, 1);
  assert.equal(a[0].metadata.classes, 2);
  assert.equal(a[0].metadata.preference_overrides[0].reason, 'Coach agreed on the phone');

  // the engine's move reaches class_sessions on the next publish: the classes now belong to coach B
  await publish(base.map((s) => (s.session_key === 'HA-2' || s.session_key === 'HA-3' ? { ...s, ...g(coachB, 'COACH BETA') } : s)));
  const s = await sync();
  assert.equal(s.absent_handed_over, 2);
  const a2 = await row('HA-2', coachA);
  assert.deepEqual([a2.status, a2.student_attendance_summary.leave], ['ABSENT', 'break']);
  assert.match(a2.student_attendance_summary.hint, /^Absent \(Break\) — handed over to Coach Beta Test/);
  const b2 = await row('HA-2', coachB);
  assert.deepEqual([b2.class_origin, b2.status], ['EXTRA', 'PENDING'], 'a cover class is EXTRA for the cover coach');
  assert.equal((await row('HB-1', coachB)).class_origin, 'REGULAR', "the cover coach's own class stays REGULAR");
  assert.equal((await row('HA-4', coachA)).status, 'PENDING', 'a class after the break is untouched');
  const b = await t.service(`select baseline_classes from public.coach_month_baselines where coach_id = $1 and month = $2`, [coachB, MONTH]);
  assert.equal(b[0].baseline_classes, 1, 'cover classes never change the baseline');
});

test('the Approver: the away coach cannot send a covered class; the cover coach can, and the request is theirs alone', async () => {
  const today = (d: string) => t.db.exec(`create or replace function public.att_today() returns date language sql stable set search_path = '' as $$ select date '${d}' $$;`);
  const s = (await t.service(`select id, coach_id from public.class_sessions where session_key = 'HA-2'`))[0];
  assert.equal(s.coach_id, coachB, 'the class waits under the cover coach (also in "Not submitted")');
  await today('2026-03-20');
  try {
    const away = await rpc('attendance_submit', [coachA, s.id, null, `{${k1}}`, null]);
    assert.equal(away.error, 'not_found', JSON.stringify(away));
    const cover = await rpc('attendance_submit', [coachB, s.id, null, `{${k1}}`, null]);
    assert.ok(!cover.error, JSON.stringify(cover));
    const inbox = await t.service(`select coach_id from public.attendance_requests where session_id = $1 and status = 'pending'`, [s.id]);
    assert.deepEqual(inbox.map((x: any) => x.coach_id), [coachB]);
  } finally {
    await t.service(`delete from public.attendance_requests where session_id = $1`, [s.id]);
    await today(TODAY);
  }
});

test('Undo: refused once the cover coach recorded attendance; otherwise both classes go back', async () => {
  // an attendance request by the cover coach on HA-2 blocks the Undo
  const sid = (await t.service(`select id from public.class_sessions where session_key = 'HA-2'`))[0].id;
  await t.service(`insert into public.attendance_requests (session_id, session_key, coach_id, class_date, start_time, status)
                   values ($1, 'HA-2', $2, '2026-03-20', '18:00', 'pending')`, [sid, coachB]);
  const blocked = await rpc('coach_handover_undo_check', [csId]);
  assert.deepEqual([blocked.ok, blocked.status], [false, 409]);
  await t.service(`delete from public.attendance_request_students where request_id in (select id from public.attendance_requests where session_id = $1)`, [sid]).catch(() => undefined);
  await t.service(`delete from public.attendance_requests where session_id = $1`, [sid]);
  assert.equal((await rpc('coach_handover_undo_check', [csId])).ok, true);
  await assert.rejects(rpc('coach_handover_change_undone', [coachA, csId, 'x']), /Admins only/);
  const u = await rpc('coach_handover_change_undone', [admin, csId, 'Coach came back early']);
  assert.equal(u.ok, true, JSON.stringify(u));
  assert.equal(u.handovers_undone, 2);
  assert.equal((await audits('coach.handover_undone')).length, 1);
  await publish(base);
  await sync();
  assert.equal((await row('HA-2', coachA)).status, 'PENDING', 'Absent (Break) goes with the Undo');
  assert.equal((await row('HA-2', coachB)).status, 'CANCELLED');
});

test('a short leave (no break record) marks Absent (Leave); cancelling a break needs a reason', async () => {
  const id = await changeSet({ leave_type: 'short_leave', original_coach_id: coachA, original_coach_key: 'COACH ALPHA', ops: [],
    handovers: [{ session_key: 'HA-4', class_date: '2026-03-27', start_time: '18:00', time_slot: '06:00 PM', cover_coach_id: coachB,
                  cover_coach_key: 'COACH BETA', warnings: [] }] });
  assert.equal((await applied(id)).ok, true);
  await publish(base.map((s) => (s.session_key === 'HA-4' ? { ...s, ...g(coachB, 'COACH BETA') } : s)));
  await sync();
  const a4 = await row('HA-4', coachA);
  assert.deepEqual([a4.status, a4.student_attendance_summary.leave], ['ABSENT', 'short_leave']);
  assert.match(a4.student_attendance_summary.hint, /^Absent \(Leave\)/);
  assert.equal((await rpc('coach_break_cancel', [admin, breakId, ''])).status, 400);
  assert.equal((await rpc('coach_break_cancel', [admin, breakId, 'Plans changed'])).ok, true);
  assert.equal((await audits('coach.break_cancelled')).length, 2);
});

test('Force delete of a coach takes their breaks, handovers and baselines', async () => {
  const PIN = '4826';
  await t.db.query(`update public.app_settings set recovery_owner_id = $1 where id = 1`, [owner]);
  assert.equal((await rpc('force_pin_set', [owner, null, PIN])).ok, true);
  assert.ok((await t.service(`select count(*)::int n from public.class_handovers where cover_coach_id = $1`, [coachB]))[0].n > 0);
  const r = await rpc('account_force_delete', [owner, PIN, coachB]);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal((await t.service(`select count(*)::int n from public.class_handovers where cover_coach_key = 'COACH BETA'`))[0].n, 0);
  assert.equal((await t.service(`select count(*)::int n from public.coach_month_baselines where coach_id = $1`, [coachB]))[0].n, 0);
  assert.equal((await rpc('data_clear_all', [owner, PIN])).ok, true);
  for (const x of ['class_handovers', 'coach_breaks', 'coach_month_baselines']) {
    assert.equal((await t.service(`select count(*)::int n from public.${x}`))[0].n, 0, `Clear all empties ${x}`);
  }
});
