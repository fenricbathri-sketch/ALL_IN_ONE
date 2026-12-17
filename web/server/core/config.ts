/**
 * Config reader: the ONE place web/server reads the Academy Configuration (public.academy_config_json()).
 * The scheduling engine gets the same configuration from the database itself (scheduler.active_metadata,
 * rewritten by triggers on every change), so web and engine can never disagree.
 */
import { getAdmin } from './supabase';
import { HttpError } from './http';
import type { AcademyConfig } from '../../shared/academyConfig';
import { setAcademyZone } from '../../shared/zone';

export async function getAcademyConfig(): Promise<AcademyConfig> {
  const { data, error } = await getAdmin().rpc('academy_config_json');
  if (error || !data) {
    console.error('[config] academy_config_json failed:', error?.message);
    throw new HttpError(500, 'Could not read the academy configuration.', 'db_error');
  }
  setAcademyZone((data as AcademyConfig).basics?.timezone);
  return data as AcademyConfig;
}

/** The academy's time zone, read again after five minutes (after thirty seconds when it could not be read: the last one stays). */
let zoneUntil = 0;
let zoneLoading: Promise<void> | null = null;
export async function ensureAcademyZone(): Promise<void> {
  if (Date.now() < zoneUntil) return;
  zoneLoading ??= (async () => {
    let minutes = 0.5;
    try {
      const { data, error } = await getAdmin().from('academy_settings').select('timezone').eq('id', 1).maybeSingle();
      if (!error) {
        setAcademyZone(data?.timezone);
        minutes = 5;
      }
    } catch {
      /* not configured or not reachable: the request itself says so */
    }
    zoneUntil = Date.now() + minutes * 60_000;
    zoneLoading = null;
  })();
  await zoneLoading;
}
