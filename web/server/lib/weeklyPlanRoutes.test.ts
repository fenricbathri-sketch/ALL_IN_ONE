/**
 * Absolute Weekly Schedule, step L2f: the two routes through the REAL router and handlers, with stand-ins for the database and the
 * engine (docs/features/17_absolute_weekly_schedule.md, section 10). npm run test:unit
 *   • who: a coach and somebody without a staff sign-in are refused before anything is read; no contact data in the answer
 *   • the engine's codes become the app's ids; anything unknown = no proposal at all
 *   • the life of a search: started, looked up, saved once; engine asleep, restarted, slow, failed, refusing; two at once; by itself
 *   • the search program's number and the student fields of the fingerprint fit the engine's files
 *   • step L3d, a trial run: the app's ids become the engine's codes again; who, which month, what goes out, every way it can fail
 *   • step L3e, the saved month beside it: students and coaches by the app's ids, never a code or a name of the engine
 * The database side: scripts/db/weeklyPlan.test.ts and scripts/db/weeklyPlanInput.test.ts. Made-up data only.
 */
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HttpError } from '../core/http';
import { Router } from '../core/router';
import { comparisonFrom, planFrom, planTo, SEARCH_PROGRAM, weeklyPlanDeps, weekStudents, type Identity, type PlanStudent } from '../core/weeklyPlan';
import { weeklyPlanRoutes } from '../routes/weeklyPlan';
import { TEMPLATES } from '../../shared/academyTemplates';
import type { AcademyConfig } from '../../shared/academyConfig';
import { PAIR_KINDS, type TrialReport } from '../../shared/weeklyPlan';

const ACTORS: Record<string, any> = {
  admin: { id: '22222222-2222-4222-8222-222222222222', role: 'admin', username: 'admin1', isCoach: false, canApprove: false },
  owner: { id: '33333333-3333-4333-8333-333333333333', role: 'super_admin', username: 'owner1', isCoach: false, canApprove: true },
  coach: { id: '44444444-4444-4444-8444-444444444444', role: 'coach', username: 'coach1', isCoach: true, canApprove: false },
};
const TASK = 'TASK_0A1B2C3D', NOW = Date.parse('2026-12-30T10:00:00Z'), MINUTE = 60_000;
const config: AcademyConfig = structuredClone({ ...TEMPLATES.find((t) => t.key === 'clevermate_standard')!.config, version: 1 });
const ids: Identity = {
  idByCode: (code) => ({ ZZ1: 's1', ZZ2: 's2', ZZ3: 's3', ZZ9: 's9' } as Record<string, string>)[code.toUpperCase()] ?? null,
  coachId: (key) => ({ ALPHA: 'coach-a', BETA: 'coach-b' } as Record<string, string>)[String(key ?? '').toUpperCase()] ?? null,
  code: (id) => ({ s1: 'ZZ1', s2: 'ZZ2', s3: 'ZZ3', s9: 'ZZ9' } as Record<string, string>)[id] ?? '',
  coachKey: (id) => ({ 'coach-a': 'ALPHA', 'coach-b': 'BETA' } as Record<string, string>)[id ?? ''] ?? null,
};
const pupil = (id: string, code: string | null, extra: Partial<PlanStudent> = {}): PlanStudent =>
  ({ id, code, name: `Pupil ${id}`, batch_type: 'S', level: 5, monthly: 8, on_break: false, start_date: null, ...extra });

/** s1 is covered (Tuesday and Thursday, every week), s2 has one of two times and could have the other with a second coach. */
const answer = (): any => ({
  plan: {
    version: 1,
    classes: [
      { key: 'c1', kind: 'regular', batch_type: 'L', weekday: 1, start: '17:00', minutes: 60, coach: 'ALPHA', level_from: 5, level_to: 5, batch_id: 'B1',
        students: [{ student: 'ZZ1', weeks: 15 }, { student: 'ZZ2', weeks: 15 }] },
      { key: 'c2', kind: 'regular', batch_type: 'L', weekday: 3, start: '18:00', minutes: 60, coach: 'ALPHA', level_from: 5, level_to: 5, batch_id: null,
        students: [{ student: 'ZZ1', weeks: 15 }] },
    ],
    short: [{ student: 'ZZ2', reason: 'no_coach', second_coach: [{ class_key: null, weekday: 4, start: '19:00', minutes: 60, coach: 'BETA', weeks: 15 }] }],
  },
  info: { program: 1, solver_status: 'OPTIMAL', seconds: 12.5 },
});

type Row = { id: string; state: 'running' | 'ok' | 'failed'; input_hash: string; task_id: string | null; started_at: string; finished_at: string | null; message: string | null; plan: any; summary: any };
let rows: Row[], hash: string, students: any[], calls: string[], engineAsked: string[], sent: any[], task: any, now: number;
let health: () => any, start: () => any, lookup: () => any;
const original = { ...weeklyPlanDeps }, log = console.error;

