/**
 * Group K, phase K1 — Coach Attendance & Performance API (docs/features/10 §4 items 1.2–1.6; owner defaults §3).
 *
 *   GET  /api/coach-attendance?month=YYYY-MM                     every coach's numbers for one month
 *   GET  /api/coach-attendance/coaches/:id?month=YYYY-MM         one coach, a month (+ Week 1–n, class type / level split)
 *   GET  /api/coach-attendance/coaches/:id?from=…&to=…           one coach, any period (a week) up to 62 days
 *   GET  /api/coach-attendance/coaches/:id/months                the historical month picker
 *   POST /api/coach-attendance/records/:id/verify                admin verify / override {status, notes?}
 *
 * Admin + Super Admin only, no page lock (CQ2: schedule and attendance data, no contact or money data). A coach sees
 * their own classes through the existing coach login, never through these routes (the router refuses them: 403).
 * Every read first brings the month's records up to date with the published schedule (coach_attendance_sync: a past
 * month is never rewritten — only its first capture happens), then answers from the stored records.
 */
import { HttpError, ok } from '../core/http';
import type { RouteContext, RouteDef } from '../core/router';
import { getAdmin, rpc } from '../core/supabase';
import { getAcademyConfig } from '../core/config';
import { allBatchTypes } from '../../shared/academyConfig';
import {
  academyToday, attendanceMetrics, classDistribution, CoachAttendanceRow, COACH_ATT_STATUSES, coverKey, isMonth, isYmd, monthRange, monthsBetween,
  summarize, weekBreakdown,
} from '../../shared/coachAttendance';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_DAYS = 62;
const PAGE = 1000;

const COLUMNS = 'id, coach_id, schedule_session_id, session_key, class_date, month, start_time, end_time, coach_name_snapshot, '
  + 'class_type_snapshot, class_type_code, level_snapshot, level_number, batch_or_student_snapshot, is_tournament, class_origin, '
  + 'status, status_source, student_attendance_summary, notes, verified_by, verified_at';

export interface CoverRow {
  session_key: string;
  class_date: string;
  time_slot: string | null;
  batch_type: string | null;
  level_number: number | null;
  leave_type: 'break' | 'short_leave';
  cover_coach_id: string | null;
  original_coach_id: string | null;
  original_coach_key: string;
}

export interface VerifiedRow extends CoachAttendanceRow {
  verified_by_name: string | null;
}

/** I/O behind the routes (replaced by fakes in server/lib/coachAttendanceRoutes.test.ts). */
export const coachAttDeps = {
  /** The codes of the academy's batch types in its own order, for the class distribution. */
  typeOrder: async () => allBatchTypes(await getAcademyConfig()).map((b) => b.code),
  today: () => academyToday(),
  sync: (actorId: string, month: string, coachId: string | null) =>
    rpc<{ ok: boolean; frozen: boolean }>('coach_attendance_sync', { p_actor: actorId, p_month: month, p_coach: coachId }),
  verify: (actorId: string, recordId: string, status: string, notes: string | null) =>
    rpc<{ ok: boolean; unchanged: boolean; record: CoachAttendanceRow }>('coach_attendance_verify', { p_actor: actorId, p_record: recordId, p_status: status, p_notes: notes }),
  months: (actorId: string, coachId: string) => rpc<string[]>('coach_attendance_months', { p_actor: actorId, p_coach: coachId }),
  /** Every stored record in [from, to] (one coach, or all), paged past the 1,000-row API limit, in date / time order. */
  async loadRows(from: string, to: string, coachId: string | null): Promise<CoachAttendanceRow[]> {
    const out: CoachAttendanceRow[] = [];
    for (let offset = 0; ; offset += PAGE) {
      let q = getAdmin().from('coach_attendance_records').select(COLUMNS).gte('class_date', from).lte('class_date', to);
      if (coachId) q = q.eq('coach_id', coachId);
      const { data, error } = await q.order('class_date').order('start_time').order('id').range(offset, offset + PAGE - 1);
      if (error) {
        console.error('[coach-attendance]', error.message);
        throw new HttpError(500, 'Could not load coach attendance.');
      }
      out.push(...((data || []) as unknown as CoachAttendanceRow[]));
      if (!data || data.length < PAGE) return out;
    }
  },
  /** BREAK_HANDOVER Part 6.2: each coach's 1st-of-month baseline (coach_month_baselines). Missing table → none. */
  async baselines(month: string): Promise<Map<string, number>> {
    const { data, error } = await getAdmin().from('coach_month_baselines').select('coach_id, baseline_classes').eq('month', month);
    if (error) return new Map();
    return new Map((data || []).map((b: any) => [b.coach_id as string, Number(b.baseline_classes)]));
  },
  /** Live handovers in [from, to] (one coach as cover, or all): which EXTRA classes are cover classes, and for whom. */
  async covers(from: string, to: string, coachId: string | null): Promise<CoverRow[]> {
    let q = getAdmin().from('class_handovers').select('session_key, class_date, time_slot, batch_type, level_number, leave_type, cover_coach_id, original_coach_id, original_coach_key')
      .eq('status', 'active').gte('class_date', from).lte('class_date', to);
    if (coachId) q = q.eq('cover_coach_id', coachId);
    const { data, error } = await q.order('class_date').limit(2000);
    if (error) return [];
    return (data || []) as CoverRow[];
  },
  /** Display names of accounts (coaches, verifying admins). */
  async names(ids: string[]): Promise<Map<string, string>> {
    const uniq = [...new Set(ids.filter(Boolean))];
    if (!uniq.length) return new Map();
    const { data, error } = await getAdmin().from('profiles').select('id, full_name').in('id', uniq.slice(0, 500));
    if (error) throw new HttpError(500, 'Could not load names.');
    return new Map((data || []).map((p: any) => [p.id as string, String(p.full_name || '')]));
  },
};

