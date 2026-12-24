/**
 * Typed client for the scheduling engine, through the staff-only server proxy
 * (/api/schedule/engine/* → engine /api/*). Same operations as the old scheduler UI's api.js.
 * The browser never holds the engine token; coaches can't reach any of this (403 on the server).
 */
import { apiFetch, ApiError } from '../../lib/api';
import { getSupabase } from '../../lib/supabase';
import { invalidateShared, shared } from '../../lib/sharedCache';

const E = '/api/schedule/engine';
const q = (params: Record<string, string | number | boolean | null | undefined>) => {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') sp.set(k, String(v));
  const s = sp.toString();
  return s ? `?${s}` : '';
};
const get = <T = any>(path: string) => apiFetch<T>(`${E}${path}`);
/** A big read every schedule screen needs: one shared copy until something changes (lib/sharedCache). */
const getShared = <T = any>(path: string) => shared<T>(`engine:${path}`, () => get<T>(path));
/** Writes (and anything that may write) drop the shared copies, so the next read is fresh. */
const post = <T = any>(path: string, body: unknown = {}) => apiFetch<T>(`${E}${path}`, { method: 'POST', body }).finally(invalidateShared);
const del = <T = any>(path: string) => apiFetch<T>(`${E}${path}`, { method: 'DELETE' }).finally(invalidateShared);
/** A POST that only checks or previews (never writes): keeps the shared copies. */
const check = <T = any>(path: string, body: unknown = {}) => apiFetch<T>(`${E}${path}`, { method: 'POST', body });

/** What stands in the way of bringing a deleted class back (engine: app/engine/deleted_classes.py). */
export interface RestoreConflicts {
  /** Blocks the whole class (coach busy or away, day passed, academy closed). */
  class: string[];
  /** Student id → why that student cannot come back (another class that day, on a break…). */
  students: Record<string, string[]>;
  notes: string[];
}

export interface DeletedClass {
  exception_id: string;
  month: string;
  class_id: string;
  date: string;
  time_slot: string;
  coach_name: string;
  student_ids: string[];
  student_names: string[];
  student_level?: string | null;
  batch_type?: string | null;
  batch_name?: string | null;
  is_tournament: boolean;
  deleted_at?: string | null;
  deleted_by?: string | null;
  reason: string;
  conflicts?: RestoreConflicts;
  restorable?: boolean;
}

export const isWaking = (err: unknown) => err instanceof ApiError && err.code === 'scheduler_waking';
export const isNotConfigured = (err: unknown) => err instanceof ApiError && err.code === 'scheduler_not_configured';

export interface EngineClass {
  /** Its coach was deleted or made inactive (upcoming class): kept for the students, waiting for a replacement coach */
  pending_coach_reassignment?: boolean;
  deleted_coach_name?: string | null;
  class_id: string;
  date: string;
  day: string;
  time_slot: string;
  coach_name: string;
  batch_name?: string | null;
  student_level: string;
  batch_type: string;
  student_ids: string[];
  student_names: string[];
  warnings: string[];
  is_manual_override?: boolean;
  is_tournament?: boolean;
  is_compensation?: boolean;
  has_compensation?: boolean;
  /** Group D: "C" per student — the class this student makes up (features/05). */
  compensation_for?: Record<string, { case_id?: string; kind?: string; missed_date?: string; missed_time?: string; missed_label?: string }> | null;
  /** Group D: a class built or created as a tournament. */
  tournament?: { kind?: string; label?: string; levels?: string[]; duration_minutes?: number } | null;
  /** Set when an exception (the ⓒ marker) changed this class: who, when, why, what broke, and how to revert. */
  exception_metadata?: {
    exception_id: string;
    subtype?: string;
    reason?: string;
    author?: string;
    created_at?: string;
    violated_rules?: any[];
    before?: any;
    after?: any;
  } | null;
}

/** The three kinds of plan the engine offers for a student's missing classes (Same routine / Best fit / Finish soonest). */
export interface PlanOption {
  set_id: string;
  set_kind: 'A' | 'B' | 'C';
  friendly_name?: string;
  pattern_text?: string;
  classes_covered?: number;
  is_complete?: boolean;
  needs_ok?: boolean;
  badges?: string[];
  items: any[];
  notes?: string[];
  title?: string;
  coaches?: string[];
}
export interface PlanSets {
  option_sets: PlanOption[];
  recommended_set_id: string | null;
  reasons?: string[];
  levers?: any[];
}

