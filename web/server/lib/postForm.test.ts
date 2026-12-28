/**
 * The staff form of academy achievements (src/features/achievements/postForm.ts): its limits and choices
 * are the database's own, the academy's clock is right in every zone, and a save sends only what changed. npm run test:unit
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { audienceText, CATEGORIES, draftBody, draftErrors, draftOf, emptyDraft, fromLocal, LIMITS, neighbour, permissionAskedAgain, swapped, toLocal, type Post } from '../../src/features/achievements/postForm';
import { fitWithin } from '../../src/lib/photoPrep';

const SQL = readFileSync(new URL('../../supabase/migrations/20261231254100_academy_achievements.sql', import.meta.url), 'utf8');
const post = (over: Partial<Post> = {}): Post => ({
  id: 'p1', title: 'A title', summary: '', details: 'Text', category: 'championship', achieved_on: '2026-12-01', audience: 'academy', show_students: false,
  state: 'draft', status: 'draft', publish_at: null, expire_at: null, pinned: false, image_focus: 'center', has_image: false, image_url: null, permission_at: null,
  system_note: null, version: 1, updated_at: '2026-12-01T00:00:00Z', updated_by: null, can_edit: true, students: [], ...over,
});
const kid = (id: string) => ({ id, name: 'Child (made up)', in_bin: false });

test('limits and categories are the database\'s', () => {
  assert.ok(SQL.includes(`char_length(title) between ${LIMITS.titleMin} and ${LIMITS.title}`));
  assert.ok(SQL.includes(`char_length(summary) <= ${LIMITS.summary}`) && SQL.includes(`char_length(details) <= ${LIMITS.details}`));
  assert.ok(SQL.includes(`(f -> 'student_ids') > ${LIMITS.students}`));
  const listed = /category in \(([^)]+)\)/.exec(SQL)![1].match(/'(\w+)'/g)!.map((x) => x.slice(1, -1));
  assert.deepEqual(Object.keys(CATEGORIES).sort(), listed.sort());
});

test('checks', () => {
  const good = { ...emptyDraft(true), title: 'Good title', category: 'championship' as const };
  assert.deepEqual(draftErrors(good), {});
  const bad = (x: object) => Object.keys(draftErrors({ ...good, ...x }));
  assert.deepEqual(bad({ title: '  ab ' }), ['title']);
  assert.deepEqual(bad({ title: '🏆'.repeat(100) }), [], 'counted in characters, like the database');
  assert.deepEqual(bad({ title: 'x'.repeat(101) }), ['title']);
  assert.deepEqual(bad({ category: '' }), ['category']);
  assert.deepEqual(bad({ achieved_on: '2999-01-01' }), ['achieved_on']);
  assert.deepEqual(bad({ achieved_on: '' }), ['achieved_on']);
  assert.deepEqual(bad({ audience: 'students' }), ['student_ids']);
  assert.deepEqual(bad({ publish_at: '2026-12-26T10:00', expire_at: '2026-12-26T10:00' }), ['expire_at']);
  assert.equal(emptyDraft(false).audience, 'students', 'an Admin posts for chosen students');
});

test('the academy\'s clock, there and back, also on days the clock changes', () => {
  assert.equal(fromLocal('2026-12-26T10:30', 'Asia/Kolkata'), '2026-12-26T05:00:00.000Z');
  for (const zone of ['Asia/Kolkata', 'Asia/Dubai', 'Europe/London', 'America/New_York']) {
    for (const at of ['2026-01-05T00:00', '2026-03-08T12:15', '2026-03-29T09:00', '2026-07-01T23:59', '2026-10-25T18:00', '2026-11-01T08:00']) {
      assert.equal(toLocal(fromLocal(at, zone), zone), at, `${zone} ${at}`);
    }
  }
  assert.equal(fromLocal(''), null);
  assert.equal(toLocal(null), '');
});

test('a save sends only what changed', () => {
  const was = post({ publish_at: '2026-12-26T05:00:12.345Z', students: [kid('s1'), kid('s2')] });
  assert.equal(draftBody(draftOf(was), was), null, 'opened and saved: nothing');
  assert.equal(draftBody({ ...draftOf(was), student_ids: ['s2', 's1'] }, was), null, 'another order is no change');
  assert.deepEqual(draftBody({ ...draftOf(was), title: ' New ', publish_at: '' }, was), { title: 'New', publish_at: null });
  assert.deepEqual(draftBody({ ...draftOf(was), audience: 'students', student_ids: ['s1'] }, was), { audience: 'students', student_ids: ['s1'] });
  const fresh = draftBody({ ...emptyDraft(true), title: 'New one', category: 'championship' }, null)!;
  assert.deepEqual([fresh.title, fresh.audience, fresh.student_ids, fresh.publish_at], ['New one', 'academy', [], null], 'a new post sends everything');
});

test('the parents\' permission is asked again for another child, names or a new picture', () => {
  const agreed = post({ permission_at: '2026-12-01T00:00:00Z', has_image: true, students: [kid('s1'), kid('s2')] });
  const d = draftOf(agreed);
  assert.equal(permissionAskedAgain({ ...d, title: 'x' }, agreed, false), false);
  assert.equal(permissionAskedAgain({ ...d, student_ids: ['s1'] }, agreed, false), false, 'one child less');
  assert.equal(permissionAskedAgain({ ...d, student_ids: ['s1', 's3'] }, agreed, false), true);
  assert.equal(permissionAskedAgain({ ...d, show_students: true }, agreed, false), true);
  assert.equal(permissionAskedAgain(d, agreed, true), true);
  assert.equal(permissionAskedAgain(draftOf(post()), post(), false), false, 'nobody in it');
});

test('order: only neighbours of the same kind that the person may change', () => {
  const list = [post({ id: 'a', pinned: true }), post({ id: 'b' }), post({ id: 'c' }), post({ id: 'd', can_edit: false })];
  assert.equal(neighbour(list, 'a', -1), null);
  assert.equal(neighbour(list, 'a', 1), null, 'pinned ones stay on top');
  assert.equal(neighbour(list, 'b', 1)?.id, 'c');
  assert.equal(neighbour(list, 'c', 1), null, 'somebody else\'s');
  assert.deepEqual(swapped(list, 'b', 'c').map((p) => p.id), ['a', 'c', 'b', 'd']);
});

test('words and sizes', () => {
  assert.equal(audienceText(post()), 'Whole academy');
  assert.equal(audienceText(post({ audience: 'students', students: [kid('1')] })), '1 student');
  assert.equal(audienceText(post({ audience: 'students' })), 'No student any more');
  assert.deepEqual([fitWithin(4000, 3000, 1600), fitWithin(300, 200, 1600), fitWithin(5000, 2, 1600)], [{ width: 1600, height: 1200 }, { width: 300, height: 200 }, { width: 1600, height: 1 }]);
});
