/**
 * Absolute Schedule, the tab: everything it decides, without React and without a request, so it can be tested
 * (server/lib/weeklyPlanPage.test.ts). The numbers themselves are in shared/weeklyPlan.ts and nowhere else.
 */
import type { AcademyConfig } from '../../../shared/academyConfig';
import type { SavedClass } from '../../../shared/weeklyChange';
import type { PlanRow, ShortReason, StudentWeek, WeeklyClass, WeeklyPlan, WeeklyStudent } from '../../../shared/weeklyPlan';

// ── What the server answers (GET /api/weekly-plan) ───────────────────────────

export interface PlanStudent extends WeeklyStudent { code: string | null; name: string; level: number | null }
export interface PlanAnswer {
  /** proposal: the week is only a plan, classes are made the old way. on: the months follow it (step L6). */
  mode: string;
  revision: number;
  /** The saved week, empty until a proposal is taken over, and the revision of each of its classes (also of those that begin later). */
  week: SavedClass[];
  revisions: Record<string, number>;
  /** accepted_at: it became the saved week. */
  proposal: { id: string; made_at: string; plan: WeeklyPlan; accepted_at: string | null } | null;
  last_search: { id: string; state: 'running' | 'ok' | 'failed'; message: string | null; started_at: string; finished_at: string | null } | null;
  /** The data has changed since the proposal; also true when there is no proposal yet. */
  out_of_date: boolean;
  students: PlanStudent[];
  coaches: { id: string; name: string; active: boolean }[];
  batches: { id: string; name: string }[];
  config: AcademyConfig;
}

// ── What the page does next, and what it shows ───────────────────────────────

/** What this window is doing itself: asking for a search, or waiting for the engine to wake up. */
export type Busy = 'asking' | 'waking' | null;

/**
 * After every answer. poll: ask again in 3 seconds. search: ask for a search by itself, once for the same data (`asked`: this window
 * has done so since the data last changed). rest: only the shared change counters bring news.
 */
export function nextStep(a: PlanAnswer, asked: boolean, busy: Busy): 'poll' | 'search' | 'rest' {
  if (a.last_search?.state === 'running') return 'poll';
  if (a.out_of_date && !asked && !busy && a.students.some((s) => !s.on_break)) return 'search';
  return 'rest';
}

/** How long to wait before a request that failed is repeated. */
const REPEAT_MS = [5_000, 10_000, 20_000, 40_000, 60_000];
/**
 * The change counters report a change only once, so a request that failed on the way must be repeated or the window stays old. `done`:
 * repeats since the last success or the last change of the data. null: enough, now only the next change, a click, or somebody who
 * comes back to the window asks again.
 */
export const repeatIn = (done: number): number | null => REPEAT_MS[done] ?? null;
/** A search the app asked for by itself is repeated only when the question did not get through; an answer of the engine is an answer. */
export const searchNotAsked = (status: number): boolean => status === 0 || status === 429;

export interface PageState {
  body: 'loading' | 'error' | 'searching' | 'waking' | 'failed' | 'none' | 'empty' | 'plan';
  /** Above a proposal that is shown. */
  note: 'searching' | 'waking' | 'old' | 'failed' | null;
}

/** "A new one is being searched" is said only when a search really runs. A week on the screen, saved or proposed, is never taken away. */
export function pageState(a: PlanAnswer | null, error: boolean, busy: Busy): PageState {
  if (!a) return { body: error ? 'error' : 'loading', note: null };
  const saved = a.week.length > 0;
  if (!saved && !a.students.some((s) => !s.on_break)) return { body: 'empty', note: null };
  const running = a.last_search?.state === 'running' || busy === 'asking';
  const now = running ? 'searching' as const : busy === 'waking' ? 'waking' as const : null;
  const failed = a.last_search?.state === 'failed';
  if (!a.proposal && !saved) return { body: now ?? (failed ? 'failed' : 'none'), note: null };
  return { body: 'plan', note: now ?? (failed ? 'failed' : a.out_of_date ? 'old' : null) };
}

// ── Colours ──────────────────────────────────────────────────────────────────

/** The step of the heatmap, 1 to 4 (--cm-heat-1 …). A largest number under 3 counts as 3: one class alone is no hot spot. */
export const heatStep = (n: number, largest: number): number => Math.min(4, Math.max(1, Math.ceil((4 * n) / Math.max(3, largest))));