export interface FixPreviewResult {
  ok: boolean;
  summary: string;
  changes: { action: 'join' | 'new'; date: string; when: string; text: string; classmates: string[] }[];
  problems: { text: string; can_override: boolean }[];
  before: { scheduled: number; required: number };
  after: { scheduled: number; required: number };
}

export interface EffectiveSchedule {
  month: string;
  scheduled_classes: EngineClass[];
  [k: string]: any;
}

/** A coach who is free for a tournament, with their classes of the month (docs/features/15 §7). */
export interface FreeCoach { coach: string; classes: number }

// ── Schedule / outputs ──
export const engine = {
  health: () => get('/health'),
  config: () => get('/config'),
  updateConfig: (c: unknown) => post('/config', c),
  runSchedule: (start_date: string, end_date: string) => post('/schedule/run', { start_date, end_date }),
  effective: (month: string) => getShared<EffectiveSchedule>(`/effective-schedule${q({ month })}`),
  activeSchedule: (month: string) => getShared(`/schedule/latest/active${q({ month })}`),
  output: (scheduleId: string, n: 1 | 2 | 3 | 5, month: string) => get(`/schedule/${encodeURIComponent(scheduleId)}/output${n}${q({ month })}`),
  setStatus: (scheduleId: string, status: string) => post(`/schedule/${encodeURIComponent(scheduleId)}/status`, { status }),
  validateOverride: (scheduleId: string, data: unknown) => check(`/schedule/${encodeURIComponent(scheduleId)}/validate-override`, data),
  validate: (scheduleId: string, month: string) => get(`/schedule/${encodeURIComponent(scheduleId)}/validate${q({ month })}`),
  coachWhatsApp: (scheduleId: string, coach: string, month: string) => get<{ message?: string; text?: string; whatsapp?: string }>(`/schedule/${encodeURIComponent(scheduleId)}/coach/${encodeURIComponent(coach)}/whatsapp${q({ month })}`),
  tournamentCoaches: (ask: { date: string; start_time: string; duration_minutes?: number; levels?: string; class_id?: string }) => get<{ coaches: FreeCoach[] }>(`/tournaments/coaches${q(ask)}`),
  reassignBatchCoach: (data: unknown) => post('/schedule/reassign-batch-coach', data),

  // ── Exceptions (ⓒ overlay) ──
  validateException: (data: unknown) => check('/schedule/exception/validate', data),
  applyException: (data: unknown) => post('/schedule/exception/apply', data),
  revertException: (id: string, month: string) => post(`/schedule/exception/${encodeURIComponent(id)}/revert${q({ month })}`),
  exceptions: (month: string, status = 'active') => get(`/schedule/exceptions${q({ month, status })}`),

  // ── Month plans / baselines ──
  baselineStatus: (month: string) => get(`/baseline/status${q({ month })}`),
  activateBaseline: (month: string, version: number, user = 'Admin') => post('/baseline/activate', { month, version, user }),
  /** Month plans → Versions → Use: a saved version becomes the plan again, as built (later changes set aside; refused when published). */
  useBaseline: (month: string, version: number) => post<{ version: number; previous_version: number | null; class_count: number; changes_set_aside: number }>('/baseline/use', { month, version }),
  discardBaseline: (month: string) => post('/baseline/discard', { month }),
  generateNextMonth: (source_month: string, target_year: number, target_month: number, user = 'Admin') =>
    post('/baseline/generate-next-month', { source_month, target_year, target_month, user }),
  promoteEffective: (month: string, user = 'Admin') => post('/baseline/promote-effective', { month, user }),
  actualCompleted: (month: string, current_date?: string) => get(`/baseline/actual-completed${q({ month, current_date })}`),

  // ── Master data ──
  masterData: () => get('/master/data'),
  masterStudents: () => getShared('/master/students'),
  masterStats: () => get('/master/stats'),
  saveStudent: (s: unknown) => post('/master/students', s),
  studentBreak: (id: string, data: unknown) => post(`/master/students/${encodeURIComponent(id)}/break`, data),
  resumeBreak: (id: string, breakId: string, return_date: string) => post(`/master/students/${encodeURIComponent(id)}/break/${encodeURIComponent(breakId)}/resume`, { return_date }),
  cancelBreak: (id: string, breakId: string) => post(`/master/students/${encodeURIComponent(id)}/break/${encodeURIComponent(breakId)}/cancel`),
  markLeft: (id: string, left_date: string, reason: string) => post(`/master/students/${encodeURIComponent(id)}/leave`, { left_date, reason }),
  reactivate: (id: string) => post(`/master/students/${encodeURIComponent(id)}/reactivate`),
  leftStudents: () => get('/master/students-left'),
  saveCoach: (c: unknown) => post('/master/coaches', c),
  deleteCoach: (name: string, scope = 'remove_from_schedule') => del(`/master/coaches/${encodeURIComponent(name)}${q({ scope })}`),
  batches: () => getShared('/master/batches'),
  saveBatch: (b: unknown) => post('/master/batches', b),
  deleteBatch: (id: string, scope = 'remove_from_schedule') => del(`/master/batches/${encodeURIComponent(id)}${q({ scope })}`),
  convertBatchType: (student_id: string, new_batch_type: string, month: string) => post('/master/student/convert-batch', { student_id, new_batch_type, month }),
  changeLevel: (student_id: string, new_level: string, reason: string, month: string) => post('/master/student/change-level', { student_id, new_level, reason, month }),
  dataSummary: () => get('/data/summary'),

  // Coach priority is edited in Clevermate (Coaches → Coach priority, /api/coach-priority); the engine's in-memory matrix
  // endpoints refuse edits in the Clevermate profile (Phase 8)

  // ── Engine ──
  settings: () => get('/engine/settings'),
  updateSettings: (s: unknown) => post('/engine/settings', s),
  suggestions: (student_id: string, needed_classes: number, month: string) => get(`/engine/suggestions${q({ student_id, needed_classes, month })}`),
  acceptSuggestion: (p: unknown) => post('/engine/suggestions/accept', p),
  smartBatches: (month: string) => get(`/engine/smart-batches${q({ month })}`),
  consolidation: (month: string) => get(`/engine/consolidation-advisor${q({ month })}`),
  enqueue: (task_type: string, payload: unknown = {}) => post('/engine/tasks/enqueue', { task_type, payload }),
  taskStatus: () => get('/engine/tasks/status'),
  coachAvailability: (params: Record<string, string | undefined>) => get(`/coach-availability${q(params)}`),

  // ── Records / attention / activity ──
  deletedRecords: () => get('/deleted-records'),
  /** `month` only tells the server which published month to re-sync after the restore. */
  restoreDeleted: (id: string, month?: string) => post(`/deleted-records/${encodeURIComponent(id)}/restore${q({ month })}`),
  /** Action Center → Deleted classes: every deleted class of the month with its full snapshot and what blocks a restore. */
  deletedClasses: (month: string) => get<{ month: string; classes: DeletedClass[] }>(`/deleted-classes${q({ month })}`),
  /** Puts a deleted class back (safe to repeat: a second restore is refused, nothing doubles). `dropStudentIds` leave out
   *  students who now have another class that day. */
  restoreDeletedClass: (id: string, month: string, dropStudentIds: string[] = []) =>
    post<{ restored: string; class: EngineClass; without: string[]; notes: string[] }>(`/deleted-classes/${encodeURIComponent(id)}/restore`, { month, drop_student_ids: dropStudentIds }),
  attentionIssues: (month: string) => get(`/attention/issues${q({ month })}`),
  resolveIssue: (id: string, month: string, resolved_by = 'Admin') => post(`/attention/issues/${encodeURIComponent(id)}/resolve`, { month, resolved_by }),
  activity: (month?: string | null, after_id = 0, limit = 50) => get(`/activity${q({ month, after_id, limit })}`),
  /** M2.19: a change stopped by a never-overridable rule is one "Not saved" line in Recent changes. */
  logRefused: (month: string | null, title: string, detail: string) => post('/activity/refused', { month, title, detail }),
  flagReview: (id: string, note: string) => post(`/master/students/${encodeURIComponent(id)}/review`, { note }),
  resolveReview: (id: string) => post(`/master/students/${encodeURIComponent(id)}/review/resolve`, {}),
  engineAudit: (month?: string | null, limit = 100) => get(`/audit-logs${q({ month, limit })}`),

  // ── Action Center v2 (Group H, H6): the board; read-only, never from the shared cache (it follows the background solve) ──
  board: (month: string, retrySuggestions = false) => get<ActionBoard>(`/v2/action-center${q({ month, ...(retrySuggestions ? { retry_suggestions: 'true' } : {}) })}`),

  // ── Action Center ──
  actionCenter: (month: string, compute = false) => (compute ? get : getShared)(`/action-center${q({ month, compute: compute ? 1 : 0 })}`),
  previewFix: (p: unknown) => check('/action-center/preview', p),
  acceptFix: (p: unknown) => post('/action-center/accept', p),
  acceptFixesBulk: (month: string, accepts: unknown[]) => post('/action-center/accept-bulk', { month, accepts }),
  undo: (month: string, done_id: string) => post('/action-center/undo', { month, done_id }),
  undoExceptions: (month: string, exception_ids: string[]) => post('/action-center/undo', { month, exception_ids }),
  plans: (student_id: string, needed: number, month: string) => get<PlanSets>(`/engine/suggestions${q({ student_id, needed_classes: needed, month })}`),
  resolveItem: (month: string, item_id: string, title: string, issue_ids: string[]) => post('/action-center/resolve', { month, item_id, title, issue_ids }),
  snoozeItem: (month: string, item_id: string, title: string) => post('/action-center/snooze', { month, item_id, title }),
  acceptBatchIdea: (p: unknown) => post('/action-center/batch-idea/accept', p),
  studentWeek: (id: string, month: string, week_start: string) => get(`/action-center/student/${encodeURIComponent(id)}/week${q({ month, week_start })}`),
  coachWeek: (coach: string, month: string, week_start: string) => get(`/action-center/coach/${encodeURIComponent(coach)}/week${q({ month, week_start })}`),
};

