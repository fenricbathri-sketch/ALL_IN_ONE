/**
 * Coaches → Coach priority (MASTER_ENGINEERING_PROMPT Part B2 §5; migration 20261231110000_coach_priority_table).
 *
 *   GET   /api/coach-priority              every active level with its coaches in order (rank, tier, engine order)
 *   POST  /api/coach-priority/:level/op    { op: move | add | remove | tier, profile_id, position?, direction?, tier? }
 *   PATCH /api/coaches/:id/tier            { tier } — the coach's default band
 *   POST  /api/coaches/:id/depart          { reason? } — the coach left: off every list, coaching inactive, classes kept
 *
 * Staff only and behind the Settings PIN (owner decision 6: the safer option, as the editor this replaces). The database
 * does the work in one audited transaction (coach_priority_op). Before the migration is applied, move / add / remove still
 * work through the existing audited coach_priority_set (the whole list in one step); only tiers answer "not ready".
 * Remove never touches a class: the coach's future classes of that level come back for review.
 */
import { HttpError, ok } from '../core/http';
import type { RouteDef } from '../core/router';
import { getAdmin, rpc } from '../core/supabase';
import { academyToday } from '../../shared/zone';
import { levelLabel } from '../../shared/levels';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIERS = ['PRIMARY', 'NORMAL', 'LAST_RESORT'];
export const NOT_READY = 'Tiers and Coach departure need the database update 20261231110000_coach_priority_table. Ask the owner to apply it.';

export interface Flagged { session_id: string; date: string; start_time: string; batch: string | null; issue: 'COACH_NOT_QUALIFIED' }

/** The database calls, replaceable in tests. */
export const priorityDeps = {
  rpc,
  /** The level's coaches in rank order. */
  async list(level: number): Promise<string[]> {
    const r = await getAdmin().from('coach_level_priority').select('profile_id, rank').eq('level', level).order('rank');
    if (r.error) throw new HttpError(500, 'Could not read the priority list.');
    return (r.data || []).map((x: any) => x.profile_id);
  },
  /** Why this account cannot be added to a level (null = it can). */
  async addRefusal(profile: string): Promise<string | null> {
    const admin = getAdmin();
    const [p, s, cs] = await Promise.all([
      admin.from('profiles').select('full_name, account_status, coach_profiles!coach_profiles_user_id_fkey(coach_status)').eq('id', profile).maybeSingle(),
      admin.from('academy_settings').select('coordinator_profile_id').maybeSingle(),
      admin.from('coach_scheduling').select('tournament_role').eq('profile_id', profile).maybeSingle(),
    ]);
    if (p.error || s.error || cs.error) throw new HttpError(500, 'Could not check the coach.');
    const person: any = p.data;
    if (!person) return 'Unknown coach.';
    const name = person.full_name || 'This coach';
    if (!cs.data) return 'Only coach accounts can teach a level.';
    if ((s.data as any)?.coordinator_profile_id === profile) return `${name} is the coordinator (tournaments only) and cannot be listed for a level.`;
    if ((cs.data as any).tournament_role === 'tournament_only') return `${name} runs tournaments only and cannot be listed for a level.`;
    const cp = Array.isArray(person.coach_profiles) ? person.coach_profiles[0] : person.coach_profiles;
    if (person.account_status !== 'active' || cp?.coach_status !== 'active') return `${name} is not an active coach. Activate the coach first.`;
    return null;
  },
  /** The coach's future regular classes of this level (never changed here). */
  async futureClasses(profile: string, level: number): Promise<Flagged[]> {
    const today = academyToday();
    const r = await getAdmin().from('class_sessions').select('id, class_date, start_time, batch_label')
      .eq('coach_id', profile).eq('level', level).eq('status', 'scheduled').eq('kind', 'regular').gte('class_date', today)
      .order('class_date').order('start_time');
    // never "nothing to review" because a read failed: the owner rule depends on this list
    if (r.error) throw new HttpError(500, 'Could not list the coach’s classes; nothing was changed.');
    return (r.data || []).map((s: any) => ({ session_id: s.id, date: s.class_date, start_time: String(s.start_time).slice(0, 5), batch: s.batch_label, issue: 'COACH_NOT_QUALIFIED' }));
  },
};

