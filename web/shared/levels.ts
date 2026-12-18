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
/** "3–6", or "3, 5 and 12" when numbers are missing in between. */
export function levelSpan(levels: number[]): string {
  const l = [...levels].sort((a, b) => a - b);
  if (l.length > 1 && l[l.length - 1] - l[0] === l.length - 1) return `${l[0]}–${l[l.length - 1]}`;
  return l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l.join('');
}

/** The highest number a level can have (the same limit as in the database). How many levels there are is the academy's choice. */
export const MAX_LEVEL = 50;

export interface LevelName { number?: number; level_number?: number; name: string; short_code?: string | null }
let byName = false;
let known = new Map<number, LevelName>();
/** Set with the academy's other basics (shared/basics.ts). Without a list the names of before stay. */
export function setLevels(display: string | null | undefined, levels?: LevelName[] | null): void {
  byName = display === 'name';
  if (levels) known = new Map(levels.map((l) => [Number(l.number ?? l.level_number), l]));
}
/** The academy shows names instead of numbers: a page that prints the name under the number leaves it out then. */
export const showsLevelNames = (): boolean => byName;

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
