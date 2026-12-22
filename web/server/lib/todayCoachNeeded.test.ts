/**
 * Owner 2026-12-21: on Today, a class still to come whose coach was deleted or made inactive says "Coach needed".
 * The check of GET /api/today/staff (web/server/routes/overview.ts). Made-up names only. npm run test:unit
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coachNeededToday } from '../routes/overview';

const active = new Set(['COACH ONE']);

test('a class still to come whose coach is not active says "Coach needed"', () => {
  assert.equal(coachNeededToday('Coach Two', 'upcoming', active), true);
  assert.equal(coachNeededToday('  coach one ', 'upcoming', active), false, 'an active coach, whatever the case and spaces');
});

test('a class that started, ended or was submitted keeps its coach; no name or nothing looked up = no badge', () => {
  for (const status of ['in_progress', 'not_submitted', 'submitted', 'approved', 'rejected']) {
    assert.equal(coachNeededToday('Coach Two', status, active), false, status);
  }
  assert.equal(coachNeededToday('Coach Two', 'upcoming', null), false, 'no class to come: the coach list was not read');
  assert.equal(coachNeededToday('', 'upcoming', active), false);
  assert.equal(coachNeededToday(null, 'upcoming', active), false);
});
