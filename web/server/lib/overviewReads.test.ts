/**
 * APP-04 (full fix 2026-12-23): Today and Month-end never turn a failed read into 0, "all clear" or a false "not submitted".
 * A failed part is null and named in `unavailable`; the other parts stay usable. Real route handlers, a stand-in database
 * client that answers at most 1,000 rows a request (like the API), a fixed clock.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { overviewDeps, overviewRoutes } from '../routes/overview';

type Row = Record<string, any>;
type Filter = { op: string; col: string; val: any };
/** `answer(table, filters)` gives the rows, or throws to make that request fail. */
function fakeAdmin(answer: (table: string, f: Filter[]) => Row[]) {
  return {
    from(table: string) {
      const f: Filter[] = [];
      let range: [number, number] | null = null;
      let count = false;
      let head = false;
      let single = false;
      const b: any = {
        select(_c: string, o?: { count?: string; head?: boolean }) { count = o?.count === 'exact'; head = Boolean(o?.head); return b; },
        eq(col: string, val: any) { f.push({ op: 'eq', col, val }); return b; },
        neq(col: string, val: any) { f.push({ op: 'neq', col, val }); return b; },
        in(col: string, val: any[]) { f.push({ op: 'in', col, val }); return b; },
        order() { return b; },
        limit(n: number) { range = [0, n - 1]; return b; },
        range(a: number, z: number) { range = [a, z]; return b; },
        maybeSingle() { single = true; return b; },
        then(resolve: (v: any) => void) {
          let rows: Row[];
          try { rows = answer(table, f); } catch (e: any) { return resolve({ data: null, error: { message: e.message }, count: null }); }
          const total = rows.length;
          const [a, z] = range || [0, 999];
          const page = rows.slice(a, Math.min(z + 1, a + 1000));
          if (single) return resolve({ data: page[0] ?? null, error: null });
          resolve({ data: head ? null : page, error: null, count: count ? total : null });
        },
      };
      return b;
    },
  };
}
const has = (f: Filter[], op: string, col: string, val?: any) => f.some((x) => x.op === op && x.col === col && (val === undefined || x.val === val));
const inList = (f: Filter[], col: string) => (f.find((x) => x.op === 'in' && x.col === col)?.val as any[]) || [];

const route = (path: string) => overviewRoutes.find((r) => r.method === 'GET' && r.path === path)!;
const actor = { id: '00000000-0000-4000-8000-000000000001', canApprove: true };
const session = (key: string, date: string, start: string, end: string, coach = 'COACH ONE') =>
  ({ id: key, session_key: key, class_date: date, start_time: start, end_time: end, coach_name: coach, coach_id: null, batch_label: 'B', level_name: null, students: [{}, {}] });