/** The new functions are missing until the migration is applied. */
export function notReady(e: any): boolean {
  return /coach_priority_op|coach_default_tier_set|coach_depart|coach_level_priority_effective/.test(String(e?.message || ''))
    || e?.details?.db_code === 'PGRST202' || e?.details?.db_code === '42883';
}

const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), hi);

/** move / add / remove with the existing audited coach_priority_set (before the migration). */
export async function fallbackOp(actor: string, level: number, op: string, profile: string, position: number | null) {
  const cur = await priorityDeps.list(level);
  const at = cur.indexOf(profile);
  let next: string[];
  let flagged: Flagged[] = [];
  if (op === 'add') {
    if (at >= 0) throw new HttpError(409, `This coach is already listed for ${levelLabel(level)}.`, 'duplicate');
    const why = await priorityDeps.addRefusal(profile);
    if (why) throw new HttpError(422, why, 'invalid_input');
    const p = clamp(position ?? cur.length + 1, 1, cur.length + 1);
    next = [...cur.slice(0, p - 1), profile, ...cur.slice(p - 1)];
  } else {
    if (at < 0) throw new HttpError(404, `This coach is not listed for ${levelLabel(level)}.`, 'not_found');
    if (op === 'move') {
      if (position === null) throw new HttpError(422, 'Give the new place (1 = first).', 'invalid_input');
      const rest = cur.filter((x) => x !== profile);
      const p = clamp(position, 1, cur.length);
      next = [...rest.slice(0, p - 1), profile, ...rest.slice(p - 1)];
    } else {
      next = cur.filter((x) => x !== profile);
      flagged = await priorityDeps.futureClasses(profile, level);
    }
  }
  if (next.length === cur.length && next.every((x, i) => x === cur[i])) return { changed: false, flagged };
  await priorityDeps.rpc('coach_priority_set', { p_actor: actor, p_level: level, p_profile_ids: next });
  return { changed: true, flagged };
}

