/**
 * Absolute Schedule, the tab (step L2g; docs/features/17_absolute_weekly_schedule.md, section 10): everything the page decides,
 * src/features/weeklyPlan/logic.ts. The numbers themselves are tested in weeklyPlan.test.ts. Made-up students only.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  boxKey, countText, failText, gapBefore, heatStep, NEUTRAL, nextBox, nextStep, pageState, playersOf, reasonText, repeatIn, searchNotAsked, typeColours, usualQuota, weeklyLink,
  type PlanAnswer, type PlanStudent,
} from '../../src/features/weeklyPlan/logic';
import type { SavedClass } from '../../shared/weeklyChange';
import type { StudentWeek, WeeklyClass } from '../../shared/weeklyPlan';

const pupil = (id: string, more: Partial<PlanStudent> = {}): PlanStudent =>
  ({ id, code: id.toUpperCase(), name: `Test Pupil ${id}`, batch_type: 'S', level: 3, monthly: 8, on_break: false, ...more });
const proposal: PlanAnswer['proposal'] = { id: 'p1', made_at: '2030-01-01T00:00:00Z', plan: { version: 1, classes: [], short: [] }, accepted_at: null };
const last = (state: 'running' | 'ok' | 'failed', message: string | null = null): PlanAnswer['last_search'] =>
  ({ id: 's1', state, message, started_at: '2030-01-01T00:00:00Z', finished_at: state === 'running' ? null : '2030-01-01T00:00:05Z' });
/** A good proposal that fits the data; each test changes only what it is about. */
const answer = (more: Partial<PlanAnswer> = {}): PlanAnswer => ({
  mode: 'proposal', revision: 0, week: [], revisions: {}, proposal, last_search: last('ok'), out_of_date: false, students: [pupil('a')], coaches: [], batches: [], config: {} as PlanAnswer['config'], ...more,
});

test('next step: ask again only while a search runs', () => {
  assert.equal(nextStep(answer({ last_search: last('running') }), false, null), 'poll');
  assert.equal(nextStep(answer({ last_search: last('running'), out_of_date: true }), false, null), 'poll', 'never a second search beside a running one');
  assert.equal(nextStep(answer(), false, null), 'rest');
});

test('next step: one search by itself for changed data, never a circle', () => {
  const old = answer({ out_of_date: true });
  assert.equal(nextStep(old, false, null), 'search');
  assert.equal(nextStep(old, true, null), 'rest', 'this window has asked for this data');
  assert.equal(nextStep(old, false, 'asking'), 'rest', 'the question is on its way');
  assert.equal(nextStep(old, false, 'waking'), 'rest', 'the search that waits for the engine starts by itself');
  assert.equal(nextStep(answer({ out_of_date: true, last_search: last('failed') }), true, null), 'rest', 'after a failure only a person searches again');
  assert.equal(nextStep(answer({ out_of_date: true, proposal: null, last_search: null }), false, null), 'search', 'the very first visit');
});

test('next step: nobody to plan for = no search', () => {
  assert.equal(nextStep(answer({ out_of_date: true, students: [] }), false, null), 'rest');
  assert.equal(nextStep(answer({ out_of_date: true, students: [pupil('a', { on_break: true })] }), false, null), 'rest');
});

test('a request that failed is repeated, slower each time, and not for ever', () => {
  const waits: number[] = [];
  for (let n = 0; ; n++) {
    const ms = repeatIn(n);
    if (ms === null) break;
    waits.push(ms);
    assert.ok(waits.length < 20, 'it must end');
  }
  assert.ok(waits.length >= 3 && waits[0] <= 5_000, 'the first one soon');
  assert.ok(waits.every((ms, i) => i === 0 || ms > waits[i - 1]), 'each wait longer than the one before');
  assert.ok(waits.reduce((a, b) => a + b, 0) > 60_000, 'longer than the minute of "Too many requests"');
});

test('a search is repeated only when the question did not get through, never after an answer', () => {
  assert.deepEqual([0, 429].map(searchNotAsked), [true, true]);
  assert.deepEqual([400, 401, 403, 409, 423, 500, 502, 503, 504].filter(searchNotAsked), []);
});

test('what is shown before there is a week', () => {
  const none = { proposal: null, out_of_date: true };
  assert.deepEqual(pageState(null, false, null), { body: 'loading', note: null });
  assert.deepEqual(pageState(null, true, null), { body: 'error', note: null });
  assert.deepEqual(pageState(answer({ students: [] }), false, null), { body: 'empty', note: null });
  assert.deepEqual(pageState(answer({ students: [pupil('a', { on_break: true })] }), false, null), { body: 'empty', note: null });
  assert.deepEqual(pageState(answer({ ...none, last_search: null }), false, null), { body: 'none', note: null });
  assert.deepEqual(pageState(answer({ ...none, last_search: null }), false, 'asking'), { body: 'searching', note: null });
  assert.deepEqual(pageState(answer({ ...none, last_search: last('running') }), false, null), { body: 'searching', note: null });
  assert.deepEqual(pageState(answer({ ...none, last_search: null }), false, 'waking'), { body: 'waking', note: null });
  assert.deepEqual(pageState(answer({ ...none, last_search: last('failed') }), false, null), { body: 'failed', note: null });
});

