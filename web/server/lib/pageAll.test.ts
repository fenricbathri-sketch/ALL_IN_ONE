/**
 * APP-06 (full fix 2026-12-23): a coach's class history is read page by page (src/lib/pageAll.ts, used by
 * src/lib/storage.ts fetchAllBatches and its delta sync). Stand-in pages of at most `cap` rows, like the API.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageAll } from '../../src/lib/pageAll';

const make = (n: number, o: { cap?: number; failAt?: number; count?: boolean } = {}) => {
  const calls: string[] = [];
  const all = Array.from({ length: n }, (_, i) => ({ id: i }));
  let call = 0;
  return {
    calls,
    fn: async (a: number, z: number, first: boolean) => {
      const me = call++;
      calls.push(`${a}-${z}${first ? ' first' : ''}`);
      if (o.failAt === me) return { data: null, error: { message: 'network' } };
      return { data: all.slice(a, Math.min(z, a + (o.cap ?? 1000) - 1) + 1), error: null, count: first && o.count !== false ? n : null };
    },
  };
};

test('1,000+ classes: every one, in three pages, no duplicates', async () => {
  const m = make(2105);
  const r = await pageAll(m.fn);
  assert.deepEqual([r.error, r.data.length, new Set(r.data.map((x) => x.id)).size], [null, 2105, 2105]);
  assert.deepEqual(m.calls, ['0-999 first', '1000-1999', '2000-2999']);
  for (const n of [0, 999, 1000, 1001]) assert.equal((await pageAll(make(n).fn)).data.length, n);
});

test('a failed page or a short read fails the whole read (the caller keeps its cache), never part of it', async () => {
  const failed = await pageAll(make(1500, { failAt: 1 }).fn);
  assert.deepEqual([failed.error?.message, failed.data.length], ['network', 0]);
  const short = await pageAll(make(1500, { cap: 500 }).fn);
  assert.match(short.error?.message || '', /Read 500 of 1500/);
  assert.equal((await pageAll(make(1500, { count: false }).fn)).data.length, 1500, 'without a count: pages until a short one');
});
