/**
 * Group K, K1: the Coach Attendance routes, run through their REAL handlers with fakes for the database.
 * npm run test:unit / test:offline
 *   • every route is Admin-only (auth 'staff'), no page lock (CQ2)
 *   • a read syncs every month it touches first, then answers from the stored records with the formulas
 *   • bad input (month, dates, a range over 62 days, ids, status, a long note) never reaches the database
 *   • verify passes the status and note through; "no note" keeps the old one, an empty note clears it
 */
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { HttpError } from '../core/http';
import type { RouteContext } from '../core/router';
import { coachAttendanceRoutes, coachAttDeps } from '../routes/coachAttendance';
import type { CoachAttendanceRow } from '../../shared/coachAttendance';

const COACH = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const COACH2 = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const ADMIN = '22222222-2222-4222-8222-222222222222';
const REC = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const ACTOR = { id: ADMIN, role: 'admin', username: 'admin1', fullName: 'Admin One', email: 'a@x.invalid', isCoach: false, canApprove: false } as any;
const original = { ...coachAttDeps };

const row = (o: Partial<CoachAttendanceRow>): CoachAttendanceRow => ({
  id: REC, coach_id: COACH, schedule_session_id: null, session_key: 'K-1', class_date: '2030-03-02', month: '2030-03', start_time: '18:00:00',
  end_time: '19:00:00', coach_name_snapshot: 'Coach Snapshot', class_type_snapshot: 'Group', class_type_code: 'G', level_snapshot: 'Level 3',
  level_number: 3, batch_or_student_snapshot: { title: 'G Level 3', students: [] }, is_tournament: false, class_origin: 'REGULAR', status: 'PRESENT',
  status_source: 'STUDENT_INFERRED', student_attendance_summary: null, notes: null, verified_by: null, verified_at: null, ...o,
});

let calls: { sync: [string, string, string | null][]; load: [string, string, string | null][]; verify: any[]; months: any[] };
let rows: CoachAttendanceRow[];

beforeEach(() => {
  calls = { sync: [], load: [], verify: [], months: [] };
  rows = [
    ...Array.from({ length: 18 }, (_, i) => row({ id: `r${i}`, class_date: `2030-03-${String(i + 1).padStart(2, '0')}` })),
    row({ id: 'a1', class_date: '2030-03-19', status: 'ABSENT', status_source: 'ADMIN_VERIFIED', verified_by: ADMIN, verified_at: '2030-03-20T10:00:00Z' }),
    row({ id: 'a2', class_date: '2030-03-20', status: 'ABSENT', status_source: 'ADMIN_VERIFIED', verified_by: ADMIN, verified_at: '2030-03-20T10:00:00Z' }),
    row({ id: 'e1', class_date: '2030-03-21', class_origin: 'EXTRA' }),
    row({ id: 'c2', coach_id: COACH2, class_date: '2030-03-05', status: 'PENDING', coach_name_snapshot: 'Other Coach' }),
  ];
  Object.assign(coachAttDeps, {
    today: () => '2030-03-22',
    typeOrder: async () => ['I', 'S', 'G'],
    baselines: async () => new Map([[COACH, 20]]),
    covers: async () => [],
    sync: async (a: string, m: string, c: string | null) => {
      calls.sync.push([a, m, c]);
      return { ok: true, frozen: m < '2030-03' };
    },
    loadRows: async (from: string, to: string, c: string | null) => {
      calls.load.push([from, to, c]);
      return rows.filter((r) => r.class_date >= from && r.class_date <= to && (!c || r.coach_id === c));
    },
    names: async (ids: string[]) => new Map(ids.map((id) => [id, id === ADMIN ? 'Admin One' : id === COACH ? 'Coach Alpha' : 'Coach Beta'])),
    months: async (a: string, c: string) => {
      calls.months.push([a, c]);
      return ['2030-02', '2030-01'];
    },
    verify: async (a: string, id: string, status: string, notes: string | null) => {
      calls.verify.push([a, id, status, notes]);
      return { ok: true, unchanged: false, record: row({ id, status: status as any, status_source: 'ADMIN_VERIFIED', notes, verified_by: a, verified_at: '2030-03-22T09:00:00Z' }) };
    },
  } as any);
});
after(() => Object.assign(coachAttDeps, original));

