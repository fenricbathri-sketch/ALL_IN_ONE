/**
 * Absolute Weekly Schedule: the server's side of a search (docs/features/17_absolute_weekly_schedule.md, section 10).
 *   weekStudents   the students a fixed week is for
 *   planFrom       the engine's answer (student codes, coach keys, its own type codes) → the app's ids. All of it or an error
 *   startSearch    one search at a time: the row first, then the engine's task
 *   settleSearch   looks a running search up and saves its answer
 * and of a trial run, the newest proposal as one month (section 16, "Decided for L3d"):
 *   planTo         the way back: the app's ids → the engine's codes. All of it or an error
 *   startTrial     starts the engine's task; trialResult asks for its answer. Nothing is saved
 * The engine saves nothing, and a proposal changes no class. Only Admins and Super Admins get here (routes/weeklyPlan.ts).
 */
import { HttpError } from './http';
import type { Actor } from './actor';
import { academyToday } from './dates';
import { getAcademyConfig } from './config';
import { schedulerFetch } from './scheduler';
import { rpc } from './supabase';
import { enginePost, identity } from './changeSets';
import { allBatchTypes, usableBatchTypes, type AcademyConfig } from '../../shared/academyConfig';
import { addMonths } from '../../shared/coachAttendance';
import type { SavedClass } from '../../shared/weeklyChange';
import {
  PAIR_KINDS, summaryOf, type Comparison, type MonthSide, type PlanSummary, type RuleLine, type SecondCoachPlace, type ShortReason, type StudentCompared, type TrialResult,
  type UsualTime, type WeeklyClass, type WeeklyPlan, type WeeklyStudent,
} from '../../shared/weeklyPlan';

/** PROGRAM in scheduler/app/engine_v2/weekly_search.py; a unit test compares the two. */
export const SEARCH_PROGRAM = 1;
export const TOO_LONG_MS = 10 * 60_000;                    // as in weekly_plan_search_start
const TASK = /^TASK_[0-9A-F]{8}$/;

const TEXT = {
  slow: 'The search took too long. Search again.',
  restarted: 'The engine was restarted during the search. Search again.',
  failed: 'The engine could not finish the search. Search again.',
  answer: 'The answer of the engine did not fit the data of the app. Search again.',
  refused: 'The engine did not take the search. Search again in a minute.',
};
/** Fixed texts: the engine's own can name a student. */
const TRIAL = {
  month: 'Only this month and the next one can be tried.',
  none: 'There is no proposal for the fixed week yet. Search first.',
  old: 'The proposal no longer fits the data of the app. Search again.',
  refused: 'The engine did not take the trial run. Try again in a minute.',
  gone: 'That trial run is no longer known to the engine (it restarted). Start it again.',
  failed: 'The engine could not finish the trial run. Start it again.',
  noAnswer: 'The engine gave no answer. Try again in a minute.',
  answer: 'The answer of the engine did not fit the data of the app. Start the trial run again.',
};

export interface PlanStudent extends WeeklyStudent { code: string | null; name: string; level: number | null; start_date: string | null }
export interface LastSearch {
  id: string; state: 'running' | 'ok' | 'failed'; message: string | null; started_at: string; finished_at: string | null; input_hash: string; task_id: string | null;
}
export interface PlanRead {
  mode: string; on_from: string | null; revision: number;
  /** The saved week of today, and the revision of every class that runs or is planned (step L4a). */
  week: SavedClass[]; revisions: Record<string, number>;
  proposal: { id: string; made_at: string; input_hash: string; plan: WeeklyPlan; summary: SavedSummary; accepted_at: string | null } | null;
  last_search: LastSearch | null;
  students: PlanStudent[];
}
export type SavedSummary = PlanSummary & { solver_status: string; seconds: number | null };
export type Identity = Pick<Awaited<ReturnType<typeof identity>>, 'idByCode' | 'coachId' | 'code' | 'coachKey'>;

/** Everything reached outside this file, replaceable in tests (server/lib/weeklyPlanRoutes.test.ts). */
export const weeklyPlanDeps = {
  rpc: rpc as typeof rpc,
  enginePost: enginePost as typeof enginePost,
  schedulerFetch: schedulerFetch as typeof schedulerFetch,
  identity: identity as () => Promise<Identity>,
  config: getAcademyConfig,
  today: academyToday,
  now: () => Date.now(),
};
const deps = weeklyPlanDeps;

