import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, estimate, parseArgs } from '../../scripts/cost-estimate';

test('matches the baseline projections (docs/perf/BASELINE_2026-12-14.md §A6)', () => {
  // always on, 77 + 90 MB: about $1.6 of memory (the baseline's $1.76 adds CPU)
  const always = estimate({ webMb: 77, engineMb: 90, webHours: 24, engineHours: 24, cpu: 0.0035, egressGb: 0.1 });
  assert.ok(always.total > 1.6 && always.total < 1.8, String(always.total));
  assert.match(always.verdict, /OVER/);
  // the measured week with sleep: about $0.10
  const asleep = estimate(DEFAULTS);
  assert.ok(asleep.total < 0.15, String(asleep.total));
  assert.match(asleep.verdict, /within/);
  // 8 h a day at ~100 MB each: between target and ceiling
  const day = estimate(parseArgs(['--hours', '8']));
  assert.ok(day.total > 0.5 && day.total < 1, String(day.total));
});

test('rejects unknown options and bad numbers', () => {
  assert.throws(() => parseArgs(['--nope', '1']), /Unknown option/);
  assert.throws(() => parseArgs(['--hours', 'x']), /number/);
  assert.equal(parseArgs(['--web-hours', '30']).webHours, 30);
  assert.equal(estimate(parseArgs(['--web-hours', '30', '--engine-hours', '0'])).total, estimate(parseArgs(['--web-hours', '24', '--engine-hours', '0'])).total);
});
