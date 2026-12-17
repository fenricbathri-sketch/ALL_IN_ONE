/** The academy's time zone for this browser (shared/zone.ts). Any signed-in account may read it; without it the standard stays. */
import { getSupabase } from '../../lib/supabase';
import { setAcademyZone } from '../../../shared/zone';

export async function loadAcademyZone(): Promise<void> {
  try {
    const { data } = await getSupabase()!.from('academy_settings').select('timezone').limit(1).maybeSingle();
    setAcademyZone((data as { timezone?: string } | null)?.timezone);
  } catch {
    /* the standard stays */
  }
}
