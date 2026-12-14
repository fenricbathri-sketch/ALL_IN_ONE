/** Coach break handover — the page's view of /api/handover/* (server/routes/handover.ts). Staff only. */
import { apiFetch } from '../../lib/api';
import type { LeaveType } from '../../../shared/handover';

export interface BreakRow {
  id: string;
  coach_id: string;
  coach_name: string;
  date_from: string;
  date_to: string;
  note: string | null;
  status: 'active' | 'cancelled';
  state: 'on_break' | 'upcoming' | 'ended' | 'cancelled';
  handed_over: number;
}

export interface PoolClass {
  class_id: string;
  date: string;
  weekday: string;
  time_slot: string;
  end_slot: string | null;
  start: string;
  batch_type: string | null;
  batch_name: string | null;
  level: string | null;
  level_number: number | null;
  is_tournament: boolean;
  students: number;
  /** Admin context only — never part of the copyable request */
  student_names: string[];
}

export interface AssignedClass {
  handover_id: string;
  change_set_id: string;
  class_id: string;
  date: string;
  time_slot: string;
  start: string;
  batch_type: string | null;
  level_number: number | null;
  leave_type: LeaveType;
  cover_coach_id: string | null;
  cover_coach: string;
  preference_override_reason: string | null;
}

export interface Pool {
  coach_id: string;
  from: string;
  to: string;
  today: string;
  first_open_day: string;
  classes: PoolClass[];
  assigned: AssignedClass[];
  truncated: boolean;
  batch_type_names: Record<string, string>;
}

export interface Note {
  kind: string;
  text: string;
}

export interface Verdict {
  class_id: string;
  date: string;
  time_slot: string;
  status: 'ok' | 'warn' | 'clash' | 'not_eligible' | 'blocked';
  takeable: boolean;
  warnings: Note[];
  blockers: Note[];
  clash: { date: string; time_slot: string; batch_name: string | null; students: number | null; note: string | null } | null;
  knows_students: number;
}

export interface Evaluation {
  cover_coach_id: string;
  total: number;
  takeable: number;
  clashing: number;
  not_eligible: number;
  blocked: number;
  with_warnings: number;
  match_pct: number | null;
  is_new_coach: boolean;
  verdicts: Verdict[];
}

export interface Candidate {
  coach_id: string;
  name: string;
  knows_students: number;
  priority: number | null;
  warnings: Note[];
}

export interface Suggestion {
  class_id: string;
  date: string;
  time_slot: string;
  none: boolean;
  more: number;
  candidates: Candidate[];
}

export interface HistoryGroup {
  change_set_id: string;
  title: string;
  status: string;
  applied_at: string;
  leave_type: LeaveType;
  can_undo: boolean;
  classes: { date: string; time_slot: string; batch_type: string | null; level_number: number | null; status: string; cover_coach: string; preference_override_reason: string | null }[];
}

export interface Assignment {
  class_id: string;
  date: string;
  cover_coach_id: string;
  override_reason?: string;
}

export const refOf = (c: { class_id: string; date: string }) => `${c.class_id}|${c.date}`;

export const handoverApi = {
  breaks: () => apiFetch<{ breaks: BreakRow[]; today: string }>('/api/handover/breaks'),
  createBreak: (body: { coach_id: string; from_date: string; to_date: string; note?: string }) =>
    apiFetch<{ id: string }>('/api/handover/breaks', { method: 'POST', body }),
  cancelBreak: (id: string, reason: string) => apiFetch(`/api/handover/breaks/${id}/cancel`, { method: 'POST', body: { reason } }),
  pool: (body: { coach_id: string; break_id?: string; from_date?: string; to_date?: string }) =>
    apiFetch<Pool>('/api/handover/pool', { method: 'POST', body }),
  evaluate: (body: { cover_coach_id: string; original_coach_id: string; classes: { class_id: string; date: string }[] }) =>
    apiFetch<Evaluation>('/api/handover/evaluate', { method: 'POST', body }),
  suggest: (body: { original_coach_id: string; classes: { class_id: string; date: string }[] }) =>
    apiFetch<{ classes: Suggestion[] }>('/api/handover/suggest', { method: 'POST', body }),
  assign: (body: { leave_type: LeaveType; break_id?: string | null; original_coach_id: string; assignments: Assignment[] }) =>
    apiFetch<{ change_set_id: string; handed_over: number; with_override: number }>('/api/handover/assign', { method: 'POST', body }),
  history: (q: { coach_id?: string; break_id?: string }) =>
    apiFetch<{ groups: HistoryGroup[] }>(`/api/handover/history?${new URLSearchParams(q as Record<string, string>).toString()}`),
  undo: (id: string, reason: string) => apiFetch(`/api/handover/${id}/undo`, { method: 'POST', body: { reason } }),
};
