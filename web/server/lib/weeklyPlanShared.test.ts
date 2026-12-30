/**
 * What the Absolute Schedule (step L2g) changed in parts every page uses: how often a window asks for changes, the words of the change
 * list, and "no pop-up for a search the app started by itself". Each part is loaded inside its own test, because these files belong to the
 * browser: when one cannot be loaded here, the others still run.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

const SECOND = 1_000, MINUTE = 60_000;

test('a window asks every 10 seconds while it is used, then less often', async () => {
  const { checkGap } = await import('../../src/lib/useLiveVersion');
  const steps: [idle: number, gap: number][] = [
    [0, 10 * SECOND], [59 * SECOND, 10 * SECOND], [MINUTE, 30 * SECOND], [5 * MINUTE - 1, 30 * SECOND],
    [5 * MINUTE, 2 * MINUTE], [30 * MINUTE - 1, 2 * MINUTE], [30 * MINUTE, 5 * MINUTE], [600 * MINUTE, 5 * MINUTE],
  ];
  for (const [idle, gap] of steps) assert.equal(checkGap(idle, false), gap, `idle for ${idle / SECOND} s`);
});

test('through the web server never more often than every 30 seconds', async () => {
  const { checkGap } = await import('../../src/lib/useLiveVersion');
  assert.deepEqual([0, MINUTE, 5 * MINUTE, 30 * MINUTE].map((idle) => checkGap(idle, true)), [30 * SECOND, 30 * SECOND, 2 * MINUTE, 5 * MINUTE]);
});

test('the change list says "Absolute Schedule", other areas as before', async () => {
  const { actionLabel } = await import('../../src/pages/AuditPage');
  assert.equal(actionLabel('weekly_plan.search'), 'Absolute Schedule · search');
  assert.equal(actionLabel('student.break_started'), 'Student · break started');
  assert.equal(actionLabel('action_center.tick'), 'Action center · tick');
  assert.equal(actionLabel('login'), 'login');
});

test('only a search the app started by itself is quiet', async () => {
  const { toRecentChange } = await import('../../src/features/schedule/RecentChanges');
  type Line = Parameters<typeof toRecentChange>[0];
  const line = (more: Partial<Line>): Line => ({
    uid: 'app:1', at: '2030-01-01T00:00:00Z', actor_id: null, actor_name: 'Test Admin', actor_role: 'admin', module: 'schedule', page: null, action: 'weekly_plan.search',
    target_type: null, target_id: null, target_label: null, result: 'success', reason: null, changes: null, details: { automatic: true }, source: 'app', ...more,
  });
  const auto = toRecentChange(line({}));
  assert.deepEqual([auto.quiet, auto.title], [true, 'Absolute Schedule · search']);
  assert.equal(toRecentChange(line({ details: { automatic: false } })).quiet, false, 'a person pressed the button');
  assert.equal(toRecentChange(line({ details: null })).quiet, false);
  assert.equal(toRecentChange(line({ action: 'student.updated' })).quiet, false, 'another change that carries the same word');
});
