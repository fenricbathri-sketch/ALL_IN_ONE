/**
 * Absolute Weekly Schedule: the rows, the boxes and every number of the heatmap, and who is covered. The one place that works them
 * out, for the page and the server (docs/features/17_absolute_weekly_schedule.md, sections 4, 8, 10, 11 and 15). No React, no request.
 *
 * Weekdays: 0 = Monday … 6 = Sunday, as in the tables. Weeks are a mask: 1st = 1, 2nd = 2, 3rd = 4, 4th = 8, so 15 = every week.
 * Batch types are the academy's codes ("S"), never the engine's.
 */
import { dayWindows, findBatchType, teachesOnSunday, toMinutes, WEEKDAYS, type AcademyConfig } from './academyConfig';
import { daysIntoWeek } from './week';

// ── What the server gives ────────────────────────────────────────────────────

export interface WeeklyPlace {
  student_id: string;
  weeks: number;
  /** The time does not fit the student any more (level, type, own times). It stays, but does not count as covered. */
  needs_new_time?: boolean;
}
export interface WeeklyClass {
  key: string;
  kind: 'regular' | 'tournament';
  /** null for a tournament: it holds students of several types. */
  batch_type: string | null;
  weekday: number;
  start: string;
  minutes: number;
  /** null: "Coach needed" for a regular class; a tournament's coach is chosen for each Sunday. */
  coach_id: string | null;
  level_from: number | null;
  level_to: number | null;
  batch_id: string | null;
  students: WeeklyPlace[];
}
export type ShortReason = 'no_time' | 'no_coach' | 'no_seat' | 'no_data';
export interface SecondCoachPlace {
  /** null = a new class. */
  class_key: string | null;
  weekday: number;
  start: string;
  minutes: number;
  coach_id: string;
  weeks: number;
}
export interface WeeklyPlan {
  version: number;
  classes: WeeklyClass[];
  short: { student_id: string; reason: ShortReason; second_coach: SecondCoachPlace[] }[];
}
export interface WeeklyStudent {
  id: string;
  batch_type: string | null;
  /** The monthly number that counts for them: their own, else the batch type's, else the academy's. */
  monthly: number | null;
  on_break: boolean;
}

// ── Weeks ────────────────────────────────────────────────────────────────────

export const EVERY_WEEK = 15;
const WEEK_BITS = [1, 2, 4, 8];
const ORDINALS = ['1st', '2nd', '3rd', '4th'];

/** Classes a month of a weekly time. */
export const weeksIn = (mask: number): number => WEEK_BITS.filter((b) => mask & b).length;

/** "every week", "1st and 3rd", "1st, 2nd and 3rd". */
export function weeksText(mask: number): string {
  if ((mask & EVERY_WEEK) === EVERY_WEEK) return 'every week';
  return ORDINALS.filter((_, i) => mask & WEEK_BITS[i]).join(', ').replace(/, ([^,]*)$/, ' and $1');
}

const allWeeks = (places: WeeklyPlace[]): number => places.reduce((mask, p) => mask | p.weeks, 0);
const inWeek = (places: WeeklyPlace[], bit: number): number => places.filter((p) => p.weeks & bit).length;

/** In how many of the four weeks at least one of the students comes (the classes a month of a weekly class). */
export const monthOf = (places: WeeklyPlace[]): number => weeksIn(allWeeks(places));

/** The weekdays in the academy's order (Settings → first day of the week). */
export const weekdaysInOrder = (): number[] => WEEKDAYS.map((_, d) => d).sort((a, b) => daysIntoWeek(a) - daysIntoWeek(b));

// ── The filter ───────────────────────────────────────────────────────────────

export const COACH_NEEDED = 'needed';
export interface PlanFilter {
  /** Empty = all batch types. */
  types: string[];
  /** A coach, or COACH_NEEDED. */
  coach?: string | null;
  level?: number | null;
}
/** A class as the filter shows it: `places` are the students that count. */
export interface ShownClass {
  cls: WeeklyClass;
  places: WeeklyPlace[];
}

export const coachNeeded = (c: WeeklyClass): boolean => c.kind === 'regular' && !c.coach_id;

/**
 * The classes the filter leaves. A tournament belongs to all types: it is there once when a student of a chosen type plays, and only
 * these students count. A class without a student is not counted anywhere.
 */
