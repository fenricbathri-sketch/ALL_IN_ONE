/**
 * Absolute Weekly Schedule, step L4a: one change of the saved week, for the page and the server (docs/features/17_absolute_weekly_schedule.md,
 * section 17).
 *   WeeklyChange    what a person wants to change
 *   ChangeProblem   a rule the week would break after it, in codes and ids; problemText() says it in words
 *   Allowed         "do it all the same", with a reason: for exactly this problem, and not for a bigger one
 * No React, no request. Weekdays: 0 = Monday … 6 = Sunday. Weeks are a mask, 15 = every week.
 */
import { batchTypeName, clock12, WEEKDAYS, type AcademyConfig } from './academyConfig';
import { levelLabel } from './levels';
import type { WeeklyClass, WeeklyPlace } from './weeklyPlan';

// ── The saved week ───────────────────────────────────────────────────────────

/** An entry let something pass; `value` and `amount` as in the problem it was for. */
export interface Allowed { rule: string; student_id: string | null; coach_id: string | null; value: string; amount: number; reason: string }
/** `until`: the last day, when an end is planned. */
export interface SavedPlace extends WeeklyPlace { time_id: string; until: string | null; allowed: Allowed[] }
/** Switched off: no seat any more, but still in the list. `since`: the first day without it. */
export interface OffPlace { time_id: string; student_id: string; weeks: number; since: string }
export interface SavedClass extends WeeklyClass { revision: number; until: string | null; allowed: Allowed[]; students: SavedPlace[]; off: OffPlace[] }

// ── A change ─────────────────────────────────────────────────────────────────

export interface NewWeeklyClass {
  kind: 'regular' | 'tournament';
  /** null for a tournament. */
  batch_type: string | null;
  weekday: number;
  start: string;
  /** Only a tournament may have a length of its own. */
  minutes?: number;
  /** null for a tournament: its coach is chosen for each Sunday. */
  coach_id: string | null;
  batch_id?: string | null;
}
/** `replaces`: the time the student gives up for this one (a move). */
export interface PlaceWanted { student_id: string; weeks?: number; replaces?: string }
export type WeeklyChange = {
  /** The revision of each class the page knows. Older than the saved one: nothing is saved. */
  seen: Record<string, number>;
  /** The first day. Only used when the week is the real one; a plan always counts from the 1st of this month. */
  from?: string;
  allow?: Allowed[];
} & (
  | { op: 'add'; class: { class_id: string } | NewWeeklyClass; students: PlaceWanted[] }
  | { op: 'weeks'; time_id: string; weeks: number }
  | { op: 'on'; time_id: string }
  | { op: 'off' | 'delete'; time_ids: string[] }
  | { op: 'class'; class_id: string; weekday?: number; start?: string; minutes?: number; coach_id?: string }
  | { op: 'delete_class'; class_id: string }
);

export interface ChangeProblem {
  rule: string;
  /** never: nobody may. with_reason: an Admin may, with a reason. note: only to know. */
  override: 'never' | 'with_reason' | 'note';
  /** A new class has another key in every preview: look it up in `after`. */
  class_id: string | null;
  student_id: string | null;
  coach_id: string | null;
  value: string;
  /** How much, where it is biggest: counted for each week of the month. `day`: the first day on which it is that much. */
  amount: number;
  day: string;
  facts: { most?: number | null; weekday?: number; why?: 'overlap' | 'alone' | 'level' | 'classes' | 'students'; same_class?: boolean; levels?: number[] };
  allowed: boolean;
}
/** The changed classes on `first_day`, before and after. `dropped`: what was planned for a later day and ends with this change. */
export interface ChangeResult {
  first_day: string;
  problems: ChangeProblem[];
  before: SavedClass[];
  after: SavedClass[];
  dropped: { class_id: string; student_id: string | null; from: string }[];
}

/** What the reason of `a` is for: the same problem, not bigger. */
export const allows = (a: Allowed, p: ChangeProblem): boolean =>
  a.rule === p.rule && (a.student_id ?? null) === p.student_id && (a.coach_id ?? null) === p.coach_id && a.value === p.value && a.amount >= p.amount && a.reason.trim() !== '';

// ── In words ─────────────────────────────────────────────────────────────────

export interface ChangeWords {
  config: AcademyConfig;
  student: (id: string) => { name: string; batch_type: string | null } | undefined;
  coach: (id: string) => string | undefined;
  cls: (id: string) => WeeklyClass | undefined;
}

const levelsText = (levels: number[] = []): string => levels.map((n) => (n ? levelLabel(n) : 'no level')).join(', ').replace(/, ([^,]*)$/, ' and $1');

