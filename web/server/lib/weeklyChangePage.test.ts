/**
 * Absolute Schedule, the buttons in the tab (step L4b; docs/features/17_absolute_weekly_schedule.md, section 18): everything the form
 * decides, src/features/weeklyPlan/changeLogic.ts. What fits is the server's answer: weeklyChangeRoutes.test.ts. Made-up data only.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  asPlan, classesAt, coachNotes, coachOf, countsOf, fromProposal, hostOf, isFull, mayBeSaved, NEW, NEW_TOURNAMENT, newerThan, newTime, placeOf, problemLines, reasonsFor, rebind,
  savedText, settle, startIn, startsOn, wanted, weekAfter, weeksFor, type Draft,
} from '../../src/features/weeklyPlan/changeLogic';
import { TEMPLATES } from '../../shared/academyTemplates';
import type { AcademyConfig } from '../../shared/academyConfig';
import type { ChangeProblem, SavedClass } from '../../shared/weeklyChange';
import type { WeeklyPlan, WeeklyStudent } from '../../shared/weeklyPlan';

const config: AcademyConfig = structuredClone({ ...TEMPLATES.find((t) => t.key === 'clevermate_standard')!.config, version: 1 });
const pupil = (id: string, more: Partial<WeeklyStudent> = {}): WeeklyStudent => ({ id, batch_type: 'S', monthly: 8, on_break: false, ...more });
/** A class of an hour; `students`: "anna" comes every week, "anna/5" in the 1st and 3rd. The id of a time is "<student>@<class>". */
const cls = (key: string, weekday: number, start: string, coach: string | null, students: string[], more: Partial<SavedClass> = {}): SavedClass => ({
  key, revision: 1, kind: 'regular', batch_type: 'S', batch_id: null, weekday, start, minutes: 60, coach_id: coach, level_from: 5, level_to: 5, until: null, allowed: [], off: [],
  students: students.map((s) => { const [student_id, weeks = '15'] = s.split('/'); return { time_id: `${student_id}@${key}`, student_id, weeks: Number(weeks), until: null, allowed: [] }; }), ...more,
});
const problem = (rule: string, more: Partial<ChangeProblem> = {}): ChangeProblem =>
  ({ rule, override: 'never', class_id: 'tue', student_id: null, coach_id: null, value: '', amount: 1, day: '2030-01-01', facts: {}, allowed: false, ...more });
const plan = (classes: SavedClass[], short: WeeklyPlan['short'] = []): WeeklyPlan => ({ version: 1, classes, short });

const tue = cls('tue', 1, '17:00', 'alpha', ['anna', 'ben']), thu = cls('thu', 3, '18:00', 'beta', ['anna']);
const week = [tue, thu];
const add = (more: Partial<Extract<Draft, { kind: 'add' }>> = {}): Extract<Draft, { kind: 'add' }> =>
  ({ kind: 'add', student_id: 'cara', weeks: 15, replaces: '', weekday: 1, start: '17:00', into: 'tue', batch_type: 'S', coach_id: '', minutes: 60, ...more });

// ── The form → what is sent ──────────────────────────────────────────────────

test('add: into a class that is there, a new one, a new tournament', () => {
  const students = [{ student_id: 'cara', weeks: 15 }];
  assert.deepEqual(wanted(add(), week), { op: 'add', class: { class_id: 'tue' }, students });
  assert.deepEqual(wanted(add({ into: NEW, coach_id: 'alpha' }), week),
    { op: 'add', class: { kind: 'regular', batch_type: 'S', weekday: 1, start: '17:00', coach_id: 'alpha' }, students }, 'no length: a regular class is as long as Settings say');
  assert.deepEqual(wanted(add({ into: NEW_TOURNAMENT, weekday: 6, start: '09:00', minutes: 120, coach_id: 'alpha' }), week),
    { op: 'add', class: { kind: 'tournament', batch_type: null, weekday: 6, start: '09:00', minutes: 120, coach_id: null }, students }, 'the coach of a tournament is chosen for each Sunday');
  assert.deepEqual(wanted(add({ replaces: 'anna@thu', weeks: 5 }), week), { op: 'add', class: { class_id: 'tue' }, students: [{ student_id: 'cara', weeks: 5, replaces: 'anna@thu' }] });
});