/** Clevermate-side scheduling actions. */
export interface MonthState {
  month: string;
  state: 'draft' | 'locked';
  level_mixing: 'straight' | 'mixed' | null;
  build_summary: BuildSummary | null;
  built_at: string | null;
  locked_at: string | null;
  published_at: string | null;
  sessions_published: number | null;
  quotas_seeded: number | null;
  synced_at: string | null;
}
export interface BuildSummary {
  protected?: boolean;
  reason?: string;
  classes?: number;
  students?: number;
  students_full?: number;
  students_short?: number;
  classes_missing?: number;
  /** Half-empty classes that became part of another one at the same time. Only there when it is more than 0. */
  classes_merged?: number;
  /** Earlier changes set aside because they clashed with the new plan (a second class that day, or no class left to change). Only there when more than 0. */
  changes_set_aside?: number;
  /** SCH-09: "failed" = the check for earlier changes that clash with the new plan could not run (the plan is saved): never 0. */
  clash_check?: 'failed';
  /** Earlier changes that clash with the new plan but were left for the admin (tournament, make-up, shared class, class moved or edited later). Only there when more than 0. */
  changes_left?: number;
  /** Active coaches without levels or working hours (the engine's names): no build can give them a new class. Only there when there are some. */
  coaches_not_set_up?: string[];
  level_mixing?: string;
  /** Which version of the Academy Configuration the month was built with. */
  config_version?: number;
}
export interface BuildResponse {
  done: boolean;
  task_id?: string;
  status?: string;
  protected?: boolean;
  reason?: string;
  summary?: BuildSummary;
}

