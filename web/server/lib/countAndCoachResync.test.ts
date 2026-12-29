/**
 * Owner 2026-12-21: what changes a month's classes at once also brings the published months up to date, in the background.
 *   • a student's own class count or start date (the form sends every field: only a real change queues)
 *   • a coach who stops or starts teaching ("Coach needed")
 * The real handlers with a fake database. npm run test:unit
 */
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { peopleDeps, peopleRoutes } from '../routes/people';
import { accountDeps, followCoach } from '../routes/accounts';
import { ok } from '../core/http';

const ID = '33333333-3333-4333-8333-333333333333';
const people = { ...peopleDeps };
const accounts = { ...accountDeps };
let queued: string[][];
const queue = (async (months: string[]) => { queued.push(months); return months; }) as any;

beforeEach(() => {
  queued = [];
  Object.assign(peopleDeps, { queueResync: queue, today: () => '2030-03-15', rpc: async () => ({ id: ID, student_code: 'ZZ1' }), countFields: async () => ({ monthly_classes: 8, start_date: '2030-01-01', batch_type: 'G' }) });
  Object.assign(accountDeps, { queueResync: queue, today: () => '2030-03-15' });
});
after(() => { Object.assign(peopleDeps, people); Object.assign(accountDeps, accounts); });

const save = (body: object) => peopleRoutes.find((r) => r.method === 'PATCH' && r.path === '/api/students/:id')!
  .handler({ actor: { id: ID, role: 'admin' }, body, params: { id: ID }, query: new URLSearchParams() } as any);

test('own class count, start date or batch type: queued from this month on, only when it really changed', async () => {
  await save({ full_name: 'Made Up', monthly_classes: 8, start_date: '2030-01-01', batch_type: 'G' });
  await save({ full_name: 'Made Up' });
  assert.deepEqual(queued, []);
  await save({ monthly_classes: 10 });
  await save({ monthly_classes: null });
  await save({ start_date: '2030-03-20' });
  await save({ batch_type: 'I' });
  assert.deepEqual(queued.map((m) => m[0]), ['2030-03', '2030-03', '2030-03', '2030-03']);
});

test('a coach who stops or starts teaching queues the months; another change of the account does not', async () => {
  const change = async (before: boolean, after_: boolean) => {
    const answers = [before, after_];
    accountDeps.teaches = async () => answers.shift()!;
    await followCoach(ID, async () => ok({ success: true }));
    return queued.splice(0).length;
  };
  assert.deepEqual([await change(true, false), await change(false, true), await change(true, true), await change(false, false)], [1, 1, 0, 0]);
  accountDeps.teaches = async () => true;
  await assert.rejects(followCoach(ID, async () => { throw new Error('refused'); }));
  assert.deepEqual(queued, []);
});

test('Phase 6 (APP-11 list): a failed read of "teaches" never passes for "does not teach"', async () => {
  const { HttpError } = await import('../core/http');
  let changed = 0;
  // before the change: the read fails → the change is not made (nothing to follow)
  accountDeps.teaches = async () => { throw new HttpError(503, 'Could not read', 'read_failed'); };
  await assert.rejects(followCoach(ID, async () => { changed++; return ok({ success: true }); }), (e: any) => e.status === 503);
  assert.equal(changed, 0);
  assert.deepEqual(queued, []);
  // after the change: the change is made, the read fails → the months are re-synced to be safe (the worker reads the truth)
  const answers: (boolean | Error)[] = [true, new Error('down')];
  accountDeps.teaches = async () => { const a = answers.shift()!; if (a instanceof Error) throw a; return a; };
  const r = await followCoach(ID, async () => ok({ success: true }));
  assert.equal((r as any).body?.success ?? true, true);
  assert.equal(queued.length, 1);
});
