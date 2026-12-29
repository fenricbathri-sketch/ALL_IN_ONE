/**
 * Academy Configuration — types and pure helpers shared by web/server and the browser.
 * The data comes from public.academy_config_json(); presets and start times are DERIVED from the hours, so when the
 * academy changes its hours every availability preset changes with them (owner decision 2026-11-16).
 * Every setting is described in docs/features/14_dynamic_academy_config.md. The ones marked "?" were added later: a missing
 * one means the Clevermate standard (shared/academyTemplates/clevermate_standard.json).
 */

/** 1–4 capital letters, chosen by the academy (the Clevermate standard: I, S and G). */
export type BatchCode = string;
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Monday … 6 = Sunday

export interface BatchTypeConfig {
  code: BatchCode;
  name: string;
  min_size: number;
  max_size: number;
  one_on_one: boolean;
  /** A class under min_size: shown in the Action Center, never started by the engine, or fine. */
  under_size_policy: 'flag' | 'block' | 'allow';
  aliases: string[];
  /** The code the engine and every built schedule use. The same as `code`, except for the standard's Squad (S → L). */
  engine_code: string;
  sort_order: number;
  /** The monthly quota of this batch type. Used only with scheduling.quota_scope "batch_type"; null = not entered. */
  monthly_quota?: number | null;
  /** null = the academy's class length. */
  class_minutes?: number | null;
  /** null = the academy's rule (scheduling.level_mixing). */
  level_mixing?: 'same_level' | 'neighbour_levels' | 'any' | null;
  can_run_parallel?: boolean;
  distribution_weight?: number;
  fill_order?: 'fill_existing_first' | 'balance_sizes';
  /** The most classes ONE second coach may give a student in a month when the main coach cannot (never a third coach); null = no limit. */
  cover_max_classes?: number | null;
  /** null = CM + the code. */
  student_id_prefix?: string | null;
  active?: boolean;
}

export interface LevelConfig {
  number: number;
  name: string;
  sort_order: number;
  isolated: boolean;
  /** The regular tournaments are on Sunday (owner 2026-12-16); one on another day is added by hand. */
  tournament_day: 'none' | 'sunday';
  tournament_group: number | null;
  active: boolean;
  short_code?: string;
  rating_min?: number | null;
  rating_max?: number | null;
}

export interface DayHours {
  weekday: number;
  is_open: boolean;
  opens: string | null;
  closes: string | null;
}

/** A named opening window of a weekday (Morning, Evening or the academy's own names). */
export interface SlotWindow {
  weekday: number;
  name: string;
  opens: string;
  closes: string;
  /** permission_only: for students who prefer Morning or have a standing exception. */
  kind: 'standard' | 'permission_only';
  /** null = the academy's class length and distance between start times. */
  class_minutes: number | null;
  slot_step_minutes: number | null;
  /** Only these may use the window; empty = all. */
  batch_types: BatchCode[];
  levels: number[];
  active: boolean;
}

export interface AcademyConfig {
  version: number;
  /** The engine rules {key: value}; names, meanings and limits are in the table academy_engine_rules. Never sent to a coach. */
  engine_rules?: Record<string, unknown>;
  batch_types: BatchTypeConfig[];
  levels: LevelConfig[];
  hours: DayHours[];
  class_minutes: number;
  slot_step_minutes: number;
  morning: { enabled: boolean; days: number[]; opens: string; closes: string };
  /** The one place for opening times: `hours` and `morning` are worked out from these (a day's first opening to its last closing). */
  windows?: SlotWindow[];
  basics?: {
    mode: 'online' | 'offline' | 'hybrid';
    timezone: string;
    /** 0 = Monday … 6 = Sunday */
    week_starts_on: number;
    level_display: 'number' | 'name';
    template_key: string;
    setup_done: boolean;
  };
  coach_rules?: {
    one_class_at_a_time: boolean;
    max_parallel_classes: number;
    max_students_at_once: number | null;
    parallel_same_level_only: boolean;
  };
  tournaments: {
    enabled?: boolean;
    sunday_enabled?: boolean;
    mode: 'automatic' | 'manual';
    sunday_slots: string[];
    min_size: number;
    /** null = no cap (class kind, owner 2026-12-23: any number of players) */
    max_size: number | null;
    batch_types: BatchCode[];
    every_sunday: boolean;
    per_student_per_month?: number | null;
    coordinator_profile_id: string | null;
    coordinator_min_per_sunday: number;
    coordinator_max_per_sunday: number;
    excluded_profile_ids: string[];
    lowest_priority_profile_ids: string[];
    /** The first month ("2027-01") the engine builds them for. */
    auto_from?: string | null;
    /** date_rule: "by_hand" or e.g. "last_saturday". */
    grand: { enabled: boolean; groups: number[][]; starts: string; ends: string; date_rule?: string };
  };
  scheduling: {
    monthly_quota: number;
    quota_mode: 'fixed' | 'usual_weekdays';
    /** academy = one monthly quota for everyone; batch_type = each batch type's own. A student's own number always wins. */
    quota_scope?: 'academy' | 'batch_type';
    level_mixing: 'straight' | 'mixed';
    pattern_source: 'latest_published';
    tournaments_count_in_quota: boolean;
    max_classes_per_student_per_day?: number;
    /** null = not chosen yet: each engine as it is today (docs/features/14 §2.7). */
    regular_classes_on_sunday?: boolean | null;
    /** With `usual_weekdays`: the classes of a weekday the academy closes move to other days (false = they fall away). */
    move_classes_of_closed_days?: boolean;
  };
  timetable?: {
    style: 'build' | 'follow' | 'mixed';
    new_students_policy: 'engine_places' | 'fill_free_seats_first';
  };
  updated_at?: string;
}

