/**
 * Group K, K5 — the brief's Phase 3 checklist (docs/features/10 §4), one test per box, end to end:
 * the REAL route handlers (server/routes/coachAttendance.ts, server/routes/ageSegregation.ts) with their database calls
 * pointed at real Postgres (PGlite, every migration applied), the SQL functions, and the shared formulas — what the
 * page shows is exactly what these tests read. npm run test:db / test:offline
 *
 * Timeline: "today" (public.att_today() and the routes' today) starts on 2026-03-31, so all of March 2026 has taken
 * place; the historical-immutability test then moves it to 2026-04-10 (March becomes a past month).
 * March 2026: the 2nd is a Monday, so Mon–Fri from the 2nd to the 27th is exactly 20 regular classes per coach.
 * Made-up names only.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, TestDb } from './harness';
import type { RouteContext } from '../../server/core/router';
import { coachAttendanceRoutes, coachAttDeps } from '../../server/routes/coachAttendance';
import { ageDeps, ageSegregationRoutes } from '../../server/routes/ageSegregation';
import { drawerFilter, dayLabelOf } from '../../shared/coachAttendance';
import { AGE_CATEGORIES, inCategory } from '../../shared/ageSegregation';

let t: TestDb;
let today = '2026-03-31';
let owner: string, admin: string;
const coaches: Record<string, string> = {};
const kids: Record<string, string> = {};
const original = { coach: { ...coachAttDeps }, age: { ...ageDeps } };

const rpc = async (fn: string, args: unknown[]) => {
  const ph = args.map((_, i) => `$${i + 1}`).join(', ');
  return (await t.service(`select public.${fn}(${ph}) r`, args))[0].r;
};
const setToday = async (d: string) => {
  today = d;
  await t.db.exec(`create or replace function public.att_today() returns date language sql stable set search_path = '' as $$ select date '${d}' $$;`);
};
const publish = (month: string, sessions: unknown[]) => t.service(`select public.publish_class_sessions($1, $2::jsonb)`, [month, JSON.stringify(sessions)]);

/** The 20 weekday dates of March 2026 (Mon 2 … Fri 27). */
const WEEKDAYS = Array.from({ length: 26 }, (_, i) => `2026-03-${String(i + 2).padStart(2, '0')}`).filter((d) => {
  const dow = new Date(`${d}T12:00:00Z`).getUTCDay();
  return dow >= 1 && dow <= 5;
});
const regular = (coach: string, prefix: string, kid: string) =>
  WEEKDAYS.map((d, i) => ({
    session_key: `${prefix}-${i + 1}`, date: d, start_time: '17:00', end_time: '18:00', coach_id: coaches[coach], coach_name: coach.toUpperCase(),
    batch_type: 'G', level: 3, level_name: 'Level 3', batch_label: `G Level 3 Batch ${prefix}`, student_ids: [kids[kid], kids.shared],
  }));
const extra = (coach: string, prefix: string, kid: string, dates: string[]) =>
  dates.map((d, i) => ({
    session_key: `${prefix}-X${i + 1}`, date: d, start_time: '19:00', end_time: '20:00', coach_id: coaches[coach], coach_name: coach.toUpperCase(),
    batch_type: 'I', level: 3, level_name: 'Level 3', batch_label: 'I Level 3 make-up', student_ids: [kids[kid]],
    compensation_for: { [kids[kid]]: { reason: 'make-up' } },
  }));
let marchPlan: any[] = [];

/* ---- the routes, as the server runs them ---------------------------------------------------------------------- */

const ACTOR = () => ({ id: admin, role: 'admin', username: 'admin1', fullName: 'Admin Test', email: 'a@x.invalid', isCoach: false, canApprove: true }) as any;
const ctx = (o: { params?: Record<string, string>; query?: string; body?: any } = {}): RouteContext => ({
  req: { method: 'GET', path: '/', body: o.body } as any, actor: ACTOR(), params: o.params || {}, query: new URLSearchParams(o.query || ''),
  body: o.body, cookies: {}, setCookies: [],
});
const call = async (routes: typeof coachAttendanceRoutes, method: string, path: string, o: Parameters<typeof ctx>[0] = {}) =>
  (await routes.find((r) => r.method === method && r.path === path)!.handler(ctx(o))).body as any;