/** month=YYYY-MM, or from/to dates (a week) — never more than 62 days. */
function period(ctx: RouteContext): { from: string; to: string; mode: 'month' | 'range'; month: string | null } {
  const month = ctx.query.get('month');
  if (month) {
    if (!isMonth(month)) throw new HttpError(400, 'Month must be YYYY-MM.');
    return { ...monthRange(month), mode: 'month', month };
  }
  const from = ctx.query.get('from') || '';
  const to = ctx.query.get('to') || '';
  if (!isYmd(from) || !isYmd(to)) throw new HttpError(400, 'Give a month (YYYY-MM) or from / to dates (YYYY-MM-DD).');
  if (to < from) throw new HttpError(400, 'The end date is before the start date.');
  const days = (Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10)) - Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10))) / 86_400_000;
  if (days >= MAX_DAYS) throw new HttpError(400, `At most ${MAX_DAYS} days at a time.`);
  return { from, to, mode: 'range', month: null };
}

/** Brings every month of the period up to date; true when any of them is a past (frozen) month. */
async function syncMonths(actorId: string, months: string[], coachId: string | null): Promise<boolean> {
  let frozen = false;
  for (const m of months) {
    const r = await coachAttDeps.sync(actorId, m, coachId);
    frozen = frozen || Boolean(r?.frozen);
  }
  return frozen;
}

async function withVerifierNames(rows: CoachAttendanceRow[]): Promise<VerifiedRow[]> {
  const names = await coachAttDeps.names(rows.map((r) => r.verified_by || '').filter(Boolean));
  return rows.map((r) => ({ ...r, verified_by_name: r.verified_by ? names.get(r.verified_by) || null : null }));
}