test('add: as long as something is still to be chosen, nothing is asked', () => {
  for (const more of [{ student_id: '' }, { weeks: 0 }, { into: '' }, { start: '' }, { into: NEW }, { into: NEW, coach_id: 'alpha', batch_type: '' }]) assert.equal(wanted(add(more), week), null, JSON.stringify(more));
  assert.equal(wanted(add(), week, true), null, 'a full week: the time it replaces is still to be chosen');
  assert.ok(wanted(add({ replaces: 'anna@thu' }), week, true));
});

test('move: the old time is given up; the same class is no move', () => {
  const move = (more: object): Draft => ({ ...add(), kind: 'move', class_id: 'tue', time_id: 'anna@tue', student_id: 'anna', weekday: 3, start: '18:00', into: 'thu', ...more } as Draft);
  assert.deepEqual(wanted(move({}), week), { op: 'add', class: { class_id: 'thu' }, students: [{ student_id: 'anna', weeks: 15, replaces: 'anna@tue' }] });
  assert.equal(wanted(move({ into: 'tue' }), week), null);
  assert.equal(wanted(move({ into: '' }), week), null);
  assert.equal(wanted(move({ weeks: 0 }), week), null);
});

test('weeks, ON, Delete, Delete class', () => {
  const at = { class_id: 'tue', time_id: 'anna@tue', student_id: 'anna' };
  assert.deepEqual(wanted({ kind: 'weeks', ...at, weeks: 5 }, week), { op: 'weeks', time_id: 'anna@tue', weeks: 5 });
  assert.equal(wanted({ kind: 'weeks', ...at, weeks: 15 }, week), null, 'nothing is different');
  assert.equal(wanted({ kind: 'weeks', ...at, weeks: 0 }, week), null, 'no week at all is Delete, not Weeks');
  assert.deepEqual(wanted({ kind: 'on', ...at, weeks: 15 }, week), { op: 'on', time_id: 'anna@tue' });
  assert.deepEqual(wanted({ kind: 'delete', ...at }, week), { op: 'delete', time_ids: ['anna@tue'] });
  assert.deepEqual(wanted({ kind: 'delete_class', class_id: 'tue' }, week), { op: 'delete_class', class_id: 'tue' });
});

test('another day, time or coach: only what is different is sent', () => {
  const change = (more: object): Draft => ({ kind: 'class', class_id: 'tue', tournament: false, weekday: 1, start: '17:00', minutes: 60, coach_id: 'alpha', ...more });
  assert.equal(wanted(change({}), week), null);
  assert.deepEqual(wanted(change({ weekday: 2 }), week), { op: 'class', class_id: 'tue', weekday: 2 });
  assert.deepEqual(wanted(change({ start: '18:00', coach_id: 'beta' }), week), { op: 'class', class_id: 'tue', start: '18:00', coach_id: 'beta' });
  assert.equal(wanted(change({ minutes: 90 }), week), null, 'a regular class has no length of its own');
  assert.equal(wanted(change({ weekday: 2, start: '' }), week), null, 'the start is still to be chosen');
  assert.equal(wanted(change({ coach_id: '' }), week), null, 'no coach chosen is no change');
  const sunday = cls('sun', 6, '09:00', null, ['anna'], { kind: 'tournament', batch_type: null });
  assert.deepEqual(wanted(change({ class_id: 'sun', tournament: true, weekday: 6, start: '09:00', minutes: 120, coach_id: 'beta' }), [sunday]), { op: 'class', class_id: 'sun', minutes: 120 });
});

test('the form stands in the card of its class; a new time has none yet', () => {
  assert.deepEqual([hostOf(add()), hostOf({ kind: 'delete_class', class_id: 'tue' })], [null, 'tue']);
});

test('a time is found by its id, also when it is switched off', () => {
  const off = cls('fri', 4, '17:00', 'alpha', [], { off: [{ time_id: 'ben@fri', student_id: 'ben', weeks: 7, since: '2030-01-01' }] });
  assert.deepEqual([placeOf([...week, off], 'ben@fri')?.weeks, placeOf(week, 'anna@thu')?.student_id, placeOf(week, 'nobody')], [7, 'anna', undefined]);
});

