/**
 * Changing the saved week in the tab (step L4b; docs/features/17_absolute_weekly_schedule.md, section 18): everything it decides, without
 * React and without a request (server/lib/weeklyChangePage.test.ts). What fits is never decided here: the server's check says it.
 */
import { fromMinutes, startTimes, toMinutes, usableBatchTypes, type AcademyConfig } from '../../../shared/academyConfig';
import { problemText, type Allowed, type ChangeProblem, type ChangeResult, type ChangeWords, type SavedClass, type WeeklyChange } from '../../../shared/weeklyChange';
import { coverageOf, weeksIn, type SecondCoachPlace, type WeeklyClass, type WeeklyPlan, type WeeklyStudent } from '../../../shared/weeklyPlan';

// ── What a person is about to change ─────────────────────────────────────────

/** Into which class: one that is there (its key), a new one, or a new tournament. '' = not chosen yet. */
export const NEW = 'new', NEW_TOURNAMENT = 'tournament';
export interface Target {
  weekday: number;
  start: string;
  into: string;
  batch_type: string;
  coach_id: string;
  /** Only for a tournament: a regular class is as long as Settings say. */
  minutes: number;
}
export type Draft =
  | ({ kind: 'add'; student_id: string; weeks: number; /** the time it takes the place of, '' = none */ replaces: string } & Target)
  | ({ kind: 'move'; class_id: string; time_id: string; student_id: string; weeks: number } & Target)
  | { kind: 'weeks' | 'on'; class_id: string; time_id: string; student_id: string; weeks: number }
  | { kind: 'delete'; class_id: string; time_id: string; student_id: string }
  | { kind: 'class'; class_id: string; tournament: boolean; weekday: number; start: string; minutes: number; coach_id: string }
  | { kind: 'delete_class'; class_id: string };

/** Without `seen` and `allow`: those belong to the look at the week, not to what is wanted. */
type Bare<T> = T extends unknown ? Omit<T, 'seen' | 'allow' | 'from'> : never;
export type Wanted = Bare<WeeklyChange>;

const target = (t: Target): Extract<Wanted, { op: 'add' }>['class'] | null => {
  if (!t.into || !t.start) return null;
  if (t.into === NEW_TOURNAMENT) return { kind: 'tournament', batch_type: null, weekday: t.weekday, start: t.start, minutes: t.minutes, coach_id: null };
  if (t.into !== NEW) return { class_id: t.into };
  return t.coach_id && t.batch_type ? { kind: 'regular', batch_type: t.batch_type, weekday: t.weekday, start: t.start, coach_id: t.coach_id } : null;
};

/** What is sent. null: something is still to be chosen, or nothing is different. `week`: the week on the screen. */
export function wanted(d: Draft, week: SavedClass[], mustReplace = false): Wanted | null {
  switch (d.kind) {
    case 'add': {
      const cls = target(d);
      return cls && d.student_id && d.weeks && (d.replaces || !mustReplace)
        ? { op: 'add', class: cls, students: [{ student_id: d.student_id, weeks: d.weeks, ...(d.replaces ? { replaces: d.replaces } : {}) }] } : null;
    }
    case 'move': {
      const cls = target(d);
      if (!cls || !d.weeks || ('class_id' in cls && cls.class_id === d.class_id)) return null;
      return { op: 'add', class: cls, students: [{ student_id: d.student_id, weeks: d.weeks, replaces: d.time_id }] };
    }
    case 'weeks': {
      const now = placeOf(week, d.time_id)?.weeks;
      return d.weeks && d.weeks !== now ? { op: 'weeks', time_id: d.time_id, weeks: d.weeks } : null;
    }
    case 'on': return { op: 'on', time_id: d.time_id };
    case 'delete': return { op: 'delete', time_ids: [d.time_id] };
    case 'delete_class': return { op: 'delete_class', class_id: d.class_id };
    case 'class': {
      const c = week.find((x) => x.key === d.class_id);
      const more = {
        ...(d.weekday !== c?.weekday ? { weekday: d.weekday } : {}), ...(d.start !== c?.start ? { start: d.start } : {}),
        ...(d.tournament && d.minutes !== c?.minutes ? { minutes: d.minutes } : {}), ...(!d.tournament && d.coach_id && d.coach_id !== c?.coach_id ? { coach_id: d.coach_id } : {}),
      };
      return d.start && Object.keys(more).length ? { op: 'class', class_id: d.class_id, ...more } : null;
    }
  }
}

/** A student in a class: stays the same when the time gets another id. */
export const placeKey = (p: { class_id: string; student_id: string }): string => `${p.class_id} ${p.student_id}`;

/** The class card the form belongs to; null: it stands above the cards. */
export const hostOf = (d: Draft): string | null => (d.kind === 'add' ? null : d.class_id);