test('a week on the screen is never taken away, only a line above it says what happens', () => {
  assert.deepEqual(pageState(answer(), false, null), { body: 'plan', note: null });
  assert.deepEqual(pageState(answer(), true, null), { body: 'plan', note: null }, 'a load that failed keeps the week');
  assert.deepEqual(pageState(answer({ out_of_date: true }), false, null), { body: 'plan', note: 'old' }, 'nothing is searched, so nothing says so');
  assert.deepEqual(pageState(answer({ out_of_date: true }), false, 'asking'), { body: 'plan', note: 'searching' });
  assert.deepEqual(pageState(answer({ out_of_date: true, last_search: last('running') }), false, null), { body: 'plan', note: 'searching' });
  assert.deepEqual(pageState(answer({ out_of_date: true }), false, 'waking'), { body: 'plan', note: 'waking' });
  assert.deepEqual(pageState(answer({ out_of_date: true, last_search: last('failed') }), false, null), { body: 'plan', note: 'failed' });
  assert.deepEqual(pageState(answer({ out_of_date: true, last_search: last('failed') }), false, 'asking'), { body: 'plan', note: 'searching' }, 'a new try replaces the old failure');
});

test('the saved week (L4b) stays on the screen too: without a proposal, without a student, whatever a search does', () => {
  const week = [{ key: 'c1' } as SavedClass];
  assert.deepEqual(pageState(answer({ week, proposal: null, last_search: null, out_of_date: true }), false, null), { body: 'plan', note: 'old' });
  assert.deepEqual(pageState(answer({ week, students: [pupil('a', { on_break: true })] }), false, null), { body: 'plan', note: null }, 'everybody on a break');
  assert.deepEqual(pageState(answer({ week, students: [] }), false, null), { body: 'plan', note: null });
  assert.deepEqual(pageState(answer({ week, proposal: null, last_search: last('running') }), false, null), { body: 'plan', note: 'searching' });
  assert.deepEqual(pageState(answer({ week, proposal: null, last_search: last('failed') }), false, null), { body: 'plan', note: 'failed' });
  assert.deepEqual(pageState(answer({ week }), true, null), { body: 'plan', note: null }, 'a load that failed keeps the week');
});

test('the heatmap has four steps: the fullest box is the strongest, one class alone is no hot spot', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8].map((n) => heatStep(n, 8)), [1, 1, 2, 2, 3, 3, 4, 4]);
  assert.equal(heatStep(1, 1) < 4, true);
  assert.equal(heatStep(2, 2) < 4, true);
  assert.equal(heatStep(3, 3), 4);
  for (const largest of [1, 2, 3, 5, 9, 40]) {
    let before = 1;
    for (let n = 1; n <= largest; n++) {
      const step = heatStep(n, largest);
      assert.ok(Number.isInteger(step) && step >= before && step <= 4, `${n} of ${largest}: step ${step}`);
      before = step;
    }
  }
});

test('nine batch types: a colour each for eight, the ninth is neutral, and hiding one moves no colour', () => {
  const types = Array.from({ length: 9 }, (_, i) => ({ code: `T${i + 1}`, name: `Type ${i + 1}`, sort_order: i + 1, active: true }));
  const of = (list: unknown[]) => typeColours({ batch_types: list } as unknown as Parameters<typeof typeColours>[0]);
  const all = of(types);
  assert.deepEqual(types.slice(0, 8).map((x) => all.get(x.code)), [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `var(--cm-chart-${n})`));
  assert.equal(all.get('T9'), NEUTRAL);
  assert.deepEqual(of(types.map((x) => (x.code === 'T3' ? { ...x, active: false } : x))), all, 'one is hidden');
  assert.deepEqual([...of([...types].reverse())].sort(), [...all].sort(), 'the order of the list does not matter, only the place set in Settings');
});

test('arrow keys: one box in the direction, closed boxes are jumped over, the edge is the end', () => {
  const open = [
    ['a1', null, 'c1'],
    ['a2', 'b2', 'c2'],
    [null, 'b3', 'c3'],
  ];
  assert.equal(nextBox(open, 'a2', 'ArrowRight'), 'b2');
  assert.equal(nextBox(open, 'a1', 'ArrowRight'), 'c1');
  assert.equal(nextBox(open, 'c1', 'ArrowLeft'), 'a1');
  assert.equal(nextBox(open, 'a1', 'ArrowDown'), 'a2');
  assert.equal(nextBox(open, 'c3', 'ArrowUp'), 'c2');
  assert.equal(nextBox(open, 'a2', 'ArrowDown'), null);
  assert.equal(nextBox(open, 'c2', 'ArrowRight'), null);
  assert.equal(nextBox(open, 'b2', 'ArrowUp'), null);
  assert.equal(nextBox(open, 'a2', 'Enter'), null);
  assert.equal(nextBox(open, 'gone', 'ArrowDown'), null, 'the box is not there any more');
});

