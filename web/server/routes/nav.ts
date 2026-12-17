import { ok } from '../core/http';
import type { RouteDef } from '../core/router';
import { getAdmin, rpc } from '../core/supabase';
import { schedulerConfigured, schedulerFetch } from '../core/scheduler';
import { academyMonth } from '../core/dates';

/**
 * Engine attention counts are expensive to build: one value per month AND schedule data version, for up to 5 minutes.
 * Any change to the schedule's data (a clear, a student leaving, a coach deleted) moves the version, so the badge never
 * keeps an old number (it showed "99+" after everything was cleared, 2026-12-04).
 */
const attentionCache = new Map<string, { at: number; n: number; v: number | null }>();

async function scheduleVersion(): Promise<number | null> {
  try {
    const v = await rpc<Record<string, number | null>>('live_version', {});
    return v?.schedule_version ?? null;
  } catch {
    return null;
  }
}

/** The number of open issues in the engine's answer: `total` (count_only) or the length of the list. */
export function attentionTotal(json: any): number {
  if (typeof json?.total === 'number') return json.total;
  const list = Array.isArray(json) ? json : json?.issues;
  return Array.isArray(list) ? list.length : 0;
}

async function attentionCount(month: string): Promise<number | undefined> {
  if (!schedulerConfigured()) return undefined;
  const v = await scheduleVersion();
  const hit = attentionCache.get(month);
  if (hit && hit.v === v && Date.now() - hit.at < 5 * 60_000) return hit.n;
  try {
    // count_only (optimisation pass 2026-12-14): the number without the list (191 KB at 200 students). An engine
    // without count_only ignores it and sends the list, which is still counted, so either deploys first.
    const r = await schedulerFetch('/api/attention/issues', { query: `month=${month}&count_only=1`, timeoutMs: 8000 });
    const n = attentionTotal(r.json);
    attentionCache.set(month, { at: Date.now(), n, v });
    return n;
  } catch {
    return hit?.n;
  }
}

export const navRoutes: RouteDef[] = [
  {
    method: 'GET',
    path: '/api/nav-counts',
    auth: 'staff',
    summary: 'Sidebar badges: pending approvals (approvers only), schedule attention',
    handler: async (ctx) => {
      // Group G: the Approvals badge is for attendance approvers only
      // The two counts are independent: asked at the same time (optimisation pass 2026-12-14; they were one after the other)
      const [count, attention] = await Promise.all([
        ctx.actor.canApprove
          ? getAdmin().from('attendance_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending').then((r) => r.count)
          : Promise.resolve(0),
        attentionCount(academyMonth()),
      ]);
      return ok({ counts: { approvals: count || 0, attention }, can_approve: ctx.actor.canApprove });
    },
  },
];