export const placeOf = (week: SavedClass[], timeId: string): { weeks: number; student_id: string } | undefined =>
  week.flatMap((c): { time_id: string; weeks: number; student_id: string }[] => [...c.students, ...c.off]).find((p) => p.time_id === timeId);

// ── What can be chosen ───────────────────────────────────────────────────────

/** The start times of a weekday: the academy's own, those of the Sunday tournaments, and every time at which a class starts already. */
export function startsOn(config: AcademyConfig, weekday: number, week: WeeklyClass[]): string[] {
  const sunday = weekday === 6 && config.tournaments.enabled !== false && config.tournaments.sunday_enabled !== false ? config.tournaments.sunday_slots : [];
  return [...new Set([...startTimes(config, weekday, true), ...sunday, ...week.filter((c) => c.weekday === weekday).map((c) => c.start)])].sort();
}
/** The start a class gets that is added in this box of the heatmap: the first start time in its row, else the row's own. */
export const startIn = (starts: string[], row: { from: number; to: number }): string =>
  starts.find((s) => row.from <= toMinutes(s) && toMinutes(s) < row.to) ?? fromMinutes(row.from);

/** The classes that start then, those of the student's own batch type first. */
export const classesAt = (week: SavedClass[], weekday: number, start: string, type: string | null): SavedClass[] =>
  week.filter((c) => c.weekday === weekday && c.start === start)
    .sort((a, b) => Number(b.batch_type === type) - Number(a.batch_type === type) || b.students.length - a.students.length);

/** A day, a time or a student was chosen again: a class that does not start then any more is not "into" any more. */
export function settle<T extends Target>(t: T, week: SavedClass[]): T {
  return t.into && t.into !== NEW && !(t.into === NEW_TOURNAMENT && t.weekday === 6) && !classesAt(week, t.weekday, t.start, null).some((c) => c.key === t.into) ? { ...t, into: '' } : t;
}

/** The same place in the newest week: a changed time gets another id, but a student stands only once in a class. */
const sameTime = (timeId: string, was: SavedClass[], now: SavedClass[]): { time_id: string; weeks: number; on: boolean } | undefined => {
  const cls = was.find((c) => [...c.students, ...c.off].some((p) => p.time_id === timeId)), student = placeOf(was, timeId)?.student_id;
  const today = now.find((c) => c.key === cls?.key);
  const on = today?.students.find((p) => p.student_id === student), off = today?.off.find((p) => p.student_id === student);
  return on ? { time_id: on.time_id, weeks: on.weeks, on: true } : off && { time_id: off.time_id, weeks: off.weeks, on: false };
};
/**
 * "Look again": the form on the newest week (`was`: the week it was filled in on). What the person chose stays; what they left alone becomes
 * what it is now, so nobody's change is taken back unasked. null: what the form is about is gone, there is nothing left to save.
 */
export function rebind(d: Draft, was: SavedClass[], now: SavedClass[]): Draft | null {
  const cls = d.kind === 'add' ? undefined : now.find((c) => c.key === d.class_id);
  if (d.kind !== 'add' && !cls) return null;
  const weeks = (mine: number, timeId: string, newest: number): number => (mine === placeOf(was, timeId)?.weeks ? newest : mine);
  switch (d.kind) {
    case 'add': {
      // It can also have been chosen after the week had loaded again; and a time that is off has nothing to give up
      const t = d.replaces ? sameTime(d.replaces, now, now) ?? sameTime(d.replaces, was, now) : undefined;
      return settle({ ...d, replaces: t?.on ? t.time_id : '' }, now);
    }
    case 'delete_class': return d;
    case 'class': {
      const before = was.find((c) => c.key === d.class_id);
      return {
        ...d, weekday: d.weekday === before?.weekday ? cls!.weekday : d.weekday, start: d.start === before?.start ? cls!.start : d.start,
        minutes: d.minutes === before?.minutes ? cls!.minutes : d.minutes, coach_id: d.coach_id === (before?.coach_id ?? '') ? cls!.coach_id ?? '' : d.coach_id,
      };
    }
    default: {
      const t = sameTime(d.time_id, was, now);
      if (!t || (d.kind !== 'delete' && t.on !== (d.kind !== 'on'))) return null;
      if (d.kind === 'delete') return { ...d, time_id: t.time_id };
      const next = { ...d, time_id: t.time_id, weeks: weeks(d.weeks, d.time_id, t.weeks) };
      return next.kind === 'move' ? settle(next, now) : next;
    }
  }
}

/** The weeks of one more time for a student who has `missing` classes a month too few (section 15: 0.25, 0.50, 0.75). */
export const weeksFor = (missing: number): number => (missing === 1 ? 1 : missing === 2 ? 5 : missing === 3 ? 7 : 15);

