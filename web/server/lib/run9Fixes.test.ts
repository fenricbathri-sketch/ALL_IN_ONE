/**
 * Gemini's findings of 2026-12-31 (F01, F02, F03, F05), the parts without a page: npm run test:unit
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { missedReloads, REPEAT_MS } from '../../src/lib/missedReloads';
import { classTimesError } from '../../src/lib/dateUtils';
import { changeText, valueText, weekText } from '../../src/lib/auditText';
import { toRecentChange } from '../../src/features/schedule/recentChange';
import { changedFields, isChanged, startFrom, type Opened } from '../../src/features/students/studentChanges';
import { readFailed, readsOf } from '../../src/lib/reads';

/** Timers by hand, and reloads that answer what the test says. */
function bench(answers: boolean[]) {
  const runs: [string[], string[]][] = [], waits: number[] = [];
  let due: (() => void) | null = null, clock = 0;
  const m = missedReloads<string>(async (kinds, missed) => { runs.push([kinds, missed]); return answers.shift() ?? true; },
    { set: (fn, ms) => { due = fn; waits.push(ms); return 1; }, clear: () => { due = null; }, now: () => clock });
  const tick = async () => { const f = due; due = null; f?.(); await new Promise((r) => setImmediate(r)); };
  return { m, runs, waits, tick, waiting: () => due !== null, later: (ms: number) => { clock += ms; } };
}

test('F05: a reload that failed is repeated until it arrives', async () => {
  const b = bench([false, false, true]);
  await b.m.round(['students']);
  await b.tick(); await b.tick();
  assert.deepEqual(b.runs, [[['students'], []], [[], ['students']], [[], ['students']]]);
  assert.deepEqual([b.waits, b.waiting()], [REPEAT_MS.slice(0, 2), false]);
  await b.m.round(['config']);
  assert.deepEqual(b.runs.at(-1), [['config'], []], 'nothing is owed any more');
});

test('F05: it stops after a few repeats; the next change and coming back to the window try again', async () => {
  const b = bench(Array(20).fill(false));
  await b.m.round(['a']);
  for (let i = 0; i < 6; i++) await b.tick();
  assert.deepEqual([b.runs.length, b.waits], [1 + REPEAT_MS.length, REPEAT_MS]);
  await b.m.round(['b']);
  assert.deepEqual([b.runs.at(-1), b.waits.at(-1), b.waiting()], [[['b'], ['a']], 60_000, true], 'the old one goes along, and one more repeat waits');
  await b.tick();
  assert.equal(b.waiting(), false);
  b.m.wake();
  await new Promise((r) => setImmediate(r));
  assert.deepEqual([b.runs.at(-1), b.waiting()], [[[], ['b', 'a']], true]);
  b.m.stop();
  assert.equal(b.waiting(), false);
  const n = b.runs.length;
  b.m.wake();
  assert.equal(b.runs.length, n, 'nothing is owed after the last page closed');
});

test('F05: many changes while everything fails do not use up the last repeat', async () => {
  const b = bench([false, false, false, false, false, true]);
  for (let i = 0; i < 5; i++) await b.m.round(['students']); // each one takes the place of the repeat that was waiting
  assert.equal(b.waiting(), true);
  await b.tick();
  assert.deepEqual([b.runs.length, b.runs.at(-1), b.waiting()], [6, [[], ['students']], false]);
});

test('F05: somebody uses the window after the last repeat: tried again, at most once a minute', async () => {
  const b = bench([false, false, false, false, false, true]);
  const use = async () => { b.m.used(); await new Promise((r) => setImmediate(r)); };
  await b.m.round(['a']);
  await use();
  assert.equal(b.runs.length, 1, 'a repeat is waiting: not needed');
  for (let i = 0; i < 3; i++) await b.tick();
  await use();
  assert.equal(b.runs.length, 4, 'only just tried');
  b.later(60_000);
  await use(); await use();
  assert.equal(b.runs.length, 5);
  b.later(60_000);
  await use();
  b.later(60_000);
  await use();
  assert.equal(b.runs.length, 6, 'it arrived: nothing is owed');
});

test('F05: two listeners at the same time both hear of a failed read', async () => {
  const slow = () => new Promise<void>((r) => setTimeout(r, 40));
  const both = [readsOf(slow), readsOf(slow)];
  readFailed(429, 'too many');
  readFailed(403, 'an answer, not a failure');
  assert.deepEqual(await Promise.all(both), [['too many'], ['too many']]);
});

