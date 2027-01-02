/**
 * Absolute Weekly Schedule, step L4a: one change of the saved week (docs/features/17_absolute_weekly_schedule.md, section 17).
 *   readChange     a request → a change; refuses everything that cannot be one
 *   previewChange  what it would do and what speaks against it. Saves nothing
 *   saveChange     the same again, then saved. What the page saw in its preview is never trusted
 *   takeOver       the newest proposal becomes the week
 * Two places know the rules: the database what it keeps itself (weekly_plan_change, migration 20261231263000), the engine's rule book the
 * rest (POST /api/v2/weekly-plan/check, weekly_fit.py). Their answers become one list of problems, in codes and ids.
 * OFF, Delete and Undo add no problem, so they work while the engine sleeps. Undo: undoChangeSet in changeSets.ts.
 */
import { isRealDate } from './dates';
import { HttpError } from './http';
import type { Actor } from './actor';
import { getAdmin } from './supabase';
import { SEARCH_PROGRAM, weeklyPlanDeps as deps, type Identity } from './weeklyPlan';
import { allBatchTypes, toMinutes, type AcademyConfig } from '../../shared/academyConfig';
import { allows, type Allowed, type ChangeProblem, type ChangeResult, type PlaceWanted, type SavedClass, type WeeklyChange } from '../../shared/weeklyChange';

/** What weekly_plan_change answers without saving. Beside the page's part: `weeks`, for every day on which the week is another one the whole week after
 *  the change and the changed classes before it; the ids of the changed classes; the revision of the week it was worked out on. */
interface Looked extends ChangeResult { weeks: { day: string; week: SavedClass[]; before: SavedClass[] }[]; touched: string[]; revision: number }
/** Without problems: what was left is a note or has its reason, and the person saw it before. */
export type Saved = Omit<ChangeResult, 'problems'> & { id: string };

const TEXT = {
  stale: 'The week has changed. Look again.',
  doesNotFit: 'This does not fit. Nothing was saved.',
  noCode: 'One of these students has no Student ID yet. Give them one first.',
  noKey: 'This coach is not set up for the schedule yet (People → Coaches).',
  unknown: 'The engine does not know one of these students yet. Try again in a minute.',
  answer: 'The engine could not check this change. Nothing was saved. Try again in a minute.',
};
const TRIES = 4;                                           // somebody else saved between the look and the save: look again, this many times
const ASKS_THE_ENGINE = new Set<WeeklyChange['op']>(['add', 'weeks', 'on', 'class']);

// ── A request → a change ─────────────────────────────────────────────────────

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MANY = 100;                                          // more students, times or reasons than any one change has
const bad = (message: string): never => { throw new HttpError(400, message, 'invalid'); };
const given = (v: unknown): boolean => v !== undefined && v !== null;
const id = (v: unknown, message: string): string => (typeof v === 'string' && UUID.test(v) ? v.toLowerCase() : bad(message));
const int = (v: unknown, from: number, to: number, message: string): number => (Number.isInteger(v) && (v as number) >= from && (v as number) <= to ? v as number : bad(message));
const list = (v: unknown, message: string): any[] => (Array.isArray(v) && v.length > 0 ? (v.length > MANY ? bad('That is too many at once.') : v) : bad(message));
const weekday = (v: unknown) => int(v, 0, 6, 'Choose a weekday.');
const weeks = (v: unknown) => int(v, 1, 15, 'Choose at least one week of the month.');
const start = (v: unknown): string => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : bad('Choose a start time.'));
const minutes = (v: unknown, from: string | undefined): number => {
  const n = int(v, 30, 180, 'A class takes 30 to 180 minutes.');
  return from && toMinutes(from) + n > 24 * 60 ? bad('A class ends on the day it starts.') : n;
};
const coach = (v: unknown) => id(v, 'Choose a coach.');
const student = (v: unknown) => id(v, 'Choose a student.');
const time = (v: unknown) => id(v, 'Choose a time of a student.');

