/**
 * Change sets (Group D, ARCHITECTURE_PLAN 4.1): the ONE preview → confirm → apply → undo path for every mass or
 * cross-system change — absence make-ups, holidays, holiday make-ups, tournaments.
 *
 *   preview  the engine checks every change (apply-many, dry run) → a change_sets row (status "preview") with the ops
 *   apply    the engine saves them all-or-nothing → Clevermate's records (cases, holiday, tournament) in one database
 *            transaction → published months re-synced. If the database step fails, the engine changes are reverted.
 *   undo     refused when a student already attended a class it created; otherwise the engine reverts, the records go
 *            back, the months re-sync. Every step is audited (change_set_* functions + the engine's own log).
 */
import { HttpError } from './http';
import type { Actor } from './actor';
import { getAdmin, rpc } from './supabase';
import { schedulerFetch } from './scheduler';
import { parseClock } from '../lib/sessions';

export type ChangeSetKind = 'absence_reschedule' | 'holiday' | 'holiday_compensation' | 'tournament' | 'grand_tournament' | 'bulk' | 'student_change'
  | 'waiting_offer' | 'golden_swap' | 'event_repair' | 'class_reschedule' | 'reoptimise' | 'compensation_request' | 'vacant_batch' | 'coach_handover' | 'weekly_plan';

/** Group J: Compensation Management (approve classes / remove one / replace one) — recorded on public.compensation_requests. */
export const COMPENSATION_KINDS = new Set<string>(['compensation_request']);
/** Group J, J3: a student put into a vacant Group / Squad batch (suggested fill or manual override) — audited by its own kind. */
export const VACANT_KINDS = new Set<string>(['vacant_batch']);
/** BREAK_HANDOVER_BUILD_PROMPT: a coach's classes handed to cover coaches (break / short leave) — public.class_handovers. */
export const HANDOVER_KINDS = new Set<string>(['coach_handover']);
/** Absolute Weekly Schedule, step L4a: a change of the saved week. It is saved at once (never a preview here) and changes no class of a month, so its
    Undo is one database function (weekly_plan_undo) and nothing of the engine. */
export const WEEKLY_KINDS = new Set<string>(['weekly_plan']);

/** Group H, H4: an offer to the first student on a waiting list, or a golden-hour swap (moves an existing student). */
export const WAITING_KINDS = new Set<string>(['waiting_offer', 'golden_swap', 'reoptimise']);
/** Kinds that move a student already placed: the churn budget (Q69) is checked before and again under a lock. */
/** The database and engine calls of this module, replaceable in tests (server/lib/changeSetRecovery.test.ts). */
export const changeSetDeps = {
  rpc: rpc as typeof rpc,
  admin: (): any => getAdmin(),
  schedulerFetch: schedulerFetch as typeof schedulerFetch,
};

export const CHURN_KINDS = new Set<string>(['golden_swap', 'reoptimise']);
/** Group H, H5: an event's repair (Schedule → Changes) or a whole-class Reschedule (Day Planner). */
export const EVENT_KINDS = new Set<string>(['event_repair', 'class_reschedule']);

