/** APP-08 (full fix 2026-12-23): the Action Center lists show the first rows and a "Show more" for the rest; nothing is cut silently. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstRows, LIST_PAGE } from '../../src/features/schedule/actionCenter/showMore';

const list = (n: number) => Array.from({ length: n }, (_, i) => i);

test('201 rows: 200 shown, 1 left; one press shows all', () => {
  assert.equal(LIST_PAGE, 200);
  const a = firstRows(list(201), LIST_PAGE);
  assert.equal(a.rows.length, 200);
  assert.equal(a.rest, 1);
  const b = firstRows(list(201), LIST_PAGE * 2);
  assert.equal(b.rows.length, 201);
  assert.equal(b.rest, 0);
  assert.equal(b.rows[200], 200, 'the last row is reachable');
});

test('301 rows: 101 left after the first page; exact page sizes and empty lists', () => {
  assert.equal(firstRows(list(301), LIST_PAGE).rest, 101);
  assert.equal(firstRows(list(301), LIST_PAGE * 2).rows.length, 301);
  assert.deepEqual(firstRows(list(200), LIST_PAGE), { rows: list(200), rest: 0 });
  assert.deepEqual(firstRows([], LIST_PAGE), { rows: [], rest: 0 });
});