const coachMonth = (coach: string, month = '2026-03') => call(coachAttendanceRoutes, 'GET', '/api/coach-attendance/coaches/:id', { params: { id: coaches[coach] }, query: `month=${month}` });
const verify = (recordId: string, status: string, notes?: string) =>
  call(coachAttendanceRoutes, 'POST', '/api/coach-attendance/records/:id/verify', { params: { id: recordId }, body: notes === undefined ? { status } : { status, notes } });
const ages = (query: string) => call(ageSegregationRoutes as any, 'GET', '/api/contacts/age-segregation', { query });
const rowOn = (month: any, date: string, origin = 'REGULAR') => month.rows.find((r: any) => r.class_date === date && r.class_origin === origin);

before(async () => {
  t = await createTestDb();
  await setToday(today);
  owner = await t.createAccount({ role: 'super_admin' });
  await t.db.query(`update public.app_settings set recovery_owner_id = $1 where id = 1`, [owner]);
  admin = await t.createAccount({ role: 'admin', fullName: 'Admin Test' });
  await rpc('attendance_set_approvers', [owner, `{${admin}}`]);
  for (const c of ['coach perfect', 'coach extra', 'coach cancel', 'coach students']) coaches[c] = await t.createAccount({ role: 'coach', fullName: `${c} test` });
  const mk = async (key: string, coach: string | null) =>
    (kids[key] = (await t.service(`insert into public.students (full_name, level, assigned_coach_id, joining_date, student_code, batch_type) values ($1, 3, $2, '2025-01-01', $3, 'G') returning id`,
      [`Test Kid ${key}`, coach, `ZZQ${String(Object.keys(kids).length + 1).padStart(5, '0')}`]))[0].id);
  await mk('shared', null);
  await mk('p', coaches['coach perfect']);
  await mk('e', coaches['coach extra']);
  await mk('c', coaches['coach cancel']);
  await mk('s', coaches['coach students']);

  // the routes' database calls → this test database (the same functions the Supabase client calls)
  Object.assign(coachAttDeps, {
    today: () => today,
    typeOrder: async () => (await t.service(`select code from public.academy_batch_types order by sort_order, code`)).map((b: any) => b.code),
    sync: (a: string, m: string, c: string | null) => rpc('coach_attendance_sync', [a, m, c]),
    verify: (a: string, id: string, s: string, n: string | null) => rpc('coach_attendance_verify', [a, id, s, n]),
    months: (a: string, c: string) => rpc('coach_attendance_months', [a, c]),
    loadRows: (from: string, to: string, c: string | null) =>
      t.service(`select id, coach_id, schedule_session_id, session_key, class_date::text, month, start_time::text, end_time::text, coach_name_snapshot,
                        class_type_snapshot, class_type_code, level_snapshot, level_number, batch_or_student_snapshot, is_tournament, class_origin,
                        status, status_source, student_attendance_summary, notes, verified_by, verified_at::text
                 from public.coach_attendance_records where class_date between $1 and $2 and ($3::uuid is null or coach_id = $3::uuid)
                 order by class_date, start_time, id`, [from, to, c]),
    names: async (ids: string[]) =>
      new Map((await t.service(`select id, full_name from public.profiles where id = any($1::uuid[])`, [ids])).map((p: any) => [p.id, p.full_name])),
    // BREAK_HANDOVER Part 6.2: the baseline and the cover classes, from the same tables the Supabase client reads
    baselines: async (m: string) =>
      new Map((await t.service(`select coach_id, baseline_classes from public.coach_month_baselines where month = $1`, [m])).map((b: any) => [b.coach_id, Number(b.baseline_classes)])),
    covers: (from: string, to: string, c: string | null) =>
      t.service(`select session_key, class_date::text, time_slot, batch_type, level_number, leave_type, cover_coach_id, original_coach_id, original_coach_key
                 from public.class_handovers where status = 'active' and class_date between $1 and $2 and ($3::uuid is null or cover_coach_id = $3::uuid)
                 order by class_date`, [from, to, c]),
  } as any);
  Object.assign(ageDeps, { today: () => today, roster: (actor: string) => t.service(`select * from public.tournament_age_roster($1)`, [actor]) });

  marchPlan = [
    ...regular('coach perfect', 'P', 'p'),
    ...regular('coach extra', 'E', 'e'),
    ...extra('coach extra', 'E', 'e', ['2026-03-07', '2026-03-14']),
    ...regular('coach cancel', 'C', 'c'),
    { session_key: 'S-1', date: '2026-03-30', start_time: '16:00', end_time: '17:00', coach_id: coaches['coach students'], coach_name: 'COACH STUDENTS',
      batch_type: 'G', level: 3, level_name: 'Level 3', batch_label: 'G Level 3 Batch S', student_ids: [kids.s, kids.shared] },
  ];
  await publish('2026-03', marchPlan);
});
after(async () => {
  Object.assign(coachAttDeps, original.coach);
  Object.assign(ageDeps, original.age);
  await t.close();
});

