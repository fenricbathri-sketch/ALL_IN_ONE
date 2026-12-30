/**
 * Absolute Weekly Schedule: the server's side of a search (docs/features/17_absolute_weekly_schedule.md, section 10).
 *   weekStudents   the students a fixed week is for
 *   planFrom       the engine's answer (student codes, coach keys, its own type codes) → the app's ids. All of it or an error
 *   startSearch    one search at a time: the row first, then the engine's task
 *   settleSearch   looks a running search up and saves its answer
 * The engine saves nothing, and a proposal changes no class. Only Admins and Super Admins get here (routes/weeklyPlan.ts).
 */
import { HttpError } from './http';
import type { Actor } from './actor';
import { academyToday } from './dates';
import { getAcademyConfig } from './config';
import { schedulerFetch } from './scheduler';
import { rpc } from './supabase';
import { enginePost, identity } from './changeSets';
import { allBatchTypes, type AcademyConfig } from '../../shared/academyConfig';
import { summaryOf, type PlanSummary, type SecondCoachPlace, type ShortReason, type WeeklyClass, type WeeklyPlan, type WeeklyStudent } from '../../shared/weeklyPlan';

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

export interface PlanStudent extends WeeklyStudent { code: string | null; name: string; level: number | null; start_date: string | null }
export interface LastSearch {
  id: string; state: 'running' | 'ok' | 'failed'; message: string | null; started_at: string; finished_at: string | null; input_hash: string; task_id: string | null;
}
export interface PlanRead {
  mode: string; on_from: string | null; revision: number;
  proposal: { id: string; made_at: string; input_hash: string; plan: WeeklyPlan; summary: SavedSummary } | null;
  last_search: LastSearch | null;
  students: PlanStudent[];
}
export type SavedSummary = PlanSummary & { solver_status: string; seconds: number | null };
export type Identity = Pick<Awaited<ReturnType<typeof identity>>, 'idByCode' | 'coachId'>;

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