export const readPlan = (actor: Actor) => deps.rpc<PlanRead>('weekly_plan_read', { p_actor: actor.id });
export const inputHash = () => deps.rpc<string>('weekly_plan_input_hash', { p_program: SEARCH_PROGRAM });

/** Without those who start after the end of the next month: the search leaves them out too (weekly_students in weekly_search.py). */
export function weekStudents(students: PlanStudent[], today: string): PlanStudent[] {
  const [y, m] = today.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10);
  return students.filter((s) => !s.start_date || s.start_date <= lastDay);
}

// ── The engine's answer → the app's ids ──────────────────────────────────────

const REASONS: ShortReason[] = ['no_time', 'no_coach', 'no_seat', 'no_data'];
const list = (v: unknown, what: string): any[] => {
  if (!Array.isArray(v)) throw new Error(`${what} is no list`);
  return v;
};
const whole = (v: unknown, from: number, to: number, what: string): number => {
  if (!Number.isInteger(v) || (v as number) < from || (v as number) > to) throw new Error(`${what} is ${JSON.stringify(v)}`);
  return v as number;
};

/** Throws on anything the app does not know: a proposal is saved completely or not at all. Its messages name codes, never a name. */
export function planFrom(answer: any, ids: Identity, config: AcademyConfig, students: PlanStudent[]): { plan: WeeklyPlan; summary: SavedSummary } {
  const raw = answer?.plan;
  if (raw?.version !== 1) throw new Error(`version ${JSON.stringify(raw?.version)}`);
  const types = new Map(allBatchTypes(config).map((b) => [b.engine_code.toUpperCase(), b.code]));   // by the engine's code alone: "L" may be another type's code here
  const student = (code: unknown): string => {
    const id = ids.idByCode(String(code ?? ''));
    if (!id) throw new Error(`unknown student ${JSON.stringify(code)}`);
    return id;
  };
  const coach = (key: unknown): string => {
    const id = ids.coachId(String(key ?? ''));
    if (!id) throw new Error(`unknown coach ${JSON.stringify(key)}`);
    return id;
  };
  const time = (r: any) => {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(r?.start))) throw new Error(`start ${JSON.stringify(r?.start)}`);
    return { weekday: whole(r.weekday, 0, 6, 'weekday'), start: String(r.start), minutes: whole(r.minutes, 1, 24 * 60, 'minutes') };
  };

  const classes = list(raw.classes, 'classes').map((c): WeeklyClass => {
    if (c?.kind !== 'regular' && c?.kind !== 'tournament') throw new Error(`kind ${JSON.stringify(c?.kind)}`);
    const regular = c.kind === 'regular';
    const type = regular ? types.get(String(c.batch_type ?? '').toUpperCase()) : null;
    if (type === undefined) throw new Error(`unknown batch type ${JSON.stringify(c.batch_type)}`);
    return {
      key: String(c.key), kind: c.kind, batch_type: type, ...time(c),
      // A tournament's coach is chosen for each Sunday; the one written in the academy's Excel may be gone
      coach_id: regular ? coach(c.coach) : c.coach ? ids.coachId(String(c.coach)) : null,
      level_from: c.level_from ?? null, level_to: c.level_to ?? null, batch_id: c.batch_id ?? null,
      students: list(c.students, 'students').map((s) => ({ student_id: student(s.student), weeks: whole(s.weeks, 1, 15, 'weeks') })),
    };
  });
  const keys = new Set(classes.map((c) => c.key));
  const short: WeeklyPlan['short'] = list(raw.short, 'short').map((s) => {
    if (!REASONS.includes(s?.reason)) throw new Error(`reason ${JSON.stringify(s?.reason)}`);
    return {
      student_id: student(s.student), reason: s.reason as ShortReason,
      second_coach: list(s.second_coach, 'second_coach').map((p): SecondCoachPlace => {
        if (p.class_key != null && !keys.has(p.class_key)) throw new Error(`unknown class ${JSON.stringify(p.class_key)}`);
        return { class_key: p.class_key ?? null, ...time(p), coach_id: coach(p.coach), weeks: whole(p.weeks, 1, 15, 'weeks') };
      }),
    };
  });
  // The engine knows nobody without a student code
  for (const s of students) if (!s.code && !s.on_break) short.push({ student_id: s.id, reason: 'no_data', second_coach: [] });

  const plan: WeeklyPlan = { version: 1, classes, short };
  const seconds = Number(answer.info?.seconds);
  return { plan, summary: { ...summaryOf(plan, students), solver_status: String(answer.info?.solver_status ?? ''), seconds: Number.isFinite(seconds) ? seconds : null } };
}

