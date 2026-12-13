/**
 * Coaches → Coach priority (Part B2 §5): the real handlers with a fake database.
 * npm run test:unit
 *   • every route is staff only behind the Settings PIN
 *   • after the migration one audited coach_priority_op call does the change; up / down become a place
 *   • before the migration move / add / remove still work through the audited coach_priority_set (whole list),
 *     add refuses coordinators, tournament-only and inactive coaches, remove lists the future classes and changes none
 *   • tiers before the migration answer 503 not_ready and name the database update
 */
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { HttpError } from '../core/http';
import { coachPriorityRoutes, priorityDeps } from '../routes/coachPriority';

const ACTOR = { id: '11111111-1111-4111-8111-111111111111', role: 'admin', username: 'admin', fullName: 'Admin', email: 'a@x.invalid', isCoach: false, canApprove: false } as any;
const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const original = { ...priorityDeps };
const missing = () => new HttpError(500, 'Could not find the function public.coach_priority_op', 'db_error', { db_code: 'PGRST202' });

let calls: { fn: string; args: any }[];
let opMissing: boolean;
let list: string[];
let refusal: string | null;

beforeEach(() => {
  calls = [];
  opMissing = false;
  list = [A, B, C];
  refusal = null;
  priorityDeps.rpc = (async (fn: string, args: any) => {
    calls.push({ fn, args });
    if (opMissing && (fn === 'coach_priority_op' || fn === 'coach_default_tier_set')) throw missing();
    if (fn === 'coach_priority_op') return { changed: true, flagged: [] };
    return { changed: true };
  }) as any;
  priorityDeps.list = async () => [...list];
  priorityDeps.addRefusal = async () => refusal;
  priorityDeps.futureClasses = async () => [{ session_id: 's1', date: '2030-01-07', start_time: '16:00', batch: null, issue: 'COACH_NOT_QUALIFIED' }];
});
after(() => Object.assign(priorityDeps, original));

const route = (method: string, path: string) => coachPriorityRoutes.find((r) => r.method === method && r.path === path)!;
const op = (level: string, body: any) => route('POST', '/api/coach-priority/:level/op').handler({ actor: ACTOR, body, params: { level }, query: new URLSearchParams(), req: { method: 'POST' } } as any) as Promise<any>;
const body = (res: any) => res.body ?? res;
const refused = (p: Promise<unknown>, status: number, code?: string) =>
  assert.rejects(p, (e: any) => e instanceof HttpError && e.status === status && (!code || (e as any).code === code));
const setCall = () => calls.find((c) => c.fn === 'coach_priority_set');

test('every route is staff only and behind the Settings PIN', () => {
  assert.equal(coachPriorityRoutes.length, 4);
  assert.ok(coachPriorityRoutes.every((r) => r.auth === 'staff' && r.page === 'settings'));
});

test('after the migration: one coach_priority_op call; "up" becomes the place above', async () => {
  await op('3', { op: 'move', profile_id: B, direction: 'up' });
  assert.deepEqual(calls, [{ fn: 'coach_priority_op', args: { p_actor: ACTOR.id, p_level: 3, p_op: 'move', p_profile: B, p_position: 1, p_tier: null } }]);
});

test('moving the first coach up changes nothing and calls nothing', async () => {
  const res = body(await op('3', { op: 'move', profile_id: A, direction: 'up' }));
  assert.equal(res.changed, false);
  assert.equal(calls.length, 0);
});

test('bad input never reaches the database', async () => {
  await refused(op('0', { op: 'move', profile_id: A, position: 1 }), 400);
  await refused(op('3', { op: 'rename', profile_id: A }), 400);
  await refused(op('3', { op: 'add', profile_id: 'nope' }), 400);
  await refused(op('3', { op: 'tier', profile_id: A, tier: 'BOSS' }), 400);
  assert.equal(calls.length, 0);
});

test('before the migration: move rebuilds the list and saves it with coach_priority_set', async () => {
  opMissing = true;
  const res = body(await op('3', { op: 'move', profile_id: C, position: 1 }));
  assert.equal(res.changed, true);
  assert.deepEqual(setCall()!.args, { p_actor: ACTOR.id, p_level: 3, p_profile_ids: [C, A, B] });
});