/* ---- Coach attendance ------------------------------------------------------------------------------------------ */

test('☑ 100% full-month baseline: 20 regular classes, no absence = 100%; 2 marked ABSENT = 90% (10% leave)', async () => {
  const m = await coachMonth('coach perfect');
  assert.equal(m.rows.length, 20);
  assert.deepEqual([m.summary.S_reg, m.summary.A_reg, m.summary.attendance_pct, m.summary.absence_pct], [20, 0, 100, 0]);
  for (const d of ['2026-03-09', '2026-03-17']) assert.equal((await verify(rowOn(m, d).id, 'ABSENT', 'Leave')).record.status, 'ABSENT');
  const after = await coachMonth('coach perfect');
  assert.deepEqual([after.summary.S_reg, after.summary.A_reg, after.summary.attendance_pct, after.summary.absence_pct, after.summary.leave_days], [20, 2, 90, 10, 2]);
});

test('☑ drawer: the 90% opens Present and Absent / Leave dates with the time beside each, and the class as the coach sees it', async () => {
  const m = await coachMonth('coach perfect');
  assert.equal(m.summary.attendance_pct, 90, 'the percentage the drawer opens from');
  const absent = drawerFilter(m.rows, 'absent');
  assert.deepEqual(absent.map((r: any) => [dayLabelOf(r.class_date), r.start_time, r.end_time]), [
    ['Mon, 09 Mar 2026', '17:00:00', '18:00:00'], ['Tue, 17 Mar 2026', '17:00:00', '18:00:00'],
  ]);
  assert.equal(drawerFilter(m.rows, 'all').length, 20);
  // no student attendance was taken: the 18 held classes stay Pending (they count as held), never Absent
  assert.equal(drawerFilter(m.rows, 'pending').length, 18);
  assert.equal(absent[0].notes, 'Leave');
  // every row against Coach Login's own list of the same class (the fields /api/my/sessions gives the coach)
  const mine = await t.service(`select cs.session_key, cs.class_date::text, cs.start_time::text, cs.end_time::text, cs.batch_label, cs.batch_type, cs.level_name,
                                       (select array_agg(st.full_name order by st.full_name) from public.class_session_students css join public.students st on st.id = css.student_id where css.session_id = cs.id) names,
                                       (select array_agg(st.student_code order by st.student_code) from public.class_session_students css join public.students st on st.id = css.student_id where css.session_id = cs.id) codes
                                from public.class_sessions cs where cs.coach_id = $1 and cs.status = 'scheduled' order by cs.class_date`, [coaches['coach perfect']]);
  const typeName = (await t.service(`select name from public.academy_batch_types where code = 'G'`))[0].name;
  assert.equal(mine.length, 20);
  for (const s of mine) {
    const r = m.rows.find((x: any) => x.session_key === s.session_key);
    assert.ok(r, s.session_key);
    assert.deepEqual(
      [r.class_date, r.start_time, r.end_time, r.batch_or_student_snapshot.title, r.class_type_code, r.class_type_snapshot, r.level_snapshot],
      [s.class_date, s.start_time, s.end_time, s.batch_label, s.batch_type, typeName, s.level_name], s.session_key);
    assert.deepEqual(r.batch_or_student_snapshot.students.map((x: any) => x.name).sort(), s.names, `${s.session_key}: the same students`);
    assert.deepEqual(r.batch_or_student_snapshot.students.map((x: any) => x.code).sort(), s.codes);
  }
  assert.equal((absent[0] as any).verified_by_name, 'Admin Test', 'who verified it');
});

