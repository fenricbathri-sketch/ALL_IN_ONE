/**
 * Absolute Schedule, "Try as a month" (step L3e; docs/features/17_absolute_weekly_schedule.md, section 16): everything the view decides,
 * src/features/weeklyPlan/trialLogic.ts. What the server makes of the engine's answer is tested in weeklyPlanRoutes.test.ts.
 * Made-up students only.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  builtText, causeText, comparisonIn, differencesText, failureOf, goesOn, groupsOf, headline, namesIn, noDifference, noDifferenceText, notComparedTexts, numbersText, oldBecause, openPoints, ruleKindText,
  rulePairs, timeLine, timesApart, warningTexts, whyText, type RunState,
} from '../../src/features/weeklyPlan/trialLogic';
import { PAIR_KINDS, type Comparison, type StudentCompared, type TrialResult, type UsualTime } from '../../shared/weeklyPlan';

const time = (more: Partial<UsualTime> = {}): UsualTime => ({ weekday: 0, start: '18:00', coach_id: 'c1', sunday: false, dates: 4, ...more });
/** Everything as before, complete; each test changes only what it is about. */
const pupil = (id: string, more: Partial<StudentCompared> = {}): StudentCompared =>
  ({ student_id: id, number: 8, old: 8, new: 8, loses: 0, in_week: true, why: {}, pairs: { same: 8 }, times: { old: [time()], new: [time()] }, ...more });
const none = Object.fromEntries(PAIR_KINDS.map((k) => [k, 0])) as Comparison['pairs'];
const side = { classes: 0, seats: 0, complete: 0, short: 0 };
const compared = (more: Partial<Comparison> = {}): Comparison => ({
  saved: { built_at: '2030-01-05 09:05 AM', published: false }, students: [], no_id: 0, pairs: none, totals: { number: 0, old: side, new: side },
  not_compared: { compensation: { old: 0, new: 0 }, extra: { old: 0, new: 0 }, left: { old: 0, new: 0 }, left_students: 0, holiday: 0 }, old_rules: [], ...more,
});
const report = (more: Partial<TrialResult> = {}): TrialResult => ({ month: '2030-02', plan: 'p1', refused: false, faults: 0, seconds: 1, side_by_side: compared(), ...more });
const name = (id: string) => `Coach ${id}`;

test('groups: every student once, the first group that fits', () => {
  const g = groupsOf([
    pupil('loses', { new: 6, loses: 2, pairs: { same: 6, only_old: 2 } }),
    pupil('short', { old: 4, new: 4, pairs: { same: 4 } }),
    pupil('time', { pairs: { same: 4, time: 4 } }),
    pupil('gains', { old: 4, pairs: { same: 4, only_new: 4 } }),
    pupil('sunday', { pairs: { same: 4, sunday_coach: 4 } }),
    pupil('same'),
  ]);
  const ids = (list: StudentCompared[]) => list.map((s) => s.student_id);
  assert.deepEqual([ids(g.loses), ids(g.short), ids(g.changed), ids(g.same)], [['loses'], ['short'], ['time', 'gains'], ['sunday', 'same']]);
});

test('groups: one class above the monthly quota that goes away is no loss, but a difference', () => {
  const s = pupil('a', { old: 9, new: 8, pairs: { same: 8, only_old: 1 } });
  assert.deepEqual(groupsOf([s]).changed, [s]);
  assert.equal(headline(s).text, 'Same number of classes', 'nothing of the quota is lost or won');
});

test('no difference: another coach on a Sunday does not count, everything else does', () => {
  assert.equal(noDifference({ ...none, same: 40, sunday_coach: 3 }), true);
  for (const kind of ['time', 'coach', 'both', 'only_old', 'only_new'] as const) assert.equal(noDifference({ ...none, same: 40, [kind]: 1 }), false, kind);
  assert.equal(noDifferenceText({ ...none, same: 40 }), 'No difference: every student has the same dates, times and coaches in both months.');
  assert.match(noDifferenceText({ ...none, same: 40, sunday_coach: 3 }), /except the coach of a Sunday tournament \(3 seats\), who is chosen for each date\.$/, 'never said without this');
});