// ── What can be chosen ───────────────────────────────────────────────────────

test('the start times of a day: the academy’s, and every time at which a class starts already', () => {
  assert.deepEqual(startsOn(config, 1, week), ['17:00', '18:00', '19:00', '20:00']);
  assert.deepEqual(startsOn(config, 1, [...week, cls('odd', 1, '17:30', 'beta', ['ben'])]), ['17:00', '17:30', '18:00', '19:00', '20:00']);
  const closed = structuredClone(config);
  closed.windows = closed.windows!.filter((w) => w.weekday !== 6); // the windows are the opening times; the database works the hours out from them
  assert.deepEqual(startsOn(closed, 6, []), ['09:00', '10:00', '11:00'], 'closed on Sunday, but tournaments are played');
  closed.tournaments.sunday_enabled = false;
  assert.deepEqual(startsOn(closed, 6, []), []);
});

test('a class added in a box gets the first start time of its row', () => {
  const starts = ['17:00', '18:00', '18:30'];
  assert.deepEqual([startIn(starts, { from: 1080, to: 1200 }), startIn(starts, { from: 990, to: 1050 }), startIn(starts, { from: 600, to: 660 })], ['18:00', '17:00', '10:00']);
});

test('the classes of a time: those of the student’s own batch type first, then the fuller ones', () => {
  const at = [cls('g', 1, '17:00', 'beta', ['x', 'y', 'z'], { batch_type: 'G' }), cls('s1', 1, '17:00', 'alpha', ['x']), cls('s2', 1, '17:00', 'gamma', ['x', 'y']), cls('later', 1, '18:00', 'alpha', ['x'])];
  assert.deepEqual(classesAt(at, 1, '17:00', 'S').map((c) => c.key), ['s2', 's1', 'g']);
  assert.deepEqual(classesAt(at, 2, '17:00', 'S'), []);
});

test('another day or start: a class that does not start then is not chosen any more', () => {
  assert.equal(settle(add(), week).into, 'tue');
  assert.equal(settle(add({ start: '18:00' }), week).into, '');
  assert.equal(settle(add({ into: NEW, start: '18:00' }), week).into, NEW);
  assert.equal(settle(add({ into: NEW_TOURNAMENT, weekday: 6, start: '09:00' }), week).into, NEW_TOURNAMENT);
  assert.equal(settle(add({ into: NEW_TOURNAMENT, weekday: 1 }), week).into, '', 'a tournament is on a Sunday');
});

test('"Look again": the form goes on with the newest week, and a changed time has another id there', () => {
  const at = { class_id: 'tue', time_id: 'anna@tue', student_id: 'anna' };
  const students = (weeks: number) => [{ ...tue.students[0], time_id: 'new id', weeks }, tue.students[1]];
  const now = [{ ...tue, students: students(7) }, thu];
  const move: Draft = { ...add(), ...at, kind: 'move', weekday: 3, start: '18:00', into: 'thu' };
  assert.deepEqual(rebind(move, week, now), { ...move, time_id: 'new id', weeks: 7 }, 'the weeks were not touched: those of the other person count');
  assert.deepEqual(rebind({ ...move, weeks: 5 }, week, now), { ...move, time_id: 'new id', weeks: 5 }, 'chosen by this person: stays');
  assert.equal((rebind(move, week, [now[0]]) as typeof move).into, '', 'the class it should go into is gone: choose again');
  assert.deepEqual(rebind({ kind: 'weeks', ...at, weeks: 5 }, week, now), { kind: 'weeks', ...at, time_id: 'new id', weeks: 5 });
  assert.deepEqual(rebind({ kind: 'delete', ...at }, week, now), { kind: 'delete', ...at, time_id: 'new id' });
  assert.equal((rebind(add({ replaces: 'anna@tue', into: 'thu', weekday: 3, start: '18:00' }), week, now) as any).replaces, 'new id');
  assert.equal((rebind(add({ replaces: 'anna@tue', into: 'thu', weekday: 3, start: '18:00' }), week, [thu]) as any).replaces, '', 'the time it should replace is gone');
  assert.equal((rebind(add({ replaces: 'new id', into: 'thu', weekday: 3, start: '18:00' }), week, now) as any).replaces, 'new id', 'chosen after the week had loaded again');
  const off = [{ ...tue, students: [], off: [{ time_id: 'off id', student_id: 'anna', weeks: 15, since: '2030-01-01' }] }, thu];
  assert.equal((rebind(add({ replaces: 'anna@tue', into: 'thu', weekday: 3, start: '18:00' }), week, off) as any).replaces, '', 'switched off meanwhile: nothing to give up');
});

