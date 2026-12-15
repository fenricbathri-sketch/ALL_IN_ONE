/**
 * The numbers behind the operational donuts (MASTER_IMPLEMENTATION_PROMPT Part 7, Scale B): Vacant batches, Schedule
 * issues and Absences / On hold. Always worked out from the live rows, whatever their size; a missing, negative or zero
 * figure gives an empty ring, never NaN% or Infinity%. Colours are tokens (tokens.css → --cm-neon-*).
 */

/** A count that is safe to draw: whole, never negative, never NaN. */
export const count = (n: unknown): number => {
  const v = Math.round(Number(n));
  return Number.isFinite(v) && v > 0 ? v : 0;
};

/** part / whole as a whole percentage 0–100; null when there is nothing to measure against. */
export const sharePct = (part: unknown, whole: unknown): number | null => {
  const w = count(whole);
  return w ? Math.min(100, Math.round((100 * count(part)) / w)) : null;
};
export const pctText = (pct: number | null): string => (pct === null ? '—' : `${pct}%`);

// ── Schedule issues: how much of the student's target is already placed ──
export type FulfillBand = 'full' | 'good' | 'mid' | 'low' | 'critical';
export const FULFILL_BANDS: { band: FulfillBand; min: number; label: string }[] = [
  { band: 'full', min: 90, label: '90–100%' },
  { band: 'good', min: 70, label: '70–89%' },
  { band: 'mid', min: 45, label: '45–69%' },
  { band: 'low', min: 20, label: '20–44%' },
  { band: 'critical', min: 0, label: '0–19%' },
];
export const fulfillBand = (pct: number | null): FulfillBand =>
  FULFILL_BANDS.find((b) => (pct ?? 0) >= b.min)?.band ?? 'critical';

export interface Fulfillment {
  scheduled: number;
  missing: number;
  target: number;
  pct: number | null;
  band: FulfillBand;
}
export function fulfillment(scheduled: unknown, target: unknown): Fulfillment {
  const t = count(target);
  const s = Math.min(count(scheduled), t);
  const pct = sharePct(s, t);
  return { scheduled: s, missing: t - s, target: t, pct, band: fulfillBand(pct) };
}
/** The students who are short, together (cards without a target are left out). */
export function fulfillmentOf(rows: { scheduled?: unknown; required?: unknown }[]): Fulfillment & { cards: number } {
  const all = rows.map((r) => fulfillment(r.scheduled, r.required)).filter((f) => f.target > 0);
  const sum = (k: 'scheduled' | 'target') => all.reduce((a, f) => a + f[k], 0);
  return { ...fulfillment(sum('scheduled'), sum('target')), cards: all.length };
}

// ── Vacant batches: seats of one class of the batch ──
export interface SeatFigures {
  open: number;
  filled: number;
  capacity: number;
  openPct: number | null;
  /** the free seats are not free on every remaining date */
  someDates: boolean;
}
/**
 * Open = the seats free on every remaining date; a batch with none of those counts the most that is free on one date
 * (the same rule as its badge "2 seats free on some dates"). Filled is the rest, so both always add up to the capacity.
 */
export function seatFigures(b: { capacity: unknown; open_seats: unknown; open_seats_some_dates?: unknown }): SeatFigures {
  const capacity = count(b.capacity);
  const every = count(b.open_seats);
  const open = Math.min(capacity, every || count(b.open_seats_some_dates));
  return { open, filled: capacity - open, capacity, openPct: sharePct(open, capacity), someDates: every === 0 && open > 0 };
}
export function seatTotals(list: Parameters<typeof seatFigures>[0][]): SeatFigures & { someDatesSeats: number } {
  const all = list.map(seatFigures);
  const sum = (f: (s: SeatFigures) => number) => all.reduce((a, s) => a + f(s), 0);
  const capacity = sum((s) => s.capacity);
  const open = sum((s) => s.open);
  const someDatesSeats = sum((s) => (s.someDates ? s.open : 0));
  return { open, filled: capacity - open, capacity, openPct: sharePct(open, capacity), someDates: someDatesSeats > 0, someDatesSeats };
}

// ── Absences / On hold: missed classes that got a make-up, against those still owed ──
export interface Recovery {
  recovered: number;
  open: number;
  onHold: number;
  pending: number;
  total: number;
  pct: number | null;
}
/** Cancelled, closed and undone cases are owed to nobody: they count on neither side. */
export function recoveryOf(cases: { status: string }[]): Recovery {
  const n = (s: string) => cases.filter((c) => c.status === s).length;
  const [recovered, open, onHold] = [n('rescheduled'), n('open'), n('on_hold')];
  const pending = open + onHold;
  return { recovered, open, onHold, pending, total: recovered + pending, pct: sharePct(recovered, recovered + pending) };
}