// ── A saved proposal → the engine's codes ───────────────────────────────────

/** The classes of a proposal as the engine gave them. Throws when a student, a coach or a batch type has no code any more, or when the type
 *  was hidden since (the engine plans only the types in use): a trial run without them would be another month. An empty proposal is none.
 *  Its messages name ids, never a name. */
export function planTo(plan: WeeklyPlan, ids: Identity, config: AcademyConfig) {
  if (plan?.version !== 1) throw new Error(`version ${JSON.stringify(plan?.version)}`);
  if (!plan.classes?.length) throw new Error('no classes');
  const types = new Map(usableBatchTypes(config).map((b) => [b.code, b.engine_code]));
  const classes = plan.classes.map((c) => {
    const type = c.kind === 'regular' ? types.get(c.batch_type ?? '') : null;
    if (type === undefined) throw new Error(`unknown batch type ${JSON.stringify(c.batch_type)}`);
    const coach = ids.coachKey(c.coach_id);
    if (c.kind === 'regular' && !coach) throw new Error(`no key for the coach ${c.coach_id}`);       // a Sunday gets its coach for each date
    return {
      key: c.key, kind: c.kind, batch_type: type, weekday: c.weekday, start: c.start, minutes: c.minutes, coach,
      students: c.students.map((s) => {
        const student = ids.code(s.student_id);
        if (!student) throw new Error(`no code for the student ${s.student_id}`);
        return { student, weeks: s.weeks };
      }),
    };
  });
  return { version: 1 as const, classes };
}

// ── The two months side by side → the app's ids ─────────────────────────────

const MONTH_LONG = 1_000_000;                              // more than any count of one month: a number above it is no count
const count = (v: unknown, what: string): number => whole(v, 0, MONTH_LONG, what);

/** `side_by_side` of the engine's answer (weekly_compare.py). Takes only what it knows, and throws on anything that does not fit; its messages
 *  name no person. A student without an id (deleted a moment ago) is counted, a coach without one is "gone". */
export function comparisonFrom(raw: any, ids: Identity): TrialResult['side_by_side'] {
  if (raw == null) return null;
  if (raw.saved === null) return { saved: null };
  if (typeof raw.saved?.published !== 'boolean') throw new Error('saved month');
  const time = (t: any): UsualTime => {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(t?.start)) || typeof t.sunday !== 'boolean') throw new Error(`start ${JSON.stringify(t?.start)}`);
    const coach = t.coach == null ? null : ids.coachId(String(t.coach));
    return { weekday: whole(t.weekday, 0, 6, 'weekday'), start: t.start, coach_id: coach, ...(t.coach != null && !coach ? { coach_gone: true } : {}), sunday: t.sunday, dates: count(t.dates, 'dates') };
  };
  // Missing is not "none": without this an answer without its differences would read "no difference"
  const some = (v: any, what: string): Record<string, unknown> => { if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error(what); return v; };
  const pairs = (v: any) => { const p = some(v, 'pairs'); return Object.fromEntries(PAIR_KINDS.filter((k) => p[k] !== undefined).map((k) => [k, count(p[k], k)])); };
  const side = (v: any): MonthSide => ({ classes: count(v?.classes, 'classes'), seats: count(v?.seats, 'seats'), complete: count(v?.complete, 'complete'), short: count(v?.short, 'short') });
  const both = (v: any) => ({ old: count(v?.old, 'old'), new: count(v?.new, 'new') });
  const students: StudentCompared[] = [];
  let no_id = 0;
  for (const s of list(raw.students, 'students')) {
    const id = ids.idByCode(String(s?.student ?? ''));
    if (!id) { no_id += 1; continue; }
    if (typeof s.in_week !== 'boolean') throw new Error('in_week');
    students.push({
      student_id: id, number: count(s.number, 'number'), old: count(s.old, 'old'), new: count(s.new, 'new'), loses: count(s.loses, 'loses'), in_week: s.in_week,
      why: Object.fromEntries(Object.entries(some(s.why, 'why')).map(([k, n]) => [k, count(n, 'why')])), pairs: pairs(s.pairs),
      times: { old: list(s.times?.old, 'times').map(time), new: list(s.times?.new, 'times').map(time) },
    });
  }
  const not = raw.not_compared;
  return {
    saved: { built_at: typeof raw.saved.built_at === 'string' ? raw.saved.built_at : null, published: raw.saved.published },
    students, no_id, pairs: { ...Object.fromEntries(PAIR_KINDS.map((k) => [k, 0])), ...pairs(raw.pairs) } as Comparison['pairs'],
    totals: { number: count(raw.totals?.number, 'number'), old: side(raw.totals?.old), new: side(raw.totals?.new) },
    not_compared: {
      compensation: both(not?.compensation), extra: both(not?.extra), left: both(not?.left),
      left_students: count(not?.left_students, 'left_students'), holiday: count(not?.holiday, 'holiday'),
    },
    old_rules: list(raw.old_rules, 'old_rules').map((r): RuleLine => ({
      rule: String(r.rule), name: String(r.name), kind: r.kind, classes: count(r.classes, 'classes'),
      ...(r.times === undefined ? {} : { times: count(r.times, 'times') }), ...(r.coaches === undefined ? {} : { coaches: count(r.coaches, 'coaches') }),
    })),
  };
}