/** A larger gap stands before this row (morning, evening): the row above ended earlier, and more than `gap` minutes lie between the two starts. */
export const gapBefore = (above: { from: number; to: number } | undefined, row: { from: number }, gap: number): boolean =>
  !!above && row.from > Math.max(above.to, above.from + gap);

/** The colour of each batch type: its place among all types of the academy, hidden ones too, so hiding one moves no colour. The ninth and later are neutral. */
export function typeColours(config: Pick<AcademyConfig, 'batch_types'>): Map<string, string> {
  return new Map([...config.batch_types].sort((a, b) => a.sort_order - b.sort_order || a.code.localeCompare(b.code))
    .map((b, i) => [b.code, i < 8 ? `var(--cm-chart-${i + 1})` : NEUTRAL]));
}
export const NEUTRAL = 'var(--cm-heat-none)';

// ── Words ────────────────────────────────────────────────────────────────────

/** Why a search failed. The server's sentence can end with "Search again.": the page has a button for that. */
export const failText = (message: string | null | undefined): string => message?.replace(/\s*Search again\.$/, '') || 'The last search did not finish.';

/** Why a student is not covered. undefined: the proposal knows no reason. Without a class they came later; with one (`placed`) something changed since. */
export function reasonText(reason: ShortReason | undefined, state: StudentWeek['state'], placed = false): string {
  if (state === 'over') return 'The fixed week gives more classes than the monthly quota.';
  if (state === 'no_number') return 'There is no monthly quota to reach. Set one in the student profile or in Settings.';
  switch (reason) {
    case 'no_time': return 'The times of this student give too few days a week. Ask the family for another day.';
    case 'no_coach': return 'No coach of this level works at enough of these times.';
    case 'no_seat': return 'Coaches of this level work at these times, but they are full.';
    case 'no_data': return 'A student ID, batch type, level or class times are missing in the profile.';
    default: return placed ? 'The monthly quota or the times of this student have changed since this proposal. The next search looks again.' : 'This student is not in the proposal yet. The next search includes them.';
  }
}

/** "4 of 8, 4 missing", "14 of 12, 2 too many". */
export function countText(w: StudentWeek): string {
  const need = w.student.monthly ?? 0;
  if (w.state === 'no_number') return `${w.given} a month`;
  if (w.state === 'covered' || w.state === 'on_break') return `${w.given} of ${need}`;
  return `${w.given} of ${need}, ${w.state === 'over' ? `${w.given - need} too many` : `${need - w.given} missing`}`;
}

/** The monthly quota most of these students have, and how many have another one. A student without any quota has not "another": the list "not covered" names them. */
export function usualQuota(students: WeeklyStudent[]): { quota: number | null; others: number } {
  const count = new Map<number, number>();
  for (const s of students) if (s.monthly) count.set(s.monthly, (count.get(s.monthly) ?? 0) + 1);
  const [top] = [...count].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  return top ? { quota: top[0], others: [...count.values()].reduce((n, x) => n + x, 0) - top[1] } : { quota: null, others: 0 };
}

/** The students who play a tournament in this week: their Sunday counts towards the monthly quota. */
export const playersOf = (classes: WeeklyClass[]): Set<string> =>
  new Set(classes.filter((c) => c.kind === 'tournament').flatMap((c) => c.students.map((s) => s.student_id)));

// ── The heatmap ──────────────────────────────────────────────────────────────

/** A box is known by its weekday and the start of its row, so it stays chosen when the week is loaded again. */
export const boxKey = (weekday: number, row: Pick<PlanRow, 'from'>): string => `${weekday}_${row.from}`;

/** The next box in the direction of an arrow key; closed boxes are jumped over. null: there is none. */
export function nextBox(open: (string | null)[][], from: string, key: string): string | null {
  const step = ({ ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] } as Record<string, [number, number]>)[key];
  if (!step) return null;
  let r = open.findIndex((line) => line.includes(from));
  if (r < 0) return null;
  let c = open[r].indexOf(from);
  for (;;) {
    r += step[0];
    c += step[1];
    if (r < 0 || c < 0 || r >= open.length || c >= open[r].length) return null;
    if (open[r][c]) return open[r][c];
  }
}

/** The address of the tab, with a student marked. */
export const weeklyLink = (studentId?: string | null): string => `/schedule/attention?section=weekly${studentId ? `&student=${encodeURIComponent(studentId)}` : ''}`;