/** The four functions of a search as the migration has them, in memory. */
async function database(fn: string, a: any): Promise<any> {
  calls.push(fn);
  const last = rows.at(-1) ?? null;
  switch (fn) {
    case 'weekly_plan_read': {
      const good = [...rows].reverse().find((r) => r.state === 'ok');
      return structuredClone({
        mode: 'off', on_from: null, revision: 0,
        proposal: good ? { id: good.id, made_at: good.finished_at, input_hash: good.input_hash, plan: good.plan, summary: good.summary } : null,
        last_search: last && { id: last.id, state: last.state, message: last.message, started_at: last.started_at, finished_at: last.finished_at, input_hash: last.input_hash, task_id: last.task_id },
        students,
      });
    }
    case 'weekly_plan_input_hash':
      assert.deepEqual(a, { p_program: SEARCH_PROGRAM });
      return hash;
    case 'weekly_plan_names':
      return { coaches: [{ id: 'coach-a', name: 'Coach Alpha', active: true, phone: '000' }], batches: [{ id: 'B1', name: 'Made-up batch', email: 'x@x.invalid' }] };
    case 'weekly_plan_search_start':
      if (rows.some((r) => r.state === 'running')) throw new HttpError(400, 'A search is already running.', 'search_running');
      if (a.p_auto && [rows.at(-1), rows.filter((r) => r.state === 'ok').at(-1)].some((r) => r?.input_hash === a.p_hash)) throw new HttpError(400, 'Request refused.', 'already_searched');
      rows.push({ id: `p${rows.length + 1}`, state: 'running', input_hash: a.p_hash, task_id: null, started_at: new Date(now).toISOString(), finished_at: null, message: null, plan: null, summary: null });
      return { ok: true, id: rows.at(-1)!.id };
    case 'weekly_plan_search_task':
      rows.find((r) => r.id === a.p_id)!.task_id = a.p_task;
      return true;
    case 'weekly_plan_search_finish': {
      const r = rows.find((x) => x.id === a.p_id)!;
      if (r.state !== 'running') throw new HttpError(400, 'Request refused.', 'not_running');
      Object.assign(r, { state: a.p_state, plan: a.p_plan, summary: a.p_summary, message: a.p_message, finished_at: new Date(now).toISOString() });
      return { ok: true };
    }
    default: throw new Error(`unexpected ${fn}`);
  }
}

beforeEach(() => {
  rows = []; hash = 'h1'; calls = []; engineAsked = []; sent = []; now = NOW;
  students = [pupil('s1', 'ZZ1'), pupil('s2', 'ZZ2')].map((s) => ({ ...s, phone: '000', parent_email: 'x@x.invalid', address: 'Nowhere 1' }));
  task = { task_id: TASK, task_type: 'weekly_plan_search', status: 'running', result: null, error: null };
  health = () => ({ status: 200, json: { status: 'ok' } });
  start = () => ({ task: { task_id: TASK }, program: 1 });
  lookup = () => ({ status: 200, json: { task } });
  Object.assign(weeklyPlanDeps, {
    rpc: database, identity: async () => ids, config: async () => config, today: () => '2026-12-30', now: () => now,
    schedulerFetch: async (path: string) => { engineAsked.push(path); return path === '/api/health' ? health() : lookup(); },
    enginePost: async (path: string, body: any) => { engineAsked.push(path); sent.push(body); return start(); },
  });
  console.error = () => undefined;
});
after(() => { Object.assign(weeklyPlanDeps, original); console.error = log; });

const router = new Router({
  resolveActor: async (who) => {
    const a = ACTORS[String(who ?? '').replace('Bearer ', '')];
    if (!a) throw new HttpError(401, 'Please sign in.');
    return a;
  },
  requirePageAccess: async () => undefined,
});
router.add(...weeklyPlanRoutes);
const send = (method: string, path: string, who: string, body: any = {}) => router.handle({ method, path, body, authorization: who ? `Bearer ${who}` : null } as any) as Promise<any>;
const get = (who = 'admin') => send('GET', '/api/weekly-plan', who);
const search = (body: any = {}, who = 'admin') => send('POST', '/api/weekly-plan/search', who, body);
const tryMonth = (month: unknown = '2027-01', who = 'admin') => send('POST', '/api/weekly-plan/trial', who, { month });
const trial = (id = TASK, who = 'admin') => send('GET', `/api/weekly-plan/trial/${id}`, who);
const completed = () => { task = { ...task, status: 'completed', result: answer() }; };
const asleep = () => { throw new HttpError(503, 'Scheduler is waking up…', 'scheduler_waking'); };

// ── Who may see it ───────────────────────────────────────────────────────────

test('a coach, a family and nobody are refused before anything is read', async () => {
  for (const [who, status] of [['coach', 403], [`fa_${'A'.repeat(43)}`, 401], ['', 401]] as const) {
    assert.equal((await get(who)).status, status, `GET as "${who}"`);
    assert.equal((await search({}, who)).status, status, `POST as "${who}"`);
    assert.equal((await tryMonth('2027-01', who)).status, status, `a trial run as "${who}"`);
    assert.equal((await trial(TASK, who)).status, status, `its report as "${who}"`);
  }
  assert.deepEqual([calls, engineAsked], [[], []]);
  assert.equal((await get('owner')).status, 200);
});

