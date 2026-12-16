/**
 * Level labels, the same everywhere (BREAK_HANDOVER_BUILD_PROMPT Part 1.3):
 *   levelCode(3)                    → "L3"                      eligible-level badges, selectors, profile views
 *   levelTitle(3, "Tactics Starter") → "L3 - Tactics Starter"   Coach priority, and as the tooltip of a code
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

export const levelCode = (n: number | string | null | undefined): string => {
  const v = Number(n);
  return Number.isInteger(v) && v > 0 ? `L${v}` : '—';
};

export const levelTitle = (n: number | string | null | undefined, name?: string | null): string => {
  const code = levelCode(n);
  const nm = String(name ?? '').trim();
  return nm && code !== '—' ? `${code} - ${nm}` : code;
};

/** "Level 5" / "L5" / "5" (the engine and the class forms write levels as text) → 5, or null. */
export const levelNumber = (v: unknown): number | null => {
  const m = /(\d{1,2})/.exec(String(v ?? ''));
  const n = m ? Number(m[1]) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= MAX_LEVEL ? n : null;
};
