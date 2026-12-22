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
import { MAX_LEVEL } from '../../shared/levels';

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
      // The ID start the wizard suggests from the academy's name (sent only when there is one, so an older database still answers).
      const idStart = typeof ctx.body?.id_start === 'string' && ctx.body.id_start.trim() ? ctx.body.id_start.trim().slice(0, 20) : null;
      const { data, error } = await getAdmin().rpc('academy_setup_apply', {
        p_actor: ctx.actor.id, p: asConfig(ctx.body), p_expected_version: version,
        p_confirm_hash: typeof ctx.body?.confirm_hash === 'string' ? ctx.body.confirm_hash : null,
        ...(idStart ? { p_id_start: idStart } : {}),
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
  {
    method: 'POST',
    path: '/api/academy-config/levels/:level/delete',
    auth: 'staff',
    page: 'settings',
    summary: 'Delete a removed level that nothing ever used (its topics, coach rows and tournament target go with it; audited)',
    handler: async (ctx) => {
      const level = Number(ctx.params.level);
      if (!Number.isInteger(level) || level < 1 || level > MAX_LEVEL) throw new HttpError(400, 'Choose a level.');
      const version = ctx.body?.version == null ? null : Number(ctx.body.version);
      if (version !== null && (!Number.isInteger(version) || version < 1)) throw new HttpError(400, 'The configuration version is missing.');
      const { data, error } = await getAdmin().rpc('academy_level_delete', { p_actor: ctx.actor.id, p_level: level, p_expected_version: version });
      if (error) {
        if ((error as any).code === '42501') throw new HttpError(403, 'Admins only.', 'forbidden');
        console.error('[academy-config] level delete failed:', error.message);
        throw new HttpError(500, 'Could not delete the level.');
      }
      const r = data as any;
      if (!r?.ok) return refused(r);
      // As after a save: the level names and the order every answer follows are renewed at once.
      const { engine_rules: _behindThePin, ...config } = r.config;
      applyBasicsOf(config);
      return ok({ success: true, version: r.version, config });
    },
  },
  {
    method: 'POST',
    path: '/api/academy-config/batch-types/:code/delete',
    auth: 'staff',
    page: 'settings',
    summary: 'Delete a hidden batch type that nothing ever used, under any of its spellings (audited with the whole row)',
    handler: async (ctx) => {
      const code = String(ctx.params.code ?? '').trim().toUpperCase();
      if (!/^[A-Z]{1,4}$/.test(code)) throw new HttpError(400, 'Choose a batch type.');
      const version = ctx.body?.version == null ? null : Number(ctx.body.version);
      if (version !== null && (!Number.isInteger(version) || version < 1)) throw new HttpError(400, 'The configuration version is missing.');
      const { data, error } = await getAdmin().rpc('academy_batch_type_delete', { p_actor: ctx.actor.id, p_code: code, p_expected_version: version });
      if (error) {
        if ((error as any).code === '42501') throw new HttpError(403, 'Admins only.', 'forbidden');
        console.error('[academy-config] batch type delete failed:', error.message);
        throw new HttpError(500, 'Could not delete the batch type.');
      }
      const r = data as any;
      if (!r?.ok) return refused(r);
      // As after a save: the batch types every answer reads are renewed at once.
      const { engine_rules: _behindThePin, ...config } = r.config;
      applyBasicsOf(config);
      return ok({ success: true, version: r.version, config });
    },
  },
  {
    method: 'GET',
    path: '/api/academy-config/id-start',
    auth: 'staff',
    page: 'settings',
    summary: 'Where new student IDs start (the letters before the batch type, e.g. CM in CMG3001)',
    handler: async () => {
      const { data, error } = await getAdmin().from('academy_settings').select('student_id_start').eq('id', 1).maybeSingle();
      if (error) throw new HttpError(500, 'Could not load the ID start.');
      return ok({ success: true, student_id_start: (data as any)?.student_id_start ?? 'CM' });
    },
  },
  {
    method: 'PUT',
    path: '/api/academy-config/id-start',
    auth: 'staff',
    page: 'settings',
    summary: 'Change where new student IDs start (IDs already given never change; audited)',
    handler: async (ctx) => {
      const start = ctx.body?.student_id_start;
      if (typeof start !== 'string' || start.length > 20) throw new HttpError(400, 'Send the ID start as "student_id_start".');
      const { data, error } = await getAdmin().rpc('academy_id_start_save', { p_actor: ctx.actor.id, p_start: start });
      if (error) {
        if ((error as any).code === '42501') throw new HttpError(403, 'Admins only.', 'forbidden');
        console.error('[academy-config] id start save failed:', error.message);
        throw new HttpError(500, 'Could not save the ID start.');
      }
      const r = data as any;
      if (!r?.ok) return refused(r);
      return ok({ success: true, changed: !!r.changed, student_id_start: r.student_id_start });
    },
  },
];