test('no phone, e-mail or address and no inner number in the answer, whatever the database gives', async () => {
  await search();
  completed();
  const r = await get();
  assert.deepEqual(Object.keys(r.body.students[0]).sort(), ['batch_type', 'code', 'id', 'level', 'monthly', 'name', 'on_break']);
  assert.deepEqual(Object.keys(r.body.coaches[0]).sort(), ['active', 'id', 'name']);
  assert.deepEqual(Object.keys(r.body.batches[0]).sort(), ['id', 'name']);
  assert.doesNotMatch(JSON.stringify({ ...r.body, config: null }), /phone|email|address|Nowhere|invalid|TASK_|input_hash/i);
  assert.doesNotMatch(JSON.stringify([rows[0].plan, rows[0].summary]), /Pupil|ZZ1|ALPHA/, 'a proposal is saved with ids only');
});

// ── The engine's answer → the app's ids ──────────────────────────────────────

test('codes become ids, the Squad of the engine (L) becomes S, and the summary is counted', () => {
  const { plan, summary } = planFrom(answer(), ids, config, [pupil('s1', 'ZZ1'), pupil('s2', 'ZZ2')]);
  assert.deepEqual(plan.classes[0], {
    key: 'c1', kind: 'regular', batch_type: 'S', weekday: 1, start: '17:00', minutes: 60, coach_id: 'coach-a', level_from: 5, level_to: 5, batch_id: 'B1',
    students: [{ student_id: 's1', weeks: 15 }, { student_id: 's2', weeks: 15 }],
  });
  assert.deepEqual(plan.short, [{ student_id: 's2', reason: 'no_coach', second_coach: [{ class_key: null, weekday: 4, start: '19:00', minutes: 60, coach_id: 'coach-b', weeks: 15 }] }]);
  assert.deepEqual(summary, { students: 2, covered: 1, covered_with_second_coach: 2, half_times: 0, classes_week: 2, classes_month: 8, solver_status: 'OPTIMAL', seconds: 12.5 });
});

test('a type is found by the engine\'s code alone, also when another type of the academy has that code as its own', () => {
  const own: AcademyConfig = structuredClone(config);
  own.batch_types.push({ ...structuredClone(own.batch_types[0]), code: 'L', engine_code: 'X', name: 'Large', aliases: [] });
  assert.equal(planFrom(answer(), ids, own, []).plan.classes[0].batch_type, 'S');
});

test('a tournament has no type, and a coach only when the app knows the one of the Excel', () => {
  for (const [coach, id] of [['ALPHA', 'coach-a'], [null, null], ['', null], ['SOMEBODY WHO LEFT', null]] as const) {
    const a = answer();
    a.plan.classes.push({ key: 'c3', kind: 'tournament', batch_type: null, weekday: 6, start: '09:00', minutes: 60, coach, level_from: 5, level_to: 6, batch_id: null, students: [{ student: 'ZZ1', weeks: 5 }] });
    const c = planFrom(a, ids, config, []).plan.classes[2];
    assert.deepEqual([c.batch_type, c.coach_id], [null, id]);
  }
});

test('a student without a student code is short with "no data"; one on a break is not', () => {
  const { plan, summary } = planFrom(answer(), ids, config, [pupil('s1', 'ZZ1'), pupil('s2', 'ZZ2'), pupil('s4', null), pupil('s5', null, { on_break: true })]);
  assert.deepEqual(plan.short.slice(1), [{ student_id: 's4', reason: 'no_data', second_coach: [] }]);
  assert.equal(summary.students, 3);
});

test('anything the app does not know: no proposal at all', () => {
  const broken: [string, (p: any) => void][] = [
    ['unknown student', (p) => { p.classes[0].students[0].student = 'ZZ404'; }],
    ['unknown student', (p) => { p.short[0].student = 'ZZ404'; }],
    ['unknown coach', (p) => { p.classes[1].coach = 'GAMMA'; }],
    ['unknown coach', (p) => { p.classes[1].coach = null; }],
    ['unknown coach', (p) => { p.short[0].second_coach[0].coach = 'GAMMA'; }],
    ['unknown batch type', (p) => { p.classes[0].batch_type = 'Q'; }],
    ['unknown class', (p) => { p.short[0].second_coach[0].class_key = 'c77'; }],
    ['version', (p) => { p.version = 2; }],
    ['weekday', (p) => { p.classes[0].weekday = 7; }],
    ['start', (p) => { p.classes[0].start = '05:00 PM'; }],
    ['weeks', (p) => { p.classes[0].students[0].weeks = 0; }],
    ['reason', (p) => { p.short[0].reason = 'no_idea'; }],
    ['classes', (p) => { delete p.classes; }],
  ];
  for (const [what, change] of broken) {
    const a = answer();
    change(a.plan);
    assert.throws(() => planFrom(a, ids, config, []), new RegExp(what), `${what}: ${change}`);
  }
  assert.throws(() => planFrom(null, ids, config, []), /version/);
});

