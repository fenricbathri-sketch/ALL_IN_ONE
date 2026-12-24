/**
 * Owner 2026-12-24 (Q133, docs/features/15_class_kind.md §7a): an admin may give a make-up against a rule, with a reason.
 *   • the rules come from the engine, never from the browser; no reason yet, or a rule no reason can break = nothing prepared
 *   • with a reason the change carries the rules and the reason; a make-up that breaks nothing carries neither
 *   • only staff may ask
 * Fakes for the engine; all data is made up. npm run test:unit / test:offline
 */
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { changeSetDeps } from '../core/changeSets';
import { absenceRoutes, makeupAgainstRules } from '../routes/absences';

const ACTOR = { id: '22222222-2222-4222-8222-222222222222', role: 'admin', username: 'admin1', fullName: 'Admin One', isCoach: false } as any;
const original = { ...changeSetDeps };
const LEVEL = { rule_name: 'Level Compatibility', reason: 'Two levels apart', severity: 'hard', overridable: true };
const op = () => ({ op: 'add_student' as const, class_id: 'CLS_1', reason: 'Make-up for an absence: G Level 3' });
let says: any;
let asked: string[];

beforeEach(() => {
  asked = [];
  says = { violations: [LEVEL, { ...LEVEL, rule_name: 'Soft one', severity: 'soft' }], blocked: false, needs_reason: true };
  Object.assign(changeSetDeps, { schedulerFetch: async (path: string) => (asked.push(path), { status: 200, json: says }) });
});
after(() => Object.assign(changeSetDeps, original));

test('without a reason (or a too short one) the rules come back and the change stays as it was', async () => {
  for (const why of ['', '   ok  ']) {
    const o: any = op();
    const r = await makeupAgainstRules(ACTOR, o, why);
    assert.deepEqual([r.stop, r.blocked, r.violations.length], [true, false, 2]);
    assert.deepEqual(o, op());
  }
  assert.deepEqual(asked, ['/api/plans/makeup-check', '/api/plans/makeup-check']);
});

test('with a reason the change carries the hard rules and the reason', async () => {
  const o: any = op();
  const r = await makeupAgainstRules(ACTOR, o, ' Family trip, agreed ');
  assert.equal(r.stop, false);
  assert.deepEqual(o.violated_rules, [{ rule_name: 'Level Compatibility', reason: 'Family trip, agreed' }]);
  assert.match(o.reason, /^Make-up for an absence: G Level 3\. Allowed by the admin: Family trip, agreed$/);
});

test('a rule no reason can break stays refused, whatever the reason', async () => {
  says = { violations: [{ ...LEVEL, rule_name: 'Student On Break', overridable: false }], blocked: true, needs_reason: true };
  const o: any = op();
  const r = await makeupAgainstRules(ACTOR, o, 'Family trip, agreed');
  assert.deepEqual([r.stop, r.blocked], [true, true]);
  assert.deepEqual(o, op());
});

test('a make-up that breaks nothing needs no reason and carries none', async () => {
  says = { violations: [], blocked: false, needs_reason: false };
  const o: any = op();
  assert.equal((await makeupAgainstRules(ACTOR, o, 'A reason typed for nothing')).stop, false);
  assert.deepEqual(o, op());
});

test('a coach can never preview, book or undo a make-up', () => {
  const guarded = absenceRoutes.filter((r) => r.path === '/api/absences/reschedule/preview' || r.path === '/api/change-sets/:id/apply' || r.path === '/api/change-sets/:id/undo');
  assert.deepEqual(guarded.map((r) => r.auth), ['staff', 'staff', 'staff']);
});
