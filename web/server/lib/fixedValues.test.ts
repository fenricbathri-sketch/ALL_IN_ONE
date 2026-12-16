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

test('India time: the rest goes with the time zone setting (step 4)', () => {
  assert.deepEqual(count(/Asia\/Kolkata|330 \* 60_000|5\.5 \* 3600_000|\+05:30/g), INDIA_TIME);
});

const INDIA_TIME: Record<string, number> = {
  'server/core/dates.ts': 1,
  'server/lib/compensation.ts': 1,
  'server/routes/accounts.ts': 1,
  'server/routes/audit.ts': 2,
  'server/routes/coachPriority.ts': 1,
  'server/routes/coachProfile.ts': 1,
  'server/routes/holidays.ts': 1,
  'server/routes/overview.ts': 1,
  'server/routes/studentLifecycle.ts': 1,
  'server/routes/tournaments.ts': 1,
  'shared/coachAttendance.ts': 1,
  'src/features/schedule/DispatchDialog.tsx': 1,
  'src/features/schedule/MonthPlans.tsx': 2,
  'src/features/schedule/RecentChanges.tsx': 2,
  'src/features/schedule/ResyncNotice.tsx': 1,
  'src/features/settings/AcademyConfigSettings.tsx': 1,
  'src/features/students/StudentForm.tsx': 3,
  'src/features/students/lifecycle.ts': 1,
  'src/lib/dateUtils.ts': 1,
  'src/pages/AuditPage.tsx': 2,
  'src/pages/BatchesPage.tsx': 1,
  'src/pages/StudentProfilePage.tsx': 1,
};
