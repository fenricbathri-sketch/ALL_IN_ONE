/**
 * Coach Attendance & Performance (Group K, docs/features/10 §4 items 1.3–1.4): the exact formulas, as pure functions.
 * Used by the server (web/server/routes/coachAttendance.ts) and by the Coach Profile screens (K2), so the page
 * recalculates the same numbers the API sends after an admin verifies a class.
 *
 * Dates are calendar strings 'YYYY-MM-DD' everywhere. Day arithmetic uses Date.UTC on the year / month / day numbers
 * only — never `new Date('YYYY-MM-DD')` in local time (the ±1 day drift the brief warns about in India).
 */

import { STANDARD_BATCH_TYPES } from './academyConfig';
import { levelLabel, levelRank, levelText, removedMark } from './levels';

export type CoachAttStatus = 'PRESENT' | 'ABSENT' | 'PENDING' | 'CANCELLED';
export type CoachAttSource = 'SCHEDULE_SYNC' | 'STUDENT_INFERRED' | 'ADMIN_VERIFIED';
export type ClassOrigin = 'REGULAR' | 'EXTRA';

export const COACH_ATT_STATUSES: CoachAttStatus[] = ['PRESENT', 'ABSENT', 'PENDING', 'CANCELLED'];

export interface CoachAttStudent {
  id: string | null;
  name: string;
  code: string | null;
  /** A make-up ("C") student in this class. */
  makeup: boolean;
}

export interface CoachAttendanceRow {
  id: string;
  coach_id: string | null;
  schedule_session_id: string | null;
  session_key: string | null;
  class_date: string;
  month: string;
  start_time: string;
  end_time: string | null;
  coach_name_snapshot: string;
  class_type_snapshot: string | null;
  class_type_code: string | null;
  level_snapshot: string | null;
  level_number: number | null;
  batch_or_student_snapshot: { title?: string | null; batch_label?: string | null; students?: CoachAttStudent[] };
  is_tournament: boolean;
  class_origin: ClassOrigin;
  status: CoachAttStatus;
  status_source: CoachAttSource;
  student_attendance_summary: { present?: number; expected?: number; label?: string | null; hint?: string | null; cancel_reason?: string | null;
    /** set on the class of a coach on break / leave whose class was handed over (BREAK_HANDOVER Part 6.1) */
    leave?: 'break' | 'short_leave' | null; cover_coach?: string | null; cover_coach_id?: string | null } | null;
  notes: string | null;
  verified_by: string | null;
  verified_at: string | null;
}