test('"Look again": what the form is about is gone, or switched the other way by somebody else', () => {
  const at = { class_id: 'tue', time_id: 'anna@tue', student_id: 'anna' };
  const off = [{ ...tue, students: [tue.students[1]], off: [{ time_id: 'off id', student_id: 'anna', weeks: 15, since: '2030-01-01' }] }, thu];
  assert.equal(rebind({ kind: 'weeks', ...at, weeks: 5 }, week, off), null);
  assert.deepEqual(rebind({ kind: 'delete', ...at }, week, off), { kind: 'delete', ...at, time_id: 'off id' }, 'a switched-off time can still be deleted');
  assert.equal(rebind({ kind: 'on', ...at, time_id: 'off id', weeks: 15 }, off, week), null, 'it is on already');
  assert.deepEqual([rebind({ kind: 'delete_class', class_id: 'tue' }, week, [thu]), rebind({ kind: 'weeks', ...at, weeks: 5 }, week, [thu])], [null, null]);
});

test('"Look again" at a class: only what this person chose is kept, the change of the other one is not taken back', () => {
  const d: Draft = { kind: 'class', class_id: 'tue', tournament: false, weekday: 1, start: '17:00', minutes: 60, coach_id: 'beta' };
  const now = [{ ...tue, start: '19:00' }, thu];
  const next = rebind(d, week, now)!;
  assert.deepEqual(next, { ...d, start: '19:00' });
  assert.deepEqual(wanted(next, now), { op: 'class', class_id: 'tue', coach_id: 'beta' });
});

test('a new time is filled in as far as it is known: the coach of most classes, and the weeks that are missing', () => {
  const both = [tue, cls('thu', 3, '18:00', 'beta', ['anna/3'])];                        // 4 with alpha, 2 with beta
  assert.deepEqual([coachOf(both, 'anna'), coachOf(both, 'cara')], ['alpha', '']);
  const d = newTime(config, both, pupil('anna', { batch_type: 'G' }), { weekday: 4, start: '19:00' });
  assert.deepEqual([d.kind, d.student_id, d.weekday, d.start, d.into, d.batch_type, d.coach_id, d.weeks, d.replaces, d.minutes], ['add', 'anna', 4, '19:00', '', 'G', 'alpha', 5, '', 60], '6 of 8: two weeks are missing');
  assert.deepEqual([1, 2, 3, 4, 8, 0, -4].map(weeksFor), [1, 5, 7, 15, 15, 15, 15]);
  const nobody = newTime(config, both, undefined);
  assert.deepEqual([nobody.student_id, nobody.coach_id, nobody.batch_type], ['', '', 'I'], 'no student chosen yet');
  const waits = cls('wait', 4, '17:00', null, ['anna/1']);
  assert.equal(newTime(config, [...both, waits], pupil('anna')).weeks, 1, 'a time that waits for a coach counts too: 7 of 8');
});

test('a proposed second coach: into the class of that time when it is there, else a new one', () => {
  const p = { class_key: 'name in the proposal', weekday: 1, start: '17:00', minutes: 60, coach_id: 'alpha', weeks: 5 };
  assert.deepEqual(fromProposal(p, week, 'S'), { weekday: 1, start: '17:00', coach_id: 'alpha', into: 'tue', weeks: 5 });
  for (const other of [{ ...p, coach_id: 'beta' }, { ...p, start: '18:00' }, { ...p, weekday: 2 }]) assert.equal(fromProposal(other, week, 'S').into, NEW);
  assert.equal(fromProposal(p, week, 'G').into, NEW, 'another batch type is another class');
});

