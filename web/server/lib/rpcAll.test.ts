/**
 * APP-06 (full fix 2026-12-23): rpcAll reads EVERY row of a set-returning function. A stand-in client answers at most `cap`
 * rows a call (like the API's ~1,000) and gives the exact count when asked. A short or shifted read is a 503, never a short list.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rpcAll } from '../core/supabase';

type Row = { session_id: string; student_id: string; n: number };
const rows = (n: number): Row[] => Array.from({ length: n }, (_, i) => ({ session_id: `s${Math.floor(i / 7)}`, student_id: `k${i % 7}`, n: i }));
const key = (r: Row) => `${r.session_id}|${r.student_id}`;

function fakeClient(all: Row[], o: { cap?: number; failAt?: number; shiftAfterFirst?: boolean } = {}) {
  const calls: string[] = [];
  let call = 0;
  return {
    calls,
    client: {
      rpc: (_fn: string, _args: unknown, opts?: { count?: string }) => ({
        range: (a: number, z: number) => {
          const me = call++;
          calls.push(`${a}-${z}${opts?.count ? ' count' : ''}`);
          if (o.failAt === me) return Promise.resolve({ data: null, error: { code: '57014', message: 'timeout' }, count: null });
          // ties re-ordered between calls: the first row of the 2nd page comes back again and one row is never seen
          const list = o.shiftAfterFirst && me > 0 ? [all[0], ...all.slice(1).filter((_, i) => i !== 1000)] : all;
          const end = Math.min(z, a + (o.cap ?? 1000) - 1);
          return Promise.resolve({ data: list.slice(a, end + 1), error: null, count: opts?.count ? all.length : null });
        },
      }),
    } as any,
  };
}

test('2,501 rows over three pages: every row once; the count is asked on the first page only', async () => {
  const f = fakeClient(rows(2501));
  const got = await rpcAll<Row>('student_class_statuses', {}, { key, client: f.client });
  assert.equal(got.length, 2501);
  assert.equal(new Set(got.map(key)).size, 2501);
  assert.deepEqual(f.calls, ['0-999 count', '1000-1999', '2000-2999']);
});

test('exact page boundaries and no rows', async () => {
  for (const n of [0, 1, 999, 1000, 1001, 2000]) {
    assert.equal((await rpcAll<Row>('f', {}, { key, client: fakeClient(rows(n)).client })).length, n, `${n} rows`);
  }
});

test('a smaller server limit, a shifted order or a failed page is an error, never a short list', async () => {
  await assert.rejects(rpcAll<Row>('f', {}, { key, client: fakeClient(rows(1500), { cap: 500 }).client }), (e: any) => e.status === 503);
  await assert.rejects(rpcAll<Row>('f', {}, { key, client: fakeClient(rows(1500), { shiftAfterFirst: true }).client }), (e: any) => e.status === 503);
  await assert.rejects(rpcAll<Row>('f', {}, { key, client: fakeClient(rows(1500), { failAt: 1 }).client }), (e: any) => typeof e.status === 'number' && e.status >= 400, 'a failed second page: the error, not page one alone');
});