export const scheduling = {
  status: () => apiFetch<{ configured: boolean; awake: boolean }>('/api/schedule/status'),
  publish: (month: string) =>
    apiFetch<{ sessions: number; cancelled: number; quotasSeeded: number; unmatchedStudents: string[]; unmatchedCoaches: string[] }>('/api/schedule/publish', {
      method: 'POST',
      body: { month },
    }),
  months: (from?: string, to?: string) =>
    apiFetch<{ months: MonthState[] }>(`/api/schedule/months?${new URLSearchParams({ ...(from ? { from } : {}), ...(to ? { to } : {}) })}`).then((r) => r.months),
  /** No mode = the academy's default engine mode (Academy Configuration). */
  build: (month: string, mode?: 'straight' | 'mixed') => apiFetch<BuildResponse>('/api/schedule/build', { method: 'POST', body: { month, ...(mode ? { mode } : {}) } }),
  buildStatus: (taskId: string, month: string, mode?: string | null) =>
    apiFetch<BuildResponse>(`/api/schedule/build/${encodeURIComponent(taskId)}?month=${month}${mode ? `&mode=${mode}` : ''}`),
  /** SCH-09: run the clash check again for a draft month whose build could not run it. */
  recheckClashes: (month: string) =>
    apiFetch<{ checked: boolean; already?: boolean; changes_set_aside?: number; changes_left?: number }>(`/api/schedule/months/${encodeURIComponent(month)}/clash-check`, { method: 'POST', body: {} }),
  unlock: (month: string) => apiFetch<{ month: string; state: string }>('/api/schedule/unlock', { method: 'POST', body: { month } }),
  coachLinks: () => apiFetch<{ links: { coach_name: string; profile_id: string | null; profile_name: string | null; active: boolean }[] }>('/api/schedule/coach-links'),
  linkCoach: (coach_name: string, profile_id: string | null) => apiFetch('/api/schedule/coach-links', { method: 'PUT', body: { coach_name, profile_id } }),
  async upload(target: 'master' | 'baseline', file: File, fields: Record<string, string> = {}) {
    if (file.size > 8 * 1024 * 1024) throw new Error('File is larger than 8 MB.');
    const buf = new Uint8Array(await file.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return apiFetch('/api/schedule/upload', { method: 'POST', body: { target, filename: file.name, base64: btoa(bin), fields } });
  },
};

/** Downloads a file (Excel / .ics) from the engine through the proxy and saves it. */
export async function downloadEngineFile(path: string, fallbackName: string) {
  const { data } = (await getSupabase()?.auth.getSession()) ?? { data: { session: null } };
  const res = await fetch(`${E}${path}`, { headers: data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {} });
  if (!res.ok) {
    let msg = `Download failed (${res.status}).`;
    try {
      msg = (await res.json()).error || msg;
    } catch {
      /* not JSON */
    }
    throw new Error(msg);
  }
  const disp = res.headers.get('content-disposition') || '';
  const name = /filename="?([^";]+)"?/i.exec(disp)?.[1] || fallbackName;
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const engineFiles = {
  /** The filled sample of the one Excel that starts an academy, in its own levels and batch types. */
  startSample: () => downloadEngineFile('/excel-start/sample', 'Academy_Excel_Sample.xlsx'),
  template: () => downloadEngineFile('/download-template', 'academy_import_template.xlsx'),
  monthlyMatrix: (scheduleId: string, month: string) => downloadEngineFile(`/schedule/${encodeURIComponent(scheduleId)}/export-monthly-excel${q({ month })}`, `schedule_${month}.xlsx`),
  coachExcel: (scheduleId: string, coach: string, month: string) => downloadEngineFile(`/schedule/${encodeURIComponent(scheduleId)}/coach/${encodeURIComponent(coach)}/export-excel${q({ month })}`, `${coach}_${month}.xlsx`),
  coachIcs: (scheduleId: string, coach: string, month: string) => downloadEngineFile(`/schedule/${encodeURIComponent(scheduleId)}/coach/${encodeURIComponent(coach)}/export-ics${q({ month })}`, `${coach}_${month}.ics`),
  studentIcs: (scheduleId: string, studentCode: string, month: string) => downloadEngineFile(`/schedule/${encodeURIComponent(scheduleId)}/student/${encodeURIComponent(studentCode)}/export-ics${q({ month })}`, `${studentCode}_${month}.ics`),
  baselineTemplate: (month: string) => downloadEngineFile(`/baseline/template${q({ month })}`, `baseline_template_${month}.xlsx`),
  activeBaseline: (month: string) => downloadEngineFile(`/baseline/export-active${q({ month })}`, `baseline_${month}.xlsx`),
};