test('headline: loses, still short, gains, same; always a word, never only a sign', () => {
  const say = (more: Partial<StudentCompared>) => headline(pupil('a', more));
  assert.deepEqual(say({ new: 7, loses: 1 }), { sign: '−', text: 'Loses 1 class', tone: 'danger' });
  assert.equal(say({ new: 5, loses: 3 }).text, 'Loses 3 classes');
  assert.deepEqual(say({ old: 4, new: 4 }), { sign: '!', text: 'Still 4 missing', tone: 'warning' });
  assert.equal(say({ old: 4, new: 6 }).text, 'Gains 2 classes, 2 still missing');
  assert.deepEqual(say({ old: 7, new: 8 }), { sign: '+', text: 'Gains 1 class', tone: 'success' });
  assert.equal(say({}).text, 'Same number of classes');
  assert.equal(say({ old: 8, new: 9 }).text, 'Same number of classes', 'above the quota is no gain');
  assert.equal(numbersText(pupil('a', { new: 6 })), '8 before, 6 now, monthly quota 8');
});

test('differences are counted in dates, only what there is', () => {
  assert.equal(differencesText(pupil('a')), '');
  assert.equal(differencesText(pupil('a', { pairs: { same: 3, time: 1, coach: 2, sunday_coach: 2, only_old: 1 } })), '1 date at another time, 2 dates with another coach, 1 date only in the saved month');
  assert.equal(differencesText(pupil('a', { pairs: { both: 1, only_new: 2 } })), '1 date at another time with another coach, 2 dates only in the trial month');
});

test('times: what is on both sides is taken out once, the rest stays on its side', () => {
  const monday = time(), friday = time({ weekday: 4 });
  assert.deepEqual(timesApart({ times: { old: [monday, friday], new: [friday, monday] } }), { old: [], new: [], both: [friday, monday] });
  assert.deepEqual(timesApart({ times: { old: [monday], new: [friday] } }), { old: [monday], new: [friday], both: [] });
  assert.deepEqual(timesApart({ times: { old: [monday, monday], new: [monday] } }), { old: [monday], new: [], both: [monday] }, 'two classes on one day');
  for (const other of [time({ dates: 3 }), time({ coach_id: 'c2' }), time({ start: '19:00' }), time({ coach_id: null, coach_gone: true }), time({ coach_id: null, sunday: true })]) {
    assert.deepEqual(timesApart({ times: { old: [monday], new: [other] } }), { old: [monday], new: [other], both: [] }, JSON.stringify(other));
  }
});

test('times: the list that came is not changed', () => {
  const times = { old: [time()], new: [time()] };
  timesApart({ times });
  assert.equal(times.old.length, 1);
});

test('a time in words: 0 is Monday, 6 is Sunday; never an id', () => {
  assert.equal(timeLine(time(), name), 'Monday 6:00 PM, Coach c1, 4 dates');
  assert.equal(timeLine(time({ weekday: 6, start: '09:30', coach_id: null, sunday: true, dates: 1 }), name), 'Sunday 9:30 AM, tournament, 1 date');
  assert.equal(timeLine(time({ coach_id: null, coach_gone: true }), name), 'Monday 6:00 PM, a coach who has left, 4 dates');
  assert.equal(timeLine(time({ coach_id: null }), name), 'Monday 6:00 PM, no coach yet, 4 dates');
});

test('why: dates that fell away first, and the week when they do not explain all of it', () => {
  const short = (why: Record<string, number>, more: Partial<StudentCompared> = {}) => pupil('a', { new: 6, loses: 2, why, ...more });
  assert.equal(whyText(pupil('a', { why: { holiday: 1 } }), undefined), '', 'a complete student needs no reason');
  assert.equal(whyText(short({ holiday: 2 }), undefined), 'Not possible: 2 dates (a holiday).');
  assert.equal(whyText(short({ holiday: 1, coach_away: 1 }), 'no_time'), 'Not possible: 1 date (a holiday), 1 date (the coach is away).', 'explained completely: the proposal is not asked');
  assert.equal(whyText(short({}), undefined), 'The fixed week gives fewer classes than the monthly quota.');
  assert.match(whyText(short({ holiday: 1 }), 'no_time'), /^Not possible: 1 date \(a holiday\)\. The times of this student give too few days/);
  assert.equal(whyText(short({}, { new: 0, loses: 8, in_week: false }), undefined), 'The fixed week has no time for this student yet.');
  assert.match(whyText(short({}, { new: 0, loses: 8, in_week: false }), 'no_coach'), /^The fixed week has no time for this student yet\. No coach of this level/);
  assert.equal(whyText(short({ holiday: 0 }), undefined), 'The fixed week gives fewer classes than the monthly quota.', 'a 0 is no reason');
});