function readPlaces(v: unknown): PlaceWanted[] {
  const places = list(v, 'Choose at least one student.').map((s): PlaceWanted => ({
    student_id: student(s?.student_id), weeks: given(s?.weeks) ? weeks(s.weeks) : 15, ...(given(s?.replaces) ? { replaces: time(s.replaces) } : {}),
  }));
  return new Set(places.map((p) => p.student_id)).size < places.length ? bad('A student is twice in the list.') : places;
}

const readAllowed = (v: unknown): Allowed[] => (given(v) && (v as unknown[]).length !== 0 ? list(v, 'The reasons cannot be read.') : []).map((a) => ({
  rule: /^[A-Z_]{3,40}$/.test(String(a?.rule)) ? String(a.rule) : bad('The reasons cannot be read.'),
  student_id: given(a.student_id) ? student(a.student_id) : null, coach_id: given(a.coach_id) ? coach(a.coach_id) : null,
  value: String(a.value ?? '').slice(0, 60), amount: int(a.amount, 0, 10_000, 'The reasons cannot be read.'),
  reason: String(a.reason ?? '').trim().slice(0, 500) || bad('Write a reason.'),
}));

/** Takes only what it knows. In particular never `checked`: that one is the server's own (saveChange). */
export function readChange(body: any): WeeklyChange {
  const from: string | undefined = !given(body?.from) ? undefined : isRealDate(body.from) ? body.from : bad('Choose a day.');
  const seen = Object.fromEntries(Object.entries(given(body?.seen) && typeof body.seen === 'object' ? body.seen : {})
    .filter(([k, n]) => UUID.test(k) && Number.isInteger(n)).map(([k, n]) => [k.toLowerCase(), n as number]));
  const all = { seen, ...(from ? { from } : {}), allow: readAllowed(body?.allow) };
  switch (body?.op) {
    case 'add': {
      const c = body.class ?? {};
      if (given(c.class_id)) return { ...all, op: 'add', class: { class_id: id(c.class_id, 'Choose a class.') }, students: readPlaces(body.students) };
      const kind = c.kind === 'tournament' ? 'tournament' : 'regular', begins = start(c.start);
      if (kind === 'tournament' && given(c.coach_id)) bad('The coach of a tournament is chosen for each Sunday.');
      return {
        ...all, op: 'add', students: readPlaces(body.students),
        class: {
          kind, weekday: weekday(c.weekday), start: begins, ...(given(c.minutes) ? { minutes: minutes(c.minutes, begins) } : {}),
          batch_type: kind === 'tournament' ? null : String(c.batch_type ?? '').slice(0, 10) || bad('Choose a batch type.'),
          coach_id: kind === 'tournament' ? null : coach(c.coach_id), batch_id: given(c.batch_id) ? String(c.batch_id).slice(0, 80) : null,
        },
      };
    }
    case 'weeks': return { ...all, op: 'weeks', time_id: time(body.time_id), weeks: weeks(body.weeks) };
    case 'on': return { ...all, op: 'on', time_id: time(body.time_id) };
    case 'off':
    case 'delete': return { ...all, op: body.op, time_ids: [...new Set(list(body.time_ids, 'Choose at least one time.').map(time))] };
    case 'class': {
      const begins = given(body.start) ? start(body.start) : undefined;
      return {
        ...all, op: 'class', class_id: id(body.class_id, 'Choose a class.'), ...(given(body.weekday) ? { weekday: weekday(body.weekday) } : {}),
        ...(begins ? { start: begins } : {}), ...(given(body.minutes) ? { minutes: minutes(body.minutes, begins) } : {}), ...(given(body.coach_id) ? { coach_id: coach(body.coach_id) } : {}),
      };
    }
    case 'delete_class': return { ...all, op: 'delete_class', class_id: id(body.class_id, 'Choose a class.') };
    default: return bad('Unknown change.');
  }
}

// ── What speaks against it ───────────────────────────────────────────────────

/** The week in the engine's codes. Only what the change itself names has to have one: a student without a Student ID or a coach who is not set
 *  up, somewhere else in the week, is no reason to refuse this change. A tournament goes without its coach: they are chosen for each Sunday. */
