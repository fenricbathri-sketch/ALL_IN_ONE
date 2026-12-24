/**
 * Level labels, the same everywhere (BREAK_HANDOVER_BUILD_PROMPT Part 1.3):
 *   levelCode(3)                     → "L3"                        eligible-level badges, selectors, profile views (or the level's short name)
 *   levelTitle(3, "Tactics Starter") → "L3 - Tactics Starter"      Coach priority, and as the tooltip of a code
 *   levelLabel(3)                    → "Level 3"                   everywhere else; with a name: "Level 3 · Tactics Starter"
 *   levelText("Level 3")             → "Level 3"                   the same for a level the engine wrote as text
 * An academy that shows levels by name (basics.level_display) gets "Tactics Starter" for the last three. "Level 3" stays the key in the
 * data and in the sentences the engine and the database write, because a name can change.
 * Always built from the level's own number (1–50, docs/features/14 §2.2), never from its place in a list.
 */
/**
 * "3–6", or "3, 5 and 12" when numbers are missing in between. CUST-07: in the Settings order (`order`: the level numbers in the
 * order to show, e.g. a Settings draft's own order; default the saved order). "a–b" only when the levels are numbers in a row AND
 * side by side in that order (no other level, in use or removed, between them), so a range never hides a level or runs backwards;
 * otherwise they are listed in that order. With no order known: by number, as before.
 */
export function levelSpan(levels: number[], order?: number[] | null): string {
  const seq = order && order.length ? order : known.size ? [...known.keys()].sort(compareLevels) : null;
  const pos = new Map((seq || []).map((n, i) => [n, i] as const));
  const at = (n: number) => pos.get(n) ?? 1e6 + n;
  const l = [...new Set(levels)].sort(seq ? (a, b) => at(a) - at(b) : (a, b) => a - b);
  const inRow = l.length > 1 && l.every((n, i) => i === 0 || n === l[i - 1] + 1);
  const together = !seq || l.every((n, i) => i === 0 || (pos.has(n) && pos.has(l[i - 1]) && at(n) === at(l[i - 1]) + 1));
  if (inRow && together) return `${l[0]}–${l[l.length - 1]}`;
  return l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l.join('');
}

/** The highest number a level can have (the same limit as in the database). How many levels there are is the academy's choice. */
export const MAX_LEVEL = 50;

/** `active` false = removed in Settings (hidden everywhere, the records keep it); `sort_order` = the order set in Settings. */
export interface LevelName { number?: number; level_number?: number; name: string; short_code?: string | null; active?: boolean | null; sort_order?: number | null }
let byName = false;
let known = new Map<number, LevelName>();
/** Set with the academy's other basics (shared/basics.ts). Without a list the names of before stay. */
export function setLevels(display: string | null | undefined, levels?: LevelName[] | null): void {
  byName = display === 'name';
  if (levels) rememberLevels(levels);
}
/**
 * The academy's levels as a fresh read found them (curriculum, level names): names, short names, in use or removed, order.
 * Leaves the way levels are shown alone. Every level of the academy, so a level deleted in Settings leaves the list.
 */
export function rememberLevels(levels: LevelName[] | null | undefined): void {
  if (!levels) return;
  const next = new Map(levels.map((l) => [Number(l.number ?? l.level_number), l]));
  const sig = (m: Map<number, LevelName>) => JSON.stringify([...m].sort((a, b) => a[0] - b[0]).map(([n, l]) => [n, l.name, l.short_code ?? null, l.active !== false, l.sort_order ?? null]));
  const changed = sig(next) !== sig(known);
  known = next;
  if (changed) {
    version++;
    watchers.forEach((w) => w());
  }
}
/* Lists built from the levels follow a change at once (a level removed, brought back, deleted, renamed or moved): a page subscribes
   (src/lib/useLevels.ts) and is drawn again. Only a real change counts, so reading the same levels again redraws nothing. */
let version = 0;
const watchers = new Set<() => void>();
export const levelsVersion = (): number => version;
export function watchLevels(w: () => void): () => void {
  watchers.add(w);
  return () => void watchers.delete(w);
}
/** The academy shows names instead of numbers: a page that prints the name under the number leaves it out then. */
export const showsLevelNames = (): boolean => byName;

/*
 * Customizable levels (docs/LEVELS_CUSTOMIZABLE_PLAN_2026-12-22.md, plan §1): every picker, filter, chart and count shows the levels
 * in use, in the order set in Settings, plus a removed level only while a shown record still has it. Name look-ups (levelLabel …)
 * keep every level, so old classes and reports still show the right name.
 */
