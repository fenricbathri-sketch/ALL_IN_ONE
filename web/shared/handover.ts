/**
 * Coach break handover — shared rules for the server and the page (BREAK_HANDOVER_BUILD_PROMPT Parts 3–5).
 *
 * scheduleRequestText(): the "Copy Schedule Request" message an Admin sends to a coach. Student privacy (Part 5.1): it is
 * built from a WHITELIST — Date, Day, Time, Batch Type — and nothing else of a class can reach it (no student names,
 * codes, levels, contacts, batch names). server/lib/handover.test.ts proves it with classes full of names.
 */

import { BatchTypeRef, STANDARD_BATCH_TYPES } from './academyConfig';

export type LeaveType = 'break' | 'short_leave';

export const LEAVE_LABEL: Record<LeaveType, string> = { break: 'Break', short_leave: 'Short leave (1–2 days)' };

/** A short leave covers at most this many different days; longer → a break. */
export const SHORT_LEAVE_MAX_DAYS = 2;

/** The words for each batch type, by its code and by the engine's; a one-on-one type says so: "Individual (1-to-1)". */
export const batchTypeNames = (types: Pick<BatchTypeRef, 'code' | 'engine_code' | 'name' | 'one_on_one'>[]): Record<string, string> =>
  Object.fromEntries(types.flatMap((b) => {
    const label = b.one_on_one && !/1\s*-?\s*to\s*-?\s*1|one/i.test(b.name) ? `${b.name} (1-to-1)` : b.name;
    return [[b.engine_code, label], [b.code, label]];
  }));

const STANDARD_NAMES = batchTypeNames(STANDARD_BATCH_TYPES);

/** Batch type → its words (names: batchTypeNames() of the academy's types; none given = the Clevermate standard's). */
export function batchTypeLabel(code: string | null | undefined, names: Record<string, string> = {}): string {
  return (Object.keys(names).length ? names : STANDARD_NAMES)[String(code || '').trim().toUpperCase()] || 'Class';
}

/** "Fri 20 Mar 2026" from 'YYYY-MM-DD' (no time zone shift: noon UTC). */
export function shortDate(ymd: string): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return ymd;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function weekdayOf(ymd: string): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });
}

/** The ONLY fields of a class the request may carry. */
export interface RequestLine {
  date: string;
  time: string;
  batchType: string;
}

/** Picks the whitelisted fields out of anything (a full class with students is fine: the rest is dropped here). */
export function requestLine(c: { date: string; time_slot?: string | null; end_slot?: string | null; batch_type?: string | null }, academyNames: Record<string, string> = {}): RequestLine {
  const time = [c.time_slot, c.end_slot].filter(Boolean).join(' – ');
  return { date: String(c.date).slice(0, 10), time, batchType: batchTypeLabel(c.batch_type, academyNames) };
}

/**
 * The message to paste to the coach: a greeting line, one numbered line per class (Date · Day · Time · Batch Type), and a
 * closing question. `coachName` and `academy` are the only other words in it.
 */
export function scheduleRequestText(lines: RequestLine[], opts: { coachName?: string; academy?: string; leave?: LeaveType } = {}): string {
  const sorted = [...lines].sort((a, b) => (a.date === b.date ? a.time.localeCompare(b.time) : a.date.localeCompare(b.date)));
  const who = opts.coachName ? `Hi ${opts.coachName},` : 'Hi,';
  const from = opts.academy ? ` (${opts.academy})` : '';
  const head = `${who} could you take ${sorted.length === 1 ? 'this extra class' : `these ${sorted.length} extra classes`}${from}?`;
  const body = sorted.map((l, i) => `${i + 1}. ${shortDate(l.date)} · ${weekdayOf(l.date)} · ${l.time} · ${l.batchType}`);
  return [head, '', ...body, '', 'Please reply with the numbers you can take.'].join('\n');
}

/** Distinct class dates of a set of classes (a short leave allows at most SHORT_LEAVE_MAX_DAYS). */
export const distinctDays = (classes: { date: string }[]) => new Set(classes.map((c) => String(c.date).slice(0, 10))).size;