export function shownClasses(classes: WeeklyClass[], students: Map<string, WeeklyStudent>, config: AcademyConfig, filter: PlanFilter): ShownClass[] {
  const places = (c: WeeklyClass): WeeklyPlace[] => {
    if (!filter.types.length) return c.students;
    if (c.kind === 'tournament') return c.students.filter((p) => filter.types.includes(students.get(p.student_id)?.batch_type ?? ''));
    return filter.types.includes(c.batch_type ?? '') ? c.students : [];
  };
  const order = new Map(config.levels.map((l) => [l.number, l.sort_order]));
  const at = (n: number | null): number => (n === null ? NaN : order.get(n) ?? n);
  const fits = (c: WeeklyClass): boolean =>
    (!filter.coach || (filter.coach === COACH_NEEDED ? coachNeeded(c) : c.coach_id === filter.coach))
    && (filter.level == null || (at(c.level_from) <= at(filter.level) && at(filter.level) <= at(c.level_to)));
  return classes.filter(fits).map((cls) => ({ cls, places: places(cls) })).filter((s) => s.places.length > 0);
}

// ── What a class counts ──────────────────────────────────────────────────────

export type PlanUnit = 'classes' | 'students' | 'seats';

const largest = (c: WeeklyClass, config: AcademyConfig): number => findBatchType(config, c.batch_type)?.max_size ?? 0;

/** The students of the fullest of the four weeks; can be more than the seats when the largest size was lowered later. */
export const fullestWeek = (c: WeeklyClass): number => Math.max(0, ...WEEK_BITS.map((b) => inWeek(c.students, b)));
/** Free places of a weekly class: the largest size minus its fullest week. A tournament has none. */
export const freeSeats = (c: WeeklyClass, config: AcademyConfig): number =>
  (c.kind === 'tournament' ? 0 : Math.max(0, largest(c, config) - fullestWeek(c)));

/** One class in the chosen unit, for a week and for a month. Students are places, not different people. */
export function valueOf(s: ShownClass, unit: PlanUnit, config: AcademyConfig): { week: number; month: number } {
  if (unit === 'students') return { week: s.places.length, month: s.places.reduce((n, p) => n + weeksIn(p.weeks), 0) };
  if (unit === 'seats') {
    const runs = s.cls.kind === 'tournament' ? [] : WEEK_BITS.filter((b) => inWeek(s.cls.students, b));
    return { week: freeSeats(s.cls, config), month: runs.reduce((n, b) => n + Math.max(0, largest(s.cls, config) - inWeek(s.cls.students, b)), 0) };
  }
  return { week: 1, month: monthOf(s.places) };
}

export interface WeekMonth { week: number; month: number }
export interface PlanTotals extends WeekMonth {
  /** By weekday, 0 = Monday. */
  days: WeekMonth[];
}

export function totalsOf(shown: ShownClass[], unit: PlanUnit, config: AcademyConfig): PlanTotals {
  const out: PlanTotals = { week: 0, month: 0, days: WEEKDAYS.map(() => ({ week: 0, month: 0 })) };
  for (const s of shown) {
    const v = valueOf(s, unit, config);
    for (const sum of [out, out.days[s.cls.weekday]]) {
      sum.week += v.week;
      sum.month += v.month;
    }
  }
  return out;
}

// ── The rows ─────────────────────────────────────────────────────────────────

export const ROW_SIZES = [30, 60, 90, 120, 180] as const;
/** The row reaches from `from` up to (not with) `to`, in minutes of the day. `own`: no row of the academy holds this start. */
export interface PlanRow { from: number; to: number; own: boolean }

const tournamentStarts = (config: AcademyConfig): number[] =>
  (config.tournaments.enabled === false || config.tournaments.sunday_enabled === false ? [] : config.tournaments.sunday_slots.map(toMinutes));

/**
 * All start times of the week in use, one below the other. `size` null = the academy's own start times; else a row every `size`
 * minutes from the opening time of each window. Windows "only with permission" count as open. A Sunday without regular classes gives
 * only the rows of its tournaments. A class that starts in no row gets one of its own, so nothing is ever hidden.
 */