/** A level Settings removed (hidden). A level not known yet (names not loaded) counts as in use. */
export const isLevelRemoved = (n: number | string | null | undefined): boolean => known.get(Number(n))?.active === false;
/** Settings order: the level's sort_order, then its number; a level the academy does not know (any more) goes last. */
export function compareLevels(a: number, b: number): number {
  const x = known.get(a)?.sort_order, y = known.get(b)?.sort_order;
  const ox = x == null ? Number.MAX_SAFE_INTEGER : x, oy = y == null ? Number.MAX_SAFE_INTEGER : y;
  return ox - oy || a - b;
}
/** A level's place for a chart that sorts by a number: its sort_order (unknown levels after, before 90), the number breaking ties. */
export const levelRank = (n: number): number => (known.get(n)?.sort_order ?? 60) + n / 1000;
/** The numbers in the Settings order (a copy). */
export const sortLevels = (levels: Iterable<number>): number[] => [...levels].sort(compareLevels);
/** The levels in use, in the Settings order. Empty before the levels have loaded. */
export const levelsInUse = (): number[] => sortLevels([...known.values()].filter((l) => l.active !== false).map((l) => Number(l.number ?? l.level_number)));
/**
 * The levels a list shows: the levels in use, in the Settings order, then the removed ones a shown record still has (`used`).
 * `all` = the levels to choose from when the registry has not loaded yet (e.g. the keys of a names map).
 */
export function shownLevels(used: Iterable<number | null | undefined> = [], all: Iterable<number> = []): number[] {
  const keep = new Set<number>();
  for (const n of [...known.keys(), ...all]) if (Number.isInteger(n) && n > 0 && !isLevelRemoved(n)) keep.add(n);
  for (const n of used) if (Number.isInteger(n) && (n as number) > 0) keep.add(n as number);
  const list = [...keep];
  return [...sortLevels(list.filter((n) => !isLevelRemoved(n))), ...sortLevels(list.filter(isLevelRemoved))];
}
/** " (removed)" after a removed level's name in a list about the past (owner 2026-12-22); empty for a level in use. */
export const removedMark = (n: number | string | null | undefined): string => (isLevelRemoved(n) ? ' (removed)' : '');

export const levelCode = (n: number | string | null | undefined): string => {
  const v = Number(n);
  return Number.isInteger(v) && v > 0 ? known.get(v)?.short_code || `L${v}` : '—';
};

export const levelLabel = (n: number | string | null | undefined, name?: string | null, between = ' · '): string => {
  const nm = String(name ?? '').trim();
  const v = Number(n);
  if (byName && v > 0) return nm || known.get(v)?.name || `Level ${v}`;
  return `Level ${n ?? ''}${nm ? `${between}${nm}` : ''}`;
};

export const levelText = (text: string | null | undefined): string => {
  const m = byName ? /^Level (\d{1,2})$/.exec(text ?? '') : null;
  return m ? levelLabel(m[1]) : text ?? '';
};

/** CUST-07: rows keyed by a level text, in the Settings order: "Level N" rows by compareLevels, any other text after them as given
 *  (a name such as "Intermediate 2" keeps the engine's order). Presentation only: the rows themselves are not changed. */
export function bySettingsOrder<T>(rows: T[], levelOf: (r: T) => string | null | undefined): T[] {
  const n = (r: T) => {
    const m = /^Level (\d{1,2})$/.exec(String(levelOf(r) ?? ''));
    return m ? Number(m[1]) : null;
  };
  return [...rows.filter((r) => n(r) !== null).sort((a, b) => compareLevels(n(a)!, n(b)!)), ...rows.filter((r) => n(r) === null)];
}

/** CUST-06: every way a level is written or shown ("Level 3", "L3", its short code, its name, "(removed)"), for search boxes and
 *  exported rows, so a search for what the page shows finds it. Only for the exact form "Level N"; any other text is returned as it
 *  is (a name such as "Intermediate 2" is never read as level 2). The key in the data stays "Level 3". */
export const levelSearchTerms = (text: string | null | undefined): string => {
  const t = String(text ?? '');
  const m = /^Level (\d{1,2})$/.exec(t);
  if (!m) return t;
  const l = known.get(Number(m[1]));
  return [t, `L${m[1]}`, l?.short_code, l?.name, l?.active === false ? 'removed' : null].filter(Boolean).join(' ');
};

/** A text with levels in it ("POD Level 3 Batch 1", a batch's name): each "Level 3" as levelLabel shows it. Only while names are shown. */
export const levelsInText = (text: string | null | undefined): string =>
  byName ? String(text ?? '').replace(/\bLevel (\d{1,2})\b/g, (_, n: string) => levelLabel(n)) : text ?? '';

/** The level a rating belongs to, by the levels' own ranges (an open end counts as no limit); null when no range fits. */
export function levelForRating(levels: { number: number; active: boolean; rating_min?: number | null; rating_max?: number | null }[], rating: number | null): number | null {
  if (rating === null || !Number.isFinite(rating)) return null;
  const fits = levels.filter((l) => l.active && (l.rating_min != null || l.rating_max != null) && rating >= (l.rating_min ?? 0) && rating <= (l.rating_max ?? Infinity));
  return fits.length ? fits[0].number : null;
}

export const levelTitle = (n: number | string | null | undefined, name?: string | null): string => {
  const code = levelCode(n);
  const nm = String(name ?? '').trim();
  if (byName && nm) return nm;
  return nm && code !== '—' ? `${code} - ${nm}` : code;
};

/** "Level 5" / "L5" / "5" (the engine and the class forms write levels as text) → 5, or null. */
export const levelNumber = (v: unknown): number | null => {
  const m = /(\d{1,2})/.exec(String(v ?? ''));
  const n = m ? Number(m[1]) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= MAX_LEVEL ? n : null;
};