test('the week of a student is full at the monthly number; without a number never', () => {
  assert.deepEqual([isFull(week, pupil('anna')), isFull(week, pupil('ben')), isFull(week, pupil('anna', { monthly: null })), isFull(week, undefined)], [true, false, false, false]);
  assert.equal(isFull([tue, cls('thu', 3, '18:00', null, ['ben'])], pupil('ben')), true, 'a class that waits for a coach counts too');
});

// ── What the check says ──────────────────────────────────────────────────────

const words = {
  config, student: (id: string) => ({ name: `Pupil ${id}`, batch_type: 'S' }), coach: (id: string) => `Coach ${id}`, cls: (id: string) => week.find((c) => c.key === id),
};

test('the same about many students is one line with their names; each sentence stands once', () => {
  const free = (student_id: string, value = '1 17:00') => problem('STUDENT_WINDOW', { override: 'with_reason', student_id, value });
  assert.deepEqual(problemLines([free('A')], words).map((l) => l.text), ['Pupil A is not free on Tuesday at 5:00 PM.']);
  assert.deepEqual(problemLines([free('A'), free('B'), free('C')], words).map((l) => [l.override, l.text]), [['with_reason', 'Pupil A, Pupil B and Pupil C are not free on Tuesday at 5:00 PM.']]);
  assert.equal(problemLines([free('A'), free('B', '2 17:00')], words).length, 2, 'another day is another line');
  const size = problem('CLASS_SIZE', { override: 'with_reason', amount: 5, facts: { most: 4 } });
  assert.equal(problemLines([size, { ...size, class_id: 'thu', value: 'other' }], words).length, 1, 'the same sentence twice helps nobody');
  const two = ['A', 'B'].map((student_id) => problem('STUDENT_ONE_A_DAY', { student_id, amount: 2, facts: { most: 1, weekday: 1 } }));
  assert.equal(problemLines(two, words).length, 2, 'a count is about one student');
});

test('saved without a word only when nothing speaks against it; what nobody may, not even with a reason', () => {
  const never = problem('STUDENT_MONTHLY_COUNT'), ask = problem('CLASS_SIZE', { override: 'with_reason' }), note = problem('COACH_PREFERRED_HOURS', { override: 'note' });
  assert.deepEqual([mayBeSaved([], ''), mayBeSaved([note], ''), mayBeSaved([ask], ''), mayBeSaved([ask], '  '), mayBeSaved([ask, note], 'agreed'), mayBeSaved([never], 'agreed'), mayBeSaved([ask, never], 'agreed')],
    [true, true, false, false, true, false, false]);
});

test('the reason goes to each problem that needs one, exactly as the person saw it', () => {
  const ask = problem('CLASS_SIZE', { override: 'with_reason', amount: 5, value: 'x' });
  const list = [ask, problem('STUDENT_WINDOW', { override: 'with_reason', student_id: 'A', value: '1 17:00' }), problem('COACH_PREFERRED_HOURS', { override: 'note', coach_id: 'alpha' })];
  assert.deepEqual(reasonsFor(list, ' agreed '), [
    { rule: 'CLASS_SIZE', student_id: null, coach_id: null, value: 'x', amount: 5, reason: 'agreed' }, { rule: 'STUDENT_WINDOW', student_id: 'A', coach_id: null, value: '1 17:00', amount: 1, reason: 'agreed' }]);
  assert.deepEqual(reasonsFor(list, '  '), []);
});

