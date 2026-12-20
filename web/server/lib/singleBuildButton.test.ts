import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const WEB_ROOT = path.resolve(import.meta.dirname, '..', '..');
const SRC_ROOT = path.join(WEB_ROOT, 'src');

function* walkTs(dir: string): Generator<string> {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walkTs(full);
    else if (/\.(ts|tsx)$/.test(entry.name)) yield full;
  }
}

test('only MonthPlans.tsx opens BuildScheduleDialog and RebuildMonthButton is gone', () => {
  const dialogCallers: string[] = [];
  const rebuildRefs: string[] = [];

  for (const file of walkTs(SRC_ROOT)) {
    const rel = path.relative(WEB_ROOT, file).replace(/\\/g, '/');
    const text = fs.readFileSync(file, 'utf8');
    if (text.includes('<BuildScheduleDialog')) dialogCallers.push(rel);
    if (text.includes('RebuildMonthButton')) rebuildRefs.push(rel);
  }

  assert.deepEqual(dialogCallers, ['src/features/schedule/MonthPlans.tsx']);
  assert.deepEqual(rebuildRefs, []);
  assert.equal(fs.existsSync(path.join(SRC_ROOT, 'features/schedule/RebuildMonthButton.tsx')), false);
});
