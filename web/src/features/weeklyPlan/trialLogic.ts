/**
 * Absolute Schedule, "Try as a month" (step L3e; docs/features/17_absolute_weekly_schedule.md, section 16): everything the view decides,
 * without React and without a request, so it can be tested (server/lib/weeklyPlanTrial.test.ts). May import only shared/ and logic.ts:
 * anything that leads to display.ts loads fonts, which Node cannot. Weekdays here: 0 = Monday, as in shared/weeklyPlan.ts.
 */
import { clock12, WEEKDAYS } from '../../../shared/academyConfig';
import type { Comparison, PairKind, RuleLine, ShortReason, StudentCompared, TrialReport, TrialResult, UsualTime } from '../../../shared/weeklyPlan';
import { reasonText } from './logic';

const many = (n: number, one: string, more = `${one}s`): string => `${n} ${n === 1 ? one : more}`;
const classes = (n: number): string => many(n, 'class', 'classes');
const dates = (n: number): string => many(n, 'date');

// ── Who stands where ─────────────────────────────────────────────────────────

export interface Groups { loses: StudentCompared[]; short: StudentCompared[]; changed: StudentCompared[]; same: StudentCompared[] }
/** What makes no difference: another coach on a Sunday is normal, the maker chooses one for each date. */
const NO_DIFFERENCE: PairKind[] = ['same', 'sunday_coach'];

/** Each student once, the first that fits: loses a class, is still short, something else changed, nothing changed. The order of the server stays. */
export function groupsOf(students: StudentCompared[]): Groups {
  const out: Groups = { loses: [], short: [], changed: [], same: [] };
  for (const s of students) {
    const differs = Object.entries(s.pairs).some(([kind, n]) => n > 0 && !NO_DIFFERENCE.includes(kind as PairKind));
    out[s.loses > 0 ? 'loses' : s.new < s.number ? 'short' : differs ? 'changed' : 'same'].push(s);
  }
  return out;
}
/** No difference at all between the two months (some students can still be short, in both). */
export const noDifference = (pairs: Comparison['pairs']): boolean => Object.entries(pairs).every(([kind, n]) => !n || NO_DIFFERENCE.includes(kind as PairKind));

/** The green line. A Sunday has another coach on many dates, or none yet: that is no difference, but it is not hidden. */
export function noDifferenceText(pairs: Comparison['pairs']): string {
  const sundays = pairs.sunday_coach;
  return `No difference: every student has the same dates, times and coaches in both months${sundays ? `, except the coach of a Sunday tournament (${many(sundays, 'seat')}), who is chosen for each date` : ''}.`;
}

// ── The life of a trial run ──────────────────────────────────────────────────

export interface TrialAnswer { status: 'queued' | 'running' | 'completed' | 'failed'; result: TrialResult | null; error: string | null }
/** rest: nothing runs. The next five: the app goes on by itself. The others: it has ended without a report, only a person starts it again. */
export type RunState = 'rest' | 'starting' | 'queued' | 'running' | 'waking' | 'lost' | 'failed' | 'forgotten' | 'no_proposal' | 'old_proposal' | 'forbidden';
export const goesOn = (state: RunState): boolean => ['starting', 'queued', 'running', 'waking', 'lost'].includes(state);

/**
 * What a request that did not work means. lost: it did not get through, ask again. waking: the engine sleeps, ask again. Everything else
 * is an answer. `asking`: for the answer of a task. Then an error of the server itself can be over in a moment; a start is not repeated
 * after one. 502 with the code engine_refused is an answer too: the same question gets it again.
 */
export function failureOf(status: number, code: string | undefined, asking: boolean): Exclude<RunState, 'rest' | 'starting' | 'queued' | 'running'> {
  if (status === 0 || status === 408 || status === 429) return 'lost';
  if (status === 503 || status === 504) return 'waking';
  if (status === 401 || status === 403) return 'forbidden';
  if (status === 404) return 'forgotten';
  if (status === 409) return code === 'proposal_old' ? 'old_proposal' : 'no_proposal';
  return asking && status >= 500 && code !== 'engine_refused' ? 'lost' : 'failed';
}

