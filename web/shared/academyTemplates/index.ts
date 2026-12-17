/**
 * The templates of the setup wizard (docs/features/14_dynamic_academy_config.md §3). Each file is a whole configuration, as the database
 * gives it; the engine's tests build a month with every one. A template never replaces a document: configFromTemplate() puts it over the
 * one the academy has, because levels and batch types that exist are hidden, never removed.
 */
import type { AcademyConfig, BatchTypeConfig, LevelConfig } from '../academyConfig';
import blank from './blank.json';
import clevermateStandard from './clevermate_standard.json';
import offlineBigGroup from './offline_big_group.json';
import onlineRatingBatches from './online_rating_batches.json';
import practiceHall from './practice_hall.json';
import privateCoaching from './private_coaching.json';

type Template = Omit<AcademyConfig, 'version'>;

export interface TemplateInfo {
  key: string;
  name: string;
  text: string;
  config: Template;
}

const entry = (key: string, name: string, text: string, file: unknown): TemplateInfo => ({ key, name, text, config: file as Template });

export const TEMPLATES: TemplateInfo[] = [
  entry('clevermate_standard', 'Clevermate standard', '10 levels and three kinds of class (1, 4 and 7–8 students). 12 classes a month, Sunday tournaments, and the engine builds each month.', clevermateStandard),
  entry('offline_big_group', 'Big groups in a hall', '3 levels, groups up to 15. A coach may watch several groups at once. Your own timetable repeats every month.', offlineBigGroup),
  entry('online_rating_batches', 'Online batches by rating', '7 levels by rating, groups of 5 to 12 and one-on-one. Your own timetable repeats; tournaments on Sunday.', onlineRatingBatches),
  entry('private_coaching', 'Private coaching', 'One student, pairs and pods of 3 or 4. 8 classes a month, no tournaments, and the engine builds each month.', privateCoaching),
  entry('practice_hall', 'Practice hall', 'Groups, one-on-one and supervised play for up to 30. Your timetable repeats and the engine adds what is missing.', practiceHall),
  entry('blank', 'Start from nothing', 'One level and one kind of class. You add the rest.', blank),
];

/** A free code for a template's type whose own code already belongs to a type of the other kind (one-on-one or shared). */
function freeCode(code: string, taken: Set<string>): string {
  for (const c of 'XYZABCDEFGHIJKLMNOPQRSTUVW') if (!taken.has(code.slice(0, 3) + c)) return code.slice(0, 3) + c;
  return code;
}

/**
 * The academy's document with a template put over it, for the setup wizard. Levels 1, 2, 3… take the template's names and settings, and
 * batch types are matched by their code; whatever else exists is hidden. People (tournament coordinator and the like), the time zone and
 * the first month of automatic tournaments stay. `engine_rules` has only the rules the template sets; the others keep their value.
 * Hours and morning stay as they were: the database works them out of the windows.
 */
export function configFromTemplate(template: Template, now: AcademyConfig): AcademyConfig {
  const taken = new Set([...now.batch_types, ...template.batch_types].flatMap((b) => [b.code, b.engine_code, ...b.aliases]));
  const codeOf = new Map<string, string>();
  const types: BatchTypeConfig[] = template.batch_types.map((b) => {
    const had = now.batch_types.find((x) => x.code === b.code);
    if (had && had.one_on_one === b.one_on_one) {
      codeOf.set(b.code, b.code);
      return { ...b, engine_code: had.engine_code, aliases: had.aliases };
    }
    const code = had ? freeCode(b.code, taken) : b.code;
    taken.add(code);
    codeOf.set(b.code, code);
    return { ...b, code, engine_code: had ? code : b.engine_code };
  });
  const code = (c: string) => codeOf.get(c) ?? c;
  const unusedTypes = now.batch_types.filter((b) => !types.some((x) => x.code === b.code))
    .map((b, i): BatchTypeConfig => ({ ...b, sort_order: types.length + i + 1, active: false }));
  const levels = template.levels.map((l): LevelConfig => ({ ...now.levels.find((x) => x.number === l.number), ...l }));
  const unusedLevels = now.levels.filter((l) => !levels.some((x) => x.number === l.number))
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((l, i): LevelConfig => ({ ...l, sort_order: levels.length + i + 1, tournament_day: 'none', tournament_group: null, active: false }));
  const { coordinator_profile_id, excluded_profile_ids, lowest_priority_profile_ids, auto_from } = now.tournaments;
  return {
    ...structuredClone(template),
    version: now.version,
    batch_types: [...types, ...unusedTypes],
    levels: [...levels, ...unusedLevels],
    hours: now.hours,
    morning: now.morning,
    windows: template.windows!.map((w) => ({ ...w, batch_types: w.batch_types.map(code) })),
    basics: { ...template.basics!, timezone: now.basics?.timezone ?? template.basics!.timezone, setup_done: true },
    tournaments: {
      ...structuredClone(template.tournaments), batch_types: template.tournaments.batch_types.map(code),
      coordinator_profile_id, excluded_profile_ids, lowest_priority_profile_ids, auto_from,
    },
  };
}
