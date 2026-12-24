/**
 * SCH-09 (full fix 2026-12-23): Month plans → "Check again" after a build whose clash check could not run. Draft months only,
 * only when the summary says "not checked"; an engine failure is a retryable 502 that records nothing; a success records the
 * counts once. Stand-in database client and engine; the real route code.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clashCheckDeps, recheckClashes, scheduleRoutes } from '../routes/schedule';

const actor = { id: 'a1', fullName: 'Test Admin', role: 'admin' } as any;
function install(row: any, engine: { status: number; json?: any } | (() => never), readError = false) {
  const calls = { engine: [] as any[], rpc: [] as any[] };
  clashCheckDeps.admin = () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => (readError ? { data: null, error: { message: 'down' } } : { data: row, error: null }) }) }) }),
  });
  clashCheckDeps.engine = (async (path: string, init: any) => {
    calls.engine.push({ path, body: init.body });
    if (typeof engine === 'function') return engine();
    return engine;
  }) as any;
  clashCheckDeps.rpc = (async (fn: string, args: any) => { calls.rpc.push({ fn, args }); return { ok: true, recorded: true }; }) as any;
  return calls;
}
const failed = { month: '2030-01', state: 'draft', build_summary: { classes: 10, clash_check: 'failed' } };

test('a failed check, then a check that works: the counts are recorded', async () => {
  const calls = install(failed, { status: 200, json: { count: 2, items: [{}, {}], left: [{}] } });
  assert.deepEqual(await recheckClashes(actor, '2030-01'), { checked: true, changes_set_aside: 2, changes_left: 1 });
  assert.deepEqual(calls.engine, [{ path: '/api/schedule/clashing-changes', body: { month: '2030-01', apply: true, user: 'Test Admin' } }]);
  assert.deepEqual(calls.rpc, [{ fn: 'schedule_month_clash_checked', args: { p_actor: 'a1', p_month: '2030-01', p_set_aside: 2, p_left: 1 } }]);
});

test('the engine failing again: a retryable 502, nothing recorded, no internal text', async () => {
  const calls = install(failed, { status: 500, json: { detail: 'psycopg OperationalError at 10.0.0.5' } });
  await assert.rejects(recheckClashes(actor, '2030-01'), (e: any) => e.status === 502 && !/10\.0\.0\.5|psycopg/.test(e.message));
  assert.equal(calls.rpc.length, 0);
});

test('nothing to check, published, not built, unreadable month: refused or a no-op, the engine is not asked', async () => {
  let calls = install({ ...failed, build_summary: { classes: 10 } }, { status: 200, json: {} });
  assert.deepEqual(await recheckClashes(actor, '2030-01'), { checked: false, already: true });
  assert.equal(calls.engine.length, 0);

  calls = install({ ...failed, state: 'locked' }, { status: 200, json: {} });
  await assert.rejects(recheckClashes(actor, '2030-01'), (e: any) => e.status === 409);
  assert.equal(calls.engine.length, 0);

  calls = install(null, { status: 200, json: {} });
  await assert.rejects(recheckClashes(actor, '2030-01'), (e: any) => e.status === 404);

  calls = install(failed, { status: 200, json: {} }, true);
  await assert.rejects(recheckClashes(actor, '2030-01'), (e: any) => e.status === 503, 'a failed read is never "nothing to check"');
  assert.equal(calls.engine.length, 0);
});

test('the route is staff only and checks the month', async () => {
  const r = scheduleRoutes.find((x) => x.path === '/api/schedule/months/:month/clash-check')!;
  assert.equal(r.method, 'POST');
  assert.equal(r.auth, 'staff');
  await assert.rejects(r.handler({ actor, params: { month: 'Jan' }, body: {} } as any), (e: any) => e.status === 400);
});

test('Phase 6: a month row that cannot be read is never "not locked" (Build, Use a version, clashing changes)', async () => {
  const { monthRow } = await import('../routes/schedule');
  install({ month: '2030-01', state: 'locked' }, { status: 200 }, true);
  await assert.rejects(monthRow('2030-01'), (e: any) => e.status === 503);
  install({ month: '2030-01', state: 'locked' }, { status: 200 });
  assert.equal((await monthRow('2030-01'))?.state, 'locked');
  install(null, { status: 200 });
  assert.equal(await monthRow('2030-01'), null, 'no row = not built yet (as before)');
});