function forEngine(classes: SavedClass[], ids: Identity, config: AcademyConfig) {
  const types = new Map(allBatchTypes(config).map((b) => [b.code, b.engine_code]));
  return classes.map((c) => ({
    key: c.key, kind: c.kind, batch_type: c.kind === 'regular' ? types.get(c.batch_type ?? '') ?? null : null, weekday: c.weekday, start: c.start, minutes: c.minutes,
    coach: c.kind === 'regular' ? ids.coachKey(c.coach_id) : null, students: c.students.map((s) => ({ student: ids.code(s.student_id), weeks: s.weeks })).filter((s) => s.student),
  }));
}

/** The rules the engine's rule book has for the changed classes. */
async function askEngine(actor: Actor, change: WeeklyChange, found: Looked): Promise<ChangeProblem[]> {
  const [ids, config] = await Promise.all([deps.identity(), deps.config()]);
  if (change.op === 'add' && change.students.some((s) => !ids.code(s.student_id))) throw new HttpError(409, TEXT.noCode, 'no_student_code');
  const named = change.op === 'class' ? change.coach_id : change.op === 'add' && !('class_id' in change.class) ? change.class.coach_id : null;
  if (named && !ids.coachKey(named)) throw new HttpError(409, TEXT.noKey, 'no_coach_key');
  let answer: any;
  try {
    answer = await deps.enginePost('/api/v2/weekly-plan/check', {
      days: found.weeks.map((w) => ({ day: w.day, week: forEngine(w.week, ids, config), before: forEngine(w.before, ids, config) })), touched: found.touched,
    }, actor, 'check this change', 20_000);
  } catch (err) {
    if (!(err instanceof HttpError) || err.code === 'scheduler_waking' || err.code === 'scheduler_slow' || err.code === 'scheduler_not_configured') throw err;
    throw new HttpError(err.status === 409 ? 409 : 502, err.status === 409 ? TEXT.unknown : TEXT.answer, 'engine_refused');        // its own text can hold a code
  }
  try {
    if (!Array.isArray(answer?.problems)) throw new Error('no list');
    return answer.problems.map((p: any): ChangeProblem => {
      const who = p.student == null ? null : ids.idByCode(p.student), whose = ids.coachId(p.coach);
      if (!found.touched.includes(p.class) || (p.student != null && !who) || (p.coach != null && !whose) || !/^[A-Z_]+$/.test(p.rule) || !Number.isInteger(p.amount)
          || !isRealDate(p.day) || !['hard', 'needs_ok', 'soft'].includes(p.kind) || !['never', 'with_reason'].includes(p.override)) {
        throw new Error(`a problem of ${JSON.stringify(p?.rule)}`);
      }
      return {
        rule: p.rule, override: p.kind === 'soft' ? 'note' : p.override, class_id: p.class, student_id: who, coach_id: whose,
        value: String(p.value ?? ''), amount: p.amount, day: p.day, facts: p.facts ?? {}, allowed: false,
      };
    });
  } catch (err: any) {
    console.error('[weekly-plan] the answer about a change does not fit:', err?.message);
    throw new HttpError(502, TEXT.answer, 'engine_refused');
  }
}

const ORDER = { never: 0, with_reason: 1, note: 2 };

async function look(actor: Actor, change: WeeklyChange): Promise<Looked> {
  const found = await deps.rpc<Looked>('weekly_plan_change', { p_actor: actor.id, p_change: change, p_save: false });
  const problems = [...found.problems, ...(ASKS_THE_ENGINE.has(change.op) ? await askEngine(actor, change, found) : [])];
  return {
    ...found,
    problems: problems.map((p) => ({ ...p, allowed: p.override === 'with_reason' && (change.allow ?? []).some((a) => allows(a, p)) })).sort((a, b) => ORDER[a.override] - ORDER[b.override]),
  };
}

// ── Look, save, take over ────────────────────────────────────────────────────

const forPage = ({ first_day, problems, before, after, dropped }: ChangeResult): ChangeResult => ({ first_day, problems, before, after, dropped });

export const previewChange = async (actor: Actor, change: WeeklyChange): Promise<ChangeResult> => forPage(await look(actor, change));

