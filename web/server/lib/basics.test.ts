/** The settings every page follows (shared/basics.ts, step 7): levels by number or name, first day of the week, the grand tournament's date. */
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { applyBasics, applyBasicsOf, hasTournaments } from '../../shared/basics';
import { levelCode, levelForRating, levelLabel, levelsInText, levelText, levelTitle, showsLevelNames } from '../../shared/levels';
import { dateOfRule, weekStart, weekWords } from '../../shared/week';
import { academyZone } from '../../shared/zone';

const standard = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../shared/academyTemplates/clevermate_standard.json'), 'utf8'));
afterEach(() => applyBasicsOf(standard));

test('the Clevermate standard prints everything as before', () => {
  applyBasicsOf(standard);
  assert.deepEqual([levelLabel(3), levelLabel(3, 'Tactics Starter'), levelLabel(3, 'Tactics Starter', ' – '), levelCode(3), levelTitle(3, 'Tactics Starter'), levelText('Level 3')],
    ['Level 3', 'Level 3 · Tactics Starter', 'Level 3 – Tactics Starter', 'L3', 'L3 - Tactics Starter', 'Level 3']);
  assert.deepEqual([levelLabel('—'), levelCode(null), levelText(null)], ['Level —', '—', '']);
  assert.equal(levelsInText('POD Level 3 Batch 1'), 'POD Level 3 Batch 1');
  assert.deepEqual([academyZone(), hasTournaments(), showsLevelNames(), weekWords()], ['Asia/Kolkata', true, false, 'Monday–Sunday']);
  assert.deepEqual(['2026-03-09', '2026-03-15'].map(weekStart), ['2026-03-09', '2026-03-09']);
});

test('levels by name; a level without a name keeps its number; the short name is the academy’s', () => {
  applyBasics({ level_display: 'name' }, [{ level_number: 1, name: 'Beginner', short_code: 'BEG' }, { level_number: 2, name: 'Club', short_code: null }]);
  assert.deepEqual([levelLabel(1), levelLabel(1, 'Starter'), levelTitle(2, 'Club'), levelText('Level 2'), levelText('Basic 1'), levelLabel(7)],
    ['Beginner', 'Starter', 'Club', 'Club', 'Basic 1', 'Level 7']);
  assert.deepEqual([levelCode(1), levelCode(2)], ['BEG', 'L2']);
  assert.deepEqual([levelsInText('POD Level 1 Batch 2'), levelsInText('Level 2 · Level 7'), levelsInText('Level 12'), levelsInText(null)],
    ['POD Beginner Batch 2', 'Club · Level 7', 'Level 12', '']);
});

test('a week that starts on Sunday or Saturday', () => {
  applyBasics({ week_starts_on: 6 });
  assert.deepEqual(['2026-03-14', '2026-03-15', '2026-03-16'].map(weekStart), ['2026-03-08', '2026-03-15', '2026-03-15']);
  assert.equal(weekWords(), 'Sunday–Saturday');
  applyBasics({ week_starts_on: 5 });
  assert.equal(weekStart('2026-03-16'), '2026-03-14');
});

test('the usual date of the grand tournament', () => {
  assert.equal(dateOfRule('last_saturday', '2027-02'), '2027-02-27');
  assert.equal(dateOfRule('first_monday', '2027-03'), '2027-03-01');
  assert.equal(dateOfRule('fourth_sunday', '2027-02'), '2027-02-28');
  assert.equal(dateOfRule('by_hand', '2027-02'), null);
  assert.equal(dateOfRule(undefined, '2027-02'), null);
});

test('the level that fits a rating: only levels with a range, hidden ones never', () => {
  const levels = [{ number: 1, active: true, rating_max: 999 }, { number: 2, active: true, rating_min: 1000, rating_max: 1399 }, { number: 3, active: false, rating_min: 1400 }, { number: 4, active: true }];
  assert.deepEqual([300, 1000, 1399, 1500, null].map((r) => levelForRating(levels, r)), [1, 2, 2, null, null]);
});
