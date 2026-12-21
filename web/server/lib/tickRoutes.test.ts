/**
 * The tick box (owner 2026-12-21), through the REAL handlers with fakes for the engine and the audit. npm run test:unit
 *   • a tick sends what the admin saw to the engine, is audited, and the badge's number is read again
 *   • bad input never reaches the engine; a refused tick writes no audit row
 */
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { HttpError } from '../core/http';
import type { RouteContext } from '../core/router';
import { actionCenterRoutes, tickDeps } from '../routes/actionCenter';

const original = { ...tickDeps };
const ACTOR = { id: '22222222-2222-4222-8222-222222222222', role: 'admin', username: 'admin1' } as any;
const TICK = { key: 'AC|missing|CMP001', facts: '2|8|Level 3|G', parts: [] as string[] };
let calls: any[];
let refuse = false;

beforeEach(() => {
  calls = [];
  refuse = false;
  Object.assign(tickDeps, {
    enginePost: async (path: string, body: any) => {
      if (refuse) throw new HttpError(404, 'This card is already shown again.');
      calls.push(['engine', path, body]);
      return {};
    },
    audit: async (actor: string, action: string, _t: string, _id: null, meta: any) => void calls.push(['audit', actor, action, meta.card, meta.note]),
    forgetAttention: (m: string) => void calls.push(['badge', m]),
  });
});
after(() => Object.assign(tickDeps, original));

const run = (name: string, body: any) => actionCenterRoutes.find((r) => r.path === `/api/action-center/${name}`)!
  .handler({ req: { method: 'POST', path: '/', body } as any, actor: ACTOR, params: {}, query: new URLSearchParams(), body, cookies: {}, setCookies: [] } as RouteContext);
const refused = (p: Promise<unknown>, status: number) => assert.rejects(p, (e: any) => e instanceof HttpError && e.status === status);

test('a tick goes to the engine as seen, is audited, and the badge is counted again', async () => {
  await run('tick', { month: '2030-03', tick: TICK, title: 'Made Up — missing 2 of 8', note: 'Family has no other day' });
  assert.deepEqual(calls[0], ['engine', '/api/action-center/tick', { month: '2030-03', ...TICK, title: 'Made Up — missing 2 of 8', note: 'Family has no other day' }]);
  assert.deepEqual(calls.slice(1), [['badge', '2030-03'], ['audit', ACTOR.id, 'action_center.tick', TICK.key, 'Family has no other day']]);
  calls = [];
  await run('untick', { month: '2030-03', key: TICK.key });
  assert.deepEqual(calls.map((c) => c[0]), ['engine', 'badge', 'audit']);
});

test('bad input is refused before the engine; a refused change leaves no audit row', async () => {
  await refused(run('tick', { month: '2030-13', tick: TICK }), 400);
  await refused(run('tick', { month: '2030-03' }), 400);
  await refused(run('tick', { month: '2030-03', tick: { ...TICK, key: 'drop|x' } }), 400);
  await refused(run('tick', { month: '2030-03', tick: { ...TICK, parts: [1] } }), 400);
  await refused(run('tick', { month: '2030-03', tick: { ...TICK, parts: Array(1001).fill('x') } }), 400);
  await refused(run('untick', { month: '2030-03', key: '' }), 400);
  refuse = true;
  await refused(run('untick', { month: '2030-03', key: TICK.key }), 404);
  assert.deepEqual(calls, []);
});
