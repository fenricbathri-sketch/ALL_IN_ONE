/**
 * Dashboard links (owner request 2026-12-12): up to 4 link icons on every role's home dashboard.
 *   GET    /api/dashboard-links         any signed-in role (only the links that are set)
 *   PUT    /api/dashboard-links/:slot   Admin / Super Admin: label, https:// link, icon
 *   DELETE /api/dashboard-links/:slot   Admin / Super Admin
 * Writes go through dashboard_link_set / dashboard_link_remove AS the signed-in person (auth.uid()), which refuse a
 * Coach on their own and write one audit row each. No page lock: the links are not sensitive, and the pencil on the
 * dashboard must work without the Settings PIN (DECISIONS 2026-12-12).
 */
import { HttpError, ok } from '../core/http';
import type { RouteContext, RouteDef } from '../core/router';
import { getAdmin, userRpc } from '../core/supabase';
import { DashboardLink, isIcon, isSlot, linkLabelProblem, linkUrlProblem, safeHref } from '../../shared/dashboardLinks';

export const linkDeps = {
  async list(): Promise<DashboardLink[]> {
    const { data, error } = await getAdmin().from('dashboard_links').select('slot, label, url, icon, updated_at').order('slot');
    if (error) throw new HttpError(500, 'Could not load the dashboard links.');
    return (data || []) as DashboardLink[];
  },
  set: (ctx: RouteContext, slot: number, label: string, url: string, icon: string) =>
    userRpc(ctx.req.authorization, 'dashboard_link_set', { p_slot: slot, p_label: label, p_url: url, p_icon: icon }),
  remove: (ctx: RouteContext, slot: number) => userRpc(ctx.req.authorization, 'dashboard_link_remove', { p_slot: slot }),
};

function slotOf(ctx: RouteContext): number {
  const slot = Number(ctx.params.slot);
  if (!isSlot(slot)) throw new HttpError(400, 'The slot must be 1 to 4.');
  return slot;
}

export const dashboardLinkRoutes: RouteDef[] = [
  {
    method: 'GET',
    path: '/api/dashboard-links',
    auth: 'user',
    summary: 'Dashboard links: the link icons every role sees on the home dashboard (only those that are set)',
    handler: async () => {
      // a value the rules no longer accept is never handed to a page as a link
      const links = (await linkDeps.list()).filter((l) => isSlot(Number(l.slot)) && safeHref(l.url) !== null && isIcon(l.icon));
      return ok({ success: true, links });
    },
  },
  {
    method: 'PUT',
    path: '/api/dashboard-links/:slot',
    auth: 'staff',
    summary: 'Dashboard links: set one (label, https:// link, icon) — Admins and Super Admins, audited',
    handler: async (ctx) => {
      const slot = slotOf(ctx);
      const b = ctx.body || {};
      const problem = linkLabelProblem(b.label) || linkUrlProblem(b.url) || (isIcon(b.icon) ? null : 'Pick one of the icons.');
      if (problem) throw new HttpError(400, problem);
      const r = await linkDeps.set(ctx, slot, String(b.label).trim(), String(b.url).trim(), b.icon);
      return ok({ success: true, link: r.link });
    },
  },
  {
    method: 'DELETE',
    path: '/api/dashboard-links/:slot',
    auth: 'staff',
    summary: 'Dashboard links: remove one — Admins and Super Admins, audited',
    handler: async (ctx) => {
      const r = await linkDeps.remove(ctx, slotOf(ctx));
      return ok({ success: true, removed: Boolean(r.removed) });
    },
  },
];
