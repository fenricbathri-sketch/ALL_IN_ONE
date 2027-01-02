import test from 'node:test';
import assert from 'node:assert/strict';
import { editedAttendance, EMPTY_LOG, sentLog, type FinishLog } from '../../src/features/attendance/editRequest';
import { finishLog } from '../routes/attendance';

const roster = [{ id: 'a' }, { id: 'b' }];

test('a first Finish class opens with everyone on the list ticked', () => {
  const r = editedAttendance(roster, null);
  assert.deepEqual([...r.present], ['a', 'b']);
  assert.deepEqual(r.extra, []);
});

test('Edit opens with what was submitted: the absent student stays unticked, an added guest stays in the list', () => {
  const r = editedAttendance(roster, { students: [{ id: 'a', full_name: 'A', level: 1 }, { id: 'g', full_name: 'Guest', level: null }] });
  assert.deepEqual([...r.present], ['a', 'g']);
  assert.deepEqual(r.extra, [{ id: 'g', full_name: 'Guest', level: 0 }]);
});

const log: FinishLog = { class_type: 'general', homework: 'Page 10', notes: 'n', topics: [{ id: 'x', kind: 'curriculum', topic_id: 't1', name: 'Forks' } as any] };

test('Finish class sends the whole class log and names what was changed: an untouched detail is not among them', () => {
  const whole = { class_type: 'general', homework: 'Page 10', notes: 'n', topics: [{ topic_id: 't1', finished: true }] };
  assert.deepEqual(sentLog(log, log), { ...whole, changed: [] });
  assert.deepEqual(sentLog(log, { ...log, homework: 'Page 11' }), { ...whole, homework: 'Page 11', changed: ['homework'] });
  assert.deepEqual(sentLog(log, { ...log, homework: '', topics: [] }), { ...whole, homework: '', topics: [], changed: ['homework', 'topics'] });
  assert.deepEqual(sentLog(EMPTY_LOG, EMPTY_LOG), { class_type: 'general', homework: '', notes: '', topics: [], changed: [] });
  assert.deepEqual(sentLog(EMPTY_LOG, log), { ...whole, changed: ['homework', 'notes', 'topics'] });
});

test('the server passes on the names of changed details, only real ones; an older window names none', () => {
  const empty = { topic: '', homework: '', notes: '', class_type: 'general' };
  assert.deepEqual(finishLog({}), empty);
  assert.deepEqual(finishLog({ homework: 'Page 1', class_type: 'x', topics: [] }), { ...empty, homework: 'Page 1', topics: [] });
  assert.deepEqual(finishLog({ changed: [] }), { ...empty, changed: [] });
  assert.deepEqual(finishLog({ changed: ['notes', 'user_id', 'homework', 5] }), { ...empty, changed: ['homework', 'notes'] });
  assert.equal((finishLog({ topics: Array(31).fill({ name: 'x' }) }).topics as unknown[]).length, 30);
});