test('☑ extra class isolation: 20/20 + 2 EXTRA conducted = 100% and +2 Extra; 2 absences + 2 EXTRA stays 90% and +2 Extra', async () => {
  let m = await coachMonth('coach extra');
  const extras = drawerFilter(m.rows, 'extra');
  assert.equal(extras.length, 2, 'is_compensation classes are EXTRA');
  for (const r of extras) await verify(r.id, 'PRESENT');
  m = await coachMonth('coach extra');
  assert.deepEqual([m.summary.S_reg, m.summary.E_total, m.summary.E_conducted, m.summary.attendance_pct], [20, 2, 2, 100], 'never 110%');
  for (const d of ['2026-03-03', '2026-03-04']) await verify(rowOn(m, d).id, 'ABSENT');
  m = await coachMonth('coach extra');
  assert.deepEqual([m.summary.S_reg, m.summary.A_reg, m.summary.E_total, m.summary.attendance_pct, m.summary.absence_pct], [20, 2, 2, 90, 10],
    'the 2 extras do not hide the 2 regular absences');
  // and on the coach Perfect (already 90%): two extras added later change nothing in the percentage
  await publish('2026-03', [...marchPlan, ...extra('coach perfect', 'P', 'p', ['2026-03-21', '2026-03-28'])]);
  const p = await coachMonth('coach perfect');
  assert.deepEqual([p.summary.S_reg, p.summary.A_reg, p.summary.E_total, p.summary.attendance_pct], [20, 2, 2, 90]);
  marchPlan = [...marchPlan, ...extra('coach perfect', 'P', 'p', ['2026-03-21', '2026-03-28'])];
});

test('☑ cancelled class: left out of S_reg, not an absence, does not lower the percentage', async () => {
  let m = await coachMonth('coach cancel');
  assert.deepEqual([m.summary.S_reg, m.summary.attendance_pct], [20, 100]);
  // an admin marks a held class Cancelled
  await verify(rowOn(m, '2026-03-05').id, 'CANCELLED', 'Hall closed');
  m = await coachMonth('coach cancel');
  assert.deepEqual([m.summary.S_reg, m.summary.C_reg, m.summary.A_reg, m.summary.attendance_pct, m.summary.leave_days], [19, 1, 0, 100, 0]);
  assert.equal(drawerFilter(m.rows, 'cancelled').length, 1);
  assert.equal(drawerFilter(m.rows, 'absent').length, 0);
  // with one real absence too: 1 of 19 → 94.7% (a cancellation counted as an absence would give 90%)
  await verify(rowOn(m, '2026-03-06').id, 'ABSENT');
  m = await coachMonth('coach cancel');
  assert.deepEqual([m.summary.S_reg, m.summary.A_reg, m.summary.C_reg, m.summary.attendance_pct], [19, 1, 1, 94.7]);
});

test('☑ student absent ≠ coach absent: 0 students present keeps the coach PENDING; the admin can verify PRESENT', async () => {
  const sid = (await t.service(`select id from public.class_sessions where session_key = 'S-1'`))[0].id;
  const sub = await rpc('attendance_submit', [coaches['coach students'], sid, null, `{${kids.s},${kids.shared}}`, null]);
  assert.equal(sub.ok, true, JSON.stringify(sub));
  const req = (await t.service(`select id from public.attendance_requests where session_key = 'S-1'`))[0].id;
  const none = JSON.stringify([{ student_id: kids.s, reason: 'Was absent' }, { student_id: kids.shared, reason: 'Was absent' }]);
  assert.equal((await rpc('attendance_review', [admin, req, '{}', none, null])).ok, true);
  let m = await coachMonth('coach students');
  let r = m.rows[0];
  assert.deepEqual([r.status, r.status_source, r.student_attendance_summary.label], ['PENDING', 'STUDENT_INFERRED', '0/2 students present']);
  assert.match(r.student_attendance_summary.hint, /verify coach presence/);
  assert.equal(m.summary.A_reg, 0, 'never counted as the coach\'s absence');
  await verify(r.id, 'present', 'Coach was there; the class did not turn up');
  m = await coachMonth('coach students');
  r = m.rows[0];
  assert.deepEqual([r.status, r.status_source, m.summary.P_reg, m.summary.attendance_pct], ['PRESENT', 'ADMIN_VERIFIED', 1, 100]);
});