export function rowsOf(config: AcademyConfig, classes: WeeklyClass[], size: number | null = null): PlanRow[] {
  const reach = new Map<number, number>();                     // start -> how far the row reaches at most
  const add = (from: number, step: number): void => { reach.set(from, Math.max(reach.get(from) ?? 0, from + step)); };
  const sunday = tournamentStarts(config);
  for (let d = 0; d < 7; d++) {
    const regular = d < 6 || teachesOnSunday(config);
    for (const w of dayWindows(config, d, true)) {
      const step = size ?? w.slot_step_minutes ?? config.slot_step_minutes;
      const last = toMinutes(w.closes) - (size === null ? config.class_minutes : 1);
      for (let t = toMinutes(w.opens); t <= last; t += step) {
        if (regular || (size !== null && sunday.some((x) => t <= x && x < t + step))) add(t, step);
      }
    }
  }
  const holds = (t: number): boolean => [...reach].some(([from, to]) => from <= t && t < to);
  for (const t of sunday) if (size === null || !holds(t)) add(t, size ?? config.slot_step_minutes);

  const cut = (starts: PlanRow[]): PlanRow[] => {
    const sorted = [...starts].sort((a, b) => a.from - b.from);
    return sorted.map((r, i) => ({ ...r, to: Math.min(r.to, sorted[i + 1]?.from ?? 24 * 60) }));
  };
  const rows = cut([...reach].map(([from, to]) => ({ from, to, own: false })));
  const alone = new Set(classes.filter((c) => c.students.length).map((c) => toMinutes(c.start)).filter((t) => !rows.some((r) => r.from <= t && t < r.to)));
  return cut([...rows, ...[...alone].map((t) => ({ from: t, to: t + (size ?? config.slot_step_minutes), own: true }))]);
}

/** No opening window of this weekday holds the whole class, from start to end. */
export function outsideHours(c: WeeklyClass, config: AcademyConfig): boolean {
  const from = toMinutes(c.start);
  return !dayWindows(config, c.weekday, true).some((w) => toMinutes(w.opens) <= from && from + c.minutes <= toMinutes(w.closes));
}

// ── The boxes ────────────────────────────────────────────────────────────────

export interface PlanCell {
  weekday: number;
  /** closed: no opening window covers the row. empty: open, no class starts here. */
  state: 'closed' | 'empty' | 'classes';
  classes: ShownClass[];
  /** In the chosen unit, for a week. */
  value: number;
  /** One strip for each batch type (the academy's order), the tournaments last with type null. */
  strips: { type: string | null; value: number }[];
  /** A longer class of an earlier row still runs here. It is no number and is not counted. */
  tail: boolean;
  coachNeeded: boolean;
  outside: boolean;
}

/** One line for each row, with its seven boxes (index = weekday, 0 = Monday) and the number of the row. */
export function cellsOf(rows: PlanRow[], shown: ShownClass[], unit: PlanUnit, config: AcademyConfig): { row: PlanRow; value: number; cells: PlanCell[] }[] {
  const sunday = tournamentStarts(config);
  const place = new Map(config.batch_types.map((b) => [b.code, b.sort_order]));
  const last = (type: string | null): number => (type === null ? Infinity : place.get(type) ?? 1e6);
  const inRow = (r: PlanRow, minute: number): boolean => r.from <= minute && minute < r.to;
  const open = (r: PlanRow, d: number): boolean => (d < 6 || teachesOnSunday(config)
    ? dayWindows(config, d, true).some((w) => toMinutes(w.opens) < r.to && r.from < toMinutes(w.closes))
    : sunday.some((t) => inRow(r, t)));
  return rows.map((row) => {
    const cells = WEEKDAYS.map((_, weekday): PlanCell => {
      const day = shown.filter((s) => s.cls.weekday === weekday);
      const here = day.filter((s) => inRow(row, toMinutes(s.cls.start)));
      const byType = new Map<string | null, number>();
      for (const s of here) {
        const type = s.cls.kind === 'tournament' ? null : s.cls.batch_type;
        byType.set(type, (byType.get(type) ?? 0) + valueOf(s, unit, config).week);
      }
      const strips = [...byType].map(([type, value]) => ({ type, value })).sort((a, b) => (last(a.type) === last(b.type) ? 0 : last(a.type) - last(b.type)));
      return {
        weekday, classes: here, strips,
        state: here.length ? 'classes' : open(row, weekday) ? 'empty' : 'closed',
        value: strips.reduce((n, x) => n + x.value, 0),
        tail: day.some((s) => toMinutes(s.cls.start) < row.from && row.from < toMinutes(s.cls.start) + s.cls.minutes),
        coachNeeded: here.some((s) => coachNeeded(s.cls)),
        outside: here.some((s) => outsideHours(s.cls, config)),
      };
    });
    return { row, cells, value: cells.reduce((n, c) => n + c.value, 0) };
  });
}

