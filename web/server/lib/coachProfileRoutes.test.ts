/**
 * Part C5 — the coach profile's classes: one row per weekly slot with its dates and students (names and IDs only).
 * npm run test:unit
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coachProfileRoutes, groupSlots, type SessionRow } from '../routes/coachProfile';

const kid = (id: string, name: string) => ({ student_id: id, students: { id, student_code: `ZZ${id}`, full_name: name } });
const row = (date: string, extra: Partial<SessionRow> = {}): SessionRow => ({
  id: date, class_date: date, start_time: '17:00:00', batch_label: 'G Basic 2', batch_type: 'G', level: 2, level_name: 'Basic 2',
  kind: 'regular', status: 'scheduled', class_session_students: [kid('1', 'Zed Test'), kid('2', 'Amy Test')], ...extra,
});

test('the route is staff only and refuses a bad id or month before the database', async () => {
  const r = coachProfileRoutes[0];
  assert.equal(r.auth, 'staff');
  const call = (id: string, month: string) => r.handler({ params: { id }, query: new URLSearchParams({ month }), body: {}, actor: {} } as any) as Promise<any>;
  await assert.rejects(call('nope', '2030-03'), (e: any) => e.status === 400);
  await assert.rejects(call('11111111-1111-4111-8111-111111111111', '2030-13'), (e: any) => e.status === 400);
});

test('weekly slots: the same weekday, time and batch become one row with every date; students once, by name', () => {
  // 2030-03-04 and 2030-03-11 are Mondays; 2030-03-05 a Tuesday
  const slots = groupSlots([
    row('2030-03-11'), row('2030-03-04'),
    row('2030-03-05', { start_time: '18:00:00', batch_label: null, batch_type: 'I', class_session_students: [kid('3', 'Bo Test')] }),
    row('2030-03-12', { status: 'cancelled' }),
  ], '2030-03-08');
  assert.equal(slots.length, 2);
  assert.deepEqual(slots.map((s) => [s.weekday, s.start_time]), [['Monday', '17:00'], ['Tuesday', '18:00']]);
  assert.deepEqual(slots[0].dates, ['2030-03-04', '2030-03-11']);
  assert.equal(slots[0].upcoming, 1);
  assert.deepEqual(slots[0].students.map((s) => s.name), ['Amy Test', 'Zed Test']);
  assert.deepEqual(Object.keys(slots[0].students[0]).sort(), ['code', 'id', 'name'], 'names and IDs only');
});