test('☑ historical immutability: once March is past, changing the schedule (March or the months ahead) changes no stored March record', async () => {
  const snapshot = async () => t.service(`select * from public.coach_attendance_records where month = '2026-03' order by session_key, coach_id`);
  // read (and so capture) March while it is still the current month, then keep a copy of every stored record
  const summaries = Object.fromEntries(await Promise.all(Object.keys(coaches).map(async (c) => [c, (await coachMonth(c)).summary])));
  const before = await snapshot();
  assert.ok(before.length >= 63, 'every March class of the four coaches is stored');
  await setToday('2026-04-10');
  // April is planned, then changed: another coach, other times, a class moved; March is re-published differently too
  const april = (coach: string, time: string) =>
    ['2026-04-13', '2026-04-14'].map((d, i) => ({ session_key: `AP-${coach}-${i}`, date: d, start_time: time, end_time: '20:00', coach_id: coaches[coach],
      coach_name: 'X', batch_type: 'G', level: 3, level_name: 'Level 3', batch_label: 'G Level 3 April', student_ids: [kids.p] }));
  await publish('2026-04', april('coach perfect', '17:00'));
  await call(coachAttendanceRoutes, 'GET', '/api/coach-attendance', { query: 'month=2026-04' });
  await publish('2026-04', april('coach extra', '18:30'));
  await publish('2026-03', marchPlan.filter((s) => !s.session_key.startsWith('C-')).map((s) => ({ ...s, start_time: '09:00', coach_id: coaches['coach students'] })));
  const moved = (await t.service(`select start_time::text, coach_id from public.class_sessions where session_key = 'P-1'`))[0];
  assert.deepEqual([moved.start_time, moved.coach_id], ['09:00:00', coaches['coach students']], 'the schedule underneath really changed');
  assert.equal((await t.service(`select status from public.class_sessions where session_key = 'C-1'`))[0].status, 'cancelled', 'and a class left it');
  for (const c of Object.keys(coaches)) {
    const m = await coachMonth(c);
    assert.equal(m.frozen, true, 'March is history now');
    assert.deepEqual(m.summary, summaries[c], `${c}: the same March numbers`);
  }
  await call(coachAttendanceRoutes, 'GET', '/api/coach-attendance', { query: 'month=2026-03' });
  assert.deepEqual(await snapshot(), before, 'every stored March record is exactly as it was');
  assert.equal((await coachMonth('coach extra', '2026-04')).rows.length, 2, 'the future month follows its schedule');
});

/* ---- Tournament age segregation ------------------------------------------------------------------------------- */

const setDob = async (key: string, dob: string) => {
  const r = await rpc('contacts_save_student', [admin, kids[key], JSON.stringify({ date_of_birth: dob })]);
  assert.equal(r.ok, true, JSON.stringify(r));
};
const newKid = async (key: string, dob: string | null) => {
  kids[key] = (await t.service(`insert into public.students (full_name, level, joining_date, student_code, batch_type) values ($1, 2, '2025-01-01', $2, 'I') returning id`,
    [`Test Age ${key}`, `ZZA${key.padStart(5, '0')}`]))[0].id;
  if (dob) await setDob(key, dob);
};
/** The groups a student appears in, exactly as the page lists a group (overlapping), from the route's answer. */
const groupsOf = (res: any, key: string) => {
  const s = res.students.find((x: any) => x.student_id === kids[key]);
  return s ? AGE_CATEGORIES.filter((n) => inCategory(s, n)) : null;
};
const range = (from: number) => AGE_CATEGORIES.filter((n) => n >= from);