test('a cause never shows the code of a rule', () => {
  assert.equal(causeText('COACH_NO_OVERLAP'), 'the coach has another class at that time');
  assert.equal(causeText('SOME_NEW_RULE', [{ rule: 'SOME_NEW_RULE', name: 'Made-up name' }]), 'the rule “Made-up name”');
  assert.equal(causeText('SOME_NEW_RULE'), 'a rule of the academy');
  assert.equal(causeText('STUDENT_ONE_A_DAY'), 'two classes of the student at the same time', 'another time on the same day an Admin may allow');
  assert.equal(causeText(null), 'no reason given');
  const line = { rule: 'X_RULE', name: 'Made-up name', kind: 'hard' as const, classes: 1 };
  assert.deepEqual(namesIn(report({ rules: [], side_by_side: compared({ old_rules: [line] }) })), [line], 'the saved month can be the only one that names it');
  assert.deepEqual(namesIn(report({ refused: true, side_by_side: null })), []);
});

test('a request that failed: what gets lost and a sleeping engine are asked again, an answer is an answer', () => {
  for (const asking of [true, false]) {
    for (const s of [0, 408, 429]) assert.equal(failureOf(s, undefined, asking), 'lost', `${s}`);
    assert.equal(failureOf(503, 'scheduler_waking', asking), 'waking');
    assert.equal(failureOf(504, 'timeout', asking), 'waking');
    assert.equal(failureOf(401, undefined, asking), 'forbidden');
    assert.equal(failureOf(403, undefined, asking), 'forbidden');
    assert.equal(failureOf(409, 'no_proposal', asking), 'no_proposal');
    assert.equal(failureOf(409, 'proposal_old', asking), 'old_proposal');
    assert.equal(failureOf(502, 'engine_refused', asking), 'failed', 'the same question gets the same answer');
    assert.equal(failureOf(400, undefined, asking), 'failed');
  }
  assert.equal(failureOf(404, 'not_found', true), 'forgotten');
  assert.equal(failureOf(500, undefined, true), 'lost', 'the database was away for a moment: the task is still there');
  assert.equal(failureOf(502, 'timeout', true), 'lost');
  assert.equal(failureOf(500, undefined, false), 'failed', 'a start is not repeated after an error of the server');
});

test('the app goes on by itself in five states and in no other', () => {
  const all: RunState[] = ['rest', 'starting', 'queued', 'running', 'waking', 'lost', 'failed', 'forgotten', 'no_proposal', 'old_proposal', 'forbidden'];
  assert.deepEqual(all.filter(goesOn), ['starting', 'queued', 'running', 'waking', 'lost']);
});

test('a report is old: a newer proposal, or something changed since', () => {
  assert.equal(oldBecause({ plan: 'p1' }, 'p1', false, false), null);
  assert.equal(oldBecause({ plan: 'p1' }, 'p1', true, false), 'changed');
  assert.equal(oldBecause({ plan: 'p1' }, 'p1', false, true), 'changed');
  assert.equal(oldBecause({ plan: 'p1' }, 'p2', true, true), 'newer', 'the newer proposal says more');
  assert.equal(oldBecause({ plan: 'p1' }, undefined, false, false), null);
});