/** Why a report no longer shows how it is now. null: it still does. `moved`: a counter has moved since its trial run was started. */
export function oldBecause(report: Pick<TrialReport, 'plan'>, proposal: string | undefined, outOfDate: boolean, moved: boolean): 'newer' | 'changed' | null {
  if (proposal && report.plan !== proposal) return 'newer';
  return outOfDate || moved ? 'changed' : null;
}

// ── Words: one student ───────────────────────────────────────────────────────

/** The sign and the colour only repeat what the words say. */
export interface Headline { sign: string; text: string; tone: 'danger' | 'warning' | 'success' | 'neutral' }
export function headline(s: StudentCompared): Headline {
  const gains = Math.min(s.new, s.number) - Math.min(s.old, s.number), missing = s.number - s.new;
  if (s.loses > 0) return { sign: '−', text: `Loses ${classes(s.loses)}`, tone: 'danger' };
  if (missing > 0) return { sign: '!', text: gains > 0 ? `Gains ${classes(gains)}, ${missing} still missing` : `Still ${missing} missing`, tone: 'warning' };
  if (gains > 0) return { sign: '+', text: `Gains ${classes(gains)}`, tone: 'success' };
  return { sign: '', text: 'Same number of classes', tone: 'neutral' };
}
/** "12 before, 8 now, monthly quota 12" */
export const numbersText = (s: StudentCompared): string => `${s.old} before, ${s.new} now, monthly quota ${s.number}`;

const DIFFERENCE: [PairKind, string][] = [
  ['time', 'at another time'], ['coach', 'with another coach'], ['both', 'at another time with another coach'],
  ['only_old', 'only in the saved month'], ['only_new', 'only in the trial month'],
];
/** What is different, counted in dates: "4 dates at another time". Empty: nothing. */
export const differencesText = (s: StudentCompared): string =>
  DIFFERENCE.filter(([kind]) => s.pairs[kind]).map(([kind, text]) => `${dates(s.pairs[kind]!)} ${text}`).join(', ');

const sameTime = (a: UsualTime, b: UsualTime): boolean =>
  a.weekday === b.weekday && a.start === b.start && a.coach_id === b.coach_id && !!a.coach_gone === !!b.coach_gone && a.sunday === b.sunday && a.dates === b.dates;
/** The weekly times that are on one side only, and those on both. The same time on 4 dates and on 3 is a difference. */
export function timesApart(s: Pick<StudentCompared, 'times'>): { old: UsualTime[]; new: UsualTime[]; both: UsualTime[] } {
  const left = [...s.times.old], added: UsualTime[] = [], both: UsualTime[] = [];
  for (const t of s.times.new) {
    const i = left.findIndex((o) => sameTime(o, t));
    if (i < 0) added.push(t);
    else both.push(...left.splice(i, 1));
  }
  return { old: left, new: added, both };
}
/** "Tuesday 6:00 PM, Coach A, 4 dates". `name`: the coach's name, or a neutral word for somebody the academy no longer has. */
export function timeLine(t: UsualTime, name: (id: string) => string): string {
  const who = t.sunday ? 'tournament' : t.coach_gone ? 'a coach who has left' : t.coach_id ? name(t.coach_id) : 'no coach yet';
  return `${WEEKDAYS[t.weekday]} ${clock12(t.start)}, ${who}, ${dates(t.dates)}`;
}

// ── Words: why ───────────────────────────────────────────────────────────────

