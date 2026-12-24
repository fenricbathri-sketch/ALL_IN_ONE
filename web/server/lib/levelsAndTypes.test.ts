/**
 * Batch types and levels come from the academy's configuration (docs/PLAN_DYNAMIC_ACADEMY.md, step 2): the shared lookups with the
 * Clevermate standard and with an academy that has none of its types. npm run test:unit
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  classWords, academyBatchCode, allBatchTypes, batchSizeText, batchTypeChoice, batchTypeName, BatchTypeRef, engineBatchCode, findBatchType, mainBatchType, nameList,
  sharedBatchTypes, STANDARD_BATCH_TYPES, usableBatchTypes,
} from '../../shared/academyConfig';
import { niceTicks } from '../../src/components/charts/core';
import { batchTypeLabel, batchTypeNames } from '../../shared/handover';
import { classDistribution } from '../../shared/coachAttendance';
import { levelNumber, levelSpan, MAX_LEVEL } from '../../shared/levels';
import { mapEngineClasses } from './sessions';

const type = (code: string, name: string, min: number, max: number, sort_order: number, extra: Partial<BatchTypeRef> = {}): BatchTypeRef =>
  ({ code, engine_code: code, name, min_size: min, max_size: max, one_on_one: max === 1, sort_order, aliases: [], active: true, ...extra });
/** No type called G, S, L or I; P and POD start with the same letter, and so does the name of the one-on-one type. */
const madeUp = { batch_types: [
  type('BIG', 'Big class', 6, 12, 4, { aliases: ['HALL'] }), type('SOLO', 'Private', 1, 1, 1), type('P', 'Pair', 2, 2, 2),
  type('POD', 'Pod', 3, 5, 3), type('OLD', 'Old type', 2, 20, 5, { active: false }),
] };

test('the standard in the code is the standard of the template file', () => {
  const file = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../shared/academyTemplates/clevermate_standard.json'), 'utf8'));
  const keys = Object.keys(STANDARD_BATCH_TYPES[0]) as (keyof BatchTypeRef)[];
  assert.deepEqual(file.batch_types.map((b: any) => Object.fromEntries(keys.map((k) => [k, b[k]]))), STANDARD_BATCH_TYPES);
});

test('the standard: the same answers as the fixed letters gave', () => {
  for (const from of [null, undefined, { batch_types: [] }, { batch_types: STANDARD_BATCH_TYPES }]) {
    assert.deepEqual(['L', 'S', 'G', 'I', 'l', 'Squad', 'x', '', null].map((c) => academyBatchCode(from, c)), ['S', 'S', 'G', 'I', 'S', 'S', null, null, null]);
    assert.deepEqual(['S', 'G', 'I', 'x'].map((c) => engineBatchCode(from, c)), ['L', 'G', 'I', null]);
    assert.deepEqual(['S', 'L', 'G', 'I', 'MIXED', null].map((c) => batchTypeName(from, c)), ['Squad', 'Squad', 'Group', 'Individual', 'MIXED', '']);
    assert.equal(mainBatchType(from).code, 'G');
    assert.equal(batchTypeChoice(usableBatchTypes(from)), 'Individual, Squad or Group');
    assert.equal(nameList(sharedBatchTypes(from), 'and'), 'Group and Squad');
    assert.deepEqual(allBatchTypes(from).map(batchSizeText), ['1', '4', '7–8']);
  }
  assert.deepEqual(['I', 'S', 'L', 'G', 'x'].map((c) => batchTypeLabel(c)), ['Individual (1-to-1)', 'Squad', 'Squad', 'Group', 'Class']);
});

test('an academy of its own: found by whole code, spelling or name, never by the first letter', () => {
  assert.deepEqual(['P', 'POD', 'pod', 'Private', 'hall', 'Big class', 'G', 'L', 'S', 'PO'].map((c) => findBatchType(madeUp, c)?.code ?? null),
    ['P', 'POD', 'POD', 'SOLO', 'BIG', 'BIG', null, null, null, null]);
  assert.deepEqual(usableBatchTypes(madeUp).map((b) => b.code), ['SOLO', 'P', 'POD', 'BIG'], 'in the academy’s order, without the hidden one');
  assert.equal(batchTypeName(madeUp, 'OLD'), 'Old type', 'an old class keeps the name of a hidden type');
  assert.equal(mainBatchType(madeUp).code, 'BIG', 'never a hidden type, however big');
  assert.equal(nameList(sharedBatchTypes(madeUp), 'and'), 'Big class, Pod and Pair');
  const labels = batchTypeNames(madeUp.batch_types);
  assert.deepEqual(['SOLO', 'POD', 'G'].map((c) => batchTypeLabel(c, labels)), ['Private (1-to-1)', 'Pod', 'Class']);
});

test('published classes get the academy’s own code', () => {
  const cls = (batch_type: string) => ({ class_id: batch_type, date: '2030-03-04', time_slot: '06:00 PM', coach_name: 'COACHX', student_level: 'Level 12', batch_type, student_ids: [] });
  const maps = { coachIdByName: new Map(), studentIdByCode: new Map(), levelByName: new Map([['level 12', 12]]) };
  const codes = (types: BatchTypeRef[], list: string[]) => mapEngineClasses(list.map(cls), { ...maps, batchTypes: types }).sessions.map((s) => [s.batch_type, s.level]);
  assert.deepEqual(codes(madeUp.batch_types, ['POD', 'BIG', 'G']), [['POD', 12], ['BIG', 12], [null, 12]]);
  assert.deepEqual(codes(STANDARD_BATCH_TYPES, ['L', 'S', 'G', 'I', 'POD']).map(([c]) => c), ['S', 'S', 'G', 'I', null]);
});

test('a type called "Big class" is not followed by "class" again', () => {
  assert.equal(classWords('Seats held in each golden Big class class'), 'Seats held in each golden Big class');
  assert.equal(classWords('Big class classes with 1 student'), 'Big classes with 1 student');
  assert.equal(classWords('Group classes with 1 student, a Squad class, the class has'), 'Group classes with 1 student, a Squad class, the class has');
});

test('chart axis: whole numbers only, never the same label twice', () => {
  for (const max of [0, 0.5, 1, 2, 3, 4, 7, 10, 24, 99, 130, 19500]) {
    const t = niceTicks(max);
    assert.ok(t.every(Number.isInteger) && new Set(t).size === t.length && t[t.length - 1] >= max && t.length <= 6, `${max}: ${t}`);
  }
});

test('class types are listed in the academy’s order', () => {
  const row = (class_type_code: string) => ({ status: 'PRESENT', class_origin: 'REGULAR', is_tournament: false, class_type_code, class_type_snapshot: class_type_code, level_number: 1, level_snapshot: 'Level 1' }) as any;
  assert.deepEqual(classDistribution([row('BIG'), row('P'), row('SOLO')], usableBatchTypes(madeUp).map((b) => b.code)).byType.map((b) => b.key), ['SOLO', 'P', 'BIG']);
  assert.deepEqual(classDistribution([row('G'), row('S'), row('I')]).byType.map((b) => b.key), ['I', 'S', 'G']);
});

test('levels: any number up to 50', () => {
  assert.deepEqual(['Level 12', '50', 51, 0, 'L3'].map((l) => levelNumber(l as any)), [12, MAX_LEVEL, null, null, 3]);
  assert.deepEqual([[1, 2], [6, 3, 5, 4], [3], [3, 12, 5], []].map((g) => levelSpan(g)), ['1–2', '3–6', '3', '3, 5 and 12', '']);
});
