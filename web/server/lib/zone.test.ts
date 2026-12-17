/** The academy's time zone (shared/zone.ts): dates, days and labels in any zone, also where the clock changes in summer. */
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { academyMinutes, academyMonth, academyToday, academyZone, dayStart, setAcademyZone, STANDARD_ZONE, zoned, zoneLabel, zonesToChoose } from '../../shared/zone';

afterEach(() => setAcademyZone(STANDARD_ZONE));

test('the standard is India time; an unknown or empty name changes nothing', () => {
  assert.equal(academyZone(), 'Asia/Kolkata');
  setAcademyZone('Nowhere/Land');
  setAcademyZone(null);
  assert.equal(academyZone(), 'Asia/Kolkata');
  assert.equal(zoneLabel(), 'IST');
});

test('today, month and time of day follow the zone', () => {
  const at = new Date('2026-03-31T19:00:00Z');
  assert.deepEqual([academyToday(at), academyMonth(at), academyMinutes(at)], ['2026-04-01', '2026-04', 30]);
  setAcademyZone('America/New_York');
  assert.deepEqual([academyToday(at), academyMonth(at), academyMinutes(at)], ['2026-03-31', '2026-03', 15 * 60]);
  assert.match(zoned(at, { hour: 'numeric', minute: '2-digit', hour12: true }), /3:00/);
  assert.equal(academyMinutes(new Date('2026-03-31T04:00:00Z')), 0, 'midnight is 0, not 24:00');
});

test('a day begins at the academy’s midnight, also on the days the clock changes', () => {
  assert.equal(dayStart('2026-03-15').toISOString(), '2026-03-14T18:30:00.000Z');
  const ny = (d: string) => dayStart(d, 'America/New_York').toISOString();
  assert.equal(ny('2026-03-08'), '2026-03-08T05:00:00.000Z', 'before the change (the day has 23 hours)');
  assert.equal(ny('2026-03-09'), '2026-03-09T04:00:00.000Z');
  assert.equal(ny('2026-11-01'), '2026-11-01T04:00:00.000Z', 'before the change (the day has 25 hours)');
  assert.equal(ny('2026-11-02'), '2026-11-02T05:00:00.000Z');
  assert.equal(dayStart('2026-01-01', 'Pacific/Kiritimati').toISOString(), '2025-12-31T10:00:00.000Z');
});

test('the list to choose from always has the zone in use', () => {
  assert.ok(zonesToChoose('Etc/GMT+7').includes('Etc/GMT+7'));
  assert.ok(zonesToChoose('UTC').includes('Asia/Kolkata'));
  assert.ok(!zonesToChoose('UTC').includes('Asia/Calcutta'));
});
