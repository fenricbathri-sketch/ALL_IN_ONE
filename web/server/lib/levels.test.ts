/** Lists of levels follow Settings (shared/levels.ts, docs/LEVELS_CUSTOMIZABLE_PLAN_2026-12-22.md plan §1). Made-up level names. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bySettingsOrder, compareLevels, isLevelRemoved, levelSearchTerms, levelSpan, levelsInUse, levelsVersion, levelText, rememberLevels, removedMark, setLevels, shownLevels, sortLevels, watchLevels } from '../../shared/levels';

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

test('CUST-06: search terms carry the custom name, short code and "removed"; the key stays "Level N"; other text is left alone', () => {
  rememberLevels([...levels.map((l) => ({ ...l, short_code: l.level_number === 12 ? 'BR' : null }))]);
  assert.equal(levelSearchTerms('Level 12'), 'Level 12 L12 BR Bridge');
  assert.equal(levelSearchTerms('Level 2'), 'Level 2 L2 Second removed');
  assert.equal(levelSearchTerms('Level 7'), 'Level 7 L7', 'a level not known yet: its number forms');
  assert.equal(levelSearchTerms('Intermediate 2'), 'Intermediate 2', 'a name is never read as a number');
  assert.equal(levelSearchTerms(null), '');
  setLevels('name', null);
  assert.equal(levelText('Level 12'), 'Bridge', 'the page shows the name; the search finds it');
  assert.ok(levelSearchTerms('Level 12').toLowerCase().includes(levelText('Level 12').toLowerCase()));
  rememberLevels(levels.map((l) => (l.level_number === 12 ? { ...l, name: 'Bridge renamed' } : l)));
  assert.ok(levelSearchTerms('Level 12').includes('Bridge renamed'), 'a rename is found at once');
  setLevels('number', null);
});

test('CUST-07: level groups in the Settings order; a range only for numbers in a row that are also side by side in Settings', () => {
  rememberLevels([]);
  assert.deepEqual([[1, 2], [6, 3, 5, 4], [3], [3, 12, 5], []].map((g) => levelSpan(g)), ['1–2', '3–6', '3', '3, 5 and 12', ''], 'no order known: as before');
  const std = Array.from({ length: 10 }, (_, i) => ({ level_number: i + 1, name: `L${i + 1}`, sort_order: i + 1, active: true }));
  rememberLevels(std);
  assert.deepEqual([[1, 2], [6, 3, 5, 4], [3, 5]].map((g) => levelSpan(g)), ['1–2', '3–6', '3 and 5'], 'the standard academy: unchanged');
  rememberLevels([...levels, { level_number: 4, name: 'Fourth', sort_order: 5, active: true }]);   // order 1, (2 removed), 12, 3, 4
  assert.equal(levelSpan([1, 12, 3]), '1, 12 and 3', 'Settings order, not 1, 3 and 12');
  assert.equal(levelSpan([12, 3]), '12 and 3', 'never "12–3"');
  assert.equal(levelSpan([3, 4]), '3–4');
  assert.equal(levelSpan([1, 3]), '1 and 3', 'levels 2 and 12 sit between them');
  assert.equal(levelSpan([1, 2]), '1–2', 'a removed level that is in the group still counts');
  // a draft's own order (Settings preview) wins over the saved one; reverse order lists, never a backwards range
  assert.equal(levelSpan([3, 4, 12], [4, 3, 12, 1]), '4, 3 and 12');
  rememberLevels(std.map((l) => ({ ...l, sort_order: 11 - l.level_number })));
  assert.equal(levelSpan([3, 4, 5]), '5, 4 and 3');
  rememberLevels(std.map((l) => ({ ...l, sort_order: 1 })));
  assert.equal(levelSpan([5, 3, 4]), '3–5', 'tied order: by number');
  rememberLevels([]);
});

test('CUST-07: forecast rows follow the Settings order; other texts stay after them as the engine gave them', () => {
  rememberLevels(levels);   // order 1, 2 (removed), 12, 3
  const rows = ['Level 3', 'Level 12', 'Beginner 1', 'Level 1', 'Intermediate 2'].map((level) => ({ level }));
  assert.deepEqual(bySettingsOrder(rows, (r) => r.level).map((r) => r.level), ['Level 1', 'Level 12', 'Level 3', 'Beginner 1', 'Intermediate 2']);
  rememberLevels([]);
  assert.deepEqual(bySettingsOrder([{ level: 'Level 10' }, { level: 'Level 2' }], (r) => r.level).map((r) => r.level), ['Level 2', 'Level 10'], 'standard: by number');
});