/** Why a date of the fixed week has no class in the trial month: the reasons of the maker. */
const LOST: Record<string, string> = {
  holiday: 'a holiday', coach_away: 'the coach is away', closed_day: 'the academy is closed', too_few: 'too few players for a tournament',
  class_moved: 'the class was moved to another date', no_longer_fits: 'a date that was chosen no longer fits',
};
/** The rules by which the checks leave out a class or a seat. Words for the page: the engine's own name of a rule is the second choice. */
const RULES: Record<string, string> = {
  ACADEMY_CLOSED: 'the academy is closed', BATCH_TYPE_MATCH: 'two batch types in one class', BATCH_TYPE_REQUIRED: 'no batch type', CLASS_SIZE: 'the class is too full',
  COACH_ACTIVE: 'the coach is not active', COACH_NO_OVERLAP: 'the coach has another class at that time', COACH_ON_LEAVE: 'the coach is away', COACH_QUALIFIED: 'the coach does not teach this level',
  COACH_WORKING_HOURS: 'outside the hours of the coach', ENDS_BY_CLOSING: 'ends after closing time', LEVEL_ISOLATED: 'a level that is taught alone', LEVEL_KNOWN: 'no level',
  LEVEL_MIX: 'levels too far apart', PAST_CLASS: 'the date is over', SLOT_ALLOWED: 'not a start time of the academy', STUDENT_ACTIVE_DATES: 'before the student starts or after they leave',
  STUDENT_MONTHLY_COUNT: 'above the monthly quota', STUDENT_ONE_A_DAY: 'two classes of the student at the same time', STUDENT_ON_BREAK: 'the student is on a break', STUDENT_WINDOW: 'outside the times of the student',
  SUNDAY_TOURNAMENTS_ONLY: 'Sundays are for tournaments',
};
/** Never the code of a rule: a rule this page does not know keeps its name from the report, else a neutral sentence. */
export function causeText(why: string | null, rules: Pick<RuleLine, 'rule' | 'name'>[] = []): string {
  if (!why) return 'no reason given';
  const name = rules.find((r) => r.rule === why)?.name;
  return LOST[why] ?? RULES[why] ?? (name ? `the rule “${name}”` : 'a rule of the academy');
}
/** The codes of rules a report brings names for. */
export const namesIn = (report: TrialResult): RuleLine[] => [...(report.rules ?? []), ...(comparisonIn(report)?.old_rules ?? [])];

/**
 * Why a student has fewer classes than their monthly quota. `reason`: what the proposal says about them, only when the report was made
 * from the proposal that is on the screen. Dates that fell away are named first; when they do not explain all of it, the week does.
 */
export function whyText(s: StudentCompared, reason: ShortReason | undefined, rules: Pick<RuleLine, 'rule' | 'name'>[] = []): string {
  const fell = Object.entries(s.why).filter(([, n]) => n > 0);
  const known = fell.reduce((sum, [, n]) => sum + n, 0), missing = s.number - s.new;
  if (missing <= 0) return '';
  const out = fell.length ? [`Not possible: ${fell.map(([why, n]) => `${dates(n)} (${causeText(why, rules)})`).join(', ')}.`] : [];
  if (!s.in_week) out.push('The fixed week has no time for this student yet.');
  else if (known < missing && !reason) out.push('The fixed week gives fewer classes than the monthly quota.');
  if (reason && (known < missing || !s.in_week)) out.push(reasonText(reason, 'short'));
  return out.join(' ');
}

// ── Words: the whole month ───────────────────────────────────────────────────

const WARNING: Record<NonNullable<TrialReport['warnings']>[number], string> = {
  empty_month: 'The trial month has no class at all, although the fixed week has some.',
  much_left_out: 'The checks left out many classes of the trial month. Look at the rules below.',
  much_emptier: 'Much emptier than the last time this month was tried.',
  much_different: 'Very different from the last time this month was tried.',
};
export const warningTexts = (r: TrialReport): string[] => (r.warnings ?? []).map((w) => WARNING[w] ?? 'Something about this trial month looks unusual.');