export const coachAttendanceRoutes: RouteDef[] = [
  {
    method: 'GET',
    path: '/api/coach-attendance',
    auth: 'staff',
    summary: "Coach attendance: every coach's numbers for one month",
    handler: async (ctx) => {
      const month = ctx.query.get('month') || coachAttDeps.today().slice(0, 7);
      if (!isMonth(month)) throw new HttpError(400, 'Month must be YYYY-MM.');
      const { from, to } = monthRange(month);
      const frozen = await syncMonths(ctx.actor.id, [month], null);
      const rows = await coachAttDeps.loadRows(from, to, null);
      const byCoach = new Map<string, CoachAttendanceRow[]>();
      for (const r of rows) {
        if (!r.coach_id) continue;
        byCoach.set(r.coach_id, [...(byCoach.get(r.coach_id) || []), r]);
      }
      const [names, baselines, covers] = await Promise.all([coachAttDeps.names([...byCoach.keys()]), coachAttDeps.baselines(month),
        coachAttDeps.covers(from, to, null)]);
      const coverKeys = (id: string) => new Set(covers.filter((c) => c.cover_coach_id === id).map((c) => coverKey(c.session_key, c.class_date)));
      const coaches = [...byCoach.entries()]
        .map(([id, list]) => ({ coach_id: id, name: names.get(id) || list[list.length - 1].coach_name_snapshot, summary: summarize(list),
                                metrics: attendanceMetrics(list, baselines.get(id) ?? null, coverKeys(id)) }))
        .sort((a, b) => a.name.localeCompare(b.name));
      return ok({ success: true, month, from, to, frozen, today: coachAttDeps.today(), coaches });
    },
  },
  {
    method: 'GET',
    path: '/api/coach-attendance/coaches/:id',
    auth: 'staff',
    summary: "Coach attendance: one coach's classes, numbers, weeks and class split for a month or a week",
    handler: async (ctx) => {
      const coachId = ctx.params.id;
      if (!UUID.test(coachId)) throw new HttpError(400, 'Invalid coach id.');
      const p = period(ctx);
      const frozen = await syncMonths(ctx.actor.id, monthsBetween(p.from, p.to), coachId);
      const rows = await withVerifierNames(await coachAttDeps.loadRows(p.from, p.to, coachId));
      const covers = await coachAttDeps.covers(p.from, p.to, coachId);
      const [names, typeOrder] = await Promise.all([coachAttDeps.names([coachId, ...covers.map((c) => c.original_coach_id || '')]), coachAttDeps.typeOrder()]);
      // the 1st-of-month baseline only means something for a whole month
      const baseline = p.month ? (await coachAttDeps.baselines(p.month)).get(coachId) ?? null : null;
      const keys = new Set(covers.map((c) => coverKey(c.session_key, c.class_date)));
      return ok({
        success: true,
        coach: { id: coachId, name: names.get(coachId) || rows[rows.length - 1]?.coach_name_snapshot || '' },
        period: { from: p.from, to: p.to, mode: p.mode, month: p.month },
        today: coachAttDeps.today(),
        frozen,
        rows,
        summary: summarize(rows),
        metrics: attendanceMetrics(rows, baseline, keys),
        // +N Additional / Cover classes: the cover ones with the coach they covered for (BREAK_HANDOVER Part 6.2)
        covers: covers.map((c) => {
          const r = rows.find((x) => coverKey(x.session_key, x.class_date) === coverKey(c.session_key, c.class_date));
          return { date: c.class_date, time_slot: c.time_slot, batch_type: c.batch_type, level_number: c.level_number, leave_type: c.leave_type,
                   covered_for: (c.original_coach_id && names.get(c.original_coach_id)) || c.original_coach_key, status: r?.status || 'PENDING' };
        }),
        weeks: p.month ? weekBreakdown(rows, p.month) : null,
        distribution: classDistribution(rows, typeOrder),
      });
    },
  },
  {
    method: 'GET',
    path: '/api/coach-attendance/coaches/:id/months',
    auth: 'staff',
    summary: "Coach attendance: the months with records or published classes for one coach (month picker)",
    handler: async (ctx) => {
      if (!UUID.test(ctx.params.id)) throw new HttpError(400, 'Invalid coach id.');
      const current = coachAttDeps.today().slice(0, 7);
      const months = (await coachAttDeps.months(ctx.actor.id, ctx.params.id)) || [];
      return ok({ success: true, current, months: [...new Set([current, ...months])].sort().reverse() });
    },
  },
  {
    method: 'POST',
    path: '/api/coach-attendance/records/:id/verify',
    auth: 'staff',
    summary: 'Coach attendance: an admin verifies or overrides one class (Present / Absent / Pending / Cancelled + note), audited',
    handler: async (ctx) => {
      if (!UUID.test(ctx.params.id)) throw new HttpError(400, 'Invalid record id.');
      const status = String(ctx.body?.status || '').trim().toUpperCase();
      if (!COACH_ATT_STATUSES.includes(status as any)) throw new HttpError(400, 'Status must be Present, Absent, Pending or Cancelled.');
      const raw = ctx.body?.notes;
      if (raw !== undefined && raw !== null && typeof raw !== 'string') throw new HttpError(400, 'A note must be text.');
      if (typeof raw === 'string' && raw.trim().length > 500) throw new HttpError(400, 'A note can be at most 500 characters.');
      const res = await coachAttDeps.verify(ctx.actor.id, ctx.params.id, status, raw === undefined ? null : raw ?? '');
      const [record] = await withVerifierNames([res.record]);
      return ok({ success: true, unchanged: Boolean(res.unchanged), record });
    },
  },
];
