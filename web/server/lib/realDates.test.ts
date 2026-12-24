/**
 * APP-10 (full fix 2026-12-23): days and months are real calendar values (server/core/dates.ts), used by the sessions,
 * attendance and fees routes in place of shape-only checks.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isRealDate, isRealMonth } from '../core/dates';

test('real days only: month 00 / 13, 31 April, 29 February outside a leap year are refused', () => {
  for (const d of ['2030-01-01', '2030-01-31', '2030-04-30', '2028-02-29', '2000-02-29', '2030-12-31', '2200-12-31']) assert.equal(isRealDate(d), true, d);
  for (const d of ['2030-00-10', '2030-13-01', '2030-04-31', '2030-02-29', '2100-02-29', '2030-02-30', '2030-01-00', '1999-12-31',
    '2201-01-01', '2030-1-01', '2030-01-01T00:00', ' 2030-01-01', '', null, 20300101]) assert.equal(isRealDate(d as any), false, String(d));
});

test('real months only', () => {
  for (const m of ['2030-01', '2030-12', '2000-02']) assert.equal(isRealMonth(m), true, m);
  for (const m of ['2030-00', '2030-13', '2030-1', '1999-12', '2030-01-01', undefined]) assert.equal(isRealMonth(m as any), false, String(m));
});