test('before the migration: add puts the coach at the end (or the place asked) and refuses duplicates', async () => {
  opMissing = true;
  list = [A, B];
  await op('3', { op: 'add', profile_id: C });
  assert.deepEqual(setCall()!.args.p_profile_ids, [A, B, C]);
  calls = [];
  await op('3', { op: 'add', profile_id: C, position: 1 });
  assert.deepEqual(setCall()!.args.p_profile_ids, [C, A, B]);
  calls = [];
  await refused(op('3', { op: 'add', profile_id: A }), 409);
  assert.equal(setCall(), undefined);
});

test('before the migration: add refuses a coordinator, a tournament-only or an inactive coach', async () => {
  opMissing = true;
  list = [A];
  refusal = 'X runs tournaments only and cannot be listed for a level.';
  await refused(op('3', { op: 'add', profile_id: C }), 422);
  assert.equal(setCall(), undefined);
});

test('before the migration: remove drops the coach, lists the future classes and changes no class', async () => {
  opMissing = true;
  const res = body(await op('3', { op: 'remove', profile_id: B }));
  assert.deepEqual(setCall()!.args.p_profile_ids, [A, C]);
  assert.equal(res.flagged.length, 1);
  assert.equal(res.flagged[0].issue, 'COACH_NOT_QUALIFIED');
  assert.deepEqual(calls.map((c) => c.fn), ['coach_priority_op', 'coach_priority_set']);
});

test('before the migration: removing a coach who is not listed is 404', async () => {
  opMissing = true;
  list = [A];
  await refused(op('3', { op: 'remove', profile_id: B }), 404);
});

test('before the migration: tiers answer 503 not_ready and name the database update', async () => {
  opMissing = true;
  await assert.rejects(op('3', { op: 'tier', profile_id: A, tier: 'PRIMARY' }), (e: any) => e.status === 503 && /20261231110000/.test(e.message));
  const tier = route('PATCH', '/api/coaches/:id/tier');
  await assert.rejects(tier.handler({ actor: ACTOR, body: { tier: 'NORMAL' }, params: { id: A }, query: new URLSearchParams(), req: { method: 'PATCH' } } as any) as Promise<any>,
    (e: any) => e.status === 503);
});

test('a database refusal that is not "missing function" is passed on, never hidden by the fallback', async () => {
  priorityDeps.rpc = (async (fn: string, args: any) => {
    calls.push({ fn, args });
    throw new HttpError(422, 'X is not an active coach. Activate the coach first.', 'inactive');
  }) as any;
  await refused(op('3', { op: 'add', profile_id: C }), 422);
  assert.deepEqual(calls.map((c) => c.fn), ['coach_priority_op']);
});

test('before the migration: if the classes cannot be listed, remove stops and the list is not changed', async () => {
  opMissing = true;
  priorityDeps.futureClasses = async () => { throw new HttpError(500, 'Could not list the coach’s classes; nothing was changed.'); };
  await refused(op('3', { op: 'remove', profile_id: B }), 500);
  assert.equal(setCall(), undefined);
});

test('departure: the database gets the coach and a trimmed reason; before the migration it is 503 not_ready', async () => {
  const depart = route('POST', '/api/coaches/:id/depart');
  const call = (body: any, id = B) => depart.handler({ actor: ACTOR, body, params: { id }, query: new URLSearchParams(), req: { method: 'POST' } } as any) as Promise<any>;
  await refused(call({}, 'nope'), 400);
  priorityDeps.rpc = (async (fn: string, args: any) => {
    calls.push({ fn, args });
    return { changed: true, levels: [3], flagged: [] };
  }) as any;
  const res = body(await call({ reason: '  Moved city ' }));
  assert.deepEqual(calls, [{ fn: 'coach_depart', args: { p_actor: ACTOR.id, p_profile: B, p_reason: 'Moved city' } }]);
  assert.deepEqual(res.levels, [3]);
  priorityDeps.rpc = (async () => { throw new HttpError(500, 'Could not find the function public.coach_depart', 'db_error', { db_code: 'PGRST202' }); }) as any;
  await assert.rejects(call({}), (e: any) => e.status === 503);
});
