/**
 * The words of the audit history, without a page around them, so they can be tested (server/lib/weeklyPlanShared.test.ts): used by the
 * Audit page and by "Recent changes".
 */
import { clock12, WEEKDAYS_SHORT, type Availability } from '../../shared/academyConfig';

export type AuditModule = 'today' | 'schedule' | 'people' | 'attendance' | 'fees' | 'records' | 'contacts' | 'action_center' | 'academy_config' | 'security';

export interface AuditEvent {
  uid: string;
  at: string;
  actor_id: string | null;
  actor_name: string | null;
  actor_role: string | null;
  module: AuditModule;
  page: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  target_label: string | null;
  result: 'success' | 'refused';
  reason: string | null;
  changes: Record<string, { from?: unknown; to?: unknown; changed?: boolean }> | null;
  details: Record<string, unknown> | null;
  source: string;
}

/** The record a line is about, for people to read: its name, code or month. A bare internal ID says nothing, so it is left out
    (the line itself keeps it). */
const BARE_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const recordLabel = (r: Pick<AuditEvent, 'target_label'>) => (r.target_label && !BARE_ID.test(r.target_label) ? r.target_label : '');

/** Areas whose name in the code is not the word on the screen. */
const AREA_WORD: Record<string, string> = { weekly_plan: 'Absolute Schedule' };

/** "student.break_started" → "Student · break started". */
export const actionLabel = (a: string) => {
  const [head, ...rest] = a.split('.');
  const words = (s: string) => s.replace(/_/g, ' ');
  return rest.length ? `${AREA_WORD[head] ?? words(head).replace(/^\w/, (c) => c.toUpperCase())} · ${words(rest.join(' '))}` : words(a);
};

type Dict = Record<string, unknown>;
const isDict = (v: unknown): v is Dict => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Weekly times: the keys are weekdays, "0" (Monday) to "6", each with its windows. */
const isWeek = (v: unknown): v is Availability => isDict(v) && Object.keys(v).length > 0 && Object.entries(v).every(([k, w]) => /^[0-6]$/.test(k) && Array.isArray(w));

/** "Mon–Sat 5:00 PM–9:00 PM · Sun 9:00 AM–3:00 PM": days with the same times are said once, so another hour is seen too. */
export function weekText(week: Availability): string {
  const groups: { from: number; to: number; times: string }[] = [];
  for (let d = 0; d < 7; d++) {
    const times = (week[String(d)] || []).filter((w) => Array.isArray(w) && w.length === 2).map(([a, b]) => `${clock12(a)}–${clock12(b)}`).join(', ');
    if (!times) continue;
    const last = groups.at(-1);
    if (last && last.to === d - 1 && last.times === times) last.to = d;
    else groups.push({ from: d, to: d, times });
  }
  return groups.map((g) => `${WEEKDAYS_SHORT[g.from]}${g.to > g.from ? `–${WEEKDAYS_SHORT[g.to]}` : ''} ${g.times}`).join(' · ') || 'no times';
}

/** What a student's preferred times say (student_time_prefs): only what is set. */
function prefsText(p: Dict): string {
  const list = (v: unknown) => (Array.isArray(v) ? v : []);
  const temporary = list(p.temporary_overrides).filter(isDict);
  return [
    list(p.ranked_starts).length ? `starts ${list(p.ranked_starts).map((t) => clock12(String(t))).join(', ')}` : '',
    list(p.preferred_days).length ? `days ${list(p.preferred_days).map((d) => WEEKDAYS_SHORT[Number(d)] ?? d).join(', ')}` : '',
    p.strictness && p.strictness !== 'ranked' ? String(p.strictness) : '',
    p.avoid_back_to_back === true ? 'no classes back to back' : '',
    p.keep_routine === false ? 'routine may change' : '',
    ...temporary.map((o) => `${o.start} to ${o.end}: ${isWeek(o.availability) ? weekText(o.availability) : 'no times'}`),
  ].filter(Boolean).join('; ') || 'none set';
}

/** A value of the audit history for people to read; null = it has no short text (the line then says "changed"). Never "[object Object]". */
export function valueText(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v !== 'object') return String(v);
  if (Array.isArray(v)) return v.length ? (v.some((x) => typeof x === 'object' && x !== null) ? null : v.join(', ')) : '—';
  if (isWeek(v)) return weekText(v);
  if (isDict(v) && ('ranked_starts' in v || 'temporary_overrides' in v)) return prefsText(v);
  return null;
}

/** "level: 3 → 4", or "level: changed" when a value has no short text or both read the same. */
export function changeText(c: { from?: unknown; to?: unknown; changed?: boolean }): { from: string; to: string } | null {
  if (c.changed) return null;
  const from = valueText(c.from), to = valueText(c.to);
  return from === null || to === null || from === to ? null : { from, to };
}
