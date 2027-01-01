/** Two people, one batch: what the form on People → Batches says it changed (src/features/schedule/batchChanges.ts). The engine compares:
 *  scheduler/tests/test_master_batch_editor.py. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { type Batch, batchSeen, batchValues, boxesOf } from '../../src/features/schedule/batchChanges';

const stored: Batch = { batch_id: 'B-1', batch_name: 'Pod three', batch_type: 'G', level: 'Level 3', fixed_trainer: 'ANNA', capacity_min: 4, capacity_max: 8,
  weekly_slots: ['Monday 06:00 PM'], student_ids: ['S2', 'S1'], notes: '' };
const now = (boxes: Partial<ReturnType<typeof boxesOf>> = {}, ids = stored.student_ids!, base = stored) => batchValues({ ...boxesOf(base), ...boxes }, ids);

test('an open form changes nothing; a batch without the newer fields neither', () => {
  assert.deepEqual(batchSeen(stored, now()), {});
  const old: Batch = { batch_id: 'B-2', batch_name: 'Old', batch_type: 'G', level: 'Level 1' };
  assert.deepEqual(batchSeen(old, now({}, [], old)), {});
});

test('only the changed field is named, with what it was', () => {
  assert.deepEqual(batchSeen(stored, now({ notes: 'new' })), { notes: '' });
  assert.deepEqual(batchSeen(stored, now({}, ['S2', 'S1', 'S3'])), { student_ids: ['S2', 'S1'] });
  assert.deepEqual(batchSeen(stored, now({}, [])), { student_ids: ['S2', 'S1'] });
});

test('a student taken out and put back, and spaces round a name, are no change', () => {
  assert.deepEqual(batchSeen(stored, now({}, ['S1', 'S2'])), {});
  assert.deepEqual(batchSeen(stored, now({ name: ' Pod three ', slots: 'Monday 06:00 PM\n\n' })), {});
});

test('the type goes with its sizes, the level with its trainer', () => {
  assert.deepEqual(batchSeen(stored, now({ max: '' })), { batch_type: 'G', capacity_min: 4, capacity_max: 8 });
  assert.equal(now({ max: '' }).capacity_max, null);
  assert.deepEqual(batchSeen(stored, now({ trainer: 'Unassigned' })), { level: 'Level 3', fixed_trainer: 'ANNA' });
});

test('after "Keep mine" the save is checked against the other person\'s value, after "Use theirs" nothing is left', () => {
  const base = { ...stored, student_ids: ['S9'] };
  assert.deepEqual(batchSeen(base, now({}, ['S2', 'S1', 'S3'])), { student_ids: ['S9'] });
  assert.deepEqual(batchSeen(base, now({}, ['S9'])), {});
});
