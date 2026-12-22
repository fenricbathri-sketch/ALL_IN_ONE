/** The ID start the setup wizard suggests from the academy's name (shared/studentIds.ts, owner 2026-12-22 decision 6). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanIdStart, suggestIdStart } from '../../shared/studentIds';

test('the initials of the words, capitals only', () => {
  assert.equal(suggestIdStart('Royal Chess Academy'), 'RCA');
  assert.equal(suggestIdStart('  royal   chess academy '), 'RCA');
  assert.equal(suggestIdStart("St. Mary's Chess-Club"), 'SMCC');
  assert.equal(suggestIdStart('Élan Échecs'), 'EE');
});

test('one word gives its first two; digits count; at most 8', () => {
  assert.equal(suggestIdStart('Knights'), 'KN');
  assert.equal(suggestIdStart('K'), 'K');
  assert.equal(suggestIdStart('Clevermate'), 'CM');
  assert.equal(suggestIdStart('Academy 64 Squares'), 'A6S');
  assert.equal(suggestIdStart('A B C D E F G H I J'), 'ABCDEFGH');
});

test('no Latin letter or digit: empty, the admin types one', () => {
  assert.equal(suggestIdStart('चेस अकादमी'), '');
  assert.equal(suggestIdStart('--- & ...'), '');
  assert.equal(suggestIdStart(''), '');
  assert.equal(suggestIdStart(null), '');
});

test('what the database accepts: 1 to 8 capitals or digits', () => {
  assert.equal(cleanIdStart(' rca '), 'RCA');
  assert.equal(cleanIdStart('CM'), 'CM');
  assert.equal(cleanIdStart(''), null);
  assert.equal(cleanIdStart('ABCDEFGHI'), null);
  assert.equal(cleanIdStart('R-CA'), null);
});
