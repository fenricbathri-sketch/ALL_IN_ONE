/**
 * M0.02 — one month that every scheduling page follows. The month on screen is kept in the URL (?month=) and
 * remembered for this browser tab, so Schedule, Messages, Coach work and Settings ("rebuild the month on screen") all work on
 * the same month.
 */
import { academyMonth } from '../../shared/zone';
const KEY = 'cm_schedule_month';
const MONTH = /^\d{4}-\d{2}$/;

export function rememberedMonth(): string | null {
  try {
    const v = sessionStorage.getItem(KEY);
    return v && MONTH.test(v) ? v : null;
  } catch {
    return null;
  }
}

export function rememberMonth(month: string) {
  if (!MONTH.test(month)) return;
  const before = screenMonth();
  try {
    sessionStorage.setItem(KEY, month);
  } catch {
    /* storage off: pages fall back to the current month */
  }
  if (screenMonth() !== before) listeners.forEach((f) => f());
}

const listeners = new Set<() => void>();
/** Called whenever another month comes on screen (the sidebar badge counts that month's problems). */
export function onScreenMonth(f: () => void): () => void {
  listeners.add(f);
  return () => void listeners.delete(f);
}

export function currentMonth(): string {
  return academyMonth();
}

/** The month on screen: the remembered one, else this month. */
export const screenMonth = () => rememberedMonth() || currentMonth();
