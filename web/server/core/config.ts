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
        admin.from('curriculum_levels').select('level_number, name, short_code'),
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