// ── Covered ──────────────────────────────────────────────────────────────────

export interface StudentWeek {
  student: WeeklyStudent;
  /** Classes a month of the times that count. */
  given: number;
  /** Classes a month of times that wait for a coach or for a new time. */
  waiting: number;
  /** covered: exactly the monthly number. over: more. no_number: there is no monthly number to reach. */
  state: 'covered' | 'short' | 'over' | 'no_number' | 'on_break';
}
export interface Coverage {
  covered: number;
  /** Everybody who counts: without the students on a break. */
  of: number;
  students: StudentWeek[];
}

/** Who has exactly their monthly number. Only the filter by batch type changes it, never coach or level. */
export function coverageOf(classes: WeeklyClass[], students: WeeklyStudent[], types: string[] = []): Coverage {
  const given = new Map<string, number>(), waiting = new Map<string, number>();
  for (const c of classes) {
    for (const p of c.students) {
      const sum = coachNeeded(c) || p.needs_new_time ? waiting : given;
      sum.set(p.student_id, (sum.get(p.student_id) ?? 0) + weeksIn(p.weeks));
    }
  }
  const rows = students.filter((s) => !types.length || types.includes(s.batch_type ?? '')).map((student): StudentWeek => {
    const has = given.get(student.id) ?? 0, need = student.monthly ?? 0;
    const state = student.on_break ? 'on_break' : need <= 0 ? 'no_number' : has === need ? 'covered' : has > need ? 'over' : 'short';
    return { student, given: has, waiting: waiting.get(student.id) ?? 0, state };
  });
  return { covered: rows.filter((r) => r.state === 'covered').length, of: rows.filter((r) => r.state !== 'on_break').length, students: rows };
}

// ── Days a week from the monthly number ──────────────────────────────────────

export interface WeekNeed {
  /** Classes a month on Sundays with a tournament (0 to 4). */
  sundays: number;
  /** Whole weekly days. */
  days: number;
  /** Classes a month of one more day with fewer weeks (0 = none): 1 = 0.25, 2 = 0.50, 3 = 0.75. */
  rest: number;
}

/** The monthly number as a week: minus the Sundays the student plays, divided by four, and the rest. */
export function weekNeed(monthly: number, playsOnSunday: boolean): WeekNeed {
  const sundays = playsOnSunday ? Math.min(4, Math.max(0, monthly)) : 0;
  const left = Math.max(0, monthly - sundays);
  return { sundays, days: Math.floor(left / 4), rest: left % 4 };
}

/** "2 days a week", "Sunday + 1 day a week", "2 days + 1 day with 0.50 a week"; "" without a number. */
export function weekNeedText(n: WeekNeed): string {
  const parts: string[] = [];
  if (n.sundays) parts.push(n.sundays === 4 ? 'Sunday' : `Sunday with ${(n.sundays / 4).toFixed(2)}`);
  if (n.days) parts.push(`${n.days} ${n.days === 1 ? 'day' : 'days'}`);
  if (n.rest) parts.push(`1 day with ${(n.rest / 4).toFixed(2)}`);
  return parts.length ? `${parts.join(' + ')} a week` : '';
}

// ── A proposal in numbers ────────────────────────────────────────────────────

export interface PlanSummary {
  students: number;
  covered: number;
  /** … when the proposed second coach of the short students is taken too. */
  covered_with_second_coach: number;
  /** Students who need a time with fewer weeks: the number without their Sundays is no multiple of 4. */
  half_times: number;
  classes_week: number;
  classes_month: number;
}