export interface EngineOp {
  /** move_student (MASTER_ENGINEERING_PROMPT A1): one student out of their class INTO an existing class, kept as it is. */
  op: 'add_class' | 'add_student' | 'remove_student' | 'delete_class' | 'move_class' | 'move_student';
  [k: string]: unknown;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** "18:00:00" / "18:00" → "06:00 PM" (the engine's clock). */
export function engineClock(t: string | null | undefined): string {
  const v = parseClock(String(t || '')) || String(t || '');
  const m = /^(\d{1,2}):(\d{2})/.exec(v);
  if (!m) return String(t || '');
  const h = Number(m[1]);
  return `${pad(h % 12 || 12)}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
}

/** "06:00 PM" → "18:00". */
export function hhmm(t: string | null | undefined): string | null {
  const v = parseClock(String(t || ''));
  return v ? v.slice(0, 5) : null;
}

export function monthOf(d: string): string {
  return String(d).slice(0, 7);
}

/** Students and coaches by both ids: Clevermate uuid ↔ engine code / key. */
export async function identity() {
  const admin = changeSetDeps.admin();
  const [st, coaches] = await Promise.all([
    admin.from('students').select('id, student_code, full_name, level, batch_type, assigned_coach_id, status'),
    changeSetDeps.rpc<{ coach_name: string; profile_id: string | null }[]>('scheduler_coach_map', {}),
  ]);
  if (st.error) throw new HttpError(500, 'Could not load students.');
  const students = (st.data || []) as any[];
  const byId = new Map(students.map((s) => [s.id, s]));
  const idByCode = new Map(students.filter((s) => s.student_code).map((s) => [String(s.student_code).toUpperCase(), s.id]));
  const coachKeyById = new Map<string, string>();
  const coachIdByKey = new Map<string, string>();
  for (const c of coaches || []) {
    if (!c.profile_id) continue;
    coachIdByKey.set(c.coach_name.trim().toUpperCase(), c.profile_id);
    if (!coachKeyById.has(c.profile_id)) coachKeyById.set(c.profile_id, c.coach_name.trim().toUpperCase());
  }
  return {
    student: (id: string) => byId.get(id),
    code: (id: string) => String(byId.get(id)?.student_code || '').toUpperCase(),
    idByCode: (code: string) => idByCode.get(String(code || '').toUpperCase()) || null,
    coachKey: (id: string | null | undefined) => (id ? coachKeyById.get(id) || null : null),
    coachId: (key: string | null | undefined) => (key ? coachIdByKey.get(String(key).trim().toUpperCase()) || null : null),
  };
}

function engineError(r: { status: number; json?: any }, what: string): HttpError {
  const detail = typeof r.json?.detail === 'string' ? r.json.detail : r.json?.error || `The engine could not ${what}.`;
  if (r.status === 400 || r.status === 404 || r.status === 409 || r.status === 413) return new HttpError(409, detail, 'engine_refused');
  return new HttpError(502, detail, 'scheduler_error');
}

export async function enginePost<T = any>(path: string, body: unknown, actor: Actor, what: string, timeoutMs = 120_000): Promise<T> {
  const r = await changeSetDeps.schedulerFetch(path, { method: 'POST', body, actor, timeoutMs });
  if (r.status >= 400) throw engineError(r, what);
  return r.json as T;
}

export async function engineApplyMany(actor: Actor, ops: EngineOp[], tag: Record<string, unknown>, dryRun: boolean) {
  return enginePost<{ exception_ids?: string[]; results: { index: number; exception_id: string; month: string; class_id: string }[]; months?: string[]; over_count?: { student_id: string; name: string; will_have: number; of: number }[] }>(
    '/api/exceptions/apply-many', { ops, tag, dry_run: dryRun, user: actor.username || 'Admin' }, actor, 'save the changes');
}

export async function engineRevertMany(actor: Actor, ids: string[], months: string[]) {
  if (!ids.length) return { reverted: [] as string[] };
  return enginePost<{ reverted: string[] }>('/api/exceptions/revert-many', { exception_ids: ids, months, user: actor.username || 'Admin' }, actor, 'undo the changes');
}

/** Would an Undo put a student or a coach in two classes at one time? The engine answers 409 with who and when; nothing is undone. */
async function engineUndoCheck(actor: Actor, ids: string[], months: string[]) {
  if (ids.length) await enginePost('/api/exceptions/revert-many', { exception_ids: ids, months, check: true, dry_run: true, user: actor.username || 'Admin' }, actor, 'check the Undo');
}

/**
 * A previewed change set: every op checked by the engine (dry run) before anything can be applied. `engineCheck: false`
 * skips the dry run when the very next step is the apply (which checks every op again, all-or-nothing) — one engine
 * round trip less inside a time-limited request (Fix round 1, 1.1: Convert).
 */
export async function previewChangeSet(actor: Actor, kind: ChangeSetKind, title: string, months: string[], input: object, plan: { ops: EngineOp[]; [k: string]: unknown },
                                       opts: { engineCheck?: boolean } = {}) {
  if (plan.ops.length && opts.engineCheck !== false) await engineApplyMany(actor, plan.ops, { kind }, true);
  const v = await changeSetDeps.rpc<{ schedule_version: number }>('live_version', {}).catch(() => ({ schedule_version: null as any }));
  const id = await changeSetDeps.rpc<string>('change_set_create', {
    p_actor: actor.id, p_kind: kind, p_title: title.slice(0, 300), p_months: [...new Set(months)].sort(),
    p_input: input, p_plan: plan, p_engine_version: v?.schedule_version ?? null,
  });
  return id;
}

async function loadSet(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(400, 'Invalid change id.');
  const { data, error } = await changeSetDeps.admin().from('change_sets').select('*').eq('id', id).maybeSingle();
  if (error) throw new HttpError(500, 'Could not load the change.');
  if (!data) throw new HttpError(404, 'Change not found.', 'not_found');
  return data as any;
}

/**
 * Applies a previewed change set. `resync` re-publishes the touched months (Today, Finish class, coach schedules).
 * The engine re-checks every op against the schedule as it is NOW; if something changed since the preview and a
 * rule breaks, nothing is saved and the admin previews again.
 */
export async function applyChangeSet(actor: Actor, id: string, resync: (months: string[]) => Promise<void>) {
  const cs = await loadSet(id);
  if (cs.status !== 'preview') throw new HttpError(409, `This change was already ${cs.status}.`, 'conflict');
  const plan = cs.plan || {};
  const ops: EngineOp[] = plan.ops || [];
  if (CHURN_KINDS.has(cs.kind)) {
    // Q69 before anything is saved (checked again under a lock when it is recorded)
    await changeSetDeps.rpc('engine_churn_check', { p_moves: plan.moves || [] });
  }
  let applied: { exception_ids?: string[]; results: any[] } = { exception_ids: [], results: [] };
  if (ops.length) {
    try {
      applied = await engineApplyMany(actor, ops, { change_set_id: id, kind: cs.kind }, false);
    } catch (e: any) {
      if (e instanceof HttpError && e.code === 'engine_refused') {
        throw new HttpError(409, `The schedule changed since the preview: ${e.message} Preview again.`, 'stale');
      }
      throw e;
    }
  }
  const exIds = applied.exception_ids || [];
  let res: any;
  try {
    res = await bookkeep(actor, cs, exIds, applied.results || []);
  } catch (e) {
    // Compensate: the engine changes must not stay without Clevermate's records
    await engineRevertMany(actor, exIds, cs.months || []).catch((err) => console.error('[change-set] compensation failed', err?.message));
    await changeSetDeps.rpc('change_set_mark', { p_actor: actor.id, p_id: id, p_status: 'failed', p_result: { error: String((e as any)?.message || e) } }).catch(() => undefined);
    throw e;
  }
  // DB-05 (2026-12-23): from here the change is saved on both sides. A re-sync that could not be queued must never undo
  // it (before, the engine side was reverted while the records stayed "applied"): it is reported, and Month plans →
  // Retry re-sync (or the integrity check) brings the published months up to date.
  const resyncFailed = await runResync(resync, cs.months || [], `apply ${id}`);
  return { ...res, exception_ids: exIds, months: cs.months, kind: cs.kind, title: cs.title, ...(resyncFailed ? { resync_failed: true } : {}) };
}

/** Runs the caller's re-sync step; true when it failed (logged without personal details). */
async function runResync(resync: (months: string[]) => Promise<void>, months: string[], what: string): Promise<boolean> {
  try {
    await resync(months);
    return false;
  } catch (e: any) {
    console.error(`[change-set] ${what}: the re-sync of ${months.join(', ') || 'no month'} could not be queued:`, e?.code || e?.message || e);
    return true;
  }
}

async function bookkeep(actor: Actor, cs: any, exIds: string[], results: any[]) {
  const plan = cs.plan || {};
  const classOf = (i: number) => results.find((r) => r.index === i)?.class_id || null;
  const exOf = (i: number) => results.find((r) => r.index === i)?.exception_id || null;
  if (cs.kind === 'tournament' || cs.kind === 'grand_tournament') {
    const t = { ...(plan.tournament || {}) };
    t.groups = (t.groups || []).map((g: any) => ({ ...g, session_key: classOf(g.op_index), exception_id: exOf(g.op_index) }));
    const cases = (plan.cases || []).map((c: any) => ({ ...c, compensation: { ...c.compensation, class_id: classOf(c.op_index) } }));
    return changeSetDeps.rpc('tournament_applied', { p_actor: actor.id, p_change_set: cs.id, p_exception_ids: exIds, p_result: { results }, p_t: t, p_cases: cases });
  }
  if (WAITING_KINDS.has(cs.kind)) {
    return changeSetDeps.rpc('engine_waiting_change_applied', { p_actor: actor.id, p_id: cs.id, p_exception_ids: exIds, p_result: { results } });
  }
  if (EVENT_KINDS.has(cs.kind)) {
    return changeSetDeps.rpc('engine_event_change_applied', { p_actor: actor.id, p_id: cs.id, p_exception_ids: exIds, p_result: { results } });
  }
  if (COMPENSATION_KINDS.has(cs.kind)) {
    return changeSetDeps.rpc('compensation_change_applied', { p_actor: actor.id, p_id: cs.id, p_exception_ids: exIds, p_result: { results } });
  }
  if (VACANT_KINDS.has(cs.kind)) {
    return changeSetDeps.rpc('vacant_batch_change_applied', { p_actor: actor.id, p_id: cs.id, p_exception_ids: exIds, p_result: { results } });
  }
  if (HANDOVER_KINDS.has(cs.kind)) {
    return changeSetDeps.rpc('coach_handover_change_applied', { p_actor: actor.id, p_id: cs.id, p_exception_ids: exIds, p_result: { results } });
  }
  const cases =(plan.cases || []).map((c: any) => ({
    case_id: c.case_id,
    compensation: { ...c.compensation, class_id: c.compensation?.class_id || classOf(c.op_index), exception_id: exOf(c.op_index) },
  }));
  return changeSetDeps.rpc('change_set_applied', {
    p_actor: actor.id, p_id: cs.id, p_exception_ids: exIds, p_result: { results },
    p_cases: cases, p_holiday: cs.kind === 'holiday' ? plan.holiday || null : null,
  });
}

/** Undo: refused when a class it created was already attended; a holiday also undoes the make-ups given for it. */
export async function undoChangeSet(actor: Actor, id: string, reason: string, resync: (months: string[]) => Promise<void>) {
  const cs = await loadSet(id);
  if (cs.status !== 'applied') throw new HttpError(409, `This change is ${cs.status}, so there is nothing to undo.`, 'conflict');
  if (WEEKLY_KINDS.has(cs.kind)) {
    const { first_day, before, after } = await changeSetDeps.rpc<any>('weekly_plan_undo', { p_actor: actor.id, p_id: id, p_reason: reason });
    return { first_day, before, after, months: [] };
  }
  // Group J: everything that would refuse the Undo is asked BEFORE the engine reverts anything (attended class, a later
  // change on the same classes, more classes than requested) — the rpc answers 409 with the reason
  if (COMPENSATION_KINDS.has(cs.kind)) await changeSetDeps.rpc('compensation_change_undo_check', { p_id: id });
  if (VACANT_KINDS.has(cs.kind)) await changeSetDeps.rpc('vacant_batch_undo_check', { p_id: id });
  if (HANDOVER_KINDS.has(cs.kind)) await changeSetDeps.rpc('coach_handover_undo_check', { p_id: id });
  const tournament = cs.kind === 'tournament' || cs.kind === 'grand_tournament';
  const blockers = await changeSetDeps.rpc<any[]>(tournament ? 'tournament_undo_blockers' : 'change_set_undo_blockers', tournament ? { p_change_set: id } : { p_id: id });
  if (blockers?.length) {
    throw new HttpError(409, `Can't undo: ${blockers.length} class${blockers.length === 1 ? ' was' : 'es were'} already attended (${blockers.slice(0, 3).map((b: any) => `${b.student} ${b.date}`).join(', ')}).`, 'blocked', { blockers });
  }
  const months = new Set<string>(cs.months || []);
  const given: any[] = [];                   // the make-up classes given for a holiday, each its own change set
  if (cs.kind === 'holiday') {
    // The make-up classes given for this holiday go first (each is its own change set)
    // DB-05: a failed look-up is never read as "no make-ups" (that undid the holiday and left its make-ups booked)
    const unknown = () => new HttpError(503, 'Could not check the make-up classes given for this holiday. Nothing was undone; try again.', 'unavailable');
    const { data: hol, error: holErr } = await changeSetDeps.admin().from('holidays').select('id').eq('change_set_id', id).maybeSingle();
    if (holErr) throw unknown();
    if (hol) {
      const { data: booked, error: givenErr } = await changeSetDeps.admin().from('absence_cases').select('change_set_id').eq('holiday_id', hol.id).eq('status', 'rescheduled');
      if (givenErr) throw unknown();
      const sets: string[] = [...new Set<string>((booked || []).map((g: any) => String(g.change_set_id || '')).filter((x: string) => x && x !== id))];
      for (const sid of sets) {
        const b = await changeSetDeps.rpc<any[]>('change_set_undo_blockers', { p_id: sid });
        if (b?.length) throw new HttpError(409, `Can't undo the holiday: a make-up class was already attended (${b[0].student} ${b[0].date}).`, 'blocked', { blockers: b });
      }
      for (const sid of sets) given.push({ ...(await loadSet(sid)), id: sid });
    }
  }
  // Review 2026-12-24: a class that comes back may meet a class given since (a student in two classes at one time). Asked once,
  // for everything this Undo reverts, before the first step: a holiday is never left half undone
  for (const sub of given) (sub.months || []).forEach((m: string) => months.add(m));
  await engineUndoCheck(actor, [...given, cs].flatMap((s) => s.exception_ids || []), [...months]);
  for (const sub of given) {
    await engineRevertMany(actor, sub.exception_ids || [], sub.months || []);
    await changeSetDeps.rpc('change_set_undone', { p_actor: actor.id, p_id: sub.id, p_reason: `Holiday undone: ${reason}`.slice(0, 500) });
  }
  await engineRevertMany(actor, cs.exception_ids || [], [...months]);
  const res = await changeSetDeps.rpc(tournament ? 'tournament_undone' : WAITING_KINDS.has(cs.kind) ? 'engine_waiting_change_undone'
    : EVENT_KINDS.has(cs.kind) ? 'engine_event_change_undone' : COMPENSATION_KINDS.has(cs.kind) ? 'compensation_change_undone'
    : VACANT_KINDS.has(cs.kind) ? 'vacant_batch_change_undone' : HANDOVER_KINDS.has(cs.kind) ? 'coach_handover_change_undone' : 'change_set_undone', tournament
    ? { p_actor: actor.id, p_change_set: id, p_reason: reason }
    : { p_actor: actor.id, p_id: id, p_reason: reason });
  const resyncFailed = await runResync(resync, [...months], `undo ${id}`);   // the undo is saved: never reported as failed
  return { ...(res as object), months: [...months], ...(resyncFailed ? { resync_failed: true } : {}) };
}

export async function discardChangeSet(actor: Actor, id: string) {
  await changeSetDeps.rpc('change_set_mark', { p_actor: actor.id, p_id: id, p_status: 'discarded', p_result: null });
}

/** New-class / join / tournament option → the engine op that books it (one student, or a whole class together). */
export function optionOp(option: any, codes: string[], compensationFor: Record<string, unknown>, reason: string): EngineOp {
  const kind = option?.kind;
  if ((kind === 'join' || kind === 'tournament') && option.class_id) {
    return { op: 'add_student', class_id: option.class_id, month: option.month || monthOf(option.date), date: option.date,
             student_ids: codes, compensation_for: compensationFor, subtype: 'compensation', reason };
  }
  const start = engineClock(option?.start_time);
  if (!option?.date || !/^\d{4}-\d{2}-\d{2}$/.test(option.date) || !start || !option?.coach) {
    throw new HttpError(400, 'A make-up class needs a date, a start time and a coach.');
  }
  return { op: 'add_class', date: option.date, start_time: start, coach: String(option.coach).toUpperCase(), student_ids: codes,
           compensation_for: compensationFor, subtype: 'compensation', reason };
}