/**
 * The monthly quota a student of this batch type follows without a number of their own (the database's rule is
 * app_private.monthly_count, 20261231256000): the batch type's when each type has its own, else the academy's.
 */
export function defaultMonthlyQuota(config: Pick<AcademyConfig, 'batch_types' | 'scheduling'>, batchType: BatchCode | '' | null): { count: number; from: string } {
  const own = config.scheduling.quota_scope === 'batch_type' ? config.batch_types.find((b) => b.code === batchType) : undefined;
  return own?.monthly_quota ? { count: own.monthly_quota, from: own.name || own.code } : { count: config.scheduling.monthly_quota, from: 'the academy' };
}

/** Switches between one quota for the academy and one per batch type. Types without a number start with the academy's; numbers are never lost. */
export function setQuotaScope(config: AcademyConfig, scope: 'academy' | 'batch_type'): void {
  config.scheduling.quota_scope = scope;
  if (scope === 'batch_type') for (const b of config.batch_types) if (b.active !== false) b.monthly_quota ??= config.scheduling.monthly_quota || null;
}

/**
 * M8.06 — tournament eligibility, derived from the level's rule and the batch types that play (never typed per student).
 * Returns null while the level or batch type is not chosen.
 */
export function tournamentEligibility(config: AcademyConfig | null | undefined, level: number | null, batchType: BatchCode | '' | null): { eligible: boolean; text: string } | null {
  if (!config || !level || !batchType) return null;
  const rule = config.levels.find((l) => l.number === level);
  const typeName = batchTypeName(config, batchType);
  if (!rule || rule.tournament_day === 'none') return { eligible: false, text: `Level ${level} plays no tournaments.` };
  if (!config.tournaments.batch_types.includes(batchType)) return { eligible: false, text: `${typeName} students do not play the academy's tournaments.` };
  return { eligible: true, text: `Plays the Sunday tournament${rule.tournament_group ? ` (group ${rule.tournament_group})` : ''}, own level only — inside the monthly classes.` };
}

/**
 * An older version put over the configuration of now, to go back to it ("undo"). What the old version does not know keeps its value; a
 * level or batch type added since is hidden, not removed. Level names stay (they are changed in Curriculum), and so do the engine rules
 * (they have their own page), the first month of automatic tournaments and whether the setup is done.
 */