const route = (method: string, p: string) => coachAttendanceRoutes.find((x) => x.method === method && x.path === p)!;
const ctx = (opts: { params?: Record<string, string>; query?: string; body?: any } = {}): RouteContext => ({
  req: { method: 'GET', path: '/', body: opts.body } as any, actor: ACTOR, params: opts.params || {}, query: new URLSearchParams(opts.query || ''),
  body: opts.body, cookies: {}, setCookies: [],
});
const refused = async (p: Promise<unknown>, status: number, re?: RegExp) =>
  assert.rejects(p, (e: any) => e instanceof HttpError && e.status === status && (!re || re.test(e.message)));
const nothingTouched = () => assert.equal(calls.sync.length + calls.load.length + calls.verify.length + calls.months.length, 0, 'never reached the database');

test('every coach-attendance route is Admin-only, with no page lock (CQ2)', () => {
  assert.equal(coachAttendanceRoutes.length, 4);
  for (const r of coachAttendanceRoutes) {
    assert.equal(r.auth, 'staff', `${r.method} ${r.path}`);
    assert.equal(r.page, undefined);
    assert.ok(r.path.startsWith('/api/coach-attendance'));
  }
});

test('the all-coaches month syncs that month once, then gives each coach their own numbers', async () => {
  const r = await route('GET', '/api/coach-attendance').handler(ctx({ query: 'month=2030-03' }));
  assert.deepEqual(calls.sync, [[ADMIN, '2030-03', null]]);
  assert.deepEqual(calls.load, [['2030-03-01', '2030-03-31', null]]);
  const b = r.body as any;
  assert.equal(b.frozen, false);
  assert.deepEqual(b.coaches.map((c: any) => [c.name, c.summary.S_reg, c.summary.A_reg, c.summary.attendance_pct, c.summary.E_total]), [
    ['Coach Alpha', 20, 2, 90, 1], ['Coach Beta', 1, 0, 100, 0],
  ]);
  // no month → the academy's current month
  await route('GET', '/api/coach-attendance').handler(ctx());
  assert.deepEqual(calls.sync[1], [ADMIN, '2030-03', null]);
});

test("one coach's month: rows with the verifier's name, the summary, Week 1–n and the class split", async () => {
  const r = await route('GET', '/api/coach-attendance/coaches/:id').handler(ctx({ params: { id: COACH }, query: 'month=2030-03' }));
  assert.deepEqual(calls.sync, [[ADMIN, '2030-03', COACH]]);
  const b = r.body as any;
  assert.equal(b.coach.name, 'Coach Alpha');
  assert.deepEqual(b.period, { from: '2030-03-01', to: '2030-03-31', mode: 'month', month: '2030-03' });
  assert.equal(b.rows.length, 21);
  assert.equal(b.rows.find((x: any) => x.id === 'a1').verified_by_name, 'Admin One');
  assert.equal(b.rows.find((x: any) => x.id === 'r0').verified_by_name, null);
  assert.deepEqual([b.summary.S_reg, b.summary.attendance_pct, b.summary.absence_pct, b.summary.leave_days, b.summary.total_conducted], [20, 90, 10, 2, 19]);
  assert.equal(b.weeks.length, 6, 'March 2030 starts on a Friday: 1–2, 3–9, 10–16, 17–23, 24–30, 31');
  assert.deepEqual([b.weeks[0].from, b.weeks[0].to, b.weeks[5].from], ['2030-03-01', '2030-03-02', '2030-03-31']);
  assert.equal(b.distribution.byType[0].label, 'Group');
});

test('a week across two months syncs both months; weeks are only for a month view', async () => {
  const r = await route('GET', '/api/coach-attendance/coaches/:id').handler(ctx({ params: { id: COACH }, query: 'from=2030-02-24&to=2030-03-02' }));
  assert.deepEqual(calls.sync.map((c) => c[1]), ['2030-02', '2030-03']);
  const b = r.body as any;
  assert.equal(b.frozen, true, 'February is a past month: read from its snapshot');
  assert.equal(b.weeks, null);
  assert.equal(b.period.mode, 'range');
  assert.equal(b.rows.length, 2);
});

