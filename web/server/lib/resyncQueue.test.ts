/** DB-05 (2026-12-23): marking published months for re-sync survives a short hiccup, and a lasting failure is told apart from "nothing published". */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { queueResync, queueResyncResult, resyncDeps } from '../core/resync';

const real = { ...resyncDeps };
afterEach(() => Object.assign(resyncDeps, real));

function stage(failures: number, answer: string[]) {
  let calls = 0;
  resyncDeps.sleep = async () => undefined;
  resyncDeps.rpc = (async () => {
    calls++;
    if (calls <= failures) throw new Error('connection reset');
    return answer;
  }) as any;
  return () => calls;
}

test('two failures, then the database answers: the months are marked', async () => {
  const calls = stage(2, ['2027-01']);
  assert.deepEqual(await queueResyncResult(['2027-01', '2027-02'], 'test'), { months: ['2027-01'], failed: false });
  assert.equal(calls(), 3);
});

test('a lasting failure is "failed", not "no published month"', async () => {
  stage(9, []);
  assert.deepEqual(await queueResyncResult(['2027-01'], 'test'), { months: [], failed: true });
  assert.deepEqual(await queueResync(['2027-01'], 'test'), [], 'the old answer for callers that only need the list');
});

test('nothing published: an empty list and not failed; no month given: no call', async () => {
  const calls = stage(0, []);
  assert.deepEqual(await queueResyncResult(['2027-01'], 'test'), { months: [], failed: false });
  assert.deepEqual(await queueResyncResult(['bad', ''], 'test'), { months: [], failed: false });
  assert.equal(calls(), 1);
});

test('a manual Retry (with the person) is told at once', async () => {
  const calls = stage(1, ['2027-01']);
  await assert.rejects(queueResyncResult(['2027-01'], 'test', '00000000-0000-4000-8000-000000000009'), /connection reset/);
  assert.equal(calls(), 1);
});
