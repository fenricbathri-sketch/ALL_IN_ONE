/** Lists of levels follow Settings (shared/levels.ts, docs/LEVELS_CUSTOMIZABLE_PLAN_2026-12-22.md plan §1). Made-up level names. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareLevels, isLevelRemoved, levelsInUse, levelsVersion, rememberLevels, removedMark, shownLevels, sortLevels, watchLevels } from '../../shared/levels';

const levels = [
  { level_number: 1, name: 'First', sort_order: 1, active: true },
  { level_number: 2, name: 'Second', sort_order: 2, active: false },   // removed, keeps its place
  { level_number: 12, name: 'Bridge', sort_order: 3, active: true },
  { level_number: 3, name: 'Third', sort_order: 4, active: true },
];

test('in use, in the Settings order; a removed level only while a shown record has it, after the others', () => {
  rememberLevels(levels);
  assert.deepEqual(levelsInUse(), [1, 12, 3]);
  assert.deepEqual(shownLevels(), [1, 12, 3]);
  assert.deepEqual(shownLevels([2, 3, null, undefined]), [1, 12, 3, 2]);
  assert.deepEqual(sortLevels([3, 12, 1]), [1, 12, 3]);
  assert.ok(compareLevels(12, 3) < 0);
  assert.equal(isLevelRemoved(2), true);
  assert.equal(isLevelRemoved(7), false, 'a level not known yet counts as in use');
  assert.deepEqual([removedMark(2), removedMark(3)], [' (removed)', '']);
});

test('before the levels have loaded: the names map gives the choice, by number', () => {
  rememberLevels([]);
  assert.deepEqual(shownLevels([5], [2, 1]), [1, 2, 5]);
});

test('the change counter moves only when the levels really change', () => {
  rememberLevels(levels);
  let told = 0;
  const stop = watchLevels(() => told++);
  const v = levelsVersion();
  rememberLevels(levels.map((l) => ({ ...l })));
  assert.equal(levelsVersion(), v, 'the same levels read again');
  rememberLevels(levels.map((l) => (l.level_number === 2 ? { ...l, active: true } : l)));
  assert.equal(levelsVersion(), v + 1, 'brought back');
  assert.equal(told, 1);
  stop();
  rememberLevels(levels);
  assert.equal(told, 1, 'no longer told after stopping');
});
