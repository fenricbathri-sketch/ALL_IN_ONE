import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openProblems } from '../routes/nav';

test('the badge reads the count-only answer and the full list alike, and never counts notes', () => {
  assert.equal(openProblems({ month: '2026-12', open_problems: 7 }), 7);
  assert.equal(openProblems({ open_problems: 0 }), 0);
  // an engine before count_only sends the whole list
  assert.equal(openProblems({ items: [{ group: 'fix_now' }, { group: 'decision' }, { group: 'fyi' }, { group: 'decision', category: 'BREAK_RESUME_DUE' }] }), 2);
  assert.equal(openProblems(null), 0);
});
