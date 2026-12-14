/**
 * Level labels, the same everywhere (BREAK_HANDOVER_BUILD_PROMPT Part 1.3):
 *   levelCode(3)                    → "L3"                      eligible-level badges, selectors, profile views
 *   levelTitle(3, "Tactics Starter") → "L3 - Tactics Starter"   Coach priority, and as the tooltip of a code
 * Always built from the level's own number (1–10), never from its place in a list.
 */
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
  return Number.isInteger(n) && n >= 1 && n <= 10 ? n : null;
};
