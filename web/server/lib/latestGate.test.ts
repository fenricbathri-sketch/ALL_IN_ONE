/**
 * APP-03 (full fix 2026-12-23): only the newest request may change the screen. The pages (Month-end, Fees, Student profile, coach
 * My Students) use this gate (src/lib/useLatest.ts); here it drives the same load shape with answers that come back in reverse.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { latestGate } from '../../src/lib/useLatest';

/** A request that answers when told to, as the network may (later asked, earlier answered). */
function deferred<T>() {
  let ok!: (v: T) => void, no!: (e: Error) => void;
  const p = new Promise<T>((a, b) => { ok = a; no = b; });
  return { p, ok, no };
}

/** The page's load: what it shows and its error, as the pages keep them. */
function page() {
  const latest = latestGate();
  const screen = { shown: null as string | null, error: '' };
  const load = async (key: string, req: Promise<string>) => {
    const mine = latest();
    try {
      const v = await req;
      if (!mine()) return;
      screen.shown = v;
      screen.error = '';
    } catch (e) {
      if (mine()) screen.error = (e as Error).message;
    }
  };
  return { screen, load };
}

test('A → B → A with the answers reversed: the screen shows the last A, never B', async () => {
  const { screen, load } = page();
  const a1 = deferred<string>(), b = deferred<string>(), a2 = deferred<string>();
  const runs = [load('A', a1.p), load('B', b.p), load('A', a2.p)];
  a2.ok('A (second)');
  await runs[2];
  b.ok('B');
  a1.ok('A (first)');
  await Promise.all(runs);
  assert.equal(screen.shown, 'A (second)');
});

test('a late failure of an older request leaves no error; a recovered error clears', async () => {
  const { screen, load } = page();
  const old = deferred<string>(), now = deferred<string>();
  const r1 = load('A', old.p), r2 = load('B', now.p);
  now.ok('B');
  await r2;
  old.no(new Error('A failed'));
  await r1;
  assert.equal(screen.error, '');
  const bad = deferred<string>();
  const r3 = load('B', bad.p);
  bad.no(new Error('B failed'));
  await r3;
  assert.equal(screen.error, 'B failed');
  const good = deferred<string>();
  const r4 = load('B', good.p);
  good.ok('B again');
  await r4;
  assert.deepEqual(screen, { shown: 'B again', error: '' });
});

test('two pages never share a gate', async () => {
  const one = page(), two = page();
  const x = deferred<string>(), y = deferred<string>();
  const r1 = one.load('A', x.p), r2 = two.load('B', y.p);
  x.ok('A');
  y.ok('B');
  await Promise.all([r1, r2]);
  assert.equal(one.screen.shown, 'A');
  assert.equal(two.screen.shown, 'B');
});