test('F02: the end of a class', () => {
  for (const [a, b] of [['19:00', '20:00'], ['23:30', '00:30'], ['21:00', '00:00']]) assert.equal(classTimesError(a, b), null, `${a} ${b}`);
  for (const [a, b] of [['19:00', '18:00'], ['19:00', '19:00'], ['21:00', '00:30'], ['', '18:00'], ['19:00', '']]) assert.ok(classTimesError(a, b), `${a} ${b}`);
});

test('F03: values of the change list are readable, never [object Object]', () => {
  const evenings = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, d < 6 ? [['17:00', '21:00']] : []])) as any;
  assert.equal(weekText(evenings), 'Mon–Sat 5:00 PM–9:00 PM');
  assert.equal(weekText({ 0: [['17:00', '18:00']], 2: [['17:00', '18:00'], ['19:00', '20:00']] }), 'Mon 5:00 PM–6:00 PM · Wed 5:00 PM–6:00 PM, 7:00 PM–8:00 PM');
  assert.deepEqual(changeText({ from: { 0: [['17:00', '20:00']] }, to: { 0: [['17:00', '21:00']] } }), { from: 'Mon 5:00 PM–8:00 PM', to: 'Mon 5:00 PM–9:00 PM' }, 'another hour is seen');
  assert.deepEqual([valueText(null), valueText(''), valueText(0), valueText(false), valueText(['a', 'b']), valueText([])], ['—', '—', '0', 'false', 'a, b', '—']);
  assert.deepEqual([valueText({ x: 1 }), valueText([{ x: 1 }]), changeText({ from: { x: 1 }, to: 2 }), changeText({ changed: true })], [null, null, null, null]);
  const usual = { ranked_starts: [], strictness: 'ranked', preferred_days: [], avoid_back_to_back: false, keep_routine: true, temporary_overrides: [] };
  const line = toRecentChange({ uid: 'app:1', at: '2030-01-01T00:00:00Z', actor_id: null, actor_name: 'Test', actor_role: 'admin', module: 'people', page: null, action: 'student.time_prefs_saved',
    target_type: null, target_id: null, target_label: null, result: 'success', reason: null, details: null, source: 'app',
    changes: { time_preferences: { from: usual, to: { ...usual, ranked_starts: ['17:00'], temporary_overrides: [{ start: '2030-01-05', end: '2030-01-09', availability: evenings }] } }, other: { from: { x: 1 }, to: { x: 2 } } } });
  assert.equal(line.detail, 'time preferences: none set → starts 5:00 PM; 2030-01-05 to 2030-01-09: Mon–Sat 5:00 PM–9:00 PM · other: changed');
});

test('F01: the form sends what was changed, with what it was', () => {
  const opened: Opened = {
    fields: { full_name: 'Made Up', level: 3, chesscom_username: null, joining_date: '2030-01-01', availability: { 0: [['17:00', '18:00']], 1: [] } as any },
    seen: { full_name: 'Made  Up', level: 3, chesscom_username: null, joining_date: null, availability: { 0: [['17:00', '18:00']] } },
  };
  const same = { ...opened.fields };
  assert.deepEqual(changedFields(opened, same), { fields: { joining_date: '2030-01-01' }, seen: { joining_date: null } }, 'only the date the form filled in');
  const c = changedFields(opened, { ...same, level: 4, availability: { 1: [], 0: [['17:00', '19:00']] } as any });
  assert.deepEqual([Object.keys(c.fields).sort(), c.seen.level, c.seen.availability], [['availability', 'joining_date', 'level'], 3, { 0: [['17:00', '18:00']] }]);
  // after its own save the form starts from its own values
  const next = startFrom(opened, { ...same, level: 4 });
  assert.deepEqual(changedFields(next, { ...same, level: 4 }).fields, {});
  // "Keep mine": sent again, compared with the other person's value exactly as it is stored
  const kept = startFrom(opened, { availability: { 0: [['18:00', '19:00']], 1: [] } }, { availability: { 0: [['18:00', '19:00']] } });
  assert.deepEqual(changedFields(kept, same).seen.availability, { 0: [['18:00', '19:00']] });
  // a level an import filled in is confirmed by Save, also when it was right
  const unsure: Opened = { fields: opened.fields, seen: { ...opened.seen, joining_date: '2030-01-01', level_unresolved: true } };
  assert.deepEqual(changedFields(unsure, same), { fields: { level: 3 }, seen: { level: 3 } });
  // closing asks only when something was typed: not for the date the form filled in, nor for the days in another order
  assert.deepEqual([isChanged(opened, { ...same, availability: { 1: [], 0: [['17:00', '18:00']] } as any }), isChanged(opened, { ...same, level: 4 })], [false, true]);
});