test('a box is known by its weekday and the start of its row', () => {
  assert.equal(boxKey(0, { from: 1020 }), boxKey(0, { from: 1020 }));
  assert.notEqual(boxKey(0, { from: 1020 }), boxKey(1, { from: 1020 }));
  assert.notEqual(boxKey(0, { from: 1020 }), boxKey(0, { from: 1080 }));
});

test('the usual monthly quota, and how many have another one', () => {
  const some = (...numbers: (number | null)[]) => numbers.map((monthly, i) => pupil(`p${i}`, { monthly }));
  assert.deepEqual(usualQuota(some(8, 8, 8, 12)), { quota: 8, others: 1 });
  assert.deepEqual(usualQuota(some(8, 12, 12, 10, 15)), { quota: 12, others: 3 });
  assert.deepEqual(usualQuota(some(8, 8, null)), { quota: 8, others: 0 }, 'no quota is not "another" quota');
  assert.deepEqual(usualQuota(some(null)), { quota: null, others: 0 });
  assert.deepEqual(usualQuota([]), { quota: null, others: 0 });
});

const week = (given: number, monthly: number | null, state: StudentWeek['state']): StudentWeek => ({ student: pupil('a', { monthly }), given, waiting: 0, state });
test('a gap between two rows only where the week pauses, not in a window with a longer step of its own', () => {
  const row = (from: number, minutes: number) => ({ from, to: from + minutes });
  assert.equal(gapBefore(undefined, row(360, 60), 60), false, 'the first row');
  assert.equal(gapBefore(row(360, 60), row(420, 60), 60), false);
  assert.equal(gapBefore(row(420, 60), row(540, 60), 60), true, '8:00 is missing');
  assert.equal(gapBefore(row(1020, 90), row(1110, 90), 60), false, 'the academy starts every 60 minutes, this window every 90');
  assert.equal(gapBefore(row(1020, 120), row(1140, 120), 60), false);
  assert.equal(gapBefore(row(1020, 30), row(1080, 30), 60), false, 'one missing half hour is no pause');
});

test('the count of a student in words', () => {
  assert.equal(countText(week(8, 8, 'covered')), '8 of 8');
  assert.equal(countText(week(4, 8, 'short')), '4 of 8, 4 missing');
  assert.equal(countText(week(14, 12, 'over')), '14 of 12, 2 too many');
  assert.equal(countText(week(0, 8, 'on_break')), '0 of 8');
  assert.equal(countText(week(4, null, 'no_number')), '4 a month');
});

test('why a student is not covered: a sentence of its own for every reason, no code word', () => {
  const texts = [
    ...(['no_time', 'no_coach', 'no_seat', 'no_data', undefined] as const).map((r) => reasonText(r, 'short')),
    reasonText('no_seat', 'over'), reasonText(undefined, 'no_number'),
  ];
  assert.equal(new Set(texts).size, texts.length);
  for (const x of texts) assert.match(x, /^[A-Z].*\.$/);
  for (const x of texts) assert.doesNotMatch(x, /no_|undefined|null/);
  assert.match(reasonText(undefined, 'short'), /not in the proposal yet/);
  // In the proposal, but the quota was raised after it
  assert.match(reasonText(undefined, 'short', true), /changed since this proposal/);
  assert.equal(reasonText('no_seat', 'short', true), reasonText('no_seat', 'short'));
});

test('why a search failed: the button says "Search again", so the sentence does not', () => {
  assert.equal(failText('The search took too long. Search again.'), 'The search took too long.');
  assert.equal(failText('The engine was restarted.'), 'The engine was restarted.');
  for (const empty of [null, undefined, '']) assert.equal(failText(empty), 'The last search did not finish.');
});

test('tournament players are read from the tournament classes only', () => {
  const cls = (kind: WeeklyClass['kind'], ids: string[]): WeeklyClass => ({
    key: ids.join(), kind, batch_type: kind === 'regular' ? 'S' : null, weekday: 6, start: '10:00', minutes: 60, coach_id: null, level_from: 3, level_to: 3, batch_id: null,
    students: ids.map((student_id) => ({ student_id, weeks: 15 })),
  });
  assert.deepEqual([...playersOf([cls('regular', ['a', 'b']), cls('tournament', ['b', 'c'])])].sort(), ['b', 'c']);
});

test('the address of the tab', () => {
  assert.equal(weeklyLink(), '/schedule/attention?section=weekly');
  assert.equal(weeklyLink(null), '/schedule/attention?section=weekly');
  assert.equal(weeklyLink('a b&c'), '/schedule/attention?section=weekly&student=a%20b%26c');
});
