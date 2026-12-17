/**
 * Academy Configuration (prompt.md requirement 5 + hours + tournaments + quota): read, preview the impact, save.
 * Saving is one database function (academy_config_save): staff actor re-checked, validation, impact check (blocked /
 * needs confirmation), version check, audit with before → after — all in one transaction.
 */
import { HttpError, ok } from '../core/http';
import type { RouteDef } from '../core/router';
import { getAdmin } from '../core/supabase';
import { getAcademyConfig } from '../core/config';
import { applyBasicsOf } from '../../shared/basics';

function asConfig(body: any) {
  const c = body?.config;
  if (!c || typeof c !== 'object' || Array.isArray(c)) throw new HttpError(400, 'Send the whole configuration as "config".');
  return c;
}

/** A save the database refused: the reason, and for needs_confirm / blocked the list of what is affected. */
const refused = (r: any) => ({
  status: r?.status || 400,
  body: { success: false, error: r?.message || 'Not saved.', code: r?.error, details: r?.details ?? (r?.impact && { impact: r.impact, impact_hash: r.impact_hash }) },
});

export const academyConfigRoutes: RouteDef[] = [
  {
    method: 'GET',
    path: '/api/academy-setup',
    auth: 'super_admin',
    page: 'settings',
    summary: 'Setup wizard: was it finished, and may it still be used (only while the academy has no current students)',
    handler: async () => {
      const { data, error } = await getAdmin().rpc('academy_setup_state');
      if (error) throw new HttpError(500, 'Could not check the setup.');
      return ok({ success: true, ...(data as object) });
    },
  },
  {
    method: 'POST',
    path: '/api/academy-setup',
    auth: 'super_admin',
    page: 'settings',
    summary: 'Setup wizard: save the whole configuration with the level names (refused when the academy has current students; audited)',
    handler: async (ctx) => {
      const version = Number(ctx.body?.version);
      if (!Number.isInteger(version) || version < 1) throw new HttpError(400, 'The configuration version is missing.');
      const { data, error } = await getAdmin().rpc('academy_setup_apply', {
        p_actor: ctx.actor.id, p: asConfig(ctx.body), p_expected_version: version,
        p_confirm_hash: typeof ctx.body?.confirm_hash === 'string' ? ctx.body.confirm_hash : null,
      });
      if (error) {
        if ((error as any).code === '42501') throw new HttpError(403, 'Super Admins only.', 'forbidden');
        console.error('[academy-setup] save failed:', error.message);
        throw new HttpError(400, 'Some settings have the wrong format.', 'invalid');
      }
      const r = data as any;
      if (!r?.ok) return refused(r);
      const { engine_rules: _behindThePin, ...config } = r.config;
      applyBasicsOf(config);
      return ok({ success: true, version: r.version, config });
    },
  },
  {
    method: 'GET',
    path: '/api/academy-config',
    auth: 'staff',
    // Read by every form (batch types, levels, hours): stays open to staff when Settings is locked. Changing it needs the
    // Settings PIN. The engine rules stay out of it: they are behind the PIN, in GET …/engine-rules.
    summary: 'Academy Configuration (batch types, levels, hours, morning, tournaments, quota) — read by every form',
    handler: async () => {
      const { engine_rules: _behindThePin, ...config } = await getAcademyConfig();
      return ok({ success: true, config });
    },
  },
  {
    method: 'POST',
    path: '/api/academy-config/preview',
    auth: 'staff',
    page: 'settings',
    summary: 'Check a proposed configuration: errors and what it would affect (changes nothing)',
    handler: async (ctx) => {
      const { data, error } = await getAdmin().rpc('academy_config_preview', { p: asConfig(ctx.body) });
      if (error) throw new HttpError(400, 'Some settings have the wrong format.', 'invalid');
      return ok({ success: true, ...(data as object) });
    },
  },
  {
    method: 'PUT',
    path: '/api/academy-config',
    auth: 'staff',
    page: 'settings',
    summary: 'Save the configuration (version check, impact confirmation, audited)',
    handler: async (ctx) => {
      const version = Number(ctx.body?.version);
      if (!Number.isInteger(version) || version < 1) throw new HttpError(400, 'The configuration version is missing.');
      const reason = typeof ctx.body?.reason === 'string' ? ctx.body.reason.slice(0, 500) : null;
      const hash = typeof ctx.body?.confirm_hash === 'string' ? ctx.body.confirm_hash : null;
      const { data, error } = await getAdmin().rpc('academy_config_save', {
        p_actor: ctx.actor.id, p: asConfig(ctx.body), p_expected_version: version, p_confirm_hash: hash, p_reason: reason,
      });
      if (error) {
        if ((error as any).code === '42501') throw new HttpError(403, 'Admins only.', 'forbidden');
        console.error('[academy-config] save failed:', error.message);
        throw new HttpError(400, 'Some settings have the wrong format.', 'invalid');
      }
      const r = data as any;
      if (!r?.ok) {
        // needs_confirm / blocked carry the impact list so the page can show exactly what is affected.
        return { status: r?.status || 400, body: { success: false, error: r?.message || 'Not saved.', code: r?.error, details: r?.details, impact: r?.impact, impact_hash: r?.impact_hash } };
      }
      applyBasicsOf(r.config);
      return ok({ success: true, version: r.version, config: r.config, changed: r.changed });
    },
  },
  {
    method: 'GET',
    path: '/api/academy-config/versions',
    auth: 'staff',
    page: 'settings',
    summary: 'Configuration history (who changed what, when, why)',
    handler: async () => {
      const admin = getAdmin();
      const { data, error } = await admin
        .from('academy_config_versions')
        .select('version, reason, impact, changed_by, changed_at')
        .order('version', { ascending: false })
        .limit(50);
      if (error) throw new HttpError(500, 'Could not load the history.');
      const ids = [...new Set((data || []).map((v: any) => v.changed_by).filter(Boolean))];
      const { data: people } = ids.length ? await admin.from('profiles').select('id, full_name').in('id', ids) : { data: [] as any[] };
      const names = new Map((people || []).map((p: any) => [p.id, p.full_name]));
      return ok({ success: true, versions: (data || []).map((v: any) => ({ ...v, changed_by_name: names.get(v.changed_by) || null })) });
    },
  },
  {
    method: 'GET',
    path: '/api/academy-config/versions/:version',
    auth: 'staff',
    page: 'settings',
    summary: 'The configuration of one version, to go back to it (through the same check and save)',
    handler: async (ctx) => {
      const version = Number(ctx.params.version);
      if (!Number.isInteger(version) || version < 1 || version > 2_000_000_000) throw new HttpError(400, 'Choose a version from the history.');
      const { data, error } = await getAdmin().from('academy_config_versions').select('config').eq('version', version).maybeSingle();
      if (error) throw new HttpError(500, 'Could not load this version.');
      if (!data?.config) throw new HttpError(404, 'There is no such version.', 'not_found');
      return ok({ success: true, version, config: data.config });
    },
  },
  {
    method: 'GET',
    path: '/api/academy-config/engine-rules',
    auth: 'staff',
    page: 'settings',
    summary: 'The engine rules with their names, meanings, limits and standard values (saved as a part of the configuration)',
    handler: async () => {
      const { data, error } = await getAdmin()
        .from('academy_engine_rules')
        .select('key, rule_group, name, meaning, kind, default_value, min_value, max_value, options, advanced, value')
        .order('sort_order');
      if (error) throw new HttpError(500, 'Could not load the engine rules.');
      return ok({ success: true, rules: data || [] });
    },
  },
];
