/**
 * The engine proxy's path (security sweep 2026-12-05) — npm run test:unit
 * The router decodes the path, so …/engine/master/clear-all%3F arrived as "master/clear-all?": the block list (whole-string
 * patterns) did not match, the raw string was forwarded, and the engine ran its own wipe — for any Admin, without the
 * Super Admin check, the PIN or Clevermate's audit. The same trick skipped the Settings PIN for engine/settings.
 *   • a path with an empty, "." or ".." segment, a backslash or a control character is refused (404)
 *   • every segment is forwarded percent-encoded: "?" and "#" stay part of a name, never start a query
 *   • the Settings-PIN check and the lists see exactly the path the engine gets
 *   • schedulerFetch itself refuses a path with "?", "#", "//" or whitespace
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HttpError } from '../core/http';
import { engineSubpath, onlyReads, scheduleRoutes } from '../routes/schedule';
import { schedulerFetch } from '../core/scheduler';

const notFound = (fn: () => unknown) => assert.throws(fn, (e: any) => e instanceof HttpError && e.status === 404);

test('ordinary engine paths are forwarded as they were', () => {
  assert.deepEqual(engineSubpath('schedule/latest/active'), { rest: 'schedule/latest/active', forward: '/api/schedule/latest/active' });
  assert.deepEqual(engineSubpath('master/coaches/TEST COACH'), { rest: 'master/coaches/TEST COACH', forward: '/api/master/coaches/TEST%20COACH' });
});

test('an encoded "?" or "#" can no longer turn a blocked path into an allowed one', () => {
  for (const splat of ['master/clear-all?', 'master/clear-all?x=1', 'master/forget#', 'master/all?']) {
    const { forward } = engineSubpath(splat);
    assert.ok(!/[?#]/.test(forward), `${splat} → ${forward}`);
    assert.match(forward, /%3F|%23/);
  }
});

test('empty, dot, backslash and control-character segments are refused', () => {
  for (const splat of ['master/clear-all/', '/master/clear-all', 'master//clear-all', 'master/./clear-all', 'master/../config',
    '..', 'master\\clear-all', 'master/clear-all\u0000', 'master/clear\nall', '']) {
    notFound(() => engineSubpath(splat));
  }
});

test('the Settings PIN check sees the normalised path (a trailing encoded "/" is refused, not let through)', () => {
  const proxy = scheduleRoutes.find((r) => r.path === '/api/schedule/engine/*' && r.method === 'PUT');
  assert.ok(proxy?.pageIf);
  const ctx = (splat: string) => ({ params: { splat } }) as any;
  assert.equal(proxy!.pageIf!.when(ctx('engine/settings')), true);
  notFound(() => proxy!.pageIf!.when(ctx('engine/settings/')));
  // "engine/settings?" is not the settings path: it is forwarded as engine/settings%3F, which the engine does not have
  assert.equal(proxy!.pageIf!.when(ctx('engine/settings?')), false);
  assert.equal(engineSubpath('engine/settings?').forward, '/api/engine/settings%3F');
});

test('schedulerFetch refuses a path that carries a query, fragment, double slash or whitespace', async () => {
  const saved = { url: process.env.SCHEDULER_URL, token: process.env.SCHEDULER_TOKEN };
  process.env.SCHEDULER_URL = 'http://127.0.0.1:9';
  process.env.SCHEDULER_TOKEN = 'x'.repeat(32);
  try {
    for (const p of ['/api/master/clear-all?x', '/api/master/forget#', '/api//master', '/api/a b', '/api/a\\b', '/api/../x']) {
      await assert.rejects(schedulerFetch(p), (e: any) => e instanceof HttpError && e.status === 400, p);
    }
  } finally {
    if (saved.url === undefined) delete process.env.SCHEDULER_URL; else process.env.SCHEDULER_URL = saved.url;
    if (saved.token === undefined) delete process.env.SCHEDULER_TOKEN; else process.env.SCHEDULER_TOKEN = saved.token;
  }
});

/*
 * Security sweep 2026-12-06: engine paths no Clevermate screen uses, which gave any Admin more than their pages do, are
 * refused before anything reaches the engine; the engine's rule set sits behind the Settings PIN with the rest of
 * Settings → Engine rules. What the screens use stays open.
 */
const proxyRoute = (method: string) => scheduleRoutes.find((r) => r.path === '/api/schedule/engine/*' && r.method === method)!;
const call = (method: string, splat: string) => proxyRoute(method).handler({
  params: { splat }, req: { method, query: '' }, query: new URLSearchParams(), body: {},
  actor: { id: '00000000-0000-4000-8000-000000000001', role: 'admin', roles: ['admin'] },
} as any);
const refusedWith = (status: number) => (e: any) => e instanceof HttpError && e.status === status;

