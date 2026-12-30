/**
 * The words of the audit history, without a page around them, so they can be tested (server/lib/weeklyPlanShared.test.ts): used by the
 * Audit page and by "Recent changes".
 */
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
