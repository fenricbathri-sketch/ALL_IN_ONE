import test from 'node:test';
import assert from 'node:assert/strict';
import { editedAttendance } from '../../src/features/attendance/editRequest';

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