test('who starts after the end of the next month is not in the week yet', async () => {
  const at = (today: string, start: string) => weekStudents([pupil('s1', 'ZZ1', { start_date: start })], today).length === 1;
  assert.deepEqual([at('2026-12-30', '2027-01-31'), at('2026-12-30', '2027-02-01')], [true, false]);
  assert.deepEqual([at('2027-01-31', '2027-02-28'), at('2027-01-31', '2027-03-01'), at('2028-01-31', '2028-02-29')], [true, false, true]);
  students.push(pupil('s9', 'ZZ9', { start_date: '2027-03-01' }));
  await search();
  completed();
  const r = await get();
  assert.deepEqual(r.body.students.map((s: any) => s.id), ['s1', 's2']);
  assert.equal(r.body.proposal.summary.students, 2, 'the page and the saved numbers count the same students');
});

// ── The life of a search ─────────────────────────────────────────────────────

test('nothing searched yet: 200 without a proposal, and looking starts nothing', async () => {
  const r = await get();
  assert.equal(r.status, 200);
  assert.deepEqual([r.body.proposal, r.body.last_search, r.body.out_of_date], [null, null, true]);
  assert.deepEqual([rows.length, engineAsked], [0, []]);
});

test('from the button to the proposal', async () => {
  const s = await search();
  assert.deepEqual([s.status, s.body], [200, { success: true, started: true, id: 'p1' }]);
  assert.deepEqual(engineAsked, ['/api/health', '/api/v2/weekly-plan/search']);
  assert.equal(rows[0].task_id, TASK);
  assert.equal((await get()).body.last_search.state, 'running');
  task.status = 'queued';
  assert.equal((await get()).body.last_search.state, 'running');
  completed();
  const r = (await get()).body;
  assert.deepEqual([r.last_search.state, r.proposal.id, r.proposal.summary.covered, r.out_of_date], ['ok', 'p1', 1, false]);
  engineAsked = [];
  await get();
  assert.deepEqual(engineAsked, [], 'a finished search is not looked up again');
  hash = 'h2';
  assert.equal((await get()).body.out_of_date, true, 'a changed student makes it out of date');
});

test('a sleeping engine: "waking up", and no row that would use up the automatic search', async () => {
  health = asleep;
  const r = await search({ auto: true });
  assert.deepEqual([r.status, r.body.code, rows.length], [503, 'scheduler_waking', 0]);
  health = () => ({ status: 200 });
  assert.equal((await search({ auto: true })).body.started, true);
});

test('the engine refuses, or gives no task number: the row has failed, 502, and a person can search again', async () => {
  for (const wrong of [() => { throw new HttpError(409, 'busy', 'engine_refused'); }, asleep, () => ({}), () => ({ task: { task_id: 'nonsense' } })]) {
    start = wrong;
    const r = await search();
    assert.deepEqual([r.status, r.body.code, rows.at(-1)!.state], [502, 'engine_refused', 'failed']);
    assert.ok(rows.at(-1)!.message);
  }
  start = () => ({ task: { task_id: TASK } });
  assert.equal((await search()).status, 200);
});

test('two searches at once: the second person gets 409, a page that asks by itself no error', async () => {
  await search();
  const second = await search({}, 'owner');
  assert.deepEqual([second.status, second.body.code], [409, 'search_running']);
  assert.deepEqual((await search({ auto: true })).body, { success: true, started: false, reason: 'search_running' });
  assert.equal(rows.length, 1);
});

