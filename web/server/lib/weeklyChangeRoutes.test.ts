/**
 * Absolute Weekly Schedule, step L4a: a change of the saved week through the REAL router and handlers, with stand-ins for the database and
 * the engine (docs/features/17_absolute_weekly_schedule.md, section 17). npm run test:unit
 *   • who: a coach and somebody without a staff sign-in are refused before anything is read
 *   • what goes to the database: only what readChange knows, and never a word of a browser about what it has checked
 *   • the engine gets codes, for every day on which the week is another one; the page gets ids; what the engine is not asked about; asleep,
 *     refusing, an answer that does not fit
 *   • saved only when every problem has its reason, and only on the week that was looked at
 *   • Undo of such a change: the database alone; the list of the last changes; the words for every rule
 * The database side: scripts/db/weeklyPlanChange.test.ts, the rules: scheduler/tests/test_weekly_fit.py. Made-up data only.
 */
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HttpError } from '../core/http';
import { Router } from '../core/router';
import { changeSetDeps, undoChangeSet } from '../core/changeSets';
import { weekChangesDeps } from '../core/weeklyChange';
import { weeklyPlanDeps, type Identity } from '../core/weeklyPlan';
import { moduleOfPath } from '../routes/audit';
import { weeklyPlanRoutes } from '../routes/weeklyPlan';
import { TEMPLATES } from '../../shared/academyTemplates';
import type { AcademyConfig } from '../../shared/academyConfig';
import { problemText, type ChangeProblem, type SavedClass } from '../../shared/weeklyChange';

