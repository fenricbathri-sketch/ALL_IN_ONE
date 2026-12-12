/**
 * Dashboard links routes (server/routes/dashboardLinks.ts) through their real handlers, database calls faked.
 *   • read by any signed-in role; set / remove by Admins and Super Admins (the router refuses a Coach — offline
 *     security sweep — and the database function refuses one on its own: scripts/db/dashboardLinks.test.ts)
 *   • https:// only, label 1–30, fixed icons, slot 1–4 — refused before the database
 *   • a stored value the rules no longer accept is never handed to a page
 */
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { HttpError } from '../core/http';
import type { RouteContext } from '../core/router';
import { dashboardLinkRoutes, linkDeps } from '../routes/dashboardLinks';
import { linkUrlProblem, safeHref } from '../../shared/dashboardLinks';

const original = { ...linkDeps };
let calls: any[];
const ctx = (params: Record<string, string> = {}, body?: any): RouteContext => ({
  req: { method: 'PUT', path: '/', body, authorization: 'Bearer admin-token' } as any,
  actor: { id: 'a-1', role: 'admin' } as any, params, query: new URLSearchParams(), body, cookies: {}, setCookies: [],
});
const route = (m: string, p: string) => dashboardLinkRoutes.find((r) => r.method === m && r.path === p)!;

beforeEach(() => {
  calls = [];
  Object.assign(linkDeps, {
    list: async () => [
      { slot: 1, label: 'Academy site', url: 'https://example.com', icon: 'globe' },
      { slot: 2, label: 'Old bad', url: 'javascript:alert(1)', icon: 'video' },
      { slot: 3, label: 'Odd icon', url: 'https://example.com/x', icon: 'rocket' },
    ],
    set: async (c: RouteContext, slot: number, label: string, url: string, icon: string) => (calls.push(['set', c.req.authorization, slot, label, url, icon]), { ok: true, link: { slot, label, url, icon } }),
    remove: async (c: RouteContext, slot: number) => (calls.push(['remove', slot]), { ok: true, removed: true }),
  } as any);
});
after(() => Object.assign(linkDeps, original));

test('three routes: everyone reads, Admins and Super Admins write; no page lock', () => {
  assert.deepEqual(dashboardLinkRoutes.map((r) => [r.method, r.path, r.auth, r.page]), [
    ['GET', '/api/dashboard-links', 'user', undefined],
    ['PUT', '/api/dashboard-links/:slot', 'staff', undefined],
    ['DELETE', '/api/dashboard-links/:slot', 'staff', undefined],
  ]);
});

test('the list only ever holds links a page may open', async () => {
  const r = (await route('GET', '/api/dashboard-links').handler(ctx())).body as any;
  assert.deepEqual(r.links.map((l: any) => l.slot), [1]);
});

test('set: trimmed and passed on as the signed-in person; bad input refused before the database', async () => {
  await route('PUT', '/api/dashboard-links/:slot').handler(ctx({ slot: '2' }, { label: ' Meeting link ', url: ' https://example.com/meet ', icon: 'video' }));
  assert.deepEqual(calls[0], ['set', 'Bearer admin-token', 2, 'Meeting link', 'https://example.com/meet', 'video']);
  const bad = [
    [{ slot: '0' }, { label: 'x', url: 'https://example.com', icon: 'link' }],
    [{ slot: 'abc' }, { label: 'x', url: 'https://example.com', icon: 'link' }],
    [{ slot: '2' }, { label: '', url: 'https://example.com', icon: 'link' }],
    [{ slot: '2' }, { label: 'x'.repeat(31), url: 'https://example.com', icon: 'link' }],
    [{ slot: '2' }, { label: 'x', url: 'javascript:alert(1)', icon: 'link' }],
    [{ slot: '2' }, { label: 'x', url: 'http://example.com', icon: 'link' }],
    [{ slot: '2' }, { label: 'x', url: 'HTTPS://example.com', icon: 'link' }],
    [{ slot: '2' }, { label: 'x', url: 'https://example.com', icon: 'rocket' }],
  ] as const;
  for (const [params, body] of bad) {
    await assert.rejects(route('PUT', '/api/dashboard-links/:slot').handler(ctx({ ...params }, body)), (e: any) => e instanceof HttpError && e.status === 400, JSON.stringify(body));
  }
  assert.equal(calls.length, 1);
});

test('remove', async () => {
  const r = (await route('DELETE', '/api/dashboard-links/:slot').handler(ctx({ slot: '4' }))).body as any;
  assert.equal(r.removed, true);
  await assert.rejects(route('DELETE', '/api/dashboard-links/:slot').handler(ctx({ slot: '9' })), (e: any) => e.status === 400);
});

test('the shared link check: https:// only', () => {
  for (const ok of ['https://example.com', 'https://meet.example.com/abc-defg-hij?pwd=1#x']) assert.equal(linkUrlProblem(ok), null, ok);
  for (const bad of ['', 'javascript:alert(1)', ' javascript:alert(1)', 'http://example.com', 'data:text/html,x', 'https://', 'https://exa mple.com', 'vbscript:x', 'https://example.com/<script>'])
    assert.notEqual(linkUrlProblem(bad), null, bad);
  assert.equal(safeHref('javascript:alert(1)'), null);
});
