import { ok } from '../core/http';
import type { RouteDef } from '../core/router';
import { getAdmin, rpc } from '../core/supabase';
import type { Actor } from '../core/actor';
import { schedulerConfigured, schedulerFetch } from '../core/scheduler';
import { academyMonth } from '../core/dates';

/**
 * Engine attention counts are expensive to build: one value per month AND schedule data version, for up to 5 minutes.
 * Any change to the schedule's data (a clear, a student leaving, a coach deleted) moves the version, so the badge never
 * keeps an old number (it showed "99+" after everything was cleared, 2026-12-04).
 */
const attentionCache = new Map<string, { at: number; n: number; v: number | null; keep: number }>();

async function scheduleVersion(): Promise<number | null> {
  try {
    const v = await rpc<Record<string, number | null>>('live_version', {});
    return v?.schedule_version ?? null;
  } catch {
    return null;
  }
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const MAX_MONTHS = 24;

/** The Action Center's open problems in the engine's answer: `open_problems` (count_only), or counted from the full list. Notes
 *  ("For your info") and breaks that end (a Student changes ticket) are no problems, as on the page. */
export function openProblems(json: any): number {
  if (typeof json?.open_problems === 'number') return json.open_problems;
  const items = Array.isArray(json?.items) ? json.items : [];
  return items.filter((i: any) => i?.group !== 'fyi' && i?.category !== 'BREAK_RESUME_DUE').length;
}

/** After a tick the number is read again, whatever the data version says. */
export const forgetAttention = (month: string) => void attentionCache.delete(month);

async function attentionCount(month: string): Promise<number | undefined> {
  if (!schedulerConfigured()) return undefined;
  const v = await scheduleVersion();
  const hit = attentionCache.get(month);
  if (hit && hit.v === v && Date.now() - hit.at < hit.keep) return hit.n;
  try {
    // The same list as the Action Center page (owner 2026-12-21: the badge showed 99+ over an empty page, because it counted
    // another list, with notes). count_only: the number without the list; an engine without it sends the list, which is
    // counted here, so either deploys first.
    const r = await schedulerFetch('/api/action-center', { query: `month=${month}&count_only=1`, timeoutMs: 8000 });
    if (r.status >= 400) return hit?.n;
    const n = openProblems(r.json);
    if (attentionCache.size >= MAX_MONTHS) attentionCache.clear();
    attentionCache.set(month, { at: Date.now(), n, v, keep: r.json?.pending ? 30_000 : 5 * 60_000 });   // plans still running: the number can still move
    return n;
  } catch {
    return hit?.n;
  }
}

/** Coach clashes waiting for a decision: they are cards of the Action Center too, kept in Clevermate's own database. */
async function clashCount(actor: Actor, month: string): Promise<number> {
  try {
    return ((await rpc<any[]>('schedule_clash_list', { p_actor: actor.id, p_month: month })) || []).length;
  } catch {
    return 0;
  }
}

/** Question cards of an uploaded Excel ("is this the same person?") and classes of it still waiting: on the page in every month. */
async function excelCount(actor: Actor): Promise<number> {
  try {
    return Number(await rpc<number>('excel_questions_count', { p_actor: actor.id })) || 0;
  } catch {
    return 0;
  }
}

export const navRoutes: RouteDef[] = [
  {
    method: 'GET',
    path: '/api/nav-counts',
    auth: 'staff',
    summary: 'Sidebar badges: pending approvals (approvers only), open problems of the Action Center for one month',
    handler: async (ctx) => {
      const asked = ctx.query.get('month') || '';
      const month = MONTH.test(asked) ? asked : academyMonth();
      // Group G: the Approvals badge is for attendance approvers only
      // The two counts are independent: asked at the same time (optimisation pass 2026-12-14; they were one after the other)
      const [count, engine, clashes, excel] = await Promise.all([
        ctx.actor.canApprove
          ? getAdmin().from('attendance_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending').then((r) => r.count)
          : Promise.resolve(0),
        attentionCount(month),
        clashCount(ctx.actor, month),
        excelCount(ctx.actor),
      ]);
      const attention = engine === undefined && !clashes && !excel ? undefined : (engine || 0) + clashes + excel;
      return ok({ counts: { approvals: count || 0, attention }, month, can_approve: ctx.actor.canApprove });
    },
  },
];