// ── The life of a search ─────────────────────────────────────────────────────

/** Saves the end of a search once. When another window was quicker, its answer stays. */
async function finish(id: string, state: 'ok' | 'failed', message: string | null, done?: { plan: WeeklyPlan; summary: SavedSummary }): Promise<void> {
  try {
    await deps.rpc('weekly_plan_search_finish', { p_id: id, p_state: state, p_plan: done?.plan ?? null, p_summary: done?.summary ?? null, p_message: message });
  } catch (err) {
    if (!(err instanceof HttpError && err.code === 'not_running')) throw err;
  }
}

/** Looks a running search up. True: it has ended (now, or by another window), so read again. */
export async function settleSearch(read: PlanRead): Promise<boolean> {
  const s = read.last_search;
  if (s?.state !== 'running') return false;
  const old = deps.now() - Date.parse(s.started_at) > TOO_LONG_MS;
  const giveUp = async (message: string) => {
    await finish(s.id, 'failed', message);
    return true;
  };
  if (!s.task_id) return old ? giveUp(TEXT.slow) : false;                                      // being handed to the engine right now

  let r;
  try {
    r = await deps.schedulerFetch(`/api/engine/tasks/${s.task_id}`, { timeoutMs: 8_000 });
  } catch (err) {
    if (!(err instanceof HttpError)) throw err;
    return old ? giveUp(TEXT.slow) : false;                                                    // no answer now is no failure: the next look asks again
  }
  if (r.status === 404) return giveUp(TEXT.restarted);
  const task = r.json?.task;
  if (r.status >= 400 || !task) return old ? giveUp(TEXT.slow) : false;
  if (task.task_type !== 'weekly_plan_search') return giveUp(TEXT.restarted);
  if (task.status === 'failed') {
    console.error(`[weekly-plan] the search ${s.task_id} failed in the engine; its own log says why`);   // the error itself can name a student
    return giveUp(TEXT.failed);
  }
  if (task.status !== 'completed') return old ? giveUp(TEXT.slow) : false;                     // a finished answer counts however late it is fetched

  const [ids, config] = await Promise.all([deps.identity(), deps.config()]);
  let done;
  try {
    done = planFrom(task.result, ids, config, weekStudents(read.students, deps.today()));
  } catch (err: any) {
    console.error('[weekly-plan] the answer does not fit:', err?.message);
    return giveUp(TEXT.answer);
  }
  await finish(s.id, 'ok', null, done);
  return true;
}

export type StartResult = { started: true; id: string } | { started: false; reason: 'already_searched' | 'search_running' };

/**
 * auto: the page asks by itself. It never runs twice for the same input, and a search that is already running is no error for it.
 * The engine is woken before the row is written: a sleeping engine must not cost the one automatic search of this input.
 */
