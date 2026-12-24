/**
 * Schedule changes: build the engine's exception proposals (move / edit / add student / remove student / cancel / new
 * class), check them with the engine, save them. One place, used by the Day Planner, the Full schedule, the Coach
 * workload timetable and the Action Center, so every change is checked the same way and nothing is saved unchecked
 * (M2.12, M2.18, M2.20).
 */
import { engine, EngineClass } from './engineApi';
import { isBlocking, isHard, monthOf, Violation } from './shared';

export const classKey = (c: Pick<EngineClass, 'date' | 'time_slot' | 'coach_name'>) => `${c.date}||${c.time_slot}||${c.coach_name}`;
const base = (month: string) => ({ month, created_by: 'Admin' });

export interface Proposal {
  [k: string]: any;
  action_type: 'reschedule' | 'add_student' | 'remove_student' | 'delete' | 'add' | 'edit';
  month: string;
  date: string;
  time_slot: string;
  coach_name: string;
  student_level?: string;
  batch_type?: string;
  student_ids?: string[];
  class_id?: string;
}

/**
 * What "Give the class to X" sends (a coach who left). A regular batch moves for the whole month. A tournament: only the one on the card,
 * because X was found free on that day alone and takes it for that day (owner 2026-12-24, docs/features/15_class_kind.md §7).
 */
export const giveToCoach = (fix: { coach: string; batch_name?: string; old_coach?: string; class_ids?: string[] }, month: string) =>
  fix.class_ids?.length ? { class_ids: fix.class_ids, new_coach_name: fix.coach, month }
    : { batch_name: fix.batch_name, old_coach_name: fix.old_coach, new_coach_name: fix.coach, month };

export const moveProposal = (cls: EngineClass, to: { date: string; time_slot: string; coach_name: string }): Proposal => ({
  ...base(monthOf(to.date)),
  date: to.date,
  time_slot: to.time_slot,
  coach_name: to.coach_name,
  class_id: cls.class_id,
  class_key: classKey(cls),
  action_type: 'reschedule',
  affected_student_ids: cls.student_ids,
  student_level: cls.student_level,
  batch_type: cls.batch_type,
  student_ids: cls.student_ids,
  before: { coach_name: cls.coach_name, student_level: cls.student_level, batch_type: cls.batch_type, time_slot: cls.time_slot, date: cls.date, student_ids: cls.student_ids },
  after: { coach_name: to.coach_name, student_level: cls.student_level, batch_type: cls.batch_type, time_slot: to.time_slot, date: to.date, student_ids: cls.student_ids,
           // Another month gets it as a new class there: a tournament has to say that it is one (class kind)
           ...(cls.tournament && monthOf(to.date) !== monthOf(cls.date) ? { tournament: cls.tournament } : {}) },
});

export const addStudentProposal = (cls: EngineClass, studentIds: string[]): Proposal => ({
  ...base(monthOf(cls.date)),
  date: cls.date,
  time_slot: cls.time_slot,
  coach_name: cls.coach_name,
  class_id: cls.class_id,
  class_key: classKey(cls),
  action_type: 'add_student',
  affected_student_ids: studentIds,
  student_level: cls.student_level,
  batch_type: cls.batch_type,
  student_ids: [...cls.student_ids, ...studentIds],
  before: cls,
  after: { ...cls, student_ids: [...cls.student_ids, ...studentIds] },
});

export const removeStudentProposal = (cls: EngineClass, studentId: string): Proposal => ({
  ...base(monthOf(cls.date)),
  date: cls.date,
  time_slot: cls.time_slot,
  coach_name: cls.coach_name,
  class_id: cls.class_id,
  class_key: classKey(cls),
  action_type: 'remove_student',
  affected_student_ids: [studentId],
  student_level: cls.student_level,
  batch_type: cls.batch_type,
  student_ids: cls.student_ids.filter((x) => x !== studentId),
  before: cls,
  after: { ...cls, student_ids: cls.student_ids.filter((x) => x !== studentId) },
});

export const cancelProposal = (cls: EngineClass): Proposal => ({
  ...base(monthOf(cls.date)),
  date: cls.date,
  time_slot: cls.time_slot,
  coach_name: cls.coach_name,
  class_id: cls.class_id,
  class_key: classKey(cls),
  action_type: 'delete',
  affected_student_ids: cls.student_ids,
  student_level: cls.student_level,
  batch_type: cls.batch_type,
  student_ids: [],
  before: cls,
  after: null,
});

/**
 * An edit as the steps that are saved, in this order: who leaves, who joins, then the move with the new list. The same steps are
 * checked first. (Review 2026-12-24: the move was checked with the old list, so a joining student's other class that day was never
 * shown, and somebody else's reason saved it, or the save stopped half way.)
 */
