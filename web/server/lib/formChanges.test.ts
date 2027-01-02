/** Two people, one record: what a form sends (src/lib/formChanges.ts) and what the server passes on (server/core/seen.ts). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changedFields, differing, isChanged, startFrom, type Opened } from '../../src/lib/formChanges';
import { seenFields } from '../core/seen';

const opened: Opened = { fields: { name: 'A', rating: '1200', format: 'rapid', note: '' }, seen: { id: 'x', name: 'A', rating: 1200, format: 'rapid', note: null } };

test('only what was changed is sent, with what the database had', () => {
  assert.deepEqual(changedFields(opened, { ...opened.fields, name: 'B', note: 'new' }), { fields: { name: 'B', note: 'new' }, seen: { name: 'A', note: null } });
  assert.deepEqual(changedFields(opened, { ...opened.fields }), { fields: {}, seen: {} });
});

test('fields that belong together are sent together', () => {
  assert.deepEqual(changedFields(opened, { ...opened.fields, rating: '1300' }, { groups: [['rating', 'format']] }),
    { fields: { rating: '1300', format: 'rapid' }, seen: { rating: 1200, format: 'rapid' } });
  assert.deepEqual(changedFields(opened, { ...opened.fields, name: 'B' }, { groups: [['rating', 'format']] }).fields, { name: 'B' });
});

test('after "Keep mine" the next save is checked against the other person\'s value', () => {
  const now = { ...opened.fields, name: 'Mine' };
  const o = startFrom(opened, { name: 'Theirs' }, { name: 'Theirs' });
  assert.deepEqual(changedFields(o, now), { fields: { name: 'Mine' }, seen: { name: 'Theirs' } });
  assert.deepEqual(changedFields(o, { ...now, name: 'Theirs' }), { fields: {}, seen: {} }, 'after "Use theirs" nothing is left to send');
  assert.equal(isChanged(o, now), true);
});

test('the question shows only what is different, also when it is written another way', () => {
  assert.deepEqual(differing({ rating: 1600, format: null, id: '1', on: false, list: [] }, { rating: '1600', format: '', id: '2', on: true, list: [] }), { id: '1', on: false });
  assert.deepEqual(differing({ on: false, rating: null }, { on: '', rating: 0 }), { on: false, rating: null }, 'off is not "empty", 0 neither');
});

test('objects with their keys in another order are the same', () => {
  const o: Opened = { fields: { week: { 0: [['17:00', '18:00']], 3: [] } }, seen: {} };
  assert.equal(isChanged(o, { week: { 3: [], 0: [['17:00', '18:00']] } }), false);
});

test('the server passes on only the fields of the form, and nothing when nothing was sent', () => {
  assert.deepEqual(seenFields({ seen: { name: null, role: 'owner' } }, ['name', 'note']), { name: null });
  for (const body of [undefined, {}, { seen: null }, { seen: 'x' }, { seen: [1] }]) assert.deepEqual(seenFields(body, ['name']), {});
});