test('bad periods and ids are refused before any database call', async () => {
  const one = route('GET', '/api/coach-attendance/coaches/:id');
  await refused(one.handler(ctx({ params: { id: 'not-a-uuid' }, query: 'month=2030-03' })), 400, /coach id/);
  await refused(one.handler(ctx({ params: { id: COACH }, query: 'month=2030-13' })), 400, /YYYY-MM/);
  await refused(one.handler(ctx({ params: { id: COACH }, query: 'from=2030-02-30&to=2030-03-02' })), 400);
  await refused(one.handler(ctx({ params: { id: COACH }, query: 'from=2030-03-10&to=2030-03-01' })), 400, /before/);
  await refused(one.handler(ctx({ params: { id: COACH }, query: 'from=2030-01-01&to=2030-03-04' })), 400, /62 days/);
  await refused(one.handler(ctx({ params: { id: COACH } })), 400);
  await refused(route('GET', '/api/coach-attendance').handler(ctx({ query: 'month=March' })), 400);
  await refused(route('GET', '/api/coach-attendance/coaches/:id/months').handler(ctx({ params: { id: 'x' } })), 400);
  nothingTouched();
  // 62 calendar days inclusive is the limit (61 days apart): allowed
  await one.handler(ctx({ params: { id: COACH }, query: 'from=2030-01-01&to=2030-03-03' }));
  assert.deepEqual(calls.sync.map((c) => c[1]), ['2030-01', '2030-02', '2030-03']);
});

test('the month picker always offers the current month, newest first', async () => {
  const r = await route('GET', '/api/coach-attendance/coaches/:id/months').handler(ctx({ params: { id: COACH } }));
  assert.deepEqual(calls.months, [[ADMIN, COACH]]);
  assert.deepEqual((r.body as any).months, ['2030-03', '2030-02', '2030-01']);
  assert.equal((r.body as any).current, '2030-03');
});

test('verify: status in any case, note passed through; no note keeps the old one, an empty note clears it', async () => {
  const v = route('POST', '/api/coach-attendance/records/:id/verify');
  const r = await v.handler(ctx({ params: { id: REC }, body: { status: 'absent', notes: 'Coach on leave — informed late' } }));
  assert.deepEqual(calls.verify[0], [ADMIN, REC, 'ABSENT', 'Coach on leave — informed late']);
  const b = r.body as any;
  assert.deepEqual([b.record.status, b.record.status_source, b.record.verified_by_name, b.unchanged], ['ABSENT', 'ADMIN_VERIFIED', 'Admin One', false]);
  await v.handler(ctx({ params: { id: REC }, body: { status: 'PRESENT' } }));
  assert.equal(calls.verify[1][3], null, 'no note given → keep the current note');
  await v.handler(ctx({ params: { id: REC }, body: { status: 'PRESENT', notes: '' } }));
  assert.equal(calls.verify[2][3], '', 'an empty note clears it');
});

test('verify refuses a bad status, a non-text or over-long note, and a bad id — before the database', async () => {
  const v = route('POST', '/api/coach-attendance/records/:id/verify');
  await refused(v.handler(ctx({ params: { id: REC }, body: { status: 'LEAVE' } })), 400, /Status/);
  await refused(v.handler(ctx({ params: { id: REC }, body: {} })), 400, /Status/);
  await refused(v.handler(ctx({ params: { id: REC }, body: { status: 'ABSENT', notes: 42 } })), 400, /text/);
  await refused(v.handler(ctx({ params: { id: REC }, body: { status: 'ABSENT', notes: 'x'.repeat(501) } })), 400, /500/);
  await refused(v.handler(ctx({ params: { id: 'nope' }, body: { status: 'ABSENT' } })), 400, /record id/);
  nothingTouched();
});

test("a database refusal (the database's own staff check, 404, 422) comes back as the same HTTP error", async () => {
  coachAttDeps.verify = async () => { throw new HttpError(422, 'A class that has not happened yet cannot be marked Present.'); };
  await refused(route('POST', '/api/coach-attendance/records/:id/verify').handler(ctx({ params: { id: REC }, body: { status: 'PRESENT' } })), 422, /not happened yet/);
  coachAttDeps.sync = async () => { throw new HttpError(403, 'Admins only.'); };
  await refused(route('GET', '/api/coach-attendance').handler(ctx({ query: 'month=2030-03' })), 403);
  assert.equal(calls.load.length, 0, 'no rows are read when the sync was refused');
});