export function configFromVersion(old: AcademyConfig, now: AcademyConfig): AcademyConfig {
  const kept = <T extends object>(before: T | undefined, current: T | undefined): T | undefined => (current ? { ...current, ...before } : before);
  // A version from before the choice (20261231256000): a batch type's number counted as soon as it was there
  const scope = old.scheduling.quota_scope ?? (old.batch_types.some((b) => b.active !== false && b.monthly_quota) ? 'batch_type' : 'academy');
  const back: AcademyConfig = {
    ...now,
    batch_types: now.batch_types.map((b) => {
      const was = old.batch_types.find((x) => x.code === b.code);
      return was ? { ...b, active: true, ...was } : { ...b, active: false };
    }),
    levels: now.levels.map((l) => {
      const was = old.levels.find((x) => x.number === l.number);
      if (!was) return { ...l, active: false };
      return { ...l, ...was, name: l.name, tournament_day: was.tournament_day === 'sunday' ? 'sunday' : 'none' };
    }),
    hours: old.hours,
    morning: old.morning,
    windows: old.windows ?? windowsOf(old),
    class_minutes: old.class_minutes,
    slot_step_minutes: old.slot_step_minutes,
    basics: now.basics && { ...now.basics, ...old.basics, setup_done: now.basics.setup_done },
    coach_rules: kept(old.coach_rules, now.coach_rules),
    timetable: kept(old.timetable, now.timetable),
    scheduling: { ...now.scheduling, ...old.scheduling, quota_scope: scope },
    tournaments: { ...now.tournaments, ...old.tournaments, auto_from: now.tournaments.auto_from, grand: { ...now.tournaments.grand, ...old.tournaments.grand } },
  };
  setQuotaScope(back, scope);
  return back;
}

/** The opening windows of a version from before there were windows, from its hours and morning (as app_private.cfg_windows_with_hours). */
function windowsOf(c: AcademyConfig): SlotWindow[] {
  const all = { class_minutes: null, slot_step_minutes: null, batch_types: [], levels: [] };
  return [
    ...c.morning.days.map((d): SlotWindow => ({ ...all, weekday: d, name: 'Morning', opens: c.morning.opens, closes: c.morning.closes, kind: 'permission_only', active: c.morning.enabled })),
    ...c.hours.filter((h) => h.is_open && h.opens && h.closes).map((h): SlotWindow => ({
      ...all, weekday: h.weekday, name: h.opens! >= '16:00' ? 'Evening' : h.opens! >= '12:00' ? 'Afternoon' : 'Day', opens: h.opens!, closes: h.closes!, kind: 'standard', active: true,
    })),
  ].sort((a, b) => a.weekday - b.weekday || a.opens.localeCompare(b.opens));
}

export interface ImpactItem {
  key: string;
  severity: 'block' | 'confirm' | 'info';
  title: string;
  count: number;
  items: string[];
}

