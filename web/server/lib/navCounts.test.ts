import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attentionTotal } from '../routes/nav';

test('the badge reads the count-only answer and the older full list alike', () => {
  assert.equal(attentionTotal({ month: '2026-12', total: 7, counts: {} }), 7);
  assert.equal(attentionTotal({ month: '2026-12', issues: [{ id: 'a' }, { id: 'b' }], counts: {} }), 2); // engine before count_only
  assert.equal(attentionTotal([{ id: 'a' }]), 1);
  assert.equal(attentionTotal({ total: 0 }), 0);
  assert.equal(attentionTotal(null), 0);
});