test('☑ overlapping age eligibility, the cutoff-day boundary, 29 February, Missing / Invalid DOB, 30+, and no "Open" anywhere', async () => {
  // cutoff 2027-01-01, today 2026-04-10
  await newKid('5', '2021-06-01'); // 5 on the cutoff
  await newKid('9', '2017-06-01'); // 9
  await newKid('14', '2012-06-01'); // 14
  await newKid('10on', '2017-01-01'); // turns 10 ON the cutoff date
  await newKid('10after', '2017-01-02'); // turns 10 the day after
  await newKid('leap', '2016-02-29');
  await newKid('30', '1996-12-31'); // 30 on the cutoff
  await newKid('none', null);
  await newKid('future', '2026-12-01'); // after today: invalid
  await newKid('tiny', '2025-01-01'); // 1 today: invalid (under 2)
  const res = await ages('cutoff=2027-01-01');
  assert.deepEqual(groupsOf(res, '5'), range(7), 'age 5 → Under 7 … Under 30');
  assert.equal(groupsOf(res, '5')!.length, 24);
  assert.deepEqual(groupsOf(res, '9'), range(10), 'age 9 → Under 10 … Under 30, not Under 9');
  assert.equal(groupsOf(res, '9')!.length, 21);
  assert.deepEqual(groupsOf(res, '14'), range(15), 'age 14 → Under 15 … Under 30, not Under 14');
  assert.equal(groupsOf(res, '14')!.length, 16);
  const on = res.students.find((x: any) => x.student_id === kids['10on']);
  const dayAfter = res.students.find((x: any) => x.student_id === kids['10after']);
  assert.deepEqual([on.age_on_cutoff, on.eligible_from], [10, 11], 'turning 10 ON the cutoff date → 10, from Under 11');
  assert.deepEqual([dayAfter.age_on_cutoff, dayAfter.eligible_from], [9, 10], 'the day after → 9, from Under 10');
  assert.deepEqual(groupsOf(res, '30'), [], '30 on the cutoff: a valid DOB, in no group');
  assert.ok(res.students.some((x: any) => x.student_id === kids['30']));
  // 29 February: 9 on 28 Feb 2026, 10 on 1 Mar 2026
  const leap = async (cutoff: string) => (await ages(`cutoff=${cutoff}`)).students.find((x: any) => x.student_id === kids.leap);
  assert.deepEqual([(await leap('2026-02-28')).age_on_cutoff, (await leap('2026-03-01')).age_on_cutoff, (await leap('2028-02-29')).age_on_cutoff], [9, 10, 12]);
  // Missing / Invalid: set apart, with the reason, in no group and not in the valid count
  const bad = Object.fromEntries(res.invalid.filter((x: any) => [kids.none, kids.future, kids.tiny].includes(x.student_id)).map((x: any) => [x.student_id, x.problem]));
  assert.deepEqual(bad, { [kids.none]: 'missing', [kids.future]: 'future', [kids.tiny]: 'too_young' });
  for (const k of ['none', 'future', 'tiny']) assert.equal(groupsOf(res, k), null);
  assert.equal(res.totals.students, res.totals.valid + res.totals.invalid);
  // each group: every student at most once, and the count the page shows = the list the page shows
  for (const c of res.categories) {
    const list = res.students.filter((s: any) => inCategory(s, c.n)).map((s: any) => s.student_id);
    assert.equal(new Set(list).size, list.length, `${c.label}: no duplicates`);
    assert.equal(c.count, list.length, `${c.label}: count`);
  }
  assert.deepEqual(res.categories.map((c: any) => c.label), AGE_CATEGORIES.map((n) => `Under ${n}`));
  assert.doesNotMatch(JSON.stringify(res), /open/i, 'no "Open" category anywhere');
});

test('☑ live sync: correcting a date of birth changes the age and the group counts at once (and moves the counter the page follows)', async () => {
  const count = (res: any, n: number) => res.categories.find((c: any) => c.n === n).count;
  const audit = async () => Number((await t.service(`select public.live_version() ->> 'audit_version' v`))[0].v);
  const before = await ages('cutoff=2027-01-01');
  const v = await audit();
  // the 14-year-old's year was typed wrong: really born in 2018 (8 on the cutoff)
  await setDob('14', '2018-06-01');
  assert.ok((await audit()) > v, 'the open page reloads');
  const after = await ages('cutoff=2027-01-01');
  const s = after.students.find((x: any) => x.student_id === kids['14']);
  assert.deepEqual([s.date_of_birth, s.age, s.age_on_cutoff, s.eligible_from], ['2018-06-01', 7, 8, 9]);
  for (const n of [9, 10, 11, 12, 13, 14]) assert.equal(count(after, n), count(before, n) + 1, `Under ${n} gained one`);
  for (const n of [15, 20, 30]) assert.equal(count(after, n), count(before, n), `Under ${n} unchanged`);
  // a missing DOB filled in: leaves the Missing list, joins its groups
  await setDob('none', '2019-03-03');
  const fixed = await ages('cutoff=2027-01-01');
  assert.equal(fixed.totals.invalid, after.totals.invalid - 1);
  assert.deepEqual(groupsOf(fixed, 'none'), range(8));
});