test('open points: what was left out stands first, with words for each reason', () => {
  const list = openPoints(report({
    left_out: { COACH_NO_OVERLAP: { classes: 1, seats: 0 }, STUDENT_MONTHLY_COUNT: { classes: 0, seats: 3 }, too_few: { classes: 2, seats: 1 } },
    problems: [{ kind: 'lost', why: 'holiday', count: 3 }, { kind: 'missing', why: null, count: 1 }, { kind: 'choice', why: 'no_longer_fits', count: 1 }, { kind: 'over', why: null, count: 2 }, { kind: 'no_coach', why: null, count: 1 }],
  }));
  assert.deepEqual(list, [
    'Left out: 1 class, the coach has another class at that time', 'Left out: 3 seats, above the monthly quota', 'Left out: 2 classes and 1 seat, too few players for a tournament',
    '3 dates without a class: a holiday', '1 weekly time with fewer dates than planned', '1 chosen date no longer possible', '2 students with more dates than the monthly quota', '1 Sunday tournament without a coach',
  ]);
  assert.deepEqual(openPoints(report()), []);
});

test('warnings: words for the four the engine knows, a neutral one for a new one', () => {
  const texts = warningTexts(report({ warnings: ['empty_month', 'much_left_out', 'much_emptier', 'much_different'] }));
  assert.equal(new Set(texts).size, 4);
  assert.ok(texts.every((t) => !t.includes('_')));
  assert.deepEqual(warningTexts(report({ warnings: ['something_new'] as never })), ['Something about this trial month looks unusual.']);
  assert.deepEqual(warningTexts(report()), []);
});

test('rules of both months: one line for each rule, 0 where it says nothing, the strictest first', () => {
  const line = (rule: string, kind: 'hard' | 'needs_ok' | 'soft', classes: number) => ({ rule, name: `Name ${rule}`, kind, classes });
  assert.deepEqual(rulePairs([line('B', 'soft', 4), line('C', 'needs_ok', 1)], [line('B', 'soft', 9), line('A', 'hard', 2)]), [
    { rule: 'A', name: 'Name A', kind: 'hard', old: 2, new: 0 }, { rule: 'C', name: 'Name C', kind: 'needs_ok', old: 0, new: 1 }, { rule: 'B', name: 'Name B', kind: 'soft', old: 9, new: 4 },
  ]);
  assert.equal(rulePairs([line('A', 'hard', 1)], [line('A', 'soft', 2)]).length, 2, 'the same rule, once strict and once not, are two lines');
  assert.deepEqual(rulePairs([], []), []);
  assert.equal(new Set((['hard', 'needs_ok', 'soft'] as const).map(ruleKindText)).size, 3);
});

test('not compared: only what there is', () => {
  assert.deepEqual(notComparedTexts(compared(), report()), []);
  const c = compared({ no_id: 1, not_compared: { compensation: { old: 2, new: 0 }, extra: { old: 1, new: 1 }, left: { old: 4, new: 0 }, left_students: 1, holiday: 3 } });
  assert.deepEqual(notComparedTexts(c, report({ changes: { on_top: 1, substitutes: 0, without_class: 1, aside: { delete: 2, move: 1 } } })), [
    'Seats of students who make a class up: 2 in the saved month, 0 in the trial month.', 'Seats in extra tournaments: 1 in the saved month, 1 in the trial month.', 'Seats of 1 student who left: 4 in the saved month, 0 in the trial month.',
    '3 seats of the saved month cancelled by a holiday: owed and given later.', '1 student the app no longer knows: in the numbers, not in the lists.',
    '3 single changes of the saved month: made for its classes, so not put on the trial month.', '1 single change without a class in the trial month.',
  ]);
});

test('when the saved month was built: the form of the engine, and anything else as it came', () => {
  assert.equal(builtText('2030-01-05 09:05 AM'), '5 Jan 2030, 9:05 AM');
  assert.equal(builtText('2030-12-29 10:15 PM'), '29 Dec 2030, 10:15 PM');
  assert.equal(builtText('2030-12-29'), '29 Dec 2030');
  assert.equal(builtText('yesterday'), 'yesterday');
  assert.equal(builtText('2030-13-01 09:05 AM'), '2030-13-01 09:05 AM');
  assert.equal(builtText(null), '');
});

test('there is a comparison only when the month was not refused and was built before', () => {
  assert.equal(comparisonIn(null), null);
  assert.equal(comparisonIn(report({ refused: true, side_by_side: null })), null);
  assert.equal(comparisonIn(report({ side_by_side: { saved: null } })), null);
  const c = compared();
  assert.equal(comparisonIn(report({ side_by_side: c })), c);
});
