/** PERF-02 (full fix 2026-12-23): Build's in-request wait is short first and stays under a web function's 10-second default. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUILD_WAITS_MS } from '../routes/schedule';

test('the first look is quick, the waits only grow, and the whole wait stays under 10 s', () => {
  assert.ok(BUILD_WAITS_MS[0] <= 300);
  assert.ok(BUILD_WAITS_MS.every((w, i) => i === 0 || w >= BUILD_WAITS_MS[i - 1]));
  const total = BUILD_WAITS_MS.reduce((a, b) => a + b, 0);
  assert.ok(total <= 8000, `waits ${total} ms`);
  assert.ok(total >= 5000, 'a usual build still comes back in the same request');
});