export function editSteps(cls: EngineClass, roster: { id: string; name: string }[], to: { date: string; time_slot: string; coach_name: string }): Proposal[] {
  const ids = roster.map((r) => r.id);
  const steps = cls.student_ids.filter((id) => !ids.includes(id)).map((id) => removeStudentProposal(cls, id));
  const joining = ids.filter((id) => !cls.student_ids.includes(id));
  if (joining.length) steps.push(addStudentProposal({ ...cls, student_ids: cls.student_ids.filter((id) => ids.includes(id)) }, joining));
  if (to.date !== cls.date || to.time_slot !== cls.time_slot || to.coach_name !== cls.coach_name) {
    steps.push(moveProposal({ ...cls, student_ids: ids, student_names: roster.map((r) => r.name) }, to));
  }
  return steps;
}

/** Class kind (owner 2026-12-23, docs/features/15): what a tournament made by hand carries (after.tournament). */
export interface ByHandTournament { kind: 'by_hand'; label: string; levels: string[]; duration_minutes: number; extra: true }

export const newClassProposal = (p: { date: string; time_slot: string; coach_name: string; student_level: string; batch_type: string; student_ids: string[]; tournament?: ByHandTournament | null }): Proposal => ({
  ...base(monthOf(p.date)),
  date: p.date,
  time_slot: p.time_slot,
  coach_name: p.coach_name,
  class_key: `${p.date}||${p.time_slot}||${p.coach_name}`,
  action_type: 'add',
  affected_student_ids: p.student_ids,
  student_level: p.student_level,
  batch_type: p.batch_type,
  student_ids: p.student_ids,
  before: null,
  after: { date: p.date, time_slot: p.time_slot, coach_name: p.coach_name, student_level: p.student_level, batch_type: p.batch_type, student_ids: p.student_ids,
           ...(p.tournament ? { tournament: p.tournament } : {}) },
});

export interface Checked {
  violations: Violation[];
  /** A rule that can never be overridden is broken: the change can't be saved at all. */
  blocked: boolean;
  /** Hard rules broken that the admin may accept with a reason. */
  needsReason: boolean;
  /** Students this change takes above the month's class count ("13 of 12"): said before saving, never refused. */
  overCount: OverCount[];
}
export interface OverCount { student_id: string; name: string; will_have: number; of: number }

/** Several checks of one save as one answer; the same problem found by two steps is one line (a new one before "already like this"). */
export function mergeChecks(rs: Checked[]): Checked {
  const said = new Map<string, Violation>();
  for (const v of rs.flatMap((r) => r.violations)) {
    const key = `${v.rule_name}|${v.reason}`;
    if (!said.has(key) || (said.get(key)!.pre_existing && !v.pre_existing)) said.set(key, v);
  }
  return {
    violations: [...said.values()],
    blocked: rs.some((r) => r.blocked),
    needsReason: rs.some((r) => r.needsReason),
    overCount: [...new Map(rs.flatMap((r) => r.overCount).map((o) => [o.student_id, o])).values()],
  };
}

/** Asks the engine which rules the change would break (the same check the server repeats when saving). */
export async function checkChange(p: Proposal): Promise<Checked> {
  const res: any = await engine.validateException({
    month: p.month,
    date: p.date,
    time_slot: p.time_slot,
    coach_name: p.coach_name,
    class_id: p.class_id,
    student_level: p.student_level,
    batch_type: p.batch_type,
    student_ids: p.student_ids,
    action_type: p.action_type,
    // Class kind: a new class made as a tournament is checked with the tournament rules (an existing class: its own kind)
    ...((p.after as any)?.tournament ? { is_tournament: true, tournament: (p.after as any).tournament } : {}),
  });
  const violations = ((res?.violations || []) as Violation[]).filter((v) => v.severity === 'hard' || v.severity === 'soft');
  const stopped = violations.filter(isBlocking);
  // M2.19: a change a never-overridable rule stops is recorded (Recent changes pop-up + Audit), like the earlier scheduler's rule window
  if (stopped.length) {
    void engine
      .logRefused(p.month || null, `Not saved: change to ${p.coach_name || 'a'} class on ${p.date} ${String(p.time_slot || '').split('-')[0].trim()}`.trim(),
        `${stopped.map((v) => `${v.rule_name || 'Rule'}: ${v.reason || ''}`).join('; ')}. This rule can never be overridden.`)
      .catch(() => undefined);
  }
  return { violations, blocked: stopped.length > 0, needsReason: violations.some((v) => isHard(v) && !v.pre_existing), overCount: (res?.over_count || []) as OverCount[] };
}

/** Saves a change that was checked. Hard breaks are saved as an approved exception with the admin's kind and reason. */
export async function saveChange(p: Proposal, checked: Checked, override: { subtype: string; reason: string } | null, defaultReason: string) {
  if (checked.blocked) throw new Error('This change breaks a rule that can never be overridden.');
  if (checked.needsReason && (!override || override.reason.trim().length < 5)) throw new Error('These rule problems need a kind and a reason (at least 5 characters).');
  return engine.applyException({
    ...p,
    subtype: override?.subtype || 'manual',
    violated_rules: checked.needsReason ? checked.violations : [],
    reason: (override?.reason || '').trim() || defaultReason,
  });
}