const ACTORS: Record<string, any> = {
  admin: { id: '22222222-2222-4222-8222-222222222222', role: 'admin', username: 'admin1', isCoach: false, canApprove: false },
  owner: { id: '33333333-3333-4333-8333-333333333333', role: 'super_admin', username: 'owner1', isCoach: false, canApprove: true },
  coach: { id: '44444444-4444-4444-8444-444444444444', role: 'coach', username: 'coach1', isCoach: true, canApprove: false },
};
const u = (n: number) => `a0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [ANNA, BEN, NO_CODE] = [u(1), u(2), u(3)], [ALPHA, NO_KEY] = [u(11), u(12)], [TUE, WED, FRI] = [u(21), u(22), u(23)], TIME = u(31), SET = u(41);
const config: AcademyConfig = structuredClone({ ...TEMPLATES.find((t) => t.key === 'clevermate_standard')!.config, version: 1 });
const code: Record<string, string> = { [ANNA]: 'ZZ1', [BEN]: 'ZZ2' };
const ids: Identity = {
  idByCode: (c) => Object.keys(code).find((k) => code[k] === c.toUpperCase()) ?? null, code: (i) => code[i] ?? '',
  coachId: (k) => (String(k).toUpperCase() === 'ALPHA' ? ALPHA : null), coachKey: (i) => (i === ALPHA ? 'ALPHA' : null),
};
const cls = (key: string, weekday: number, coach: string | null, ...students: string[]): SavedClass => ({
  key, revision: 4, kind: 'regular', batch_type: 'S', batch_id: null, weekday, start: '17:00', minutes: 60, coach_id: coach, level_from: 5, level_to: 5, until: null, allowed: [],
  students: students.map((s, n) => ({ time_id: u(60 + n), student_id: s, weeks: 15, until: null, allowed: [] })), off: [],
});
const DAY = '2027-01-01', LATER = '2027-02-01';
const before = [cls(TUE, 1, ALPHA, ANNA)], changed = [cls(TUE, 1, ALPHA, ANNA, BEN)];
const week = [...changed, cls(WED, 2, NO_KEY, NO_CODE, ANNA)];
const problem = (rule: string, more: Partial<ChangeProblem> = {}): ChangeProblem =>
  ({ rule, override: 'never', class_id: TUE, student_id: null, coach_id: null, value: '', amount: 1, day: DAY, facts: {}, allowed: false, ...more });
const window = { rule: 'STUDENT_WINDOW', kind: 'hard', override: 'with_reason', class: TUE, student: 'ZZ2', coach: null, value: '1 17:00', amount: 1, facts: {}, day: DAY };
const reason = { rule: 'STUDENT_WINDOW', student_id: BEN, coach_id: null, value: '1 17:00', amount: 1, reason: 'The family agreed' };

let calls: { fn: string; a: any }[], engineAsked: { path: string; body: any }[], own: ChangeProblem[], rules: () => any, revision: number, movedOn: number;
let weeks: { day: string; week: SavedClass[]; before: SavedClass[] }[], taken: ChangeProblem[];
const original = { ...weeklyPlanDeps }, originalSets = { ...changeSetDeps }, originalList = { ...weekChangesDeps }, log = console.error;

async function database(fn: string, a: any): Promise<any> {
  calls.push({ fn, a });
  if (fn === 'weekly_plan_take_over') return { ok: true, saved: true, id: SET, first_day: DAY, problems: taken };
  assert.equal(fn, 'weekly_plan_change');
  const answer = { ok: true, first_day: DAY, problems: own, before, after: changed, dropped: [] };
  if (!a.p_save) return structuredClone({ ...answer, saved: false, weeks, touched: [TUE], revision });
  if (movedOn > 0) { movedOn--; revision++; throw new HttpError(409, 'The week has changed. Try again.', 'moved_on'); }
  return structuredClone({ ...answer, saved: true, id: SET });
}

beforeEach(() => {
  calls = []; engineAsked = []; own = []; weeks = [{ day: DAY, week, before }]; revision = 7; movedOn = 0; taken = []; rules = () => ({ problems: [] });
  Object.assign(weeklyPlanDeps, {
    rpc: database, identity: async () => ids, config: async () => config,
    enginePost: async (path: string, body: any) => { engineAsked.push({ path, body }); return rules(); },
  });
  console.error = () => undefined;
});
after(() => { Object.assign(weeklyPlanDeps, original); Object.assign(changeSetDeps, originalSets); Object.assign(weekChangesDeps, originalList); console.error = log; });

const router = new Router({
  resolveActor: async (who) => {
    const a = ACTORS[String(who ?? '').replace('Bearer ', '')];
    if (!a) throw new HttpError(401, 'Please sign in.');
    return a;
  },
  requirePageAccess: async () => undefined,
});
router.add(...weeklyPlanRoutes);
const send = (what: string, body: any, who = 'admin') =>
  router.handle({ method: 'POST', path: `/api/weekly-plan/${what}`, body, authorization: who ? `Bearer ${who}` : null } as any) as Promise<any>;
const addBen = { op: 'add', class: { class_id: TUE }, students: [{ student_id: BEN }], seen: { [TUE]: 4 } };
const saves = () => calls.filter((c) => c.a.p_save).map((c) => c.a.p_change);

// ── Who, and what may be asked ───────────────────────────────────────────────

test('a coach, a family and nobody are refused before anything is read', async () => {
  for (const [who, status] of [['coach', 403], [`fa_${'A'.repeat(43)}`, 401], ['', 401]] as const) {
    for (const what of ['preview', 'apply', 'take-over']) assert.equal((await send(what, addBen, who)).status, status, `${what} as "${who}"`);
  }
  assert.deepEqual([calls, engineAsked], [[], []]);
  for (const who of ['admin', 'owner']) assert.equal((await send('preview', addBen, who)).status, 200);
});

test('only what is known reaches the database; what a browser says it has checked does not', async () => {
  await send('preview', { ...addBen, checked: 99, p_save: true, actor: 'x', from: '2027-02-01', class: { class_id: TUE.toUpperCase(), coach_id: 'x', minutes: 5 },
    students: [{ student_id: BEN, allowed: [1], weeks: 5 }], seen: { [TUE]: 4, x: 1, [WED]: '4' } });
  assert.deepEqual(calls, [{ fn: 'weekly_plan_change', a: { p_actor: ACTORS.admin.id, p_save: false,
    p_change: { op: 'add', class: { class_id: TUE }, students: [{ student_id: BEN, weeks: 5 }], seen: { [TUE]: 4 }, from: '2027-02-01', allow: [] } } }]);
});

test('a request that cannot be a change is refused in simple words, before anything is read', async () => {
  const fresh = (more: object) => ({ op: 'add', class: { kind: 'regular', batch_type: 'S', weekday: 1, start: '17:00', coach_id: ALPHA, ...more }, students: [{ student_id: BEN }] });
  const wrong: [any, string][] = [
    [{}, 'Unknown change.'], [{ op: 'undo' }, 'Unknown change.'], [{ op: 'take_over' }, 'Unknown change.'],
    [{ ...addBen, students: [] }, 'Choose at least one student.'], [{ ...addBen, students: [{ student_id: 'x' }] }, 'Choose a student.'], [{ ...addBen, students: [null] }, 'Choose a student.'],
    [{ ...addBen, students: [{ student_id: BEN }, { student_id: BEN }] }, 'A student is twice in the list.'], [{ ...addBen, students: Array(101).fill({ student_id: BEN }) }, 'That is too many at once.'],
    [{ ...addBen, students: [{ student_id: BEN, weeks: 16 }] }, 'Choose at least one week of the month.'], [{ op: 'weeks', time_id: TIME, weeks: 0 }, 'Choose at least one week of the month.'],
    [fresh({ weekday: 7 }), 'Choose a weekday.'], [fresh({ start: '5 PM' }), 'Choose a start time.'], [fresh({ start: '24:00' }), 'Choose a start time.'], [fresh({ coach_id: null }), 'Choose a coach.'],
    [fresh({ batch_type: '' }), 'Choose a batch type.'], [fresh({ minutes: 20 }), 'A class takes 30 to 180 minutes.'], [fresh({ start: '23:30', minutes: 60 }), 'A class ends on the day it starts.'],
    [fresh({ kind: 'tournament' }), 'The coach of a tournament is chosen for each Sunday.'], [{ op: 'off', time_ids: [] }, 'Choose at least one time.'], [{ op: 'off', time_ids: 'all' }, 'Choose at least one time.'],
    [{ op: 'class', class_id: 'x' }, 'Choose a class.'], [{ ...addBen, from: '2027-02-31' }, 'Choose a day.'], [{ ...addBen, from: 'tomorrow' }, 'Choose a day.'],
    [{ ...addBen, allow: [{ ...reason, reason: '  ' }] }, 'Write a reason.'], [{ ...addBen, allow: [{ ...reason, rule: 'x; drop' }] }, 'The reasons cannot be read.'], [{ ...addBen, allow: 'yes' }, 'The reasons cannot be read.'],
  ];
  for (const [body, message] of wrong) {
    for (const what of ['preview', 'apply']) {
      const r = await send(what, body);
      assert.deepEqual([r.status, r.body.error], [400, message], JSON.stringify(body).slice(0, 200));
    }
  }
  assert.deepEqual([(await send('take-over', { proposal: 'x' })).status, (await send('take-over', { proposal: SET, replace: -1 })).status], [400, 400]);
  assert.deepEqual([calls, engineAsked], [[], []]);
});

// ── A look ───────────────────────────────────────────────────────────────────

test('the engine gets codes: who has none somewhere else in the week is left out', async () => {
  await send('preview', addBen);
  const L = { kind: 'regular', batch_type: 'L', start: '17:00', minutes: 60 };                 // the engine's own code of Squad
  assert.deepEqual(engineAsked, [{ path: '/api/v2/weekly-plan/check', body: { days: [{ day: DAY,
    week: [{ key: TUE, ...L, weekday: 1, coach: 'ALPHA', students: [{ student: 'ZZ1', weeks: 15 }, { student: 'ZZ2', weeks: 15 }] },
      { key: WED, ...L, weekday: 2, coach: null, students: [{ student: 'ZZ1', weeks: 15 }] }],
    before: [{ key: TUE, ...L, weekday: 1, coach: 'ALPHA', students: [{ student: 'ZZ1', weeks: 15 }] }] }], touched: [TUE],
  } }]);
});

test('the engine is asked for every day on which the week is another one; a Sunday goes without its coach, who is chosen for each Sunday', async () => {
  const sunday: SavedClass = { ...cls(FRI, 6, ALPHA, ANNA), kind: 'tournament', batch_type: null };
  weeks = [{ day: DAY, week: [cls(TUE, 1, null, ANNA)], before: [] }, { day: LATER, week: [cls(TUE, 3, ALPHA, BEN), sunday], before: [cls(TUE, 1, ALPHA, BEN)] }];
  rules = () => ({ problems: [{ ...window, day: LATER }, { ...window, rule: 'COACH_WORKING_HOURS', student: null, coach: 'ALPHA', day: LATER }] });
  const r = await send('preview', addBen);
  const [first, later] = engineAsked[0].body.days;
  assert.deepEqual([first.day, first.week[0].coach, first.before], [DAY, null, []]);
  assert.deepEqual([later.day, later.week.map((c: any) => [c.weekday, c.kind, c.batch_type, c.coach]), later.before[0].weekday], [LATER, [[3, 'regular', 'L', 'ALPHA'], [6, 'tournament', null, null]], 1]);
  assert.deepEqual(r.body.problems.map((p: any) => [p.rule, p.student_id, p.coach_id, p.day]), [['STUDENT_WINDOW', BEN, null, LATER], ['COACH_WORKING_HOURS', null, ALPHA, LATER]],
    'a coach and a student who are there only on the later day');
});

test('both lists of problems become one, by the app’s ids: what nobody may first, a note last', async () => {
  own = [problem('CLASS_SIZE', { override: 'with_reason', amount: 5, facts: { most: 4 } }), problem('STUDENT_TWO_AT_ONCE', { student_id: BEN, value: '1' })];
  rules = () => ({ problems: [{ ...window, rule: 'COACH_PREFERRED_HOURS', kind: 'soft', student: null, coach: 'ALPHA' }, window] });
  const r = await send('preview', addBen);
  assert.deepEqual(r.body.problems.map((p: any) => [p.rule, p.override, p.student_id, p.coach_id, p.class_id]), [
    ['STUDENT_TWO_AT_ONCE', 'never', BEN, null, TUE], ['CLASS_SIZE', 'with_reason', null, null, TUE], ['STUDENT_WINDOW', 'with_reason', BEN, null, TUE], ['COACH_PREFERRED_HOURS', 'note', null, ALPHA, TUE]]);
  assert.deepEqual(Object.keys(r.body).sort(), ['after', 'before', 'dropped', 'first_day', 'problems', 'success'], 'not the whole week, and no number only the server needs');
  assert.ok(!/ZZ1|ZZ2|"ALPHA"/.test(JSON.stringify(r.body)), 'no code of the engine');
  assert.deepEqual(saves(), []);
});

test('a student without a Student ID, or a coach who is not set up, named by the change itself: nothing is asked and nothing saved', async () => {
  const cases: [any, string][] = [[{ ...addBen, students: [{ student_id: NO_CODE }] }, 'no_student_code'], [{ op: 'class', class_id: TUE, coach_id: NO_KEY, seen: {} }, 'no_coach_key'],
    [{ op: 'add', class: { kind: 'regular', batch_type: 'S', weekday: 4, start: '17:00', coach_id: NO_KEY }, students: [{ student_id: BEN }] }, 'no_coach_key']];
  for (const [body, why] of cases) for (const what of ['preview', 'apply']) { const r = await send(what, body); assert.deepEqual([r.status, r.body.code], [409, why]); }
  assert.deepEqual([engineAsked, saves()], [[], []]);
});

test('the engine asleep, refusing, or with an answer that does not fit: nothing is saved, and none of its texts is passed on', async () => {
  const stop = (e: HttpError) => () => { throw e; };
  const cases: [() => any, number, string][] = [
    [stop(new HttpError(503, 'Scheduler is waking up…', 'scheduler_waking')), 503, 'scheduler_waking'], [stop(new HttpError(504, 'Too slow.', 'scheduler_slow')), 504, 'scheduler_slow'],
    [stop(new HttpError(409, 'Student ZZ2 is not known.', 'engine_refused')), 409, 'engine_refused'], [stop(new HttpError(502, 'Traceback ZZ2', 'scheduler_error')), 502, 'engine_refused'],
    [() => ({}), 502, 'engine_refused'], [() => ({ problems: [{ ...window, class: FRI }] }), 502, 'engine_refused'], [() => ({ problems: [{ ...window, student: 'ZZ9' }] }), 502, 'engine_refused'],
    [() => ({ problems: [{ ...window, student: null, coach: 'BETA' }] }), 502, 'engine_refused'], [() => ({ problems: [{ ...window, day: undefined }] }), 502, 'engine_refused'],
    [() => ({ problems: [{ ...window, kind: 'new' }] }), 502, 'engine_refused'], [() => ({ problems: [{ ...window, amount: '1' }] }), 502, 'engine_refused'],
  ];
  for (const [answer, status, why] of cases) {
    rules = answer;
    for (const what of ['preview', 'apply']) { const r = await send(what, addBen); assert.deepEqual([r.status, r.body.code], [status, why]); assert.ok(!/ZZ|Traceback/.test(JSON.stringify(r.body))); }
  }
  assert.deepEqual(saves(), []);
});

// ── Saved ────────────────────────────────────────────────────────────────────

test('OFF, Delete and a deleted class do not need the engine, for a look and for saving', async () => {
  rules = () => { throw new HttpError(503, 'Scheduler is waking up…', 'scheduler_waking'); };
  for (const body of [{ op: 'off', time_ids: [TIME, TIME] }, { op: 'delete', time_ids: [TIME] }, { op: 'delete_class', class_id: TUE }]) {
    for (const what of ['preview', 'apply']) assert.equal((await send(what, { ...body, seen: { [TUE]: 4 }, allow: [reason] })).status, 200);
  }
  assert.deepEqual(engineAsked, []);
  assert.deepEqual(saves(), [{ op: 'off', time_ids: [TIME], seen: { [TUE]: 4 }, allow: [] }, { op: 'delete', time_ids: [TIME], seen: { [TUE]: 4 }, allow: [] }, { op: 'delete_class', class_id: TUE, seen: { [TUE]: 4 }, allow: [] }]);
});

test('saved only when every problem has its own reason; a reason nobody needs is not kept', async () => {
  rules = () => ({ problems: [window] });
  for (const allow of [undefined, [{ ...reason, value: '2 17:00' }], [{ ...reason, student_id: ANNA }], [{ ...reason, amount: 0 }], [{ ...reason, rule: 'SLOT_ALLOWED' }]]) {
    const r = await send('apply', { ...addBen, allow });
    assert.deepEqual([r.status, r.body.code, r.body.details.problems.length, r.body.details.after[0].key], [409, 'does_not_fit', 1, TUE], JSON.stringify(allow));
  }
  assert.deepEqual(saves(), []);
  const r = await send('apply', { ...addBen, allow: [reason, { ...reason, rule: 'CLASS_SIZE', student_id: null, value: '', amount: 9 }] });
  assert.deepEqual([r.status, r.body.id, Object.keys(r.body).sort()], [200, SET, ['after', 'before', 'dropped', 'first_day', 'id', 'success']]);
  assert.deepEqual(saves(), [{ op: 'add', class: { class_id: TUE }, students: [{ student_id: BEN, weeks: 15 }], seen: { [TUE]: 4 }, allow: [reason], checked: 7 }]);
});

test('what nobody may is not saved with a reason; a note needs none', async () => {
  own = [problem('STUDENT_MONTHLY_COUNT', { student_id: BEN, amount: 16, facts: { most: 12 } })];
  assert.equal((await send('apply', { ...addBen, allow: [{ ...reason, rule: 'STUDENT_MONTHLY_COUNT', value: '', amount: 16 }] })).status, 409);
  own = []; rules = () => ({ problems: [{ ...window, rule: 'COACH_PREFERRED_HOURS', kind: 'soft', student: null, coach: 'ALPHA' }] });
  assert.equal((await send('apply', addBen)).status, 200);
});

test('somebody else saved between the look and the save: looked at again, up to four times', async () => {
  movedOn = 2;
  assert.equal((await send('apply', addBen)).status, 200);
  assert.deepEqual([saves().map((c) => c.checked), engineAsked.length], [[7, 8, 9], 3], 'each time with the week of that look');
  calls = []; movedOn = 99;
  const r = await send('apply', addBen);
  assert.deepEqual([r.status, r.body.code, saves().length], [409, 'stale', 4]);
});

test('a proposal is taken over with the number of the search program, and the plan the person saw', async () => {
  const r = await send('take-over', { proposal: SET, replace: 12, p_program: 9 });
  assert.deepEqual([r.status, r.body], [200, { success: true, id: SET, first_day: DAY, problems: [] }]);
  await send('take-over', { proposal: SET });
  assert.deepEqual(calls.map((c) => c.a), [12, null].map((n) => ({ p_actor: ACTORS.admin.id, p_proposal: SET, p_program: 1, p_replace: n })));
});

test('what of a proposal goes against a rule is named in the answer, so the page can say it', async () => {
  taken = [problem('CLASS_SIZE', { override: 'with_reason', amount: 9, facts: { most: 8 } })];
  const r = await send('take-over', { proposal: SET });
  assert.deepEqual([r.status, r.body.problems.map((p: ChangeProblem) => [p.rule, p.amount])], [200, [['CLASS_SIZE', 9]]]);
});

test('the last changes: a coach is refused; who did it by name, whose times became other ones by id, and nothing else of the saved record', async () => {
  const list = (who: string) => router.handle({ method: 'GET', path: '/api/weekly-plan/changes', body: null, authorization: who ? `Bearer ${who}` : null } as any) as Promise<any>;
  let read = 0;
  const set = (more: object) => ({ id: SET, title: 'Absolute Schedule: a student added', status: 'applied', plan: { before, after: changed, input: { secret: 'x' } },
    applied_at: '2030-01-02T00:00:00Z', applied_by: ACTORS.admin.id, undone_at: null, undone_by: null, ...more });
  weekChangesDeps.read = async () => {
    read++;
    return { names: new Map([[ACTORS.admin.id, 'zz Admin']]), rows: [set({}),
      set({ status: 'undone', undone_at: '2030-01-03T00:00:00Z', undone_by: ACTORS.owner.id, plan: { before: [cls(TUE, 1, ALPHA, ANNA)], after: [cls(TUE, 1, NO_KEY, ANNA)] } }), set({ title: null, applied_by: null, plan: null })] };
  };
  for (const [who, status] of [['coach', 403], [`fa_${'A'.repeat(43)}`, 401], ['', 401]] as const) assert.equal((await list(who)).status, status);
  assert.equal(read, 0, 'nothing is read for somebody who is refused');
  const r = await list('admin');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.changes, [
    { id: SET, title: 'a student added', status: 'applied', at: '2030-01-02T00:00:00Z', by: 'zz Admin', undone_at: null, undone_by: null, student_ids: [BEN] },
    { id: SET, title: 'a student added', status: 'undone', at: '2030-01-02T00:00:00Z', by: 'zz Admin', undone_at: '2030-01-03T00:00:00Z', undone_by: null, student_ids: [ANNA] },
    { id: SET, title: '', status: 'applied', at: '2030-01-02T00:00:00Z', by: null, undone_at: null, undone_by: null, student_ids: [] },
  ], 'another coach is another time for everybody in the class; a name nobody knows any more is left out');
});

test('Undo of a change of the week asks the database alone: no engine, no month is published again', async () => {
  const asked: string[] = [];
  const set: any = { id: SET, kind: 'weekly_plan', status: 'applied', months: ['2027-01'], exception_ids: [] };
  Object.assign(changeSetDeps, {
    admin: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: set, error: null }) }) }) }) }),
    rpc: async (fn: string, a: any) => { asked.push(`${fn} ${JSON.stringify(a)}`); return { ok: true, saved: true, id: SET, first_day: '2027-01-01', before: changed, after: before, problems: [] }; },
    schedulerFetch: async () => { throw new Error('the engine was asked'); },
  });
  const r = await undoChangeSet(ACTORS.admin, SET, 'zz_test_', async () => { throw new Error('a month was published'); });
  assert.deepEqual(r, { first_day: '2027-01-01', before: changed, after: before, months: [] });
  assert.deepEqual(asked, [`weekly_plan_undo ${JSON.stringify({ p_actor: ACTORS.admin.id, p_id: SET, p_reason: 'zz_test_' })}`]);
  set.status = 'undone';
  await assert.rejects(undoChangeSet(ACTORS.admin, SET, '', async () => undefined), (e: any) => e.status === 409);
  assert.equal(moduleOfPath('/api/weekly-plan/apply'), 'schedule', 'a refused change stands under Schedule in the audit');
});

// ── In words ─────────────────────────────────────────────────────────────────

test('every rule has its own sentence, with names and no code', () => {
  const engine = (file: string) => readFileSync(new URL(`../../../scheduler/app/engine_v2/${file}`, import.meta.url), 'utf8');
  const leftOut = new Set([.../LEFT_OUT = \{([^}]*)\}/.exec(engine('weekly_fit.py'))![1].matchAll(/"([A-Z_]+)"/g)].map((m) => m[1]));
  const asked = [...engine('rules/families.py').matchAll(/Rule\("([A-Z_]+)"/g)].map((m) => m[1]).filter((r) => !leftOut.has(r));
  const database = ['CLASS_SIZE', 'STUDENT_TWO_AT_ONCE', 'STUDENT_ONE_A_DAY', 'STUDENT_MONTHLY_COUNT', 'COACH_NO_OVERLAP', 'COACH_ACTIVE', 'STUDENT_ON_BREAK', 'STUDENT_ACTIVE_DATES'];
  assert.ok(asked.length >= 15, 'the rules were found in the file');
  const words = {
    config, student: (id: string) => (id === BEN ? { name: 'Pupil Ben', batch_type: 'S' } : undefined), coach: (id: string) => (id === ALPHA ? 'Coach Alpha' : undefined),
    cls: (id: string) => (id === TUE ? { ...changed[0], batch_type: 'G' } : undefined),
  };
  for (const rule of [...asked, ...database]) {
    const text = problemText(problem(rule, { student_id: BEN, coach_id: ALPHA, value: '1 17:00', amount: 5, facts: { most: 4, weekday: 1, levels: [5, 6] } }), words);
    assert.ok(text.endsWith('.') && !text.includes('speaks against it') && !/undefined|NaN|[A-Z]{2,}_|null/.test(text), `${rule}: ${text}`);
  }
  const says = (rule: string, more: Partial<ChangeProblem>) => problemText(problem(rule, more), words);
  assert.equal(says('CLASS_SIZE', { amount: 5, facts: { most: 4 } }), 'The class would have 5 students at the same time; the most allowed is 4.');
  assert.equal(says('STUDENT_WINDOW', { student_id: BEN, value: '1 17:00' }), 'Pupil Ben is not free on Tuesday at 5:00 PM.');
  assert.equal(says('BATCH_TYPE_MATCH', { student_id: BEN }), 'Pupil Ben is Squad; the class is Group.');
  assert.equal(says('LEVEL_MIX', { value: '4,5,6', facts: { levels: [4, 5, 6] } }), 'The class would have Level 4, Level 5 and Level 6. The settings do not allow these levels together.');
  assert.equal(says('COACH_QUALIFIED', { coach_id: ALPHA, value: '6' }), 'Coach Alpha is not listed for Level 6.');
  assert.equal(says('COACH_DAILY_CAP', { coach_id: ALPHA, value: '3', amount: 5, facts: { most: 4 } }), 'Coach Alpha would have 5 classes on Thursday; the most allowed is 4.');
  for (const why of ['overlap', 'alone', 'level'] as const) assert.match(says('COACH_NO_OVERLAP', { coach_id: ALPHA, value: '1', facts: { weekday: 1, why } }), /^Coach Alpha .* Tuesday/);
  assert.equal(says('COACH_NO_OVERLAP', { coach_id: ALPHA, value: '1 16:30', amount: 3, facts: { weekday: 1, why: 'classes', most: 2 } }), 'Coach Alpha would have 3 classes at once on Tuesday at 4:30 PM; the most allowed is 2.');
  assert.equal(says('COACH_NO_OVERLAP', { coach_id: ALPHA, value: '1 16:30', amount: 9, facts: { weekday: 1, why: 'students', most: 8 } }), 'Coach Alpha would have 9 students at once on Tuesday at 4:30 PM; the most allowed is 8.');
  assert.deepEqual([[2], [2, 7]].map((levels) => says('TOURNAMENT_LEVELS', { facts: { levels } })), ['No tournament is planned for Level 2.', 'Level 2 and Level 7 do not play the same tournament.']);
  assert.match(says('SOMETHING_NEW', {}), /speaks against it \(something new\)/, 'a rule that comes later still says something');
});
