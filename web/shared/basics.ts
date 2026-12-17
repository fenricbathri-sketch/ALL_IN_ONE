/**
 * The few settings every page follows and that have to be known before anything is printed: time zone, how a level is shown, the first
 * day of the week and whether the academy has tournaments (docs/features/14 §2.1). Every signed-in account may read them. The server
 * reads them in server/core/config.ts, the browser in src/features/academy/basics.ts and with every configuration it loads or saves.
 */
import type { AcademyConfig } from './academyConfig';
import { LevelName, setLevels } from './levels';
import { setWeekStart } from './week';
import { setAcademyZone } from './zone';

export interface Basics {
  timezone?: string | null;
  week_starts_on?: number | null;
  level_display?: string | null;
  tournaments_enabled?: boolean | null;
  setup_done?: boolean | null;
}

let tournaments = true;
let setUp = true;
/** Off until the setup wizard was finished or skipped: it opens by itself for a Super Admin. */
export const isSetUp = (): boolean => setUp;
/** Off: the pages that are only about tournaments leave the menu (they still open by their address: old tournaments stay). */
export const hasTournaments = (): boolean => tournaments;

export function applyBasics(b: Basics | null | undefined, levels?: LevelName[] | null): void {
  if (!b) return;
  setAcademyZone(b.timezone);
  setWeekStart(b.week_starts_on);
  setLevels(b.level_display, levels);
  tournaments = b.tournaments_enabled !== false;
  setUp = b.setup_done !== false;
}

export const applyBasicsOf = (c: AcademyConfig): void =>
  applyBasics({ ...c.basics, tournaments_enabled: c.tournaments?.enabled }, c.levels);