/** What the trial month could not do, and what was left out of it: without this it would look clean only because classes are gone. */
export function openPoints(r: TrialResult): string[] {
  const rules = namesIn(r);
  const problems = (r.problems ?? []).map(({ kind, why, count }) => {
    switch (kind) {
      case 'lost': return `${dates(count)} without a class: ${causeText(why, rules)}`;
      case 'missing': return `${many(count, 'weekly time')} with fewer dates than planned`;
      case 'choice': return `${many(count, 'chosen date')} no longer possible`;
      case 'over': return `${many(count, 'student')} with more dates than the monthly quota`;
      case 'no_coach': return `${many(count, 'Sunday tournament')} without a coach`;
      default: return `${count} other open points`;
    }
  });
  const left = Object.entries(r.left_out ?? {}).map(([rule, n]) =>
    `Left out: ${[n.classes && classes(n.classes), n.seats && many(n.seats, 'seat')].filter(Boolean).join(' and ')}, ${causeText(rule, rules)}`);
  return [...left, ...problems];
}

export interface RulePair { rule: string; name: string; kind: RuleLine['kind']; old: number; new: number }
const KINDS: RuleLine['kind'][] = ['hard', 'needs_ok', 'soft'];
/** The same rules asked about both months; what was found in one only has a 0 in the other. The strictest first. */
export function rulePairs(now: RuleLine[], before: RuleLine[]): RulePair[] {
  const out = new Map<string, RulePair>();
  for (const [side, lines] of [['old', before], ['new', now]] as const) {
    for (const r of lines) {
      const key = `${r.rule} ${r.kind}`, line = out.get(key) ?? { rule: r.rule, name: r.name, kind: r.kind, old: 0, new: 0 };
      line[side] += r.classes;
      out.set(key, line);
    }
  }
  return [...out.values()].sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || a.name.localeCompare(b.name));
}
export const ruleKindText = (kind: RuleLine['kind']): string => ({ hard: 'Must not happen', needs_ok: 'Needs an OK', soft: 'Better not' })[kind] ?? 'Rule';

/** What is in neither number, and why. Only what there is. Seats, not classes: a tournament with 12 players is 12. */
export function notComparedTexts(c: Comparison, r: TrialReport): string[] {
  const n = c.not_compared, aside = Object.values(r.changes?.aside ?? {}).reduce((sum, x) => sum + x, 0);
  const pair = (x: { old: number; new: number }) => `${x.old} in the saved month, ${x.new} in the trial month`;
  return [
    n.compensation.old + n.compensation.new > 0 && `Seats of students who make a class up: ${pair(n.compensation)}.`,
    n.extra.old + n.extra.new > 0 && `Seats in extra tournaments: ${pair(n.extra)}.`,
    n.left.old + n.left.new > 0 && `Seats of ${many(n.left_students, 'student')} who left: ${pair(n.left)}.`,
    n.holiday > 0 && `${many(n.holiday, 'seat')} of the saved month cancelled by a holiday: owed and given later.`,
    c.no_id > 0 && `${many(c.no_id, 'student')} the app no longer knows: in the numbers, not in the lists.`,
    aside > 0 && `${many(aside, 'single change')} of the saved month: made for its classes, so not put on the trial month.`,
    (r.changes?.without_class ?? 0) > 0 && `${many(r.changes!.without_class, 'single change')} without a class in the trial month.`,
  ].filter((x): x is string => !!x);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** The engine writes "2026-12-29 10:15 AM" in the academy's time. Taken apart by hand: a browser may not read that form. */
export function builtText(text: string | null): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](.+))?$/.exec(text?.trim() ?? '');
  if (!m || !MONTHS[Number(m[2]) - 1]) return text?.trim() ?? '';
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}${m[4] ? `, ${m[4].replace(/^0(\d:)/, '$1')}` : ''}`;
}

/** The comparison, when there is one: not for a refused month, and not for one that was never built. */
export function comparisonIn(r: TrialResult | null): Comparison | null {
  const c = r?.side_by_side;
  return c && c.saved ? (c as Comparison) : null;
}