type World = {
  sessions: Row[]; requests: Row[]; records: Row[]; tickets: number; quota: Row[]; coaches: Row[]; progress: Row | null; absences: Row[];
  fail?: Set<string>;
};
function install(w: World) {
  const fail = w.fail || new Set<string>();
  const check = (part: string) => { if (fail.has(part)) throw new Error(`${part} down`); };
  overviewDeps.now = () => new Date('2030-03-12T12:30:00Z'); // 18:00 at the academy (UTC+05:30)
  overviewDeps.loadSessions = async (o: { from: string; to: string }) => { check('sessions'); return w.sessions.filter((s) => s.class_date >= o.from && s.class_date <= o.to) as any; };
  overviewDeps.rpc = (async (fn: string) => {
    if (fn === 'student_ticket_sync') return null;
    if (fn === 'attendance_quota_rows') { check('quota'); return w.quota; }
    if (fn === 'scheduler_coach_map') { check('coaches'); return w.coaches; }
    throw new Error(`unexpected rpc ${fn}`);
  }) as any;
  overviewDeps.admin = () => fakeAdmin((table, f) => {
    if (table === 'student_action_tickets') { check('tickets'); return Array.from({ length: w.tickets }, (_, i) => ({ id: i })); }
    if (table === 'attendance_requests' && has(f, 'eq', 'status', 'pending')) { check('pending'); return w.requests.filter((r) => r.status === 'pending'); }
    if (table === 'attendance_requests') {
      const keys = inList(f, 'session_key');
      check('requests');
      if (fail.has('requests-chunk-2') && keys.includes(w.sessions[300]?.session_key)) throw new Error('chunk 2 down');
      return w.requests.filter((r) => keys.includes(r.session_key) && r.status !== 'withdrawn');
    }
    if (table === 'attendance_records') { check('records'); const keys = inList(f, 'session_key'); return w.records.filter((r) => keys.includes(r.session_key) && r.status === 'active'); }
    if (table === 'month_end_progress') { check('progress'); return w.progress ? [w.progress] : []; }
    if (table === 'absence_cases') { check('absences'); const st = inList(f, 'status'); const one = f.find((x) => x.op === 'eq' && x.col === 'status')?.val; return w.absences.filter((a) => (one ? a.status === one : st.includes(a.status))); }
    throw new Error(`unexpected table ${table}`);
  });
}
const world = (over: Partial<World> = {}): World => ({
  sessions: [
    session('past-done', '2030-03-12', '09:00', '10:00'),
    session('past-missing', '2030-03-12', '10:00', '11:00'),
    session('later', '2030-03-12', '19:00', '20:00', 'GONE COACH'),
    session('yesterday', '2030-03-11', '09:00', '10:00'),
  ],
  requests: [{ id: 'r1', session_key: 'yesterday', status: 'pending', coach_id: actor.id, class_date: '2030-03-11', start_time: '09:00', batch_label: 'B', submitted_at: '2030-03-11T10:00:00Z' }],
  records: [{ id: 'a1', session_key: 'past-done', status: 'active' }],
  tickets: 2,
  quota: [{ student_id: 's1', full_name: 'Test Student', quota: 8, remaining: 1, completed: 7, over_quota: false, status: 'current' }],
  coaches: [{ coach_name: 'Coach One', active: true }],
  progress: { steps: { approvals: { done: true, at: '2030-03-01' } }, updated_at: '2030-03-01' },
  absences: [{ status: 'open' }, { status: 'on_hold' }, { status: 'on_hold' }],
  ...over,
});
const today = async (w: World) => { install(w); return (await route('/api/today/staff').handler({ actor, query: new URLSearchParams(), params: {} } as any)).body as any; };
const monthEnd = async (w: World) => { install(w); return (await route('/api/month-end').handler({ actor, query: new URLSearchParams('month=2030-03'), params: {} } as any)).body as any; };

test('Today: every part read', async () => {
  const d = await today(world());
  assert.deepEqual(d.unavailable, []);
  assert.deepEqual(d.classes.map((c: any) => [c.id, c.status, c.coach_needed]), [['past-done', 'approved', false], ['past-missing', 'not_submitted', false], ['later', 'upcoming', true]]);
  assert.deepEqual(d.not_submitted.map((s: any) => s.id), ['past-missing'], 'yesterday has a pending request');
  assert.equal(d.approvals.count, 1);
  assert.equal(d.student_changes, 2);
  assert.equal(d.quota.low_count, 1);
});

test('Today: each read failing alone is unavailable, the rest stays', async () => {
  const tickets = await today(world({ fail: new Set(['tickets']) }));
  assert.deepEqual(tickets.unavailable, ['student_changes']);
  assert.equal(tickets.student_changes, null);
  assert.equal(tickets.approvals.count, 1);

  const pending = await today(world({ fail: new Set(['pending']) }));
  assert.deepEqual(pending.unavailable, ['approvals']);
  assert.equal(pending.approvals.count, null, 'never 0 = "all clear"');
  assert.equal(pending.not_submitted.length, 1);

  for (const part of ['requests', 'records']) {
    const d = await today(world({ fail: new Set([part]) }));
    assert.deepEqual(d.unavailable, ['attendance'], part);
    assert.equal(d.not_submitted, null, `${part}: no false "not submitted"`);
    assert.ok(!d.classes.some((c: any) => c.status === 'not_submitted' || c.status === 'approved'), part);
    assert.deepEqual(d.classes.map((c: any) => c.status), ['unknown', 'unknown', 'upcoming'], part);
    assert.equal(d.student_changes, 2);
  }

  const quota = await today(world({ fail: new Set(['quota']) }));
  assert.deepEqual(quota.unavailable, ['quota']);
  assert.equal(quota.quota, null);
  assert.equal(quota.classes.length, 3);

  const coaches = await today(world({ fail: new Set(['coaches']) }));
  assert.deepEqual(coaches.unavailable, ['coach_needed']);
  assert.ok(coaches.classes.every((c: any) => c.coach_needed === false));

  await assert.rejects(today(world({ fail: new Set(['sessions']) })), /sessions down/, 'the classes themselves stay a page error');
});

