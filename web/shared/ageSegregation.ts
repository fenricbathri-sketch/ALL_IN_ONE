/**
 * Tournament Age Segregation (Group K, docs/features/10 §4 items 2.2–2.3): exact age from the date of birth, and the
 * Under 7 … Under 30 categories with overlapping eligibility. Pure functions, used by the server
 * (web/server/routes/ageSegregation.ts) and by the page (K4), so both always agree.
 *
 *  - Age is never stored anywhere: it is worked out from date_of_birth every time, against the date asked for.
 *  - Dates are calendar strings 'YYYY-MM-DD', compared by their year / month / day numbers — never through a
 *    UTC-midnight Date (the ±1 day drift the brief warns about in India).
 *  - There is no "Open" category: someone aged 30 or more on the cutoff date is in none of them.
 */
import { daysInMonth, parseYmd } from './coachAttendance';

/** The youngest and the oldest category: Under 7 … Under 30 (24 categories). */
export const AGE_CATEGORY_MIN = 7;
export const AGE_CATEGORY_MAX = 30;
export const AGE_CATEGORIES: number[] = Array.from({ length: AGE_CATEGORY_MAX - AGE_CATEGORY_MIN + 1 }, (_, i) => AGE_CATEGORY_MIN + i);
export const categoryLabel = (n: number) => `Under ${n}`;

/** A date of birth is realistic when today's age is 2 … 100 (both included). */
export const MIN_VALID_AGE = 2;
export const MAX_VALID_AGE = 100;

/**
 * exact          — Under N when 0 ≤ exact age on the cutoff date < N (the default).
 * calendar_year  — Under N when the birth year ≥ Y − N, Y = the cutoff date's year (= age on 31 Dec of Y − 1 is < N).
 */
export type EligibilityRule = 'exact' | 'calendar_year';
export const ELIGIBILITY_RULES: EligibilityRule[] = ['exact', 'calendar_year'];
export const RULE_LABEL: Record<EligibilityRule, string> = {
  exact: 'Exact age on the cutoff date',
  calendar_year: 'Calendar year (1 January rule)',
};

/**
 * Whole years from dobYmd to referenceDateYmd, by the calendar:
 *   age = ref.year − dob.year, minus 1 if ref's month / day comes before dob's month / day.
 * A 29 February birthday counts on 1 March in a year without 29 February (28 Feb is still before it).
 * Negative when the person was born after the reference date; null when either date is not a real 'YYYY-MM-DD' date.
 */
export function calculateExactAge(dobYmd: string, referenceDateYmd: string): number | null {
  const dob = parseYmd(dobYmd);
  const ref = parseYmd(referenceDateYmd);
  if (!dob || !ref) return null;
  let age = ref.y - dob.y;
  if (ref.m < dob.m || (ref.m === dob.m && ref.d < dob.d)) age -= 1;
  return age;
}

export type DobProblem = 'missing' | 'invalid' | 'future' | 'too_young' | 'too_old';
export const DOB_PROBLEM_TEXT: Record<DobProblem, string> = {
  missing: 'No date of birth',
  invalid: 'Not a valid date',
  future: 'Date of birth is in the future',
  too_young: `Younger than ${MIN_VALID_AGE} — check the year`,
  too_old: `Older than ${MAX_VALID_AGE} — check the year`,
};

/** Today's age when the date of birth is usable (problem null); otherwise why not (age null) — "Missing / Invalid DOB". */
export type DobCheck = { ok: true; age: number; problem: null } | { ok: false; age: null; problem: DobProblem };
const bad = (problem: DobProblem): DobCheck => ({ ok: false, age: null, problem });

export function checkDob(dob: unknown, todayYmd: string): DobCheck {
  if (dob === null || dob === undefined || (typeof dob === 'string' && dob.trim() === '')) return bad('missing');
  if (typeof dob !== 'string' || !parseYmd(dob)) return bad('invalid');
  const age = calculateExactAge(dob, todayYmd);
  if (age === null) throw new Error(`Not a date: ${todayYmd}`);
  if (dob > todayYmd) return bad('future');
  if (age < MIN_VALID_AGE) return bad('too_young');
  if (age > MAX_VALID_AGE) return bad('too_old');
  return { ok: true, age, problem: null };
}

/**
 * The youngest category the student may play in, or null for none. Eligibility only grows with N (a student in Under 10
 * is also in Under 11 … Under 30), so a student's categories are eligibleFrom … 30.
 * Someone not yet born on the cutoff date is in no category, under either rule.
 */
export function eligibleFrom(dobYmd: string, cutoffYmd: string, rule: EligibilityRule = 'exact'): number | null {
  const ageOnCutoff = calculateExactAge(dobYmd, cutoffYmd);
  if (ageOnCutoff === null || ageOnCutoff < 0) return null;
  const need = rule === 'calendar_year' ? parseYmd(cutoffYmd)!.y - parseYmd(dobYmd)!.y : ageOnCutoff + 1;
  const from = Math.max(AGE_CATEGORY_MIN, need);
  return from <= AGE_CATEGORY_MAX ? from : null;
}

