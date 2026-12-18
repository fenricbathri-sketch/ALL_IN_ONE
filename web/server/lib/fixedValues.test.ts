/**
 * The guard of the dynamic academy (docs/PLAN_DYNAMIC_ACADEMY.md): counts the values that are still written in the code although every
 * academy has its own. A number may only go down: when a step removes some, lower it here. Never raise one to get a change through;
 * read the value from the configuration (shared/academyConfig.ts, src/features/academy/batchTypes.tsx). Comments don't count.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../..');
const files = ['src', 'server', 'shared'].flatMap((dir) =>
  (fs.readdirSync(path.join(ROOT, dir), { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !/\.test\.ts$/.test(f) && !f.startsWith('dev'))
    .map((f) => `${dir}/${f.replaceAll('\\', '/')}`));
const code = (f: string) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');

function count(what: RegExp): Record<string, number> {
  return Object.fromEntries(files.map((f) => [f, (code(f).match(what) || []).length] as const).filter(([, n]) => n > 0).sort(([a], [b]) => a.localeCompare(b)));
}

test('batch type letters: only in the Clevermate standard (and the letters of a chart path)', () => {
  assert.deepEqual(count(/'[GSLI]'|"[GSLI]"/g), {
    'shared/academyConfig.ts': 7,
    'src/components/charts/LineChart.tsx': 1,
    'src/components/charts/StatTile.tsx': 1,
  });
});

test('batch type names: only in the Clevermate standard', () => {
  assert.deepEqual(count(/\b(Squad|Individual)\b/g), { 'shared/academyConfig.ts': 2 });
  // "Group" alone is an ordinary word (group by …, a group of students); next to class or batch it is the type's name
  assert.deepEqual(count(/\bGroup (class|batch|seat)(es|s)?\b|\bgolden [Gg]roup\b/g), {});
});

test('no fixed list of levels', () => {
  assert.deepEqual(count(/\[1, 2, 3, 4, 5, 6, 7, 8, 9|[lL]evels? 1 ?(–|-|to|→) ?10/g), {});
});

test('golden hour and tournament times: only as the first value of a form (the engine reads the configuration)', () => {
  assert.deepEqual(count(/'(19:00|0?7:00 ?PM)'|"(19:00|0?7:00 ?PM)"/g), {
    'src/features/absences/TournamentsPanel.tsx': 2,   // a new tournament class by hand starts there until the owner changes it
    'src/features/schedule/WaitingLists.tsx': 1,       // when the configuration offers no start time at all
  });
  assert.deepEqual(count(/'(09:00|10:00|11:00)'|"(09:00|10:00|11:00)"/g), {
    'src/features/settings/academySetup/HoursCard.tsx': 1,
    'src/features/settings/academySetup/TournamentsCard.tsx': 1,
  });
});

test('India time: only the standard of the time zone setting (the code asks shared/zone.ts)', () => {
  assert.deepEqual(count(/Asia\/Kolkata|330 \* 60_000|5\.5 \* 3600_000|\+05:30/g), INDIA_TIME);
});

const INDIA_TIME: Record<string, number> = {
  'shared/zone.ts': 1,                          // the Clevermate standard, until the configuration is read
  'src/features/students/StudentForm.tsx': 1,   // a choice in the list of a student's own zones
};