/** One sentence for the person who changes the week. */
export function problemText(p: ChangeProblem, words: ChangeWords): string {
  const [day, start] = p.value.split(' ');
  const weekday = WEEKDAYS[p.facts.weekday ?? Number(day)] ?? 'that day';
  const when = start ? `${weekday} at ${clock12(start)}` : weekday;
  const student = (p.student_id && words.student(p.student_id)?.name) || 'This student';
  const coach = (p.coach_id && words.coach(p.coach_id)) || 'The coach';
  const type = (code: string | null | undefined): string => batchTypeName(words.config, code) || 'another batch type';
  const studentType = type(p.student_id ? words.student(p.student_id)?.batch_type : null);
  const most = p.facts.most ?? 0;
  switch (p.rule) {
    case 'CLASS_SIZE': return `The class would have ${p.amount} students at the same time; the most allowed is ${most}.`;
    case 'STUDENT_TWO_AT_ONCE': return p.facts.same_class ? `${student} is in this class already.` : `${student} already has a class at that time on ${weekday}.`;
    case 'STUDENT_ONE_A_DAY': return `${student} would have ${p.amount} classes on ${weekday}; the most allowed is ${most}.`;
    case 'STUDENT_MONTHLY_COUNT': return `${student} would have ${p.amount} classes a month; the monthly number is ${most}.`;
    case 'STUDENT_ON_BREAK': return `${student} is on a break.`;
    case 'STUDENT_ACTIVE_DATES': return `${student} has left.`;
    case 'STUDENT_WINDOW': return `${student} is not free on ${when}.`;
    case 'SLOT_ALLOWED': return `${when} is not a start time for ${student}.`;
    case 'LEVEL_KNOWN': return `${student} has no level yet.`;
    case 'LEVEL_ISOLATED': return `The class would have ${levelsText(p.facts.levels)}. One of them is only taught on its own.`;
    case 'LEVEL_MIX': return `The class would have ${levelsText(p.facts.levels)}. The settings do not allow these levels together.`;
    case 'LEVEL_ONE_APART': return `The class would have ${levelsText(p.facts.levels)}: one level apart, only with your OK.`;
    case 'BATCH_TYPE_REQUIRED': return 'The class has no batch type.';
    case 'BATCH_TYPE_MATCH': return `${student} is ${studentType}; the class is ${type(p.class_id ? words.cls(p.class_id)?.batch_type : null)}.`;
    case 'TOURNAMENT_ELIGIBLE': return `${student} does not play on Sundays: the level or the batch type is not marked for it.`;
    case 'TOURNAMENT_BATCH_TYPES': return `${student} is ${studentType}; this batch type does not play tournaments.`;
    case 'TOURNAMENT_LEVELS': return p.facts.levels?.length === 1 ? `No tournament is planned for ${levelsText(p.facts.levels)}.` : `${levelsText(p.facts.levels)} do not play the same tournament.`;
    case 'COACH_ACTIVE': return `${coach} does not teach any more.`;
    case 'COORDINATOR_NO_REGULAR': return `${coach} only runs tournaments.`;
    case 'COACH_QUALIFIED': return `${coach} is not listed for ${Number(p.value) ? levelLabel(Number(p.value)) : 'this level'}.`;
    case 'COACH_WORKING_HOURS': return `${coach} does not teach on ${when}.`;
    case 'COACH_PREFERRED_HOURS': return `${when} is outside the times ${coach} prefers.`;
    case 'COACH_DAILY_CAP': return `${coach} would have ${p.amount} classes on ${weekday}; the most allowed is ${most}.`;
    case 'COACH_WEEKLY_CAP': return `${coach} would have ${p.amount} classes a week; the most allowed is ${most}.`;
    case 'COACH_IN_A_ROW': return `${coach} would have ${p.amount} classes in a row on ${weekday}; the most allowed is ${most}.`;
    case 'ENDS_BY_CLOSING': return `A class on ${when} would end after closing time.`;
    case 'COACH_NO_OVERLAP': switch (p.facts.why) {
      case 'alone': return `${coach} would have two classes at once on ${weekday}, and one of their batch types runs only alone.`;
      case 'level': return `${coach} would have classes of different levels at once on ${weekday}; the settings do not allow that.`;
      case 'classes': return `${coach} would have ${p.amount} classes at once on ${when}; the most allowed is ${most}.`;
      case 'students': return `${coach} would have ${p.amount} students at once on ${when}; the most allowed is ${most}.`;
      default: return `${coach} already has a class at that time on ${weekday}.`;
    }
    default: return `A rule of the academy speaks against it (${p.rule.toLowerCase().replace(/_/g, ' ')}).`;
  }
}