/** The counts and formulas of one period (month or week). Percentages are null when S_reg = 0 (show "N/A", never 0%). */
export interface CoachAttendanceSummary {
  /** REGULAR classes not cancelled = P_reg + A_reg + U_reg */
  S_reg: number;
  P_reg: number;
  A_reg: number;
  U_reg: number;
  C_reg: number;
  /** EXTRA classes not cancelled */
  E_total: number;
  /** EXTRA classes PRESENT */
  E_conducted: number;
  /** EXTRA classes CANCELLED (shown in the Cancelled tab; never counted anywhere else) */
  E_cancelled: number;
  attendance_pct: number | null;
  absence_pct: number | null;
  /** P_reg + E_conducted */
  total_conducted: number;
  /** distinct dates with at least one REGULAR class ABSENT */
  leave_days: number;
  /** every class of the period, cancelled included */
  classes: number;
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Strict calendar date: 'YYYY-MM-DD' that exists (no 2026-02-30). */
export function parseYmd(ymd: unknown): { y: number; m: number; d: number } | null {
  if (typeof ymd !== 'string') return null;
  const mt = DATE_RE.exec(ymd);
  if (!mt) return null;
  const y = Number(mt[1]), m = Number(mt[2]), d = Number(mt[3]);
  if (m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return null;
  return { y, m, d };
}

export const isYmd = (s: unknown): s is string => parseYmd(s) !== null;
export const isMonth = (s: unknown): s is string => typeof s === 'string' && MONTH_RE.test(s);

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

const fromUtc = (t: number) => {
  const x = new Date(t);
  return `${x.getUTCFullYear()}-${pad2(x.getUTCMonth() + 1)}-${pad2(x.getUTCDate())}`;
};

export function addDaysYmd(ymd: string, n: number): string {
  const p = parseYmd(ymd);
  if (!p) throw new Error(`Not a date: ${ymd}`);
  return fromUtc(Date.UTC(p.y, p.m - 1, p.d + n));
}

/** 0 = Sunday … 6 = Saturday */
export function weekdayOf(ymd: string): number {
  const p = parseYmd(ymd);
  if (!p) throw new Error(`Not a date: ${ymd}`);
  return new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
}

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${t.getUTCFullYear()}-${pad2(t.getUTCMonth() + 1)}`;
}

export function monthRange(month: string): { from: string; to: string } {
  if (!isMonth(month)) throw new Error(`Not a month: ${month}`);
  const [y, m] = month.split('-').map(Number);
  return { from: `${month}-01`, to: `${month}-${pad2(daysInMonth(y, m))}` };
}

/**
 * Owner default CQ3 (docs/features/10 §3): weeks run Sunday–Saturday. One constant, so a different week start is a
 * one-line change (docs/OPEN_QUESTIONS.md: the Schedule's Week view starts on Monday).
 */
export const WEEK_STARTS_ON = 0;

/** The week (Sunday–Saturday) containing a date. */
export function weekRange(ymd: string, weekStartsOn = WEEK_STARTS_ON): { from: string; to: string } {
  const back = (weekdayOf(ymd) - weekStartsOn + 7) % 7;
  const from = addDaysYmd(ymd, -back);
  return { from, to: addDaysYmd(from, 6) };
}

/** Months a date range touches, in order. */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let m = from.slice(0, 7); m <= to.slice(0, 7); m = addMonths(m, 1)) out.push(m);
  return out;
}

export { academyToday } from './zone';

/** round(x, 1) for a ratio of whole numbers, exact at the .x5 boundaries (no binary-float surprises). */
function pct1(numerator: number, denominator: number): number {
  return Math.round((numerator * 1000) / denominator) / 10;
}
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/**
 * The 100% full-month baseline (brief 1.4):
 *   Attendance_Pct = round(((S_reg − A_reg) / S_reg) × 100, 1), clamped to [0, 100]; N/A (null) when S_reg = 0.
 *   Absence_Pct    = round((A_reg / S_reg) × 100, 1), clamped to [0, 100]; N/A (null) when S_reg = 0.
 * EXTRA classes never enter S_reg or A_reg: they cannot lift the percentage above 100% or hide a regular absence.
 */
export function summarize(rows: Pick<CoachAttendanceRow, 'class_date' | 'class_origin' | 'status'>[]): CoachAttendanceSummary {
  let P_reg = 0, A_reg = 0, U_reg = 0, C_reg = 0, E_total = 0, E_conducted = 0, E_cancelled = 0;
  const leave = new Set<string>();
  for (const r of rows) {
    if (r.class_origin === 'EXTRA') {
      if (r.status === 'CANCELLED') E_cancelled++;
      else {
        E_total++;
        if (r.status === 'PRESENT') E_conducted++;
      }
      continue;
    }
    // REGULAR (and anything unknown is treated as regular, never silently dropped)
    if (r.status === 'PRESENT') P_reg++;
    else if (r.status === 'ABSENT') {
      A_reg++;
      leave.add(r.class_date);
    } else if (r.status === 'CANCELLED') C_reg++;
    else U_reg++;
  }
  const S_reg = P_reg + A_reg + U_reg;
  return {
    S_reg, P_reg, A_reg, U_reg, C_reg, E_total, E_conducted, E_cancelled,
    attendance_pct: S_reg === 0 ? null : clamp(pct1(S_reg - A_reg, S_reg), 0, 100),
    absence_pct: S_reg === 0 ? null : clamp(pct1(A_reg, S_reg), 0, 100),
    total_conducted: P_reg + E_conducted,
    leave_days: leave.size,
    classes: rows.length,
  };
}

/**
 * BREAK_HANDOVER_BUILD_PROMPT Part 6.2 — three numbers per coach, kept apart:
 *   absolute  Absolute Attendance: ONLY the coach's own regular classes (attendance_pct above). Cover / extra classes never
 *             enter it; a class handed over because of their own break / leave is an absence ("Absent (Break)").
 *   additional  +N Additional / Cover classes taken (EXTRA, PRESENT); cover = the ones handed to them from another coach.
 *   total     (own taken + additional taken) / the month's baseline (their regular classes when the month was first
 *             published), × 100 — may pass 100 % (sky blue). No baseline → null.
 */
export interface AttendanceMetrics {
  absolute_pct: number | null;
  own_taken: number;
  own_scheduled: number;
  additional_taken: number;
  additional_planned: number;
  cover_taken: number;
  cover_planned: number;
  baseline: number | null;
  total_taken: number;
  total_pct: number | null;
  break_absent: number;
  leave_absent: number;
}

type MetricRow = Pick<CoachAttendanceRow, 'class_date' | 'class_origin' | 'status' | 'session_key' | 'student_attendance_summary'>;

export const coverKey = (sessionKey: string | null | undefined, classDate: string) => `${sessionKey || ''}|${String(classDate).slice(0, 10)}`;

export function attendanceMetrics(rows: MetricRow[], baseline: number | null | undefined, coverKeys: Set<string> = new Set()): AttendanceMetrics {
  const s = summarize(rows);
  let cover_taken = 0, cover_planned = 0, break_absent = 0, leave_absent = 0;
  for (const r of rows) {
    const leave = r.student_attendance_summary?.leave;
    if (r.class_origin === 'REGULAR' && r.status === 'ABSENT' && leave === 'break') break_absent++;
    if (r.class_origin === 'REGULAR' && r.status === 'ABSENT' && leave === 'short_leave') leave_absent++;
    if (r.class_origin === 'EXTRA' && r.status !== 'CANCELLED' && coverKeys.has(coverKey(r.session_key, r.class_date))) {
      cover_planned++;
      if (r.status === 'PRESENT') cover_taken++;
    }
  }
  const base = baseline && baseline > 0 ? baseline : null;
  const total_taken = s.P_reg + s.E_conducted;
  return {
    absolute_pct: s.attendance_pct, own_taken: s.P_reg, own_scheduled: s.S_reg,
    additional_taken: s.E_conducted, additional_planned: s.E_total, cover_taken, cover_planned,
    baseline: base, total_taken, total_pct: base === null ? null : pct1(total_taken, base),
    break_absent, leave_absent,
  };
}

/** "90%", "87.5%" or "N/A" */
export const formatPct = (p: number | null): string => (p === null ? 'N/A' : `${Number.isInteger(p) ? p : p.toFixed(1)}%`);

export const inRange = (ymd: string, from: string, to: string) => ymd >= from && ymd <= to;

export interface WeekSummary {
  week: number;
  from: string;
  to: string;
  summary: CoachAttendanceSummary;
}

/**
 * Week 1 … Week n of a month (Sunday–Saturday rows of the calendar, clipped to the month): Week 1 runs from the 1st to
 * the first Saturday. A month has 4 to 6 such weeks; every week is listed, even an empty one.
 */
export function weekBreakdown(rows: Pick<CoachAttendanceRow, 'class_date' | 'class_origin' | 'status'>[], month: string, weekStartsOn = WEEK_STARTS_ON): WeekSummary[] {
  const { from, to } = monthRange(month);
  const weeks: WeekSummary[] = [];
  let start = from;
  let n = 1;
  while (start <= to) {
    const wEnd = weekRange(start, weekStartsOn).to;
    const end = wEnd < to ? wEnd : to;
    weeks.push({ week: n, from: start, to: end, summary: summarize(rows.filter((r) => inRange(r.class_date, start, end))) });
    start = addDaysYmd(end, 1);
    n++;
  }
  return weeks;
}

export interface DistributionBucket {
  key: string;
  label: string;
  /** classes not cancelled */
  scheduled: number;
  regular: number;
  extra: number;
  /** PRESENT, regular + extra */
  conducted: number;
}

function bucketize(rows: CoachAttendanceRow[], keyOf: (r: CoachAttendanceRow) => { key: string; label: string; order: number }): DistributionBucket[] {
  const map = new Map<string, DistributionBucket & { order: number }>();
  for (const r of rows) {
    if (r.status === 'CANCELLED') continue;
    const k = keyOf(r);
    const b = map.get(k.key) || { key: k.key, label: k.label, order: k.order, scheduled: 0, regular: 0, extra: 0, conducted: 0 };
    b.scheduled++;
    if (r.class_origin === 'EXTRA') b.extra++;
    else b.regular++;
    if (r.status === 'PRESENT') b.conducted++;
    map.set(k.key, b);
  }
  return [...map.values()].sort((a, b) => a.order - b.order || a.label.localeCompare(b.label)).map(({ order: _o, ...b }) => b);
}

/**
 * Class distribution (brief 1.6 C): by class type — the academy's own names, as captured with each class (never
 * hard-coded here) — and by level. Tournaments are their own bucket. Cancelled classes are left out.
 * typeOrder: the codes of the academy's batch types in its own order (none given = the Clevermate standard's).
 */
export function classDistribution(rows: CoachAttendanceRow[], typeOrder: string[] = STANDARD_BATCH_TYPES.map((b) => b.code)): { byType: DistributionBucket[]; byLevel: DistributionBucket[] } {
  return {
    byType: bucketize(rows, (r) => {
      if (r.is_tournament) return { key: 'tournament', label: 'Tournament', order: 90 };
      if (!r.class_type_code) return { key: 'other', label: r.class_type_snapshot || 'Other', order: 99 };
      const i = typeOrder.indexOf(r.class_type_code);
      return { key: r.class_type_code, label: r.class_type_snapshot || r.class_type_code, order: i < 0 ? 50 : i };
    }),
    byLevel: bucketize(rows, (r) =>
      // the Settings order; a level removed since keeps its classes here, marked "(removed)" (owner 2026-12-22)
      r.level_number ? { key: `L${r.level_number}`, label: `${r.level_snapshot ? levelText(r.level_snapshot) : levelLabel(r.level_number)}${removedMark(r.level_number)}`, order: levelRank(r.level_number) }
                     : { key: 'none', label: r.level_snapshot || 'No level', order: 99 }),
  };
}

/** Drawer tabs (brief 1.5): which rows each tab shows. */
export type DrawerTab = 'all' | 'present' | 'absent' | 'pending' | 'extra' | 'cancelled';
export function drawerFilter<T extends CoachAttendanceRow>(rows: T[], tab: DrawerTab): T[] {
  switch (tab) {
    case 'present': return rows.filter((r) => r.status === 'PRESENT');
    case 'absent': return rows.filter((r) => r.status === 'ABSENT');
    case 'pending': return rows.filter((r) => r.status === 'PENDING');
    case 'extra': return rows.filter((r) => r.class_origin === 'EXTRA');
    case 'cancelled': return rows.filter((r) => r.status === 'CANCELLED');
    default: return rows;
  }
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "Tue, 08 Dec 2026" (brief 1.5), built from the date's own numbers — never through a time zone. */
export function dayLabelOf(ymd: string): string {
  const p = parseYmd(ymd);
  if (!p) return ymd;
  return `${WEEKDAYS[weekdayOf(ymd)]}, ${pad2(p.d)} ${MONTHS[p.m - 1].slice(0, 3)} ${p.y}`;
}

/** "December 2026" */
export function monthLabelOf(month: string): string {
  if (!isMonth(month)) return month;
  return `${MONTHS[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`;
}

/** "Dec 1 – Dec 7, 2026" · "Dec 28, 2026 – Jan 3, 2027" */
export function rangeLabelOf(from: string, to: string): string {
  const a = parseYmd(from), b = parseYmd(to);
  if (!a || !b) return `${from} – ${to}`;
  const short = (x: { m: number; d: number }) => `${MONTHS[x.m - 1].slice(0, 3)} ${x.d}`;
  return a.y === b.y ? `${short(a)} – ${short(b)}, ${b.y}` : `${short(a)}, ${a.y} – ${short(b)}, ${b.y}`;
}

/** The month a week "belongs" to: the one holding its middle day (4 of its 7 days). */
export const monthOfWeek = (weekFrom: string): string => addDaysYmd(weekFrom, 3).slice(0, 7);

/** Classes that are on the timetable (not cancelled), regular and extra together. */
export const heldCount = (s: Pick<CoachAttendanceSummary, 'S_reg' | 'E_total'>): number => s.S_reg + s.E_total;