export async function startSearch(actor: Actor, auto: boolean): Promise<StartResult> {
  let read = await readPlan(actor);
  if (await settleSearch(read)) read = await readPlan(actor);
  const hash = await inputHash();
  if (auto && read.last_search?.state === 'running') return { started: false, reason: 'search_running' };
  if (auto && [read.last_search?.input_hash, read.proposal?.input_hash].includes(hash)) return { started: false, reason: 'already_searched' };
  await deps.schedulerFetch('/api/health', { timeoutMs: 20_000 });

  let id: string;
  try {
    id = (await deps.rpc<{ id: string }>('weekly_plan_search_start', { p_actor: actor.id, p_auto: auto, p_hash: hash })).id;
  } catch (err) {
    if (!(err instanceof HttpError) || (err.code !== 'search_running' && err.code !== 'already_searched')) throw err;
    if (auto) return { started: false, reason: err.code };
    throw new HttpError(409, err.message, err.code);
  }
  try {
    const task = String((await deps.enginePost<any>('/api/v2/weekly-plan/search', {}, actor, 'start the search', 20_000)).task?.task_id ?? '');
    if (!TASK.test(task)) throw new Error(`no task number: ${task.slice(0, 40)}`);
    await deps.rpc('weekly_plan_search_task', { p_id: id, p_task: task });
  } catch (err: any) {
    console.error('[weekly-plan] the search was not started:', err?.message);
    await finish(id, 'failed', TEXT.refused);
    throw new HttpError(502, TEXT.refused, 'engine_refused');
  }
  return { started: true, id };
}

// ── A trial run: the newest proposal as one month ────────────────────────────

/** month: this one or the next. Nothing is saved, no class changes; the answer is asked for with trialResult. */
export async function startTrial(actor: Actor, month: unknown): Promise<{ task_id: string }> {
  const now = deps.today().slice(0, 7);
  if (month !== now && month !== addMonths(now, 1)) throw new HttpError(400, TRIAL.month);
  let read = await readPlan(actor);
  if (await settleSearch(read)) read = await readPlan(actor);                                  // a search that has just ended is the newest one
  const proposal = read.proposal;
  if (!proposal) throw new HttpError(409, TRIAL.none, 'no_proposal');
  const [ids, config] = await Promise.all([deps.identity(), deps.config()]);
  let plan;
  try {
    plan = planTo(proposal.plan, ids, config);
  } catch (err: any) {
    console.error('[weekly-plan] the proposal has no way back:', err?.message);
    throw new HttpError(409, TRIAL.old, 'proposal_old');
  }
  await deps.schedulerFetch('/api/health', { timeoutMs: 20_000 });                             // asleep: "waking up", as for a search
  let task = '';
  try {
    const body = { month, plan, plan_id: proposal.id };
    task = String((await deps.enginePost<any>('/api/v2/weekly-plan/trial', body, actor, 'start the trial run', 20_000)).task?.task_id ?? '');
  } catch (err: any) {
    console.error('[weekly-plan] the trial run was not started:', err?.code ?? err?.name);
  }
  if (!TASK.test(task)) throw new HttpError(502, TRIAL.refused, 'engine_refused');
  return { task_id: task };
}

export type TrialAnswer = { status: 'queued' | 'running' | 'completed' | 'failed'; result: TrialResult | null; error: string | null };

export async function trialResult(actor: Actor, id: string): Promise<TrialAnswer> {
  if (!TASK.test(id)) throw new HttpError(400, 'Not a valid task.');
  const r = await deps.schedulerFetch(`/api/engine/tasks/${id}`, { actor, timeoutMs: 8_000 });
  const task = r.json?.task;
  if (r.status === 404 || (task && task.task_type !== 'weekly_plan_trial')) throw new HttpError(404, TRIAL.gone, 'not_found');
  if (r.status >= 400 || !task) throw new HttpError(502, TRIAL.noAnswer, 'engine_refused');
  if (task.status === 'failed') console.error(`[weekly-plan] the trial run ${id} failed in the engine; its own log says why`);
  if (task.status !== 'completed') return { status: task.status, result: null, error: task.status === 'failed' ? TRIAL.failed : null };
  const { side_by_side, ...report } = task.result ?? {};
  const ids = await deps.identity();
  try {
    return { status: 'completed', result: { ...report, side_by_side: comparisonFrom(side_by_side, ids) }, error: null };
  } catch (err: any) {
    console.error('[weekly-plan] the comparison does not fit:', err?.message);
    throw new HttpError(502, TRIAL.answer, 'engine_refused');
  }
}