export function summaryOf(plan: WeeklyPlan, students: WeeklyStudent[]): PlanSummary {
  const { covered, of, students: rows } = coverageOf(plan.classes, students);
  const short = new Map(plan.short.map((s) => [s.student_id, s]));
  const sundays = new Map<string, number>();
  for (const c of plan.classes) if (c.kind === 'tournament') for (const p of c.students) sundays.set(p.student_id, (sundays.get(p.student_id) ?? 0) + weeksIn(p.weeks));
  const helped = rows.filter((r) => {
    const more = short.get(r.student.id)?.second_coach ?? [];
    return r.state === 'short' && more.length > 0 && r.given + more.reduce((n, p) => n + weeksIn(p.weeks), 0) === r.student.monthly;
  });
  const counted = plan.classes.filter((c) => c.students.length);
  return {
    students: of, covered, covered_with_second_coach: covered + helped.length,
    half_times: rows.filter((r) => r.state !== 'on_break' && Math.max(0, (r.student.monthly ?? 0) - (sundays.get(r.student.id) ?? 0)) % 4 > 0).length,
    classes_week: counted.length, classes_month: counted.reduce((n, c) => n + monthOf(c.students), 0),
  };
}

// ── A trial run: a proposal as one month (17 file, section 16) ───────────────

/** What `try_month` in scheduler/app/engine_v2/weekly_trial.py answers: numbers only. Refused = the checks found a fault of the program, so
 *  there is no month and nothing but the first five fields. */
export interface RuleLine { rule: string; name: string; kind: 'hard' | 'needs_ok' | 'soft'; classes: number; times?: number; coaches?: number }
export interface TrialReport {
  month: string;
  plan: string;                                                     // the proposal it was made from
  refused: boolean;
  faults: number;
  seconds: number;
  students?: { in_week: number; complete: number; short: number; no_dates: number; unknown: number };
  dates?: { given: number; of: number };
  classes?: { written: number; moved: number; sundays: number; students_moved: number };
  left_out?: Record<string, { classes: number; seats: number }>;    // by the rule, or "too_few"
  problems?: { kind: 'lost' | 'missing' | 'choice' | 'over' | 'no_coach'; why: string | null; count: number }[];
  rules?: RuleLine[];
  changes?: { on_top: number; substitutes: number; without_class: number; aside: Record<string, number> };
  last?: { plan: string; same_plan: boolean; before: number; now: number; new: number; gone: number; known: number } | null;
  warnings?: ('empty_month' | 'much_left_out' | 'much_emptier' | 'much_different')[];
}

// ── The saved month and the trial month side by side (step L3e) ──────────────

/** What two seats of one student on one date have in common. sunday_coach: the coach of a tournament is chosen for each Sunday. */
export const PAIR_KINDS = ['same', 'time', 'coach', 'both', 'sunday_coach', 'only_old', 'only_new'] as const;
export type PairKind = (typeof PAIR_KINDS)[number];
/** A weekday, a start and a coach, and on how many dates of the month. */
export interface UsualTime {
  weekday: number;
  start: string;
  /** null: nobody yet, a tournament, or (coach_gone) somebody the app no longer knows. */
  coach_id: string | null;
  coach_gone?: boolean;
  sunday: boolean;
  dates: number;
}
export interface StudentCompared {
  student_id: string;
  /** The monthly number that counts in this month: less after a break or a late start, 0 when away for all of it. */
  number: number;
  old: number;
  new: number;
  /** Classes up to the monthly number that the new month does not give any more. */
  loses: number;
  /** false: the proposal has no time for them. */
  in_week: boolean;
  /** Why dates of their week are missing in the new month: a reason of the maker, or the rule that left a class out. */
  why: Record<string, number>;
  pairs: Partial<Record<PairKind, number>>;
  times: { old: UsualTime[]; new: UsualTime[] };
}
export interface MonthSide { classes: number; seats: number; complete: number; short: number }
export interface Comparison {
  saved: { built_at: string | null; published: boolean };
  /** Who loses the most first. */
  students: StudentCompared[];
  /** Students of the engine the app has no id for: they are in the totals, not in the list. */
  no_id: number;
  pairs: Record<PairKind, number>;
  totals: { number: number; old: MonthSide; new: MonthSide };
  /** Seats that are left out on both sides; holiday: dates a holiday cancelled in the saved month, they are owed there. */
  not_compared: { compensation: { old: number; new: number }; extra: { old: number; new: number }; left: { old: number; new: number }; left_students: number; holiday: number };
  old_rules: RuleLine[];
}
/** What the page gets. side_by_side: null = the month was refused; saved: null = this month was never built, so there is nothing to compare. */
export type TrialResult = TrialReport & { side_by_side: Comparison | { saved: null } | null };