// ── Action Center v2 board (Group H, H6) ─────────────────────────────────────
export interface FixView {
  ref: string; source: 'together' | 'plan'; kind: string | null; name: string | null; label: string; classes: number; needed: number;
  complete: boolean; needs_ok: boolean; safe: boolean; badges: string[]; first_date: string | null;
}
/** One class the Admin may give a student missing classes (owner 2026-12-20): own coach first, then down the priority line. */
export interface ClassSuggestion {
  ref: string; date: string; weekday: string; time: string; when: string; coach: string; coach_label: string; own_coach: boolean;
  action: 'join' | 'new'; seats_before: number; seats_after: number; capacity: number; seats: string;
  /** null = keeps every rule; otherwise the rule it bends, with `warning` naming it. */
  rule: 'day_not_picked' | 'time_not_picked' | 'level_apart' | null; warning: string | null;
}
/** Why the student is short, day by day: their own days are used up, or every coach is full / nobody works then. */
export interface DayReasons {
  cause: 'days_full' | 'coaches_full' | null; headline: string;
  days: { weekday: string; dates_left: number; with_class: number; free: number; coaches_full: string[]; no_coach: string[]; text: string }[];
}
export interface BoardLever { kind: string; text: string; label: string; fixes: number; fixes_all: boolean; needs_ok: boolean; action: Record<string, any> }
export interface BoardCard {
  id: string; kind: string; cause: string; section: string; title: string; why: string; next?: string; detail?: string; category?: string;
  student_id?: string | null; student_name?: string | null; level?: string; batch_type?: string; coach?: string | null; date?: string | null;
  needed?: number; required?: number; scheduled?: number; urgent?: boolean; computing?: boolean; reasons?: string[];
  /** "17 of 12": how many too many, and the student's upcoming classes (actionCenter/OverCount.tsx). */
  over?: number; classes?: { class_id: string; date: string; time: string; when: string; coach: string }[];
  recommended: FixView | null; alternatives: FixView[]; levers: BoardLever[]; can_resolve?: boolean; issue_ids?: string[];
  fix?: any; messages?: string[]; group?: string;
  suggestions?: ClassSuggestion[]; day_reasons?: DayReasons | null; suggestions_pending?: boolean;
  /** SCH-07: the suggestions could not be worked out (a calculation problem, tried at most twice): never "no class fits". */
  suggestions_failed?: boolean;
  /** SCH-07: no suggestions because the student has no planning record in the engine yet. */
  suggestions_missing?: 'no_planning_record';
  /** What the card says, for its tick box (Ticks.tsx); absent on an engine from before it. */
  tick?: { key: string; facts: string; parts: string[] };
}
export interface ActionBoard {
  month: string; month_label: string; version: number;
  health: { score: number; band: 'green' | 'amber' | 'red'; line: string };
  counts: Record<string, any>;
  sections: { id: string; label: string; hint: string; cards: BoardCard[] }[];
  levers: { kind: string; text: string; label: string; students: number; classes: number; needs_ok: boolean; student_ids: string[] }[];
  causes: Record<string, string>;
  together: { status: 'none' | 'queued' | 'running' | 'ready' | 'failed'; students: number; of: number; seconds: number | null };
  plans: { pending?: number };
  /** Students whose suggestions are still being worked out in the background (the page looks again). */
  suggestions_pending?: number;
  waiting_error: string | null;
  done_today: { done_id: string; title: string }[];
  ticked?: { key: string; title: string; note: string; at: string | null }[];
}

/** After "Give the class to …": the classes that stay on their card because the new coach is away, or already teaches at that time. */
export const awayNote = (res: { away_classes_count?: number; busy_classes_count?: number } | null | undefined): string => {
  const stay = (n: number, why: string) => (n ? ` ${n} ${n === 1 ? 'class stays' : 'classes stay'} on the list: ${why}.` : '');
  return stay(res?.away_classes_count || 0, 'this coach is away then') + stay(res?.busy_classes_count || 0, 'this coach already has a class then');
};
