/**
 * Config reader: the ONE place web/server reads the Academy Configuration (public.academy_config_json()).
 * The scheduling engine gets the same configuration from the database itself (scheduler.active_metadata,
 * rewritten by triggers on every change), so web and engine can never disagree.
 */
import { getAdmin } from './supabase';
import { HttpError } from './http';
import type { AcademyConfig } from '../../shared/academyConfig';
import { applyBasics, applyBasicsOf } from '../../shared/basics';

export async function getAcademyConfig(): Promise<AcademyConfig> {
  const { data, error } = await getAdmin().rpc('academy_config_json');
  if (error || !data) {
    console.error('[config] academy_config_json failed:', error?.message);
    throw new HttpError(500, 'Could not read the academy configuration.', 'db_error');
  }
  applyBasicsOf(data as AcademyConfig);
  return data as AcademyConfig;
}

/**
 * The settings every answer follows (shared/basics.ts: time zone, how a level is shown), read again after five minutes; after thirty
 * seconds when they could not be read: the last ones stay.
 */
let readAgainAt = 0;
let reading: Promise<void> | null = null;
export async function ensureAcademyBasics(): Promise<void> {
  if (Date.now() < readAgainAt) return;
  reading ??= (async () => {
    let minutes = 0.5;
    try {
      const admin = getAdmin();
      const [settings, levels] = await Promise.all([
        admin.from('academy_settings').select('timezone, week_starts_on, level_display, tournaments_enabled').eq('id', 1).maybeSingle(),
        admin.from('curriculum_levels').select('level_number, name, short_code, active, sort_order'),
      ]);
      if (!settings.error && !levels.error) {
        applyBasics(settings.data, levels.data);
        minutes = 5;
      }
    } catch {
      /* not configured or not reachable: the request itself says so */
    }
    readAgainAt = Date.now() + minutes * 60_000;
    reading = null;
  })();
  await reading;
}

/**
 * The academy's levels as they are now (one fresh read, never the five-minute copy above: another server may have removed a level a
 * second ago): which are in use, and the order set in Settings. For the coach level lists (docs/LEVELS_CUSTOMIZABLE_PLAN_2026-12-22.md
 * plan §2): a removed level's coach rows are kept in the database, so Bring back brings the coaches back, but no list shows them.
 */
export async function levelsNow(): Promise<{ inUse: (level: number) => boolean; order: (a: number, b: number) => number }> {
  const { data, error } = await getAdmin().from('curriculum_levels').select('level_number, active, sort_order');
  if (error) throw new HttpError(500, 'Could not load the levels.', 'db_error');
  const rows = new Map((data || []).map((l: any) => [Number(l.level_number), l]));
  const rank = (n: number) => rows.get(n)?.sort_order ?? Number.MAX_SAFE_INTEGER;
  return {
    inUse: (level) => rows.get(Number(level))?.active === true,
    order: (a, b) => rank(a) - rank(b) || a - b,
  };
}