/** The coach who has most of this student's classes, '' without one. */
export function coachOf(week: WeeklyClass[], studentId: string): string {
  const sum = new Map<string, number>();
  for (const c of week) for (const p of c.students) if (c.coach_id && p.student_id === studentId) sum.set(c.coach_id, (sum.get(c.coach_id) ?? 0) + weeksIn(p.weeks));
  return [...sum].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
}

/** A new time for a student, filled in as far as it is known. `at`: where the person was looking. */
export function newTime(config: AcademyConfig, week: SavedClass[], student: WeeklyStudent | undefined, at: Partial<Target> = {}): Extract<Draft, { kind: 'add' }> {
  const has = student ? coverageOf(week, [student]).students[0] : undefined;
  const missing = (student?.monthly ?? 0) - (has?.given ?? 0) - (has?.waiting ?? 0);
  return {
    kind: 'add', student_id: student?.id ?? '', weeks: weeksFor(missing), replaces: '', weekday: 0, start: '', into: '', minutes: config.class_minutes,
    batch_type: student?.batch_type ?? usableBatchTypes(config)[0]?.code ?? '', coach_id: student ? coachOf(week, student.id) : '', ...at,
  };
}
/** A time the search proposed with a second coach. Its class has another name in the saved week: the same day, start, coach and type. */
export function fromProposal(p: SecondCoachPlace, week: SavedClass[], type: string | null): Partial<Target> & { weeks: number } {
  const same = week.find((c) => c.weekday === p.weekday && c.start === p.start && c.coach_id === p.coach_id && c.batch_type === type);
  return { weekday: p.weekday, start: p.start, coach_id: p.coach_id, into: same?.key ?? NEW, weeks: p.weeks };
}

/** The week of this student is full (plan rule 3): one more time only in the place of another one. */
export function isFull(week: SavedClass[], student: WeeklyStudent | undefined): boolean {
  if (!student?.monthly) return false;
  const [w] = coverageOf(week, [student]).students;
  return w.given + w.waiting >= student.monthly;
}

// ── What the check says ──────────────────────────────────────────────────────

export interface ProblemLine { key: string; override: ChangeProblem['override']; text: string }

const ABOUT_MANY = new Set(['STUDENT_WINDOW', 'SLOT_ALLOWED']);
/** In words, each sentence once. The same thing about many students becomes one line with their names. */
export function problemLines(problems: ChangeProblem[], words: ChangeWords): ProblemLine[] {
  const many = new Map<string, ChangeProblem[]>();
  for (const p of problems) {
    const key = ABOUT_MANY.has(p.rule) ? `${p.rule} ${p.value} ${p.override}` : `${p.rule} ${p.student_id} ${p.coach_id} ${p.value} ${p.override}`;
    many.set(key, [...(many.get(key) ?? []), p]);
  }
  const lines = [...many].map(([key, [first, ...more]]): ProblemLine => {
    const name = (id: string | null) => (id && words.student(id)?.name) || 'a student';
    if (!more.length || !ABOUT_MANY.has(first.rule)) return { key, override: first.override, text: problemText(first, words) };
    const names = [first, ...more].map((p) => name(p.student_id)).join(', ').replace(/, ([^,]*)$/, ' and $1');
    return { key, override: first.override, text: problemText(first, { ...words, student: () => ({ name: names, batch_type: null }) }).replace(' is not free', ' are not free') };
  });
  return lines.filter((l, i) => lines.findIndex((x) => x.text === l.text) === i);
}

/** The reason goes to every problem that needs one, as big as it is now: to what the person saw, and to nothing else. */
export const reasonsFor = (problems: ChangeProblem[], reason: string): Allowed[] => (reason.trim()
  ? problems.filter((p) => p.override === 'with_reason').map(({ rule, student_id, coach_id, value, amount }) => ({ rule, student_id, coach_id, value, amount, reason: reason.trim() })) : []);

export const mayBeSaved = (problems: ChangeProblem[], reason: string): boolean =>
  !problems.some((p) => p.override === 'never') && (reason.trim() !== '' || !problems.some((p) => p.override === 'with_reason'));

/** The week with this change in it. */
export const weekAfter = (week: SavedClass[], r: Pick<ChangeResult, 'before' | 'after'>): SavedClass[] => {
  const gone = new Set([...r.before, ...r.after].map((c) => c.key));
  return [...week.filter((c) => !gone.has(c.key)), ...r.after];
};