test('Today: over 1,000 attendance rows for the recent classes are all read', async () => {
  const sessions = Array.from({ length: 280 }, (_, i) => session(`k${i}`, '2030-03-11', '09:00', '10:00'));
  const records = sessions.flatMap((s) => [1, 2, 3, 4].map((n) => ({ id: `${s.session_key}-${n}`, session_key: s.session_key, status: 'active' })));
  const d = await today(world({ sessions, records, requests: [] }));
  assert.ok(records.length > 1000);
  assert.deepEqual(d.unavailable, []);
  assert.equal(d.not_submitted.length, 0);
});

test('Month-end: every part read, and a month with no data gives real zeros', async () => {
  const d = await monthEnd(world());
  assert.deepEqual(d.unavailable, []);
  assert.deepEqual(d.counts, { pending: 1, not_submitted: 2, sessions: 4, under_quota: 1, over_quota: 0, no_quota: 0, on_hold: 2, open_absences: 1 });
  assert.equal(d.steps.approvals.done, true);

  const empty = await monthEnd(world({ sessions: [], requests: [], records: [], quota: [], progress: null, absences: [] }));
  assert.deepEqual(empty.unavailable, []);
  assert.deepEqual(empty.counts, { pending: 0, not_submitted: 0, sessions: 0, under_quota: 0, over_quota: 0, no_quota: 0, on_hold: 0, open_absences: 0 });
  assert.deepEqual(empty.steps, {});
});

test('Month-end: each read failing alone is unavailable, the rest stays', async () => {
  const cases: [string, string[], (c: any, d: any) => void][] = [
    ['pending', ['pending'], (c) => assert.equal(c.pending, null)],
    ['sessions', ['sessions'], (c) => { assert.equal(c.sessions, null); assert.equal(c.not_submitted, null); }],
    ['progress', ['steps'], (_c, d) => assert.equal(d.steps, null, 'never "nothing ticked"')],
    ['quota', ['quota'], (c) => { assert.equal(c.under_quota, null); assert.equal(c.over_quota, null); assert.equal(c.no_quota, null); }],
    ['absences', ['absences'], (c) => { assert.equal(c.on_hold, null); assert.equal(c.open_absences, null); }],
    ['records', ['not_submitted'], (c) => { assert.equal(c.not_submitted, null); assert.equal(c.sessions, 4); }],
  ];
  for (const [part, unavailable, check] of cases) {
    const d = await monthEnd(world({ fail: new Set([part]) }));
    assert.deepEqual(d.unavailable, unavailable, part);
    check(d.counts, d);
    const others = Object.entries(d.counts).filter(([, v]) => v === null).length;
    assert.ok(others <= 3, `${part}: only its own counts are missing`);
    if (part !== 'pending') assert.equal(d.counts.pending, 1, part);
  }
});

test('Month-end: one failed chunk of ~650 classes makes "not submitted" unavailable, never a partial count', async () => {
  const sessions = Array.from({ length: 650 }, (_, i) => session(`m${i}`, '2030-03-05', '09:00', '10:00'));
  const records = sessions.map((s) => ({ id: `${s.session_key}-r`, session_key: s.session_key, status: 'active' }));
  const ok = await monthEnd(world({ sessions, records, requests: [] }));
  assert.equal(ok.counts.not_submitted, 0);
  const d = await monthEnd(world({ sessions, records, requests: [], fail: new Set(['requests-chunk-2']) }));
  assert.equal(d.counts.not_submitted, null);
  assert.equal(d.counts.sessions, 650);
  assert.deepEqual(d.unavailable, ['not_submitted']);
});

test('Month-end: 300 classes with 4 students each (1,200 attendance rows) are all covered', async () => {
  const sessions = Array.from({ length: 300 }, (_, i) => session(`c${i}`, '2030-03-05', '09:00', '10:00'));
  const records = sessions.flatMap((s) => [1, 2, 3, 4].map((n) => ({ id: `${s.session_key}-${n}`, session_key: s.session_key, status: 'active' })));
  const d = await monthEnd(world({ sessions, records, requests: [] }));
  assert.equal(d.counts.not_submitted, 0, 'the API row cap must not leave classes "not submitted"');
});