/** Weekly availability: "0" (Monday) … "6" (Sunday) → windows [from, to] in 24-hour HH:MM. [] = unavailable. */
export type Availability = Record<string, [string, string][]>;

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
export const WEEKDAYS_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export const toMinutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
export const fromMinutes = (min: number): string => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** "17:00" → "5:00 PM" (display only). */
export function clock12(hhmm: string | null | undefined): string {
  if (!hhmm) return '';
  const total = toMinutes(hhmm);
  const h = Math.floor(total / 60);
  const m = total % 60;
  const ampm = h >= 12 ? 'PM' : 'AM';
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${ampm}`;
}

export function dayHours(config: AcademyConfig, weekday: number): DayHours | undefined {
  return config.hours.find((h) => h.weekday === weekday);
}

export function morningOn(config: AcademyConfig, weekday: number): boolean {
  return config.morning.enabled && config.morning.days.includes(weekday);
}

type OpenWindow = Pick<SlotWindow, 'opens' | 'closes' | 'kind' | 'slot_step_minutes'>;
/**
 * The opening windows in use on a weekday, in time order (the permission-only ones when asked). A configuration from before there
 * were windows has its hours and morning instead.
 */
export function dayWindows(config: AcademyConfig, weekday: number, includeMorning = false): OpenWindow[] {
  if (config.windows) {
    return config.windows
      .filter((w) => w.weekday === weekday && w.active && (includeMorning || w.kind === 'standard'))
      .sort((a, b) => a.opens.localeCompare(b.opens));
  }
  const out: OpenWindow[] = [];
  if (includeMorning && morningOn(config, weekday)) out.push({ opens: config.morning.opens, closes: config.morning.closes, kind: 'permission_only', slot_step_minutes: null });
  const h = dayHours(config, weekday);
  if (h?.is_open && h.opens && h.closes) out.push({ opens: h.opens, closes: h.closes, kind: 'standard', slot_step_minutes: null });
  return out;
}

/** "5:00 PM–9:00 PM", or each window of a day with several ("" = closed). */
export const openingText = (config: AcademyConfig, weekday: number): string =>
  dayWindows(config, weekday).map((w) => `${clock12(w.opens)}–${clock12(w.closes)}`).join(', ');

/** Class start times the academy offers on a weekday (plus the permission-only windows when asked). */
export function startTimes(config: AcademyConfig, weekday: number, includeMorning = false): string[] {
  const out: string[] = [];
  for (const w of dayWindows(config, weekday, includeMorning)) {
    for (let t = toMinutes(w.opens); t + config.class_minutes <= toMinutes(w.closes); t += w.slot_step_minutes ?? config.slot_step_minutes) out.push(fromMinutes(t));
  }
  return out;
}

/** "Regular classes on Sunday" is on: Sunday is a class day like the others, not one kept for tournaments. */
export const teachesOnSunday = (config: AcademyConfig | null | undefined): boolean => config?.scheduling?.regular_classes_on_sunday === true;

/** The weekdays with regular classes (0 = Monday): those with opening hours, Sunday only when the academy teaches on it. */
export const classDays = (config: AcademyConfig | null | undefined): number[] =>
  [0, 1, 2, 3, 4, 5, 6].filter((d) => (d < 6 || teachesOnSunday(config)) && (!config || dayWindows(config, d).length > 0));

/** The start time a form begins with: the usual one when the academy offers it, otherwise its first one on a class day. */
export function firstStart(config: AcademyConfig | null | undefined, usual: string): string {
  const all = config ? classDays(config).flatMap((d) => startTimes(config, d)) : [];
  return !all.length || all.includes(usual) ? usual : all[0];
}

/** Every boundary a window may start or end at on a weekday (for the window pickers). */
export function windowBounds(config: AcademyConfig, weekday: number, includeMorning = false): string[] {
  const set = new Set<string>();
  for (const w of dayWindows(config, weekday, includeMorning)) {
    for (let t = toMinutes(w.opens); t <= toMinutes(w.closes); t += Math.min(w.slot_step_minutes ?? config.slot_step_minutes, 30)) set.add(fromMinutes(t));
    set.add(w.closes);
  }
  return [...set].sort();
}

/**
 * Part C1: the "To" time a window gets when its "From" changes — one hour later (or `minutes`), moved up to the next
 * option the day offers and clamped to the day's last option (closing time). The person can still change it.
 */
export function endAfterStart(bounds: string[], from: string, minutes = 60): string {
  const want = toMinutes(from) + minutes;
  const later = bounds.filter((b) => b > from).sort();
  if (!later.length) return from;
  return later.find((b) => toMinutes(b) >= want) ?? later[later.length - 1];
}

export const emptyAvailability = (): Availability => Object.fromEntries(WEEKDAYS.map((_, i) => [String(i), []]));

/** Always all seven days, windows sorted. */
export function normalizeAvailability(a: Availability | null | undefined): Availability {
  const out = emptyAvailability();
  for (let d = 0; d < 7; d++) {
    const wins = (a?.[String(d)] || []).filter((w) => Array.isArray(w) && w.length === 2 && w[0] && w[1]);
    out[String(d)] = [...wins].sort((x, y) => x[0].localeCompare(y[0])) as [string, string][];
  }
  return out;
}

export interface AvailabilityPreset {
  id: 'evening' | 'morning' | 'sunday' | 'full' | 'none';
  label: string;
  hint: string;
  apply: (a: Availability) => Availability;
}

/**
 * Presets generated from the academy hours (owner decision): Evening (Mon–Sat normal hours), Morning (the morning
 * window on the morning days — only when morning slots are on), Sunday (Sunday's hours), Full (all open hours) and
 * No preference (all open hours, any time). Evening / Sunday / Morning change only the days they cover, so
 * "Evening" then "Sunday" gives evenings + Sunday.
 */
export function availabilityPresets(config: AcademyConfig, opts: { forMorning?: boolean } = {}): AvailabilityPreset[] {
  const open = (d: number) => {
    const h = dayHours(config, d);
    return h?.is_open && h.opens && h.closes ? ([[h.opens, h.closes]] as [string, string][]) : [];
  };
  const sun = dayHours(config, 6);
  const weekdayHours = dayHours(config, 0);
  const named = (config.windows ?? []).filter((w) => w.weekday === 0 && w.active && w.kind === 'standard');
  const usualWindow = named.length === 1 ? named[0].name : named.length ? 'Monday–Saturday' : 'Evening';
  const presets: AvailabilityPreset[] = [];
  presets.push({
    id: 'evening',
    label: `${usualWindow}${weekdayHours?.is_open ? ` ${clock12(weekdayHours.opens)}–${clock12(weekdayHours.closes)}` : ''}`,
    hint: 'Monday–Saturday, the normal hours',
    apply: (a) => {
      const out = normalizeAvailability(a);
      for (let d = 0; d < 6; d++) out[String(d)] = [...out[String(d)].filter((w) => morningOn(config, d) && w[1] <= config.morning.closes), ...open(d)];
      return normalizeAvailability(out);
    },
  });
  if (config.morning.enabled && opts.forMorning !== false) {
    presets.push({
      id: 'morning',
      label: `Morning ${clock12(config.morning.opens)}–${clock12(config.morning.closes)}`,
      hint: 'Added on the morning days (only for students who prefer Morning)',
      apply: (a) => {
        const out = normalizeAvailability(a);
        for (const d of config.morning.days) {
          const k = String(d);
          for (const m of dayWindows(config, d, true).filter((w) => w.kind === 'permission_only')) {
            if (!out[k].some((w) => w[0] === m.opens)) out[k] = [[m.opens, m.closes], ...out[k]];
          }
        }
        return normalizeAvailability(out);
      },
    });
  }
  presets.push({
    id: 'sunday',
    label: `Sunday${sun?.is_open ? ` ${clock12(sun.opens)}–${clock12(sun.closes)}` : ''}`,
    hint: 'Sunday only',
    apply: (a) => ({ ...normalizeAvailability(a), '6': open(6) }),
  });
  presets.push({
    id: 'full',
    label: 'Full',
    hint: 'All open hours, every open day',
    apply: () => normalizeAvailability(Object.fromEntries(WEEKDAYS.map((_, d) => [String(d), open(d)]))),
  });
  presets.push({
    id: 'none',
    label: 'No preference',
    hint: 'Any time the academy is open',
    apply: () => normalizeAvailability(Object.fromEntries(WEEKDAYS.map((_, d) => [String(d), open(d)]))),
  });
  return presets;
}

/** Problems with an availability map against the hours (mirrors public.availability_errors for instant feedback). */
export function availabilityProblems(config: AcademyConfig, a: Availability, allowMorning: boolean): Record<string, string> {
  const errs: Record<string, string> = {};
  for (let d = 0; d < 7; d++) {
    const wins = [...(a[String(d)] || [])].sort((x, y) => x[0].localeCompare(y[0]));
    let prevEnd = '';
    for (const [from, to] of wins) {
      const h = dayHours(config, d);
      const len = toMinutes(to) - toMinutes(from);
      if (len < config.class_minutes) {
        errs[String(d)] = `Each window must be at least one class (${config.class_minutes} minutes) long.`;
        break;
      }
      if (prevEnd && from < prevEnd) {
        errs[String(d)] = 'Time windows on one day must not overlap.';
        break;
      }
      const inHours = !!(h?.is_open && h.opens && h.closes && from >= h.opens && to <= h.closes);
      const inMorning = allowMorning && morningOn(config, d) && from >= config.morning.opens && to <= config.morning.closes;
      if (!inHours && !inMorning) {
        errs[String(d)] = h?.is_open ? `Inside ${clock12(h.opens)}–${clock12(h.closes)}${allowMorning && morningOn(config, d) ? ` or ${clock12(config.morning.opens)}–${clock12(config.morning.closes)}` : ''}, please.` : 'The academy is closed that day.';
        break;
      }
      prevEnd = to;
    }
  }
  return errs;
}

// ───────────────────────────── Batch types ─────────────────────────────
// Any number of types with any code (docs/features/14 §2.3). Everything that asks something about one uses these functions;
// nothing compares a batch type with a fixed letter (server/lib/fixedValues.test.ts counts them).

/** What the functions below need of a type; the pages of a coach read only this much (src/features/academy/batchTypes.tsx). */
export type BatchTypeRef = Pick<BatchTypeConfig, 'code' | 'engine_code' | 'name' | 'min_size' | 'max_size' | 'one_on_one' | 'sort_order'>
  & Partial<Pick<BatchTypeConfig, 'aliases' | 'active'>>;
/** The configuration, or just its batch types; nothing = the Clevermate standard (before the academy's own have loaded). */
export type HasBatchTypes = { batch_types: BatchTypeRef[] } | null | undefined;

/** The batch types of the Clevermate standard (the same as in academyTemplates/clevermate_standard.json; a test compares them). */
export const STANDARD_BATCH_TYPES: BatchTypeRef[] = [
  { code: 'I', engine_code: 'I', name: 'Individual', min_size: 1, max_size: 1, one_on_one: true, sort_order: 1, aliases: [], active: true },
  { code: 'S', engine_code: 'L', name: 'Squad', min_size: 4, max_size: 4, one_on_one: false, sort_order: 2, aliases: ['L'], active: true },
  { code: 'G', engine_code: 'G', name: 'Group', min_size: 7, max_size: 8, one_on_one: false, sort_order: 3, aliases: [], active: true },
];

/** Every type in the academy's order, the hidden ones too. */
export const allBatchTypes = (from: HasBatchTypes): BatchTypeRef[] =>
  [...(from?.batch_types?.length ? from.batch_types : STANDARD_BATCH_TYPES)].sort((a, b) => a.sort_order - b.sort_order || a.code.localeCompare(b.code));

/** The types a person can choose, in the academy's order (without the hidden ones). */
/** "Big class" + "class" = "Big class", not "Big class class" (also "Big classes"). For every sentence that puts a type's name before "class". */
export const classWords = (sentence: string): string => sentence.replace(/\b(class) class(es)?\b/gi, '$1$2');

export const usableBatchTypes = (from: HasBatchTypes): BatchTypeRef[] => allBatchTypes(from).filter((b) => b.active !== false);

/**
 * The type a text means: its code, the engine's code for it, another spelling or its name, in small or capital letters (as
 * public.batch_type_code). A hidden type is found too: old classes and past students keep theirs.
 */
export function findBatchType(from: HasBatchTypes, text: unknown): BatchTypeRef | null {
  const word = String(text ?? '').trim().toUpperCase();
  if (!word) return null;
  const types = allBatchTypes(from);
  return types.find((b) => b.code === word)
    ?? types.find((b) => [b.engine_code, b.name, ...(b.aliases || [])].some((w) => w.trim().toUpperCase() === word)) ?? null;
}

/** The academy's code of a type the engine names ("L" → "S"); null for none or an unknown one. */
export const academyBatchCode = (from: HasBatchTypes, text: unknown): BatchCode | null => findBatchType(from, text)?.code ?? null;

/** The engine's code of one of the academy's types ("S" → "L"); null for none or an unknown one. */
export const engineBatchCode = (from: HasBatchTypes, text: unknown): string | null => findBatchType(from, text)?.engine_code ?? null;

/** The name of a type; an unknown code stays as it is. */
export const batchTypeName = (from: HasBatchTypes, code: string | null | undefined): string => (code ? findBatchType(from, code)?.name ?? code : '');

/** The type that is meant when nothing says which one: the biggest shared one (the standard: Group), as app_private.main_batch_type. */
export const mainBatchType = (from: HasBatchTypes): BatchTypeRef =>
  [...allBatchTypes(from)].sort((a, b) => Number(b.active !== false) - Number(a.active !== false) || Number(a.one_on_one) - Number(b.one_on_one)
    || b.max_size - a.max_size || b.min_size - a.min_size || b.sort_order - a.sort_order || a.code.localeCompare(b.code))[0];

/** "Individual, Squad or Group" for a sentence. */
export const batchTypeChoice = (types: Pick<BatchTypeRef, 'name'>[]): string => nameList(types, 'or');

/** "Group and Squad". */
export function nameList(types: Pick<BatchTypeRef, 'name'>[], word: 'and' | 'or'): string {
  const names = types.map((b) => b.name);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} ${word} ${names[names.length - 1]}` : names.join('');
}

/** The types whose classes take more than one student, the biggest first (the standard: Group, Squad). */
export const sharedBatchTypes = (from: HasBatchTypes): BatchTypeRef[] =>
  usableBatchTypes(from).filter((b) => !b.one_on_one).sort((a, b) => b.max_size - a.max_size || b.sort_order - a.sort_order);

/** "4" or "7–8": the students of a class of this type. */
export const batchSizeText = (b: Pick<BatchTypeRef, 'min_size' | 'max_size'>): string => (b.min_size === b.max_size ? String(b.max_size) : `${b.min_size}–${b.max_size}`);

/** "Days available" summary, e.g. "Mon, Wed, Sat". */
export function availabilitySummary(a: Availability | null | undefined): string {
  if (!a) return 'Not given';
  const days = WEEKDAYS_SHORT.filter((_, d) => (a[String(d)] || []).length > 0);
  return days.length ? days.join(', ') : 'Unavailable every day';
}
