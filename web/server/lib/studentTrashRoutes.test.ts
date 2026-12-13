/**
 * Students → Delete that can be undone (Part A5, owner 2026-12-13): the real handlers with a fake database.
 * npm run test:unit
 *   • the database gets the person and the students; a refusal (wrong role) is an error, never "deleted"
 *   • a delete or restore that changed nothing answers 409 (a second Restore never doubles anything)
 *   • published months are queued for re-sync from the delete day (never re-published inside the request)
 *   • before the migration is applied the list is empty with ready: false, and a delete says what is missing
 */
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { HttpError } from '../core/http';
import { studentTrashRoutes, trashDeps } from '../routes/studentTrash';

const ACTOR = { id: '11111111-1111-4111-8111-111111111111', role: 'super_admin', username: 'owner', fullName: 'Owner', email: 'o@x.invalid', isCoach: false, canApprove: true } as any;
const S1 = '33333333-3333-4333-8333-333333333333';
const original = { ...trashDeps };
let rpcCalls: { fn: string; args: any }[];
let rpcAnswer: any;
let resynced: string[][];

beforeEach(() => {
  rpcCalls = [];
  resynced = [];
  rpcAnswer = { ok: true, count: 1, ids: [S1], codes: ['ZZ1'], from: '2030-03-10' };
  trashDeps.rpc = (async (fn: string, args: any) => {
    rpcCalls.push({ fn, args });
    if (rpcAnswer instanceof Error) throw rpcAnswer;
    return rpcAnswer;
  }) as any;
  trashDeps.queueResync = (async (months: string[]) => {
    resynced.push(months);
    return months;
  }) as any;
});
after(() => Object.assign(trashDeps, original));

const route = (method: string, path: string) => studentTrashRoutes.find((r) => r.method === method && r.path === path)!;
const ctx = (body: any = {}) => ({ actor: ACTOR, body, params: {}, query: new URLSearchParams(), req: { method: 'POST' } } as any);
const refused = (p: Promise<unknown>, status: number) => assert.rejects(p, (e: any) => e instanceof HttpError && e.status === status);

test('every route is Super Admin only (the router refuses Coaches and Admins before the handler)', () => {
  assert.equal(studentTrashRoutes.length, 3);
  assert.ok(studentTrashRoutes.every((r) => r.auth === 'super_admin'));
});

test('delete: the database gets the actor and the ids; months re-sync from the delete day', async () => {
  const res: any = await route('POST', '/api/student-trash').handler(ctx({ ids: [S1, S1], reason: ' Added by mistake ' }));
  assert.equal(res.status ?? 200, 200);
  assert.deepEqual(rpcCalls, [{ fn: 'students_soft_delete', args: { p_actor: ACTOR.id, p_students: [S1], p_reason: 'Added by mistake' } }]);
  assert.equal(resynced[0][0], '2030-03');
});

test('bad input never reaches the database', async () => {
  await refused(route('POST', '/api/student-trash').handler(ctx({ ids: ['not-a-uuid'] })), 400);
  await refused(route('POST', '/api/student-trash/restore').handler(ctx({ ids: [] })), 400);
  assert.equal(rpcCalls.length, 0);
});

test('a restore that changed nothing is 409 and queues nothing', async () => {
  rpcAnswer = { ok: true, count: 0, ids: [], codes: [], from: null };
  await refused(route('POST', '/api/student-trash/restore').handler(ctx({ ids: [S1] })), 409);
  assert.equal(resynced.length, 0);
});

test('a database refusal stays an error', async () => {
  rpcAnswer = new HttpError(403, 'Only a Super Admin can delete students.', 'forbidden');
  await refused(route('POST', '/api/student-trash').handler(ctx({ ids: [S1] })), 403);
  assert.equal(resynced.length, 0);
});

test('before the migration: empty list with ready false; delete answers 503 and names the update', async () => {
  rpcAnswer = new HttpError(500, 'Could not find the function public.students_deleted_list', 'db_error', { db_code: 'PGRST202' });
  const res: any = await route('GET', '/api/student-trash').handler(ctx());
  assert.equal(res.body.ready, false);
  rpcAnswer = new HttpError(500, 'Could not find the function public.students_soft_delete', 'db_error', { db_code: 'PGRST202' });
  await assert.rejects(route('POST', '/api/student-trash').handler(ctx({ ids: [S1] })), (e: any) => e.status === 503 && /20261231090000/.test(e.message));
});
