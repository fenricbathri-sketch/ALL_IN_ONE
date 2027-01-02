import test from 'node:test';
import assert from 'node:assert/strict';
import { changedLog, editedAttendance, EMPTY_LOG, type FinishLog } from '../../src/features/attendance/editRequest';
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

test('Finish class sends only what was changed: an untouched detail is not in the request', () => {
  assert.deepEqual(changedLog(log, log), {});
  assert.deepEqual(changedLog(log, { ...log, homework: 'Page 11' }), { homework: 'Page 11' });
  assert.deepEqual(changedLog(log, { ...log, homework: '', topics: [] }), { homework: '', topics: [] });
  assert.deepEqual(changedLog(EMPTY_LOG, EMPTY_LOG), {});
  assert.deepEqual(changedLog(EMPTY_LOG, log), { homework: 'Page 10', notes: 'n', topics: [{ topic_id: 't1', finished: true }] });
});

test('the server passes on only what was sent; emptied is not the same as left out', () => {
  assert.deepEqual(finishLog({}), {});
  assert.deepEqual(finishLog({ homework: '' }), { homework: '' });
  assert.deepEqual(finishLog({ topics: [] }, []), { topic: '', topics: [] });
  assert.deepEqual(finishLog({ homework: 'Page 1', notes: '', class_type: 'x' }), { homework: 'Page 1', notes: '', class_type: 'general' });
});