export const coachPriorityRoutes: RouteDef[] = [
  {
    method: 'GET',
    path: '/api/coach-priority',
    auth: 'staff',
    page: 'settings',
    summary: 'Every active level with its coaches in priority order (rank, tier, effective order)',
    handler: async () => {
      const admin = getAdmin();
      const [levels, eff] = await Promise.all([
        admin.from('curriculum_levels').select('level_number, name, active, sort_order').order('sort_order', { nullsFirst: false }).order('level_number'),
        admin.from('coach_level_priority_effective').select('level, profile_id, rank, tier_override, default_tier, effective_tier, effective_rank'),
      ]);
      if (levels.error) throw new HttpError(500, 'Could not load the levels.');
      const tiersReady = !eff.error;
      const rows: any[] = tiersReady
        ? eff.data || []
        : ((await admin.from('coach_level_priority').select('level, profile_id, rank')).data || []).map((r: any) => ({ ...r, effective_rank: r.rank }));
      const ids = [...new Set(rows.map((r) => r.profile_id))];
      const people = ids.length
        ? await admin.from('profiles').select('id, full_name, name_keep_exact, account_status, coach_profiles!coach_profiles_user_id_fkey(coach_status)').in('id', ids)
        : { data: [] as any[], error: null };
      if (people.error) throw new HttpError(500, 'Could not load the coaches.');
      const byId = new Map((people.data || []).map((p: any) => [p.id, p]));
      const out = (levels.data || []).filter((l: any) => l.active !== false).map((l: any) => ({
        level: l.level_number,
        name: l.name,
        coaches: rows.filter((r) => r.level === l.level_number).sort((a, b) => a.rank - b.rank).map((r) => {
          const p: any = byId.get(r.profile_id) || {};
          const cp = Array.isArray(p.coach_profiles) ? p.coach_profiles[0] : p.coach_profiles;
          return {
            profile_id: r.profile_id, full_name: p.full_name || '', name_keep_exact: !!p.name_keep_exact, rank: r.rank,
            tier_override: r.tier_override ?? null, default_tier: r.default_tier ?? 'NORMAL', effective_tier: r.effective_tier ?? 'NORMAL',
            effective_rank: r.effective_rank ?? r.rank, active: p.account_status === 'active' && cp?.coach_status === 'active',
          };
        }),
      }));
      return ok({ success: true, tiers_ready: tiersReady, levels: out });
    },
  },
  {
    method: 'POST',
    path: '/api/coach-priority/:level/op',
    auth: 'staff',
    page: 'settings',
    summary: 'One change to a level’s list: move (up / down / to a place), add, remove (classes untouched, flagged), tier',
    handler: async (ctx) => {
      const level = Number(ctx.params.level);
      if (!Number.isInteger(level) || level < 1 || level > 32767) throw new HttpError(400, 'Unknown level.');
      const b = ctx.body || {};
      const op = String(b.op || '');
      const profile = String(b.profile_id || '');
      if (!['move', 'add', 'remove', 'tier'].includes(op) || !UUID.test(profile)) throw new HttpError(400, 'Send op (move, add, remove, tier) and profile_id.');
      let position: number | null = b.position === undefined || b.position === null || b.position === '' ? null : Number(b.position);
      if (op === 'move' && (b.direction === 'up' || b.direction === 'down')) {
        const cur = await priorityDeps.list(level);
        const at = cur.indexOf(profile);
        if (at < 0) throw new HttpError(404, 'That coach is not listed for this level.');
        position = at + 1 + (b.direction === 'up' ? -1 : 1);
        if (position < 1 || position > cur.length) return ok({ success: true, changed: false, flagged: [] });
      }
      if (position !== null && (!Number.isInteger(position) || position < 1)) throw new HttpError(400, 'The place must be 1 or more.');
      const tier = b.tier === undefined || b.tier === null || b.tier === '' ? null : String(b.tier);
      if (tier !== null && !TIERS.includes(tier)) throw new HttpError(400, 'Tier must be PRIMARY, NORMAL or LAST_RESORT.');
      try {
        const r = await priorityDeps.rpc<{ changed: boolean; flagged?: Flagged[] }>('coach_priority_op', {
          p_actor: ctx.actor.id, p_level: level, p_op: op, p_profile: profile, p_position: position, p_tier: tier,
        });
        return ok({ success: true, changed: r.changed, flagged: r.flagged || [] });
      } catch (e) {
        if (!notReady(e)) throw e;
        if (op === 'tier') throw new HttpError(503, NOT_READY, 'not_ready');
        const r = await fallbackOp(ctx.actor.id, level, op, profile, position);
        return ok({ success: true, ...r });
      }
    },
  },
  {
    method: 'PATCH',
    path: '/api/coaches/:id/tier',
    auth: 'staff',
    page: 'settings',
    summary: 'A coach’s default tier (PRIMARY, NORMAL, LAST_RESORT) for every level without an override',
    handler: async (ctx) => {
      const tier = String(ctx.body?.tier || '');
      if (!TIERS.includes(tier)) throw new HttpError(400, 'Tier must be PRIMARY, NORMAL or LAST_RESORT.');
      const id = String(ctx.params.id || '');
      if (!UUID.test(id)) throw new HttpError(400, 'Unknown coach.');
      try {
        const r = await priorityDeps.rpc<{ changed: boolean }>('coach_default_tier_set', { p_actor: ctx.actor.id, p_profile: id, p_tier: tier });
        return ok({ success: true, changed: r.changed });
      } catch (e) {
        if (notReady(e)) throw new HttpError(503, NOT_READY, 'not_ready');
        throw e;
      }
    },
  },
  {
    method: 'POST',
    path: '/api/coaches/:id/depart',
    auth: 'staff',
    page: 'settings',
    summary: 'A coach left the academy: off every level list, coaching inactive, future classes kept and returned for review',
    handler: async (ctx) => {
      const id = String(ctx.params.id || '');
      if (!UUID.test(id)) throw new HttpError(400, 'Unknown coach.');
      const reason = ctx.body?.reason === undefined || ctx.body?.reason === null ? null : String(ctx.body.reason).trim().slice(0, 300) || null;
      try {
        const r = await priorityDeps.rpc<{ changed: boolean; levels?: number[]; flagged?: Flagged[] }>('coach_depart', { p_actor: ctx.actor.id, p_profile: id, p_reason: reason });
        return ok({ success: true, changed: r.changed, levels: r.levels || [], flagged: r.flagged || [] });
      } catch (e) {
        if (notReady(e)) throw new HttpError(503, NOT_READY, 'not_ready');
        throw e;
      }
    },
  },
];