test('both press in the same moment: the database lets one through', async () => {
  const [a, b] = await Promise.all([search(), search({}, 'owner')]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  assert.equal(rows.length, 1);
});

test('by itself never twice for the same data, also after a failure; the engine is not even woken for it', async () => {
  await search({ auto: true });
  task = { ...task, status: 'failed', error: 'made-up' };
  await get();
  engineAsked = [];
  assert.deepEqual((await search({ auto: true })).body, { success: true, started: false, reason: 'already_searched' });
  assert.deepEqual(engineAsked, []);
  assert.equal((await search({ auto: 'yes' })).body.started, true, 'only a real true means "by itself"');
});

test('by itself: a change that is taken back is searched again, an older search with the same data does not count', async () => {
  await search();
  completed();
  await get();
  for (const h of ['h2', 'h3']) {
    hash = h;
    task = { ...task, status: 'running' };
    await search();
    completed();
    await get();
  }
  hash = 'h1';
  assert.equal((await search({ auto: true })).body.started, true);
});

test('the engine was restarted, or the search failed there: failed with a message, the old proposal stays', async () => {
  await search();
  completed();
  await get();
  const ends: [() => void, RegExp][] = [
    [() => { lookup = () => ({ status: 404, json: { detail: 'Task not found' } }); }, /restarted/],
    [() => { lookup = () => ({ status: 200, json: { task: { ...task, task_type: 'v2_whatif' } } }); }, /restarted/],
    [() => { lookup = () => ({ status: 200, json: { task: { ...task, status: 'failed', error: 'Traceback: ZZ1' } } }); }, /could not finish/],
    [() => { lookup = () => ({ status: 200, json: { task: { ...task, status: 'completed', result: { plan: { version: 1, classes: [], short: [{ student: 'ZZ404' }] } } } } }); }, /did not fit/],
  ];
  for (const [end, message] of ends) {
    await search();
    end();
    const r = await get();
    assert.equal(r.status, 200, 'a bad answer never breaks the page');
    assert.equal(r.body.last_search.state, 'failed');
    assert.match(r.body.last_search.message, message);
    assert.doesNotMatch(r.body.last_search.message, /ZZ|Traceback/);
    assert.equal(r.body.proposal.id, 'p1');
  }
});

test('the engine does not answer for a moment: still running, and failed only after ten minutes', async () => {
  await search();
  for (const wrong of [asleep, () => { throw new HttpError(504, 'slow', 'scheduler_slow'); }, () => ({ status: 500, json: {} }), () => ({ status: 200, json: {} })]) {
    lookup = wrong;
    assert.equal((await get()).body.last_search.state, 'running');
  }
  now += 11 * MINUTE;
  const r = await get();
  assert.equal(r.body.last_search.state, 'failed');
  assert.match(r.body.last_search.message, /too long/);
});

test('a finished answer counts, however late somebody looks', async () => {
  await search();
  completed();
  now += 45 * MINUTE;
  assert.equal((await get()).body.last_search.state, 'ok');
});

test('a row without a task number is being started, not failed; after ten minutes it is', async () => {
  await database('weekly_plan_search_start', { p_auto: false, p_hash: 'h1' });
  assert.equal((await get()).body.last_search.state, 'running');
  assert.deepEqual(engineAsked, []);
  now += 11 * MINUTE;
  assert.equal((await get()).body.last_search.state, 'failed');
});

test('two windows bring the same answer: saved once, both see it', async () => {
  await search();
  completed();
  const both = await Promise.all([get(), get('owner')]);
  assert.deepEqual(both.map((r) => [r.status, r.body.last_search.state]), [[200, 'ok'], [200, 'ok']]);
  assert.equal(calls.filter((c) => c === 'weekly_plan_search_finish').length, 2, 'both tried');
});

test('a search nobody looked at ends before the next one starts', async () => {
  await search();
  completed();
  assert.equal((await search()).body.started, true);
  assert.deepEqual(rows.map((r) => r.state), ['ok', 'running']);
});

test('a real fault of the database is an error, never a quiet success', async () => {
  await search();
  completed();
  weeklyPlanDeps.rpc = (async (fn: string, a: any) => {
    if (fn === 'weekly_plan_search_finish') throw new HttpError(500, 'Something went wrong.', 'db_error');
    return database(fn, a);
  }) as any;
  assert.equal((await get()).status, 500);
});

// ── A trial run (step L3d) ───────────────────────────────────────────────────

/** A proposal is there; what was asked until now is forgotten. */
async function proposed(): Promise<void> {
  await search();
  completed();
  await get();
  calls = []; engineAsked = []; sent = [];
}

test('the way back: the ids become the codes the engine gave, without what it does not need', () => {
  const a = answer();
  for (const [n, coach] of [['c3', 'ALPHA'], ['c4', null], ['c5', 'SOMEBODY WHO LEFT']] as const) {
    a.plan.classes.push({ key: n, kind: 'tournament', batch_type: null, weekday: 6, start: '09:00', minutes: 60, coach, level_from: 5, level_to: 6, batch_id: null, students: [{ student: 'ZZ1', weeks: 5 }] });
  }
  const back = planTo(planFrom(a, ids, config, []).plan, ids, config);
  const wanted = a.plan.classes.map(({ level_from, level_to, batch_id, ...c }: any) => ({ ...c, coach: c.key === 'c5' ? null : c.coach }));
  assert.deepEqual(back, { version: 1, classes: wanted });
});

test('an id without a code: no trial run at all, and the message names no person', () => {
  const good = planFrom(answer(), ids, config, []).plan;
  const broken: [RegExp, (p: any) => void][] = [
    [/student s404/, (p) => { p.classes[0].students[0].student_id = 's404'; }],
    [/coach coach-x/, (p) => { p.classes[1].coach_id = 'coach-x'; }],
    [/coach null/, (p) => { p.classes[1].coach_id = null; }],
    [/batch type/, (p) => { p.classes[0].batch_type = 'Q'; }],
    [/batch type/, (p) => { p.classes[0].batch_type = null; }],
    [/version/, (p) => { p.version = 2; }],
    [/no classes/, (p) => { p.classes = []; }],
  ];
  for (const [what, change] of broken) {
    const p = structuredClone(good);
    change(p);
    assert.throws(() => planTo(p, ids, config), what);
  }
  assert.throws(() => planTo(null as any, ids, config), /version/);
  // A type that was hidden after the search: the engine plans only the types in use
  const hidden = { ...config, batch_types: config.batch_types.map((b) => ({ ...b, active: b.code !== 'S' })) };
  assert.throws(() => planTo(good, ids, hidden), /batch type/);
});

test('from the button to the task: the newest proposal in codes, and nothing is saved', async () => {
  await proposed();
  const before = structuredClone(rows);
  for (const month of ['2026-12', '2027-01']) {
    const r = await tryMonth(month);
    assert.deepEqual([r.status, r.body], [200, { success: true, task_id: TASK }]);
    const body = sent.at(-1);
    assert.deepEqual([Object.keys(body).sort(), body.month, body.plan_id], [['month', 'plan', 'plan_id'], month, 'p1']);
    assert.deepEqual(body.plan.classes[0], {
      key: 'c1', kind: 'regular', batch_type: 'L', weekday: 1, start: '17:00', minutes: 60, coach: 'ALPHA', students: [{ student: 'ZZ1', weeks: 15 }, { student: 'ZZ2', weeks: 15 }],
    });
    assert.doesNotMatch(JSON.stringify(body), /Pupil|Coach|"s1"|coach-a|phone|email/);
  }
  assert.deepEqual(engineAsked, ['/api/health', '/api/v2/weekly-plan/trial', '/api/health', '/api/v2/weekly-plan/trial']);
  assert.deepEqual([rows, [...new Set(calls)]], [before, ['weekly_plan_read']]);
});

test('only this month and the next one; the year changes too', async () => {
  await proposed();
  for (const month of ['2026-11', '2027-02', '2027-1', '', null, undefined, 202701, ['2027-01']]) {
    assert.equal((await send('POST', '/api/weekly-plan/trial', 'admin', { month })).status, 400, String(month));
  }
  assert.equal((await send('POST', '/api/weekly-plan/trial', 'admin', undefined)).status, 400);
  assert.deepEqual([calls, engineAsked], [[], []]);
});

test('without a proposal 409; a search that has just ended counts as the newest', async () => {
  const none = await tryMonth();
  assert.deepEqual([none.status, none.body.code, engineAsked], [409, 'no_proposal', []]);
  await search();
  assert.equal((await tryMonth()).body.code, 'no_proposal', 'still searching');
  completed();                                                         // and nobody has looked at the page since
  assert.equal((await tryMonth()).status, 200);
  assert.equal(sent.at(-1).plan_id, 'p1');
});

test('a proposal that no longer fits the data: 409, and the engine is not asked', async () => {
  await proposed();
  rows[0].plan.classes[0].students[0].student_id = 's404';
  const r = await tryMonth();
  assert.deepEqual([r.status, r.body.code, engineAsked], [409, 'proposal_old', []]);
  assert.doesNotMatch(JSON.stringify(r.body), /s404/);
});

test('the engine sleeps, refuses or gives no task number: its own words never go out', async () => {
  await proposed();
  health = asleep;
  assert.deepEqual([(await tryMonth()).status, sent.length], [503, 0]);
  health = () => ({ status: 200 });
  for (const wrong of [() => { throw new HttpError(409, 'ZZ1 Pupil One is unknown', 'engine_refused'); }, asleep, () => ({}), () => ({ task: { task_id: 'nonsense' } })]) {
    start = wrong;
    const r = await tryMonth();
    assert.deepEqual([r.status, r.body.code], [502, 'engine_refused']);
    assert.doesNotMatch(JSON.stringify(r.body), /ZZ1|Pupil|nonsense/);
  }
});

const REPORT: Required<TrialReport> = {
  month: '2027-01', plan: 'p1', refused: false, faults: 0, seconds: 0.4,
  students: { in_week: 2, complete: 1, short: 1, no_dates: 0, unknown: 0 }, dates: { given: 15, of: 16 }, classes: { written: 8, moved: 1, sundays: 0, students_moved: 1 },
  left_out: { COACH_NO_OVERLAP: { classes: 1, seats: 0 } }, problems: [{ kind: 'lost', why: 'holiday', count: 1 }],
  rules: [{ rule: 'COACH_QUALIFIED', name: 'Made-up name', kind: 'hard', classes: 4, times: 1 }, { rule: 'COACH_MONTHLY_NUMBER', name: 'Made-up name', kind: 'soft', classes: 2, coaches: 1 }],
  changes: { on_top: 1, substitutes: 0, without_class: 0, aside: { delete: 2 } },
  last: { plan: 'p0', same_plan: false, before: 16, now: 15, new: 0, gone: 1, known: 1 }, warnings: ['much_left_out'],
};

test('the report: queued, running, completed, failed', async () => {
  task = { ...task, task_type: 'weekly_plan_trial', error: 'Traceback: ZZ1', result: { never: 'before it is completed' } };
  for (const status of ['queued', 'running']) {
    task.status = status;
    assert.deepEqual((await trial()).body, { success: true, status, result: null, error: null });
  }
  task = { ...task, status: 'completed', result: REPORT, error: null };
  assert.deepEqual((await trial()).body, { success: true, status: 'completed', result: { ...REPORT, side_by_side: null }, error: null });
  task = { ...task, status: 'failed', result: null, error: 'Traceback: ZZ1' };
  const failed = await trial();
  assert.deepEqual([failed.status, failed.body.status, failed.body.result], [200, 'failed', null]);
  assert.match(failed.body.error, /could not finish/);
  assert.doesNotMatch(JSON.stringify(failed.body), /ZZ1|Traceback/);
  assert.deepEqual(calls, [], 'the database is not asked');
});

test('the report: no such task, a task of somebody else, no answer', async () => {
  for (const id of ['nonsense', 'TASK_0', `${TASK}X`]) assert.equal((await trial(id)).status, 400, id);
  assert.deepEqual(engineAsked, []);
  for (const gone of [() => ({ status: 404, json: { detail: 'Task not found' } }), () => ({ status: 200, json: { task: { ...task, task_type: 'weekly_plan_search', status: 'completed', result: answer() } } })]) {
    lookup = gone;
    const r = await trial();
    assert.deepEqual([r.status, r.body.code], [404, 'not_found']);
    assert.doesNotMatch(JSON.stringify(r.body), /ZZ1/);
  }
  for (const wrong of [() => ({ status: 500, json: {} }), () => ({ status: 200, json: {} })]) {
    lookup = wrong;
    assert.equal((await trial()).status, 502);
  }
  lookup = asleep;
  assert.equal((await trial()).status, 503);
});

// ── The saved month beside it (step L3e) ─────────────────────────────────────

/** As weekly_compare.py writes it: ZZ1 loses two classes, ZZ2 none; ZZ404 was deleted a moment ago, and so was the coach GONE. */
const beside = (): any => ({
  saved: { built_at: '2026-12-29 10:15 AM', published: false },
  students: [
    { student: 'ZZ1', number: 8, old: 8, new: 6, loses: 2, in_week: true, why: { holiday: 1, COACH_NO_OVERLAP: 1 }, pairs: { same: 4, time: 1, sunday_coach: 1, only_old: 2 },
      times: { old: [{ weekday: 1, start: '17:00', coach: 'ALPHA', sunday: false, dates: 4 }, { weekday: 4, start: '18:00', coach: 'GONE', sunday: false, dates: 4 }],
        new: [{ weekday: 1, start: '17:00', coach: 'ALPHA', sunday: false, dates: 4 }, { weekday: 6, start: '11:00', coach: null, sunday: true, dates: 2 }] } },
    { student: 'ZZ404', number: 8, old: 8, new: 0, loses: 8, in_week: false, why: {}, pairs: { only_old: 8 }, times: { old: [], new: [] } },
    { student: 'zz2', number: 0, old: 1, new: 0, loses: 0, in_week: false, why: {}, pairs: { only_old: 1 }, times: { old: [], new: [] } },
  ],
  pairs: { same: 4, time: 1, coach: 0, both: 0, sunday_coach: 1, only_old: 11, only_new: 0 },
  totals: { number: 16, old: { classes: 9, seats: 17, complete: 2, short: 0 }, new: { classes: 6, seats: 6, complete: 0, short: 2 } },
  not_compared: { compensation: { old: 1, new: 1 }, extra: { old: 2, new: 0 }, left: { old: 3, new: 0 }, left_students: 1, holiday: 4 },
  old_rules: [{ rule: 'COACH_NO_OVERLAP', name: 'Made-up name', kind: 'hard', classes: 2, times: 1 }],
});

test('side by side: ids for codes, who has none is counted, and no code or coach\'s name goes out', async () => {
  task = { ...task, task_type: 'weekly_plan_trial', status: 'completed', result: { ...REPORT, side_by_side: { ...beside(), inner: 'ZZ1 Pupil One' } }, error: null };
  const r = await trial();
  assert.equal(r.status, 200);
  const { side_by_side: side, ...report } = r.body.result;
  assert.deepEqual(report, REPORT);
  const raw = beside();
  assert.deepEqual(side, {
    saved: raw.saved, no_id: 1, pairs: raw.pairs, totals: raw.totals, not_compared: raw.not_compared, old_rules: raw.old_rules,
    students: [
      { student_id: 's1', number: 8, old: 8, new: 6, loses: 2, in_week: true, why: raw.students[0].why, pairs: raw.students[0].pairs, times: {
        old: [{ weekday: 1, start: '17:00', coach_id: 'coach-a', sunday: false, dates: 4 }, { weekday: 4, start: '18:00', coach_id: null, coach_gone: true, sunday: false, dates: 4 }],
        new: [{ weekday: 1, start: '17:00', coach_id: 'coach-a', sunday: false, dates: 4 }, { weekday: 6, start: '11:00', coach_id: null, sunday: true, dates: 2 }] } },
      { student_id: 's2', number: 0, old: 1, new: 0, loses: 0, in_week: false, why: {}, pairs: { only_old: 1 }, times: { old: [], new: [] } },
    ],
  });
  assert.doesNotMatch(JSON.stringify(r.body), /ZZ\d|zz2|ALPHA|GONE|Pupil|inner/);
});

test('side by side: a month that was never built, and one that was refused', async () => {
  for (const [given, wanted] of [[{ saved: null }, { saved: null }], [null, null], [undefined, null]]) {
    task = { ...task, task_type: 'weekly_plan_trial', status: 'completed', result: { ...REPORT, side_by_side: given }, error: null };
    assert.deepEqual((await trial()).body.result.side_by_side, wanted);
  }
});

test('side by side: anything that does not fit is no answer at all, and its text names nobody', async () => {
  const broken: ((b: any) => void)[] = [
    (b) => { b.saved = {}; }, (b) => { delete b.saved; }, (b) => { b.students = null; }, (b) => { b.students[0].loses = -1; }, (b) => { b.students[0].new = 'ZZ1'; },
    (b) => { b.students[0].in_week = null; }, (b) => { b.students[0].times.old[0].start = '5 PM'; }, (b) => { b.students[0].times.new[0].weekday = 7; },
    (b) => { b.students[0].why = { holiday: 'ZZ1' }; }, (b) => { b.students[0].pairs.same = 1.5; }, (b) => { delete b.pairs; }, (b) => { delete b.students[0].pairs; }, (b) => { delete b.students[0].why; }, (b) => { delete b.totals.old; }, (b) => { delete b.not_compared.left; }, (b) => { b.old_rules = {}; },
  ];
  for (const [n, change] of broken.entries()) {
    const b = beside();
    change(b);
    assert.throws(() => comparisonFrom(b, ids), undefined, `case ${n}`);
    task = { ...task, task_type: 'weekly_plan_trial', status: 'completed', result: { ...REPORT, side_by_side: b }, error: null };
    const r = await trial();
    assert.deepEqual([r.status, r.body.code], [502, 'engine_refused'], `case ${n}`);
    assert.doesNotMatch(JSON.stringify(r.body), /ZZ1|ALPHA/);
  }
});

// ── The engine's files ───────────────────────────────────────────────────────

const file = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');

test('the number of the search program is the engine\'s', () => {
  assert.equal(Number(/^PROGRAM = (\d+)/m.exec(file('scheduler/app/engine_v2/weekly_search.py'))?.[1]), SEARCH_PROGRAM);
});

test('the report has the names the engine writes', () => {
  const engine = file('scheduler/app/engine_v2/weekly_trial.py');
  const { left_out, changes, ...rest } = REPORT;
  const names = [...Object.entries(rest), ...Object.entries({ left_out: Object.values(left_out), changes: { ...changes, aside: null } })].flatMap(([name, value]) => {
    const parts = Array.isArray(value) ? value.filter((v) => typeof v === 'object') : value && typeof value === 'object' ? [value] : [];
    return [name, ...parts.flatMap((p) => Object.keys(p as object))];
  });
  for (const name of new Set(names)) assert.match(engine, new RegExp(`"${name}":|\\b${name}=`), name);
  for (const warning of ['empty_month', 'much_left_out', 'much_emptier', 'much_different']) assert.ok(engine.includes(`"${warning}"`), warning);
});

test('the comparison has the names the engine writes', () => {
  const engine = file('scheduler/app/engine_v2/weekly_compare.py') + file('scheduler/app/engine_v2/weekly_trial.py');
  const { saved, students, totals, not_compared, ...rest } = beside();
  const [student] = students;
  const names = [...Object.keys({ saved, students, totals, not_compared, ...rest }), ...Object.keys(saved), ...Object.keys(student), ...Object.keys(student.times.old[0]), ...Object.keys(totals),
    ...Object.keys(totals.old), ...Object.keys(not_compared)];
  for (const name of new Set(names)) assert.match(engine, new RegExp(`"${name}"|\\b${name}=`), name);
  for (const kind of PAIR_KINDS) assert.ok(engine.includes(`"${kind}"`), kind);
});

test('every student field the engine knows is in the fingerprint, or left out on purpose', () => {
  const LEFT_OUT = ['student_name', 'source_tag', 'additional_comments', 'level_history', 'notes',   // no weekly time depends on them
                    'breaks', 'start_date', 'replan_from'];                                          // only "in the week or not"
  const NOT_IN_THE_MODEL = ['status'];                                                               // read from the raw record
  const model = [...file('scheduler/app/models/student.py').matchAll(/^    (\w+): .*= Field\(/gm)].map((m) => m[1]);
  assert.ok(model.length > 30, 'the fields were found');
  const sql = /f\.key = any \(array\[([\s\S]*?)\]\)/.exec(file('web/supabase/migrations/20261231258000_weekly_plan_routes.sql'))![1];
  const used = [...sql.matchAll(/'(\w+)'/g)].map((m) => m[1]);
  assert.deepEqual([...used].sort(), [...model.filter((f) => !LEFT_OUT.includes(f)), ...NOT_IN_THE_MODEL].sort());
});
