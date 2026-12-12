/**
 * My notes routes (server/routes/notes.ts) through their real handlers, database calls faked. npm run test:unit
 *   • text only, cleaned before the database; 20,000 characters; a version is required
 *   • a stale version comes back as 200 + conflict + the stored text (never an error: errors are logged as refusals)
 *   • 60 saves a minute per person (another person is not slowed down)
 *   • the person is never taken from the request body; no note text is ever written to the log
 */
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { HttpError } from '../core/http';
import type { RouteContext } from '../core/router';
import { noteDeps, noteRoutes } from '../routes/notes';
import { cleanNote, noteLength } from '../../shared/privateNotes';

const original = { ...noteDeps };
let calls: any[];
let stored: { body: string; version: number };
const actor = (id: string) => ({ id, role: 'coach', username: id, fullName: id, email: 'x@x.invalid', isCoach: true, canApprove: false }) as any;
const ctx = (body?: any, id = 'u-1'): RouteContext => ({
  req: { method: 'PUT', path: '/api/notes/me', body, authorization: `Bearer token-${id}` } as any, actor: actor(id), params: {}, query: new URLSearchParams(),
  body, cookies: {}, setCookies: [],
});
const put = noteRoutes.find((r) => r.method === 'PUT')!;
const get = noteRoutes.find((r) => r.method === 'GET')!;
let n = 0;
const fresh = () => `u-${++n}`; // a new person each test: the per-person rate limit starts empty

beforeEach(() => {
  calls = [];
  stored = { body: 'Stored text', version: 3 };
  Object.assign(noteDeps, {
    load: async (c: RouteContext) => (calls.push(['load', c.req.authorization]), { ...stored, updated_at: null }),
    save: async (c: RouteContext, body: string, expected: number) => {
      calls.push(['save', c.req.authorization, body, expected]);
      if (expected !== stored.version) return { ok: true, conflict: true, body: stored.body, version: stored.version };
      stored = { body, version: stored.version + 1 };
      return { ok: true, conflict: false, unchanged: false, version: stored.version };
    },
    clear: async (c: RouteContext) => (calls.push(['clear', c.req.authorization]), (stored = { body: '', version: stored.version + 1 }), { ok: true, version: stored.version }),
  } as any);
});
after(() => Object.assign(noteDeps, original));

test('two routes, any signed-in role, the caller\'s own note only (the person comes from the sign-in, never the body)', async () => {
  assert.deepEqual(noteRoutes.map((r) => [r.method, r.path, r.auth, r.page]), [['GET', '/api/notes/me', 'user', undefined], ['PUT', '/api/notes/me', 'user', undefined]]);
  const id = fresh();
  const r = (await get.handler(ctx(undefined, id))).body as any;
  assert.deepEqual([r.body, r.version], ['Stored text', 3]);
  await put.handler(ctx({ body: 'Mine', version: 3, user_id: 'someone-else' }, id));
  assert.deepEqual(calls.at(-1), ['save', `Bearer token-${id}`, 'Mine', 3], 'saved with the caller\'s own sign-in; a user_id in the body is ignored');
});

test('saves cleaned text; refuses non-text, a missing version and more than 20,000 characters before the database', async () => {
  const id = fresh();
  await put.handler(ctx({ body: 'a\r\nb\u0007\tc', version: 3 }, id));
  assert.equal(calls.at(-1)[2], 'a\nb\tc');
  const before = calls.length;
  for (const body of [{ body: 5, version: 4 }, { body: 'x' }, { body: 'x', version: -1 }, { body: 'x', version: 1.5 }, { body: 'a'.repeat(20_001), version: 4 }]) {
    await assert.rejects(put.handler(ctx(body, id)), (e: any) => e instanceof HttpError && e.status === 400);
  }
  assert.equal(calls.length, before, 'never reached the database');
  const r = (await put.handler(ctx({ body: '♞'.repeat(20_000), version: 4 }, id))).body as any;
  assert.equal(r.conflict, false, '20,000 characters (an emoji / chess piece counts once) is allowed');
});

test('a stale version is a 200 with conflict and the stored text — nothing is overwritten', async () => {
  const r = (await put.handler(ctx({ body: 'From the laptop', version: 1 }, fresh()))).body as any;
  assert.deepEqual([r.success, r.conflict, r.body, r.version], [true, true, 'Stored text', 3]);
  assert.equal(stored.body, 'Stored text');
});

test('clear', async () => {
  const r = (await put.handler(ctx({ clear: true }, fresh()))).body as any;
  assert.deepEqual([r.conflict, r.body, r.version], [false, '', 4]);
  assert.equal(calls.at(-1)[0], 'clear');
});

test('60 saves a minute per person: the 61st is refused (429); another person is not slowed down', async () => {
  const id = fresh();
  for (let i = 0; i < 60; i++) await put.handler(ctx({ body: `v${i}`, version: stored.version }, id));
  await assert.rejects(put.handler(ctx({ body: 'too many', version: stored.version }, id)), (e: any) => e instanceof HttpError && e.status === 429);
  await put.handler(ctx({ body: 'someone else', version: stored.version }, fresh()));
});

test('no note text in any log line, even when the database fails', async () => {
  const lines: string[] = [];
  const orig = { error: console.error, log: console.log, warn: console.warn };
  console.error = console.log = console.warn = (...a: unknown[]) => void lines.push(a.map(String).join(' '));
  try {
    noteDeps.save = async () => {
      throw new HttpError(500, 'The database could not be reached, so nothing was changed.');
    };
    await assert.rejects(put.handler(ctx({ body: 'Very private test words', version: 3 }, fresh())));
  } finally {
    Object.assign(console, orig);
  }
  assert.ok(!lines.join('\n').includes('Very private'), lines.join('\n'));
});

test('the shared cleaner and counter', () => {
  assert.equal(cleanNote('x\u0000y\u001fz\u007f\u0085\u009f'), 'xyz');
  assert.equal(cleanNote('keep\ttab\nnew line'), 'keep\ttab\nnew line');
  assert.equal(noteLength('♞♞'), 2);
  assert.equal(noteLength('😀'), 1);
});
