/** Coach attendance (Group K): the calls behind Coaches → Coach attendance. Admin / Super Admin only (the server refuses others). */
import { apiFetch } from '../../lib/api';
import type {
  AttendanceMetrics, CoachAttendanceRow, CoachAttendanceSummary, CoachAttStatus, DistributionBucket, WeekSummary,
} from '../../../shared/coachAttendance';

export interface CoachAttRow extends CoachAttendanceRow {
  verified_by_name: string | null;
}

export interface CoachPeriod {
  coach: { id: string; name: string };
  period: { from: string; to: string; mode: 'month' | 'range'; month: string | null };
  today: string;
  /** A past month: its records are history (verifying a class still works). */
  frozen: boolean;
  rows: CoachAttRow[];
  summary: CoachAttendanceSummary;
  /** Absolute / Additional / Total (BREAK_HANDOVER Part 6.2); the baseline only in month mode */
  metrics?: AttendanceMetrics;
  covers?: CoverClass[];
  weeks: WeekSummary[] | null;
  distribution: { byType: DistributionBucket[]; byLevel: DistributionBucket[] };
}

/** A class this coach took over from a coach on break / short leave. */
export interface CoverClass {
  date: string;
  time_slot: string | null;
  batch_type: string | null;
  level_number: number | null;
  leave_type: 'break' | 'short_leave';
  covered_for: string;
  status: CoachAttStatus;
}

export interface CoachOverview {
  month: string;
  today: string;
  frozen: boolean;
  coaches: { coach_id: string; name: string; summary: CoachAttendanceSummary; metrics?: AttendanceMetrics }[];
}

const base = '/api/coach-attendance';

export const coachAtt = {
  overview: (month: string) => apiFetch<CoachOverview>(`${base}?month=${month}`),
  month: (coachId: string, month: string) => apiFetch<CoachPeriod>(`${base}/coaches/${coachId}?month=${month}`),
  range: (coachId: string, from: string, to: string) => apiFetch<CoachPeriod>(`${base}/coaches/${coachId}?from=${from}&to=${to}`),
  months: (coachId: string) => apiFetch<{ current: string; months: string[] }>(`${base}/coaches/${coachId}/months`),
  /** notes: leave it out to keep the current note; '' clears it. */
  verify: (recordId: string, status: CoachAttStatus, notes?: string) =>
    apiFetch<{ record: CoachAttRow; unchanged: boolean }>(`${base}/records/${recordId}/verify`, {
      method: 'POST',
      body: notes === undefined ? { status } : { status, notes },
    }),
};