test('unused engine paths that gave an Admin too much are refused before the engine is asked', async () => {
  for (const [method, splat] of [['GET', 'audit-logs'], ['GET', 'master/data'], ['GET', 'events/stream']] as const) {
    await assert.rejects(call(method, splat), refusedWith(404), splat);
  }
  // the engine's older direct edits skip the rule check of the Day planner's own save (review 2026-12-24)
  for (const splat of ['manual-edit', 'assign-student', 'create-class-for-student', 'classes'].map((p) => `schedule/SCHED_ACTIVE/${p}`)) {
    await assert.rejects(call('POST', splat), refusedWith(404), splat);
  }
  await assert.rejects(call('DELETE', 'schedule/SCHED_ACTIVE/class/CLS_1'), refusedWith(404));
  // the engine's own "delete student" skipped Student left (moved them to Past behind Clevermate's back)
  await assert.rejects(call('DELETE', 'master/students/CMTEST01'), refusedWith(409));
  // the deleted-records ledger is written by the engine's own deletes, never by hand
  await assert.rejects(call('POST', 'deleted-records'), refusedWith(409));
  await assert.rejects(call('POST', 'deleted-records/rec-1/scope'), refusedWith(409));
});

test('the clashing-changes repair (owner 2026-12-20) is refused to an Admin who is not Super Admin, dry run included', async () => {
  for (const method of ['POST', 'GET'] as const) {
    const route = scheduleRoutes.find((r) => r.path === '/api/schedule/engine/*' && r.method === method);
    if (!route) continue;
    await assert.rejects(call(method, 'schedule/clashing-changes'), refusedWith(403), method);
  }
});

test('the clashing-changes dry run saves nothing (no audit entry, no re-publish); applying it does', () => {
  assert.equal(onlyReads('POST', 'schedule/clashing-changes', { month: '2026-12', apply: false }), true);
  assert.equal(onlyReads('POST', 'schedule/clashing-changes', { month: '2026-12' }), true);
  assert.equal(onlyReads('POST', 'schedule/clashing-changes', { month: '2026-12', apply: true }), false);
  assert.equal(onlyReads('POST', 'baseline/use', { month: '2026-12', version: 1 }), false);
  assert.equal(onlyReads('POST', 'action-center/preview', {}), true);
  assert.equal(onlyReads('GET', 'master/data'), true);
});

test('what the screens use is not caught by the new rules', () => {
  const settingsPin = proxyRoute('GET').pageIf!;
  assert.equal(settingsPin.when({ params: { splat: 'config' } } as any), true, 'the rule set: Settings PIN when that lock is on');
  for (const splat of ['deleted-records', 'master/students', 'schedule/latest/active', 'master/students-left']) {
    assert.equal(settingsPin.when({ params: { splat } } as any), false, splat);
  }
});

test('two people, one batch: the engine\'s question reaches the form as every other one (409, "stale", the values of now), and is no saved change', async () => {
  const saved = { url: process.env.SCHEDULER_URL, token: process.env.SCHEDULER_TOKEN, fetch: globalThis.fetch };
  process.env.SCHEDULER_URL = 'http://127.0.0.1:9';
  process.env.SCHEDULER_TOKEN = 'x'.repeat(32);
  const sent: any[] = [];
  const message = 'Someone else changed this batch while the form was open. Nothing was saved yet.';
  const current = { student_ids: ['CMG3001'] };
  globalThis.fetch = (async (url: any, init: any) => {
    sent.push([String(url), JSON.parse(init.body)]);
    return new Response(JSON.stringify({ detail: { message, code: 'stale', current } }), { status: 409, headers: { 'Content-Type': 'application/json' } });
  }) as any;
  try {
    const r: any = await proxyRoute('POST').handler({
      params: { splat: 'master/batches' }, query: new URLSearchParams(), actor: { id: 'a', role: 'admin' },
      req: { method: 'POST', query: '' }, body: { batch_id: 'B-1', batch_name: 'One', student_ids: [], seen: { student_ids: ['CMG3002'] } },
    } as any);
    assert.equal(r.status, 409);
    assert.equal(r.body.success, false);
    assert.equal(r.body.error, message);
    assert.equal(r.body.code, 'stale');
    assert.deepEqual(r.body.details, { current });
    assert.equal(sent.length, 1, 'a refused save writes no audit row and re-publishes nothing');
    assert.equal(sent[0][0], 'http://127.0.0.1:9/api/master/batches');
    assert.deepEqual(sent[0][1].seen, { student_ids: ['CMG3002'] });
  } finally {
    globalThis.fetch = saved.fetch;
    if (saved.url === undefined) delete process.env.SCHEDULER_URL; else process.env.SCHEDULER_URL = saved.url;
    if (saved.token === undefined) delete process.env.SCHEDULER_TOKEN; else process.env.SCHEDULER_TOKEN = saved.token;
  }
});