/** Every category the student may play in, youngest first (each once). */
export function categoriesFor(dobYmd: string, cutoffYmd: string, rule: EligibilityRule = 'exact'): number[] {
  const from = eligibleFrom(dobYmd, cutoffYmd, rule);
  return from === null ? [] : AGE_CATEGORIES.filter((n) => n >= from);
}

export const inCategory = (s: { eligible_from: number | null }, n: number) => s.eligible_from !== null && n >= s.eligible_from && n <= AGE_CATEGORY_MAX;

export interface AgeOptions {
  /** The academy's date today (live age). */
  today: string;
  /** Eligibility cutoff date (defaults to the tournament date, which defaults to today). */
  cutoff: string;
  rule: EligibilityRule;
}

export type AgedStudent<T> = T & {
  /** Age today. */
  age: number;
  /** Age on the cutoff date (negative = born after it). */
  age_on_cutoff: number;
  /** Youngest category, or null for none. */
  eligible_from: number | null;
};
export type DobIssue<T> = T & { problem: DobProblem; problem_text: string };

export interface Segregation<T> {
  /** Distinct students given. */
  total: number;
  valid: AgedStudent<T>[];
  invalid: DobIssue<T>[];
  /** Under 7 … Under 30, each with its number of students. */
  categories: { n: number; label: string; count: number }[];
}

/**
 * Splits a roster into students with a usable date of birth (with today's age, age on the cutoff and their youngest
 * category) and the rest (missing / invalid DOB, with the reason). A student listed twice counts once.
 */
export function segregate<T extends { student_id: string; date_of_birth: string | null }>(roster: T[], o: AgeOptions): Segregation<T> {
  if (!parseYmd(o.today) || !parseYmd(o.cutoff)) throw new Error('today and cutoff must be YYYY-MM-DD dates');
  const seen = new Set<string>();
  const valid: AgedStudent<T>[] = [];
  const invalid: DobIssue<T>[] = [];
  for (const s of roster) {
    if (seen.has(s.student_id)) continue;
    seen.add(s.student_id);
    const c = checkDob(s.date_of_birth, o.today);
    if (c.problem !== null) {
      invalid.push({ ...s, problem: c.problem, problem_text: DOB_PROBLEM_TEXT[c.problem] });
      continue;
    }
    const dob = s.date_of_birth as string;
    valid.push({ ...s, age: c.age as number, age_on_cutoff: calculateExactAge(dob, o.cutoff)!, eligible_from: eligibleFrom(dob, o.cutoff, o.rule) });
  }
  return {
    total: seen.size,
    valid,
    invalid,
    categories: AGE_CATEGORIES.map((n) => ({ n, label: categoryLabel(n), count: valid.filter((s) => inCategory(s, n)).length })),
  };
}

/* ---- what the page needs on top (K4) -------------------------------------------------------------------------- */

export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const pad2 = (n: number) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' from the three pickers; a day the month does not have becomes its last day (31 → 28 February). */
export const ymdFromParts = (y: number, m: number, d: number): string => `${y}-${pad2(m)}-${pad2(Math.min(d, daysInMonth(y, m)))}`;

/** "01 Jan 2027"; anything that is not a real date is shown as it is. */
export function shortDateOf(ymd: string): string {
  const p = parseYmd(ymd);
  return p ? `${pad2(p.d)} ${MONTH_NAMES[p.m - 1].slice(0, 3)} ${p.y}` : ymd;
}

export interface AgeCluster<T> {
  n: number;
  label: string;
  /** Everyone who may play in this category (the younger groups included). */
  eligible: number;
  /** Those whose youngest category this is — each student is in exactly one cluster's list. */
  newcomers: T[];
}

export interface Clusters<T> {
  /** Under 7 … the last category that anyone newly joins, in order. */
  clusters: AgeCluster<T>[];
  /** The categories after those add nobody: from this one to Under 30 the same `eligible` students (null = none left). */
  same: { from: number; eligible: number } | null;
  /** In no category: 30 or older on the cutoff date, or not born yet on it. */
  none: T[];
}

/** The students as ordered "Under N" clusters, without repeating anyone. */
export function clustersOf<T extends { eligible_from: number | null }>(valid: T[]): Clusters<T> {
  const last = valid.reduce((n, s) => (s.eligible_from !== null && s.eligible_from > n ? s.eligible_from : n), 0);
  let eligible = 0;
  const clusters = AGE_CATEGORIES.filter((n) => n <= last).map((n) => {
    const newcomers = valid.filter((s) => s.eligible_from === n);
    eligible += newcomers.length;
    return { n, label: categoryLabel(n), eligible, newcomers };
  });
  return {
    clusters,
    same: last && last < AGE_CATEGORY_MAX ? { from: last + 1, eligible } : null,
    none: valid.filter((s) => s.eligible_from === null),
  };
}
