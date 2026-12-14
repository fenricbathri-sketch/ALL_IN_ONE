/**
 * The ONE percentage → colour scale (BREAK_HANDOVER_BUILD_PROMPT Part 2). Used by the compatibility checker (progress
 * bar, match donut, coach score badges) and every coach-attendance percentage (absolute, total, cover).
 *
 *   > 100   over      sky blue      more than the month's baseline (extra / cover classes)
 *   96–100  full      light green   complete / excellent
 *   90–95   strong    dark green    strong / high
 *   71–89   good      blue          good / solid
 *   50–70   mid       sandal        average / incomplete
 *   21–49   low       orange        low / warning
 *   0–20    critical  red           critical / very low
 *
 * The band is picked from the number as it is SHOWN (rounded to a whole percent), so 95.5 % shows "96%" in light green
 * and there is no gap between bands. Colours are design tokens (src/styles/tokens.css → --cm-scale-*), light and dark.
 */
export type PercentBand = 'over' | 'full' | 'strong' | 'good' | 'mid' | 'low' | 'critical';

export const PERCENT_BANDS: { band: PercentBand; min: number; label: string; meaning: string }[] = [
  { band: 'over', min: 101, label: 'Above 100%', meaning: 'Over the monthly baseline (extra / cover classes)' },
  { band: 'full', min: 96, label: '96–100%', meaning: 'Complete' },
  { band: 'strong', min: 90, label: '90–95%', meaning: 'Strong' },
  { band: 'good', min: 71, label: '71–89%', meaning: 'Good' },
  { band: 'mid', min: 50, label: '50–70%', meaning: 'Average' },
  { band: 'low', min: 21, label: '21–49%', meaning: 'Low' },
  { band: 'critical', min: -Infinity, label: '0–20%', meaning: 'Critical' },
];

/** The whole percent that is shown for a value (null / not a number → null). */
export const shownPercent = (pct: number | null | undefined): number | null =>
  pct === null || pct === undefined || !Number.isFinite(pct) ? null : Math.round(pct);

export function percentBand(pct: number | null | undefined): PercentBand | null {
  const v = shownPercent(pct);
  if (v === null) return null;
  return PERCENT_BANDS.find((b) => v >= b.min)!.band;
}

export interface PercentColor {
  band: PercentBand | null;
  /** bars, donut arcs, badge background */
  fill: string;
  /** text on the page (the big percentage) */
  ink: string;
  /** text on top of `fill` */
  on: string;
}

/** CSS colours (token references) for a percentage; no value → the neutral track colour. */
export function percentColor(pct: number | null | undefined): PercentColor {
  const band = percentBand(pct);
  if (!band) return { band: null, fill: 'var(--cm-scale-track)', ink: 'var(--cm-fg-muted)', on: 'var(--cm-fg)' };
  return { band, fill: `var(--cm-scale-${band})`, ink: `var(--cm-scale-${band}-ink)`, on: `var(--cm-scale-${band}-on)` };
}

/** part / whole as a percentage (whole 0 → null, never a division by zero). */
export const ratioPercent = (part: number, whole: number): number | null => (whole > 0 ? (part / whole) * 100 : null);

/** "85%" / "124%" / "—" */
export const formatShownPercent = (pct: number | null | undefined): string => {
  const v = shownPercent(pct);
  return v === null ? '—' : `${v}%`;
};