export async function saveChange(actor: Actor, change: WeeklyChange): Promise<Saved> {
  const save = async (more: object): Promise<Saved> => {
    const { id, first_day, before, after, dropped } = await deps.rpc<Saved>('weekly_plan_change', { p_actor: actor.id, p_change: { ...change, ...more }, p_save: true });
    return { id, first_day, before, after, dropped };
  };
  if (!ASKS_THE_ENGINE.has(change.op)) return save({ allow: [] });
  for (let left = TRIES; ; left--) {
    const found = await look(actor, change);
    if (found.problems.some((p) => p.override !== 'note' && !p.allowed)) throw new HttpError(409, TEXT.doesNotFit, 'does_not_fit', forPage(found));
    try {
      const reasons = (change.allow ?? []).filter((a) => found.problems.some((p) => p.allowed && allows(a, p)));                    // a reason nobody needs is not kept
      return await save({ allow: reasons, checked: found.revision });
    } catch (err) {
      if (!(err instanceof HttpError) || err.code !== 'moved_on') throw err;
      if (left <= 1) throw new HttpError(409, TEXT.stale, 'stale');
    }
  }
}

/** replace: the revision of the plan the person saw, when a week is there already. */
export async function takeOver(actor: Actor, body: any): Promise<{ id: string; first_day: string; problems: ChangeProblem[] }> {
  const proposal = id(body?.proposal, 'Choose a proposal.');
  const replace = given(body?.replace) ? int(body.replace, 0, 2_000_000_000, TEXT.stale) : null;
  const r = await deps.rpc<Saved & Pick<ChangeResult, 'problems'>>('weekly_plan_take_over', { p_actor: actor.id, p_proposal: proposal, p_program: SEARCH_PROGRAM, p_replace: replace });
  return { id: r.id, first_day: r.first_day, problems: r.problems ?? [] };
}

// ── The list of changes, each with its Undo ──────────────────────────────────

export interface WeekChangeLine {
  id: string; title: string; status: 'applied' | 'undone'; at: string; by: string | null; undone_at: string | null; undone_by: string | null;
  /** Whose times became other ones; the page has their names. Empty for a proposal. */
  student_ids: string[];
}
const placesIn = (classes: SavedClass[] | null | undefined): Map<string, string> => {
  const out = new Map<string, string[]>();
  for (const c of classes ?? []) for (const s of c.students) out.set(s.student_id, [...(out.get(s.student_id) ?? []), `${c.key} ${c.weekday} ${c.start} ${c.minutes} ${c.coach_id} ${s.weeks}`]);
  return new Map([...out].map(([k, v]) => [k, v.sort().join('|')]));
};

/** The newest 30; replaceable in tests. */
export const weekChangesDeps = {
  read: async (): Promise<{ rows: any[]; names: Map<string, string> }> => {
    const { data, error } = await getAdmin().from('change_sets').select('id, title, status, plan, applied_at, applied_by, undone_at, undone_by')
      .eq('kind', 'weekly_plan').order('applied_at', { ascending: false }).limit(30);
    if (error) throw new HttpError(500, 'Could not load the changes.');
    const ids = [...new Set((data ?? []).flatMap((c: any) => [c.applied_by, c.undone_by]).filter(Boolean))];
    const people = ids.length ? await getAdmin().from('profiles').select('id, full_name').in('id', ids) : { data: [], error: null };
    if (people.error) throw new HttpError(500, 'Could not load the changes.');
    return { rows: data ?? [], names: new Map((people.data ?? []).map((p: any) => [p.id, p.full_name])) };
  },
};

export async function lastChanges(): Promise<WeekChangeLine[]> {
  const { rows, names } = await weekChangesDeps.read();
  return rows.map((c) => {
    const was = placesIn(c.plan?.before), is = placesIn(c.plan?.after);
    return {
      id: c.id, title: String(c.title ?? '').replace(/^Absolute Schedule: /, ''), status: c.status, at: c.applied_at, by: names.get(c.applied_by) ?? null, undone_at: c.undone_at, undone_by: names.get(c.undone_by) ?? null,
      student_ids: [...new Set([...was.keys(), ...is.keys()])].filter((id) => was.get(id) !== is.get(id)),
    };
  });
}
