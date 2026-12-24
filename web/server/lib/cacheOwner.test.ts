/**
 * SEC-01 / SEC-03 (full fix 2026-12-23): the offline copy of a coach's classes belongs to one account. It goes when that account
 * signs out, its session ends (expiry, or a sign-out in another tab) or another account signs in on the device, and a request that
 * answers after that never writes it back. The copy is only a cache (no unsent work), so removing it loses nothing.
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { cacheOwner, mayWriteCache, switchCacheOwner } from '../../src/lib/cacheOwner';

let forgotten: string[] = [];
const forget = (id: string) => { forgotten.push(id); };
beforeEach(() => { switchCacheOwner(null, () => undefined); forgotten = []; });

test('sign-in, then the session ends: the copy of that account goes, and a late write is refused', () => {
  switchCacheOwner('coach-a', forget);
  assert.equal(cacheOwner(), 'coach-a');
  assert.ok(mayWriteCache('coach-a'));
  switchCacheOwner(null, forget);
  assert.deepEqual(forgotten, ['coach-a']);
  assert.equal(mayWriteCache('coach-a'), false, 'an answer that arrives after sign-out does not refill it');
});

test('another account signs in on the same device: the first account copy goes, the new one may write its own only', () => {
  switchCacheOwner('coach-a', forget);
  switchCacheOwner('coach-b', forget);
  assert.deepEqual(forgotten, ['coach-a']);
  assert.ok(mayWriteCache('coach-b'));
  assert.equal(mayWriteCache('coach-a'), false);
});

test('the same account again (a token refresh) keeps its copy; nobody signed in writes nothing', () => {
  assert.equal(mayWriteCache('coach-a'), false);
  switchCacheOwner('coach-a', forget);
  switchCacheOwner('coach-a', forget);
  assert.deepEqual(forgotten, []);
});