test('whose classes a month change, and the covered number', () => {
  const people = [pupil('anna'), pupil('ben'), pupil('cara', { monthly: 4 })];
  const after = [{ ...tue, students: tue.students.filter((s) => s.student_id === 'anna') }, cls('thu', 3, '18:00', 'beta', ['anna', 'cara'])];
  const r = countsOf(week, { before: week, after }, people);
  assert.deepEqual(r, { covered: [1, 2], of: 3, students: [{ student_id: 'ben', before: 4, after: 0, monthly: 8 }, { student_id: 'cara', before: 0, after: 4, monthly: 4 }] }, 'anna keeps 8 of 8 and is not named');
  assert.deepEqual(weekAfter(week, { before: [tue], after: [] }).map((c) => c.key), ['thu'], 'a class that is gone');
  assert.deepEqual(weekAfter(week, { before: [], after: [cls('new', 4, '17:00', 'alpha', ['ben'])] }).map((c) => c.key), ['tue', 'thu', 'new']);
});

test('a third coach, or more than the number of Settings with the second one, is said; only when this change makes it worse', () => {
  const people = new Map([pupil('anna')].map((s) => [s.id, s]));
  const fri = (coach: string, weeks = 15) => cls('fri', 4, '17:00', coach, [`anna/${weeks}`]);
  const first = [tue];
  assert.deepEqual(coachNotes(first, { before: [], after: [fri('alpha')] }, people, config), [], 'the same coach');
  assert.deepEqual(coachNotes(first, { before: [], after: [fri('beta', 5)] }, people, config), [], 'Squad: 2 a month with the second coach are usual');
  assert.deepEqual(coachNotes(first, { before: [], after: [fri('beta', 7)] }, people, config), [{ student_id: 'anna', coaches: 2, second: 3, most: 2 }]);
  assert.deepEqual(coachNotes(week, { before: [], after: [fri('gamma')] }, people, config), [{ student_id: 'anna', coaches: 3, second: 8, most: 2 }]);
  assert.deepEqual(coachNotes(week, { before: [thu], after: [{ ...thu, start: '19:00' }] }, people, config), [], 'it was so before');
});

// ── The saved week beside the newest proposal ────────────────────────────────

const short = { student_id: 'ben', reason: 'no_time' as const, second_coach: [] };

test('why somebody is short is said only as long as their times are those of the proposal', () => {
  assert.deepEqual(asPlan(week, plan(week, [short])).short, [short]);
  const other = [cls('tue', 1, '17:00', 'alpha', ['anna']), thu];
  assert.deepEqual(asPlan(other, plan(week, [short])).short, [], 'ben lost his class since');
  assert.deepEqual(asPlan(week.map((c) => ({ ...c, key: `other name of ${c.key}` })), plan(week, [short])).short, [short], 'a class has another name in the saved week');
  assert.deepEqual(asPlan(week, null), { version: 1, classes: week, short: [] });
});

test('a newer proposal is named only when it would change something and nobody has taken it over', () => {
  const people = [pupil('anna'), pupil('ben')];
  const better = plan([tue, cls('thu', 3, '18:00', 'beta', ['anna', 'ben'])]);
  assert.deepEqual(newerThan(week, { plan: better, accepted_at: null }, people), { covered: [1, 2], of: 2, changed: 1 });
  assert.equal(newerThan(week, { plan: better, accepted_at: '2030-01-01T00:00:00Z' }, people), null);
  assert.equal(newerThan(week, { plan: plan(week), accepted_at: null }, people), null, 'the same week');
  assert.deepEqual([newerThan([], { plan: better }, people), newerThan(week, null, people)], [null, null]);
});

test('what is said after saving', () => {
  const say = { student: (id: string) => id, when: (weekday: number, start: string) => `${weekday} ${start}`, weeks: (mask: number) => `weeks ${mask}` };
  const at = { class_id: 'tue', time_id: 'anna@tue', student_id: 'anna' };
  const said = (d: Draft) => savedText(d, week, say);
  assert.equal(said(add()), 'cara: 1 17:00 added, weeks 15.');
  assert.equal(said({ ...add(), ...at, kind: 'move', weekday: 3, start: '18:00', into: 'thu' }), 'anna moved to 3 18:00.');
  assert.equal(said({ kind: 'weeks', ...at, weeks: 5 }), 'anna: 1 17:00, weeks 5.');
  assert.equal(said({ kind: 'delete', ...at }), 'anna: 1 17:00 deleted.');
  assert.equal(said({ kind: 'delete_class', class_id: 'tue' }), 'The class of 1 17:00 is deleted.');
});
