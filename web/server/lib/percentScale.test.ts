/**
 * BREAK_HANDOVER_BUILD_PROMPT Part 2: the one percentage → colour scale — npm run test:unit / test:offline
 *   • every band boundary (20/21, 49/50, 70/71, 89/90, 95/96, 100/101)
 *   • the band follows the SHOWN (rounded) value: no gap at 95.5, 70.5, 100.4 …
 *   • null / NaN / zero baseline → no band, neutral colour; ratioPercent never divides by zero
 *   • every band has a light and a dark token (fill, ink, on) in tokens.css
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { formatShownPercent, PERCENT_BANDS, percentBand, percentColor, ratioPercent } from '../../shared/percentScale';

test('band boundaries', () => {
  const cases: [number, string][] = [
    [0, 'critical'], [20, 'critical'], [21, 'low'], [49, 'low'], [50, 'mid'], [70, 'mid'], [71, 'good'], [89, 'good'],
    [90, 'strong'], [95, 'strong'], [96, 'full'], [100, 'full'], [101, 'over'], [124, 'over'], [-3, 'critical'],
  ];
  for (const [v, band] of cases) assert.equal(percentBand(v), band, `${v}%`);
});

test('the shown (rounded) value decides: no gaps between bands', () => {
  assert.equal(percentBand(95.5), 'full');   // shown as 96%
  assert.equal(percentBand(95.4), 'strong'); // shown as 95%
  assert.equal(percentBand(70.5), 'good');   // 71%
  assert.equal(percentBand(20.49), 'critical');
  assert.equal(percentBand(100.4), 'full');  // 100%
  assert.equal(percentBand(100.5), 'over');  // 101%
  for (let x = 0; x <= 130; x += 0.05) assert.ok(percentBand(x), `${x} has a band`);
  assert.equal(formatShownPercent(85.04), '85%');
});

test('no value → no band, neutral colour', () => {
  assert.equal(percentBand(null), null);
  assert.equal(percentBand(Number.NaN), null);
  assert.equal(percentColor(null).fill, 'var(--cm-scale-track)');
  assert.equal(ratioPercent(3, 0), null);
  assert.equal(ratioPercent(17, 20), 85);
  assert.equal(formatShownPercent(null), '—');
});

test('colours are tokens; every band exists in light and dark', () => {
  const css = readFileSync(fileURLToPath(new URL('../../src/styles/tokens.css', import.meta.url)), 'utf8');
  const dark = css.slice(css.indexOf(':root[data-theme="dark"]'));
  const light = css.slice(0, css.indexOf(':root[data-theme="dark"]'));
  for (const { band } of PERCENT_BANDS) {
    const c = percentColor(band === 'critical' ? 5 : PERCENT_BANDS.find((b) => b.band === band)!.min);
    assert.equal(c.band, band);
    for (const part of ['', '-ink', '-on']) {
      assert.match(light, new RegExp(`--cm-scale-${band}${part}:`), `light ${band}${part}`);
      assert.match(dark, new RegExp(`--cm-scale-${band}${part}:`), `dark ${band}${part}`);
    }
  }
});
