/** The settings every page follows (shared/basics.ts), read once when somebody signs in. Without an answer the standard stays. */
import { getSupabase } from '../../lib/supabase';
import { applyBasics } from '../../../shared/basics';

export async function loadAcademyBasics(): Promise<void> {
  try {
    const supabase = getSupabase()!;
    const [settings, levels] = await Promise.all([
      supabase.from('academy_settings').select('timezone, week_starts_on, level_display, tournaments_enabled, setup_done').limit(1).maybeSingle(),
      supabase.from('curriculum_levels').select('level_number, name, short_code, active, sort_order'),
    ]);
    applyBasics(settings.data, levels.data);
  } catch {
    /* the standard stays */
  }
}
