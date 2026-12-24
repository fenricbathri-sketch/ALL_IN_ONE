/**
 * CUST-08 (full fix 2026-12-23): the sample student ID in Settings and the setup wizard follows the database's rule
 * (public.next_student_code, M45: the type's own start, else the academy's start + the type's code; then the level; then a
 * 3-digit number) with a real active level and type, never a made-up "Level 3", and says when a type's own start wins.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sampleIdText, sampleStudentId } from '../../shared/studentIds';

const types = (...t: { code: string; student_id_prefix?: string | null; active?: boolean }[]) => t;
const levels = (...n: number[]) => n.map((number) => ({ number, active: true }));

test('uses the first active level and type (no Level 3 when the academy has none)', () => {
  const s = sampleStudentId('AB', types({ code: 'G' }), levels(1, 2));
  assert.equal(s?.id, 'ABG1001');
  assert.equal(s?.level, 1);
  assert.equal(s?.type, 'G');
  assert.equal(s?.ownStart, false);
});

test('skips inactive levels and types', () => {
  const s = sampleStudentId('AB', types({ code: 'X', active: false }, { code: 'S' }), [{ number: 1, active: false }, { number: 4, active: true }]);
  assert.equal(s?.id, 'ABS4001');
});

test('prefers a type without its own start; when every type has one, that start wins and it says so', () => {
  assert.equal(sampleStudentId('AB', types({ code: 'I', student_id_prefix: 'PRV' }, { code: 'G' }), levels(2))?.id, 'ABG2001');
  const own = sampleStudentId('AB', types({ code: 'I', student_id_prefix: 'PRV' }), levels(2));
  assert.equal(own?.id, 'PRV2001');
  assert.equal(own?.ownStart, true);
});

test('nothing to show without an active level or type, or without a valid start', () => {
  assert.equal(sampleStudentId('AB', types(), levels(1)), null);
  assert.equal(sampleStudentId('AB', types({ code: 'G' }), []), null);
  assert.equal(sampleStudentId('a b', types({ code: 'G' }), levels(1)), null);
});

test('the hint says sample (never "next"), and names the type whose own start wins', () => {
  const t = sampleIdText('AB', types({ code: 'G' }), levels(1)) || '';
  assert.match(t, /^Sample: ABG1001 for a Level 1 student/);
  assert.doesNotMatch(t, /next/i);
  assert.match(sampleIdText('AB', types({ code: 'I', student_id_prefix: 'PRV' }), levels(2)) || '', /PRV2001.*own ID start/);
  assert.equal(sampleIdText('AB', types(), levels(1)), undefined);
});

test('an eight-character start is used whole; a start that is too long or renamed text gives no sample', () => {
  assert.equal(sampleStudentId('ABCDEFGH', types({ code: 'G' }), levels(5))?.id, 'ABCDEFGHG5001');
  assert.equal(sampleStudentId('ABCDEFGHI', types({ code: 'G' }), levels(5)), null);
  assert.equal(sampleStudentId('Royal Chess', types({ code: 'G' }), levels(5)), null, 'an academy name is not a start');
});