export interface CountLine { student_id: string; before: number; after: number; monthly: number | null }
/** Whose classes a month change, and how the covered number does. */
export function countsOf(week: SavedClass[], r: Pick<ChangeResult, 'before' | 'after'>, students: WeeklyStudent[]): { students: CountLine[]; covered: [number, number]; of: number } {
  const was = coverageOf(week, students), will = coverageOf(weekAfter(week, r), students);
  return {
    covered: [was.covered, will.covered], of: will.of,
    students: will.students.map((w, i) => ({ student_id: w.student.id, before: was.students[i].given + was.students[i].waiting, after: w.given + w.waiting, monthly: w.student.monthly })).filter((x) => x.before !== x.after),
  };
}

export interface CoachNote { student_id: string; coaches: number; /** classes a month with the coaches who are not the first one */ second: number; most: number | null }
/**
 * Two things nobody else checks for a change made by hand (section 15): never a third coach for one student, and with the second one not
 * more classes a month than the batch type's number in Settings. Only to know; only what this change makes worse.
 */
export function coachNotes(week: SavedClass[], r: Pick<ChangeResult, 'before' | 'after'>, students: Map<string, WeeklyStudent>, config: AcademyConfig): CoachNote[] {
  const look = (classes: SavedClass[], id: string) => {
    const sum = new Map<string, number>();
    for (const c of classes) if (c.kind === 'regular' && c.coach_id) for (const p of c.students) if (p.student_id === id) sum.set(c.coach_id, (sum.get(c.coach_id) ?? 0) + weeksIn(p.weeks));
    const all = [...sum.values()];
    return { coaches: sum.size, second: all.reduce((n, x) => n + x, 0) - Math.max(0, ...all) };
  };
  const after = weekAfter(week, r);
  return [...new Set(r.after.flatMap((c) => c.students.map((p) => p.student_id)))].flatMap((id): CoachNote[] => {
    const was = look(week, id), will = look(after, id);
    const most = config.batch_types.find((b) => b.code === students.get(id)?.batch_type)?.cover_max_classes ?? null;
    const third = will.coaches > 2 && will.coaches > was.coaches, more = most !== null && will.second > most && will.second > was.second;
    return third || more ? [{ student_id: id, ...will, most: more ? most : null }] : [];
  });
}

// ── The saved week beside the newest proposal ────────────────────────────────

/** The times of a student as one text: the same in both weeks or not. */
const timesOf = (classes: WeeklyClass[], id: string): string =>
  classes.flatMap((c) => c.students.filter((p) => p.student_id === id).map((p) => `${c.weekday} ${c.start} ${c.coach_id ?? ''} ${p.weeks}`)).sort().join('|');

/**
 * The saved week in the shape the numbers use. Why somebody is short, and the second coach who could help, is known only by the search:
 * it stands there only for a student whose times are the same as in that proposal.
 */
export const asPlan = (week: SavedClass[], proposal: WeeklyPlan | null): WeeklyPlan => ({
  version: 1, classes: week, short: (proposal?.short ?? []).filter((s) => timesOf(week, s.student_id) === timesOf(proposal!.classes, s.student_id)),
});

/** A proposal nobody has taken over yet, beside a saved week: what it would bring. */
export interface Newer { covered: [now: number, then: number]; of: number; /** students whose times would change */ changed: number }
export function newerThan(week: SavedClass[], proposal: { plan: WeeklyPlan; accepted_at?: string | null } | null, students: WeeklyStudent[]): Newer | null {
  if (!week.length || !proposal || proposal.accepted_at) return null;
  const changed = students.filter((s) => timesOf(week, s.id) !== timesOf(proposal.plan.classes, s.id)).length;
  return changed ? { covered: [coverageOf(week, students).covered, coverageOf(proposal.plan.classes, students).covered], of: coverageOf(week, students).of, changed } : null;
}

// ── Said after it is saved ───────────────────────────────────────────────────

export interface SayWords { student: (id: string) => string; when: (weekday: number, start: string) => string; weeks: (mask: number) => string }
export function savedText(d: Draft, week: SavedClass[], say: SayWords): string {
  const cls = d.kind === 'add' ? undefined : week.find((c) => c.key === d.class_id);
  const at = cls ? say.when(cls.weekday, cls.start) : 'This time';
  switch (d.kind) {
    case 'add': return `${say.student(d.student_id)}: ${say.when(d.weekday, d.start)} added, ${say.weeks(d.weeks)}.`;
    case 'move': return `${say.student(d.student_id)} moved to ${say.when(d.weekday, d.start)}.`;
    case 'weeks': return `${say.student(d.student_id)}: ${at}, ${say.weeks(d.weeks)}.`;
    case 'on': return `${say.student(d.student_id)}: ${at} is on again.`;
    case 'delete': return `${say.student(d.student_id)}: ${at} deleted.`;
    case 'class': return `The class of ${at} is changed.`;
    case 'delete_class': return `The class of ${at} is deleted.`;
  }
}
