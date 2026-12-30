/**
 * Absolute Weekly Schedule: rows, boxes, numbers and "covered" of the heatmap (shared/weeklyPlan.ts; 17 file, sections 4 and 11).
 * Made-up data only — npm run test:unit
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATES } from '../../shared/academyTemplates';
import { startTimes, toMinutes, type AcademyConfig } from '../../shared/academyConfig';
import { setWeekStart } from '../../shared/week';
import {
  cellsOf, COACH_NEEDED, coverageOf, freeSeats, fullestWeek, monthOf, outsideHours, ROW_SIZES, rowsOf, shownClasses, summaryOf, totalsOf, weekdaysInOrder,
  weekNeed, weekNeedText, weeksIn, weeksText, type PlanFilter, type PlanUnit, type WeeklyClass, type WeeklyPlan, type WeeklyStudent,
} from '../../shared/weeklyPlan';

const ALL: PlanFilter = { types: [] };
const UNITS: PlanUnit[] = ['classes', 'students', 'seats'];

/** The Clevermate standard: Monday to Saturday 5 to 9 PM, Sunday 9 AM to 3 PM with tournaments at 9, 10 and 11. */
function academy(minutes = 60, step = minutes, change: (c: AcademyConfig) => void = () => {}): AcademyConfig {
  const c: AcademyConfig = structuredClone({ ...TEMPLATES.find((t) => t.key === 'clevermate_standard')!.config, version: 1 });
  c.class_minutes = minutes;
  c.slot_step_minutes = step;
  change(c);
  return c;
}

let made = 0;
/** students: ["a", ["b", 5]]: every week, or the weeks named. */
function klass(type: string | null, weekday: number, start: string, who: (string | [string, number])[], extra: Partial<WeeklyClass> = {}): WeeklyClass {
  return {
    key: `c${++made}`, kind: type === null ? 'tournament' : 'regular', batch_type: type, weekday, start, minutes: 60, coach_id: type === null ? null : 'coach-1',
    level_from: 5, level_to: 5, batch_id: null, students: who.map((w) => (typeof w === 'string' ? { student_id: w, weeks: 15 } : { student_id: w[0], weeks: w[1] })), ...extra,
  };
}
const person = (id: string, batch_type: string | null, monthly: number | null = 8, on_break = false): WeeklyStudent => ({ id, batch_type, monthly, on_break });
const byId = (list: WeeklyStudent[]) => new Map(list.map((s) => [s.id, s]));
const froms = (rows: { from: number }[]) => rows.map((r) => r.from);
const at = (...clocks: string[]) => clocks.map(toMinutes);

// ── Rows ─────────────────────────────────────────────────────────────────────

test('the rows are the start times of the academy, for every class length', () => {
  const evening: Record<number, string[]> = {
    30: ['17:00', '17:30', '18:00', '18:30', '19:00', '19:30', '20:00', '20:30'], 60: ['17:00', '18:00', '19:00', '20:00'],
    90: ['17:00', '18:30'], 120: ['17:00', '19:00'], 180: ['17:00'],
  };
  for (const minutes of ROW_SIZES) {
    const config = academy(minutes), rows = rowsOf(config, []);
    assert.deepEqual(froms(rows), at('09:00', '10:00', '11:00', ...evening[minutes]), `${minutes} minutes`);
    assert.deepEqual(startTimes(config, 0), evening[minutes], 'the same start times as the forms offer');
    assert.ok(rows.every((r, i) => !r.own && r.to > r.from && r.to <= r.from + minutes && (i === rows.length - 1 || r.to <= rows[i + 1].from)));
  }
});

test('start times can be closer together than a class is long', () => {
  const rows = rowsOf(academy(120, 60), []);
  assert.deepEqual(froms(rows).slice(3), at('17:00', '18:00', '19:00'), 'the last class of 2 hours starts at 7 PM');
  assert.ok(rows.every((r) => r.to === r.from + 60));
});

test('a chosen row size counts from the opening time, and changes only the view', () => {
  const rows = rowsOf(academy(), [], 90);
  assert.deepEqual(rows.map((r) => [r.from, r.to]), [['09:00', '10:30'], ['10:30', '12:00'], ['17:00', '18:30'], ['18:30', '20:00'], ['20:00', '21:30']].map(([a, b]) => at(a, b)));
});

test('a window only with permission is open, a switched-off one is not, a window has its own distance between starts', () => {
  const config = academy(60, 60, (c) => {
    const morning = c.windows!.filter((w) => w.name === 'Morning');
    morning[0].active = true;                                                   // Monday 6 to 8 AM
    c.windows!.find((w) => w.weekday === 1 && w.name === 'Evening')!.slot_step_minutes = 30;
  });
  const rows = rowsOf(config, []);
  assert.deepEqual(froms(rows).slice(0, 2), at('06:00', '07:00'));
  assert.deepEqual(froms(rows).slice(5), at('17:00', '17:30', '18:00', '18:30', '19:00', '19:30', '20:00'));
  const six = cellsOf(rows, [], 'classes', config)[0];
  assert.deepEqual(six.cells.map((c) => c.state), ['empty', ...Array(6).fill('closed')]);
});

test('Sunday: only the tournaments, or every start time when the academy teaches on it, or nothing without tournaments', () => {
  assert.deepEqual(froms(rowsOf(academy(60, 60, (c) => { c.scheduling.regular_classes_on_sunday = true; }), [])).slice(0, 6), at('09:00', '10:00', '11:00', '12:00', '13:00', '14:00'));
  assert.deepEqual(froms(rowsOf(academy(60, 60, (c) => { c.tournaments.enabled = false; }), [])), at('17:00', '18:00', '19:00', '20:00'));
});

test('a class that no row reaches gets a row of its own; the mark is about the opening hours', () => {
  const config = academy();
  const early = klass('S', 1, '15:30', ['a']), later = klass('S', 2, '15:45', ['b']), half = klass('S', 1, '17:30', ['c']), long = klass('S', 1, '20:30', ['d']);
  const rows = rowsOf(config, [early, later, half, long]);
  assert.deepEqual(rows.filter((r) => r.own).map((r) => [r.from, r.to]), [at('15:30', '15:45'), at('15:45', '16:45')]);
  assert.deepEqual([early, later, half, long].map((c) => outsideHours(c, config)), [true, true, false, true], '8:30 PM is in a row, but ends after closing');
  const lines = cellsOf(rows, shownClasses([early, later, half, long], new Map(), config, ALL), 'classes', config);
  assert.deepEqual(lines.filter((l) => l.value).map((l) => l.row.from), at('15:30', '15:45', '17:00', '20:00'));
  assert.equal(rowsOf(config, [klass('S', 1, '15:30', [])]).some((r) => r.own), false, 'a class without a student has no row');
});

// ── Boxes ────────────────────────────────────────────────────────────────────

test('closed, open and full boxes, and the tail of a long class', () => {
  const config = academy(120, 60), long = klass('G', 0, '17:00', ['a'], { minutes: 120 });
  const lines = cellsOf(rowsOf(config, [long]), shownClasses([long], new Map(), config, ALL), 'classes', config);
  const line = (clock: string) => lines.find((l) => l.row.from === toMinutes(clock))!;
  assert.deepEqual(line('17:00').cells.map((c) => c.state), ['classes', 'empty', 'empty', 'empty', 'empty', 'empty', 'closed']);
  assert.deepEqual(line('09:00').cells.map((c) => c.state), [...Array(6).fill('closed'), 'empty'], 'a tournament time is open only on Sunday');
  assert.deepEqual(['17:00', '18:00', '19:00'].map((c) => line(c).cells[0].tail), [false, true, false]);
  assert.deepEqual([line('18:00').value, line('18:00').cells[0].value, line('17:00').value], [0, 0, 1], 'a tail is not counted');
});

test('one strip for each batch type in the order of the academy, the tournament last and without a type', () => {
  const config = academy(60, 60, (c) => { c.scheduling.regular_classes_on_sunday = true; });
  const list = [klass(null, 6, '09:00', ['a', 'b']), klass('G', 6, '09:00', ['c']), klass('I', 6, '09:00', ['d']), klass('G', 6, '09:30', ['e', 'f'], { coach_id: null })];
  const [line] = cellsOf(rowsOf(config, list), shownClasses(list, new Map(), config, ALL), 'students', config);
  assert.deepEqual(line.cells[6].strips, [{ type: 'I', value: 1 }, { type: 'G', value: 3 }, { type: null, value: 2 }]);
  assert.deepEqual([line.cells[6].value, line.value, line.cells[6].coachNeeded], [6, 6, true]);
});

// ── Numbers ──────────────────────────────────────────────────────────────────

const squad = ['s1', 's2', 's3', 's4'];
const people = [...squad.map((id) => person(id, 'S')), person('i1', 'I'), person('g1', 'G'), person('g2', 'G')];
const week = [klass('S', 0, '17:00', squad), klass('I', 1, '18:00', [['i1', 5]]), klass('G', 2, '17:00', [['g1', 5], ['g2', 10]]), klass(null, 6, '09:00', ['s1', ['g1', 7]])];

test('a month is the sum of the weeks in which each class runs, not the week times four', () => {
  const config = academy(), shown = shownClasses(week, byId(people), config, ALL);
  const of = (unit: PlanUnit) => { const t = totalsOf(shown, unit, config); return [t.week, t.month]; };
  assert.deepEqual(week.map((c) => monthOf(c.students)), [4, 2, 4, 4]);
  assert.deepEqual(of('classes'), [4, 14]);
  assert.deepEqual(of('students'), [9, 29], 'places, not different people');
  assert.deepEqual(of('seats'), [7, 28], 'the two half places of the Group class share one seat');
  assert.deepEqual(totalsOf(shown, 'classes', config).days.map((d) => [d.week, d.month]), [[1, 4], [1, 2], [1, 4], [0, 0], [0, 0], [0, 0], [1, 4]]);
  assert.deepEqual(week.map((c) => freeSeats(c, config)), [0, 0, 7, 0]);
  assert.deepEqual(week.map(fullestWeek), [4, 1, 1, 2]);
  const over = klass('I', 1, '18:00', ['i1', 'x1']);                // the largest size was lowered after the proposal
  assert.deepEqual([fullestWeek(over), freeSeats(over, config)], [2, 0]);
});

test('the filter by type: a tournament is there once, and only the students of the chosen types count in it', () => {
  const config = academy();
  const of = (types: string[], unit: PlanUnit) => { const t = totalsOf(shownClasses(week, byId(people), config, { types }), unit, config); return [t.week, t.month]; };
  assert.deepEqual([of(['S'], 'classes'), of(['S'], 'students')], [[2, 8], [5, 20]]);
  assert.deepEqual([of(['G'], 'classes'), of(['G'], 'students')], [[2, 7], [3, 7]], 'the Group student plays three Sundays');
  assert.deepEqual(of(['I'], 'classes'), [1, 2]);
  assert.deepEqual(of(['S', 'G'], 'classes'), [3, 12], 'the tournament is not counted twice');
});

test('the filter by coach and by level follows the academy\'s order of levels', () => {
  const config = academy(60, 60, (c) => { c.levels.find((l) => l.number === 10)!.sort_order = 2.5; });         // Level 10 stands between 2 and 3
  const list = [klass('S', 0, '17:00', ['a'], { level_from: 2, level_to: 10 }), klass('S', 1, '17:00', ['b'], { level_from: 3, level_to: 4, coach_id: null }),
    klass(null, 6, '09:00', ['a'], { level_from: 3, level_to: 9 })];
  const left = (f: Partial<PlanFilter>) => shownClasses(list, new Map(), config, { types: [], ...f }).map((s) => list.indexOf(s.cls));
  assert.deepEqual(left({ level: 10 }), [0]);
  assert.deepEqual(left({ level: 3 }), [1, 2]);
  assert.deepEqual(left({ coach: 'coach-1' }), [0]);
  assert.deepEqual(left({ coach: COACH_NEEDED }), [1], 'a tournament never needs a coach');
});

test('every class stands in exactly one box, and boxes, rows, days and week agree', () => {
  let seed = 11;
  const pick = (n: number) => { seed = (seed * 16807) % 2147483647; return seed % n; };
  const types = ['I', 'S', 'G'], students = Array.from({ length: 60 }, (_, i) => person(`p${i}`, types[i % 3]));
  for (const minutes of [30, 60, 90, 120, 180]) {
    const config = academy(minutes, Math.min(60, minutes));
    const list = Array.from({ length: 80 }, () => {
      const type = pick(6) ? types[pick(3)] : null, start = 360 + 15 * pick(60);
      return klass(type, type ? pick(6) : 6, `${String(Math.floor(start / 60)).padStart(2, '0')}:${String(start % 60).padStart(2, '0')}`,
        [...new Set(Array.from({ length: 1 + pick(4) }, () => `p${pick(60)}`))].map((id): [string, number] => [id, 1 + pick(15)]), { minutes: [minutes, 60][pick(2)] });
    });
    for (const size of [null, ...ROW_SIZES]) {
      const rows = rowsOf(config, list, size);
      assert.ok(rows.every((r, i) => r.from < r.to && (i === rows.length - 1 || r.to <= rows[i + 1].from)), 'rows never overlap');
      for (const chosen of [[], ['S'], ['I', 'G']]) {
        const shown = shownClasses(list, byId(students), config, { types: chosen });
        for (const unit of UNITS) {
          const lines = cellsOf(rows, shown, unit, config), totals = totalsOf(shown, unit, config), there = lines.flatMap((l) => l.cells.flatMap((c) => c.classes));
          assert.deepEqual([there.length, new Set(there).size], [shown.length, shown.length]);
          assert.equal(lines.reduce((n, l) => n + l.value, 0), totals.week);
          assert.deepEqual(totals.days.map((d) => d.week), [0, 1, 2, 3, 4, 5, 6].map((d) => lines.reduce((n, l) => n + l.cells[d].value, 0)));
          assert.equal(totals.days.reduce((n, d) => n + d.month, 0), totals.month);
        }
      }
    }
  }
});

// ── Covered ──────────────────────────────────────────────────────────────────

test('covered: exactly the monthly number, without times that wait for a coach or a new time', () => {
  const list = [
    klass('S', 0, '17:00', ['full', 'over', 'coach', 'new', 'break']), klass('S', 1, '17:00', ['full', 'over']), klass('S', 2, '17:00', [['over', 1]]),
    klass('S', 3, '17:00', ['coach'], { coach_id: null }), klass(null, 6, '09:00', ['sunday']), klass('G', 4, '17:00', ['sunday']),
    { ...klass('S', 4, '17:00', []), students: [{ student_id: 'new', weeks: 15, needs_new_time: true }] },
  ];
  const all = [person('full', 'S'), person('over', 'S'), person('coach', 'S'), person('new', 'S'), person('none', 'S'), person('zero', 'S', 0), person('empty', null, null),
    person('break', 'S', 8, true), person('sunday', 'G')];
  const c = coverageOf(list, all);
  assert.deepEqual(Object.fromEntries(c.students.map((r) => [r.student.id, [r.state, r.given, r.waiting]])), {
    full: ['covered', 8, 0], over: ['over', 9, 0], coach: ['short', 4, 4], new: ['short', 4, 4], none: ['short', 0, 0], zero: ['no_number', 0, 0],
    empty: ['no_number', 0, 0], break: ['on_break', 4, 0], sunday: ['covered', 8, 0],
  });
  assert.deepEqual([c.covered, c.of], [2, 8], 'a student on a break is in neither number; a tournament without a coach counts');
  assert.deepEqual([coverageOf(list, all, ['G']).covered, coverageOf(list, all, ['G']).of], [1, 1]);
});

// ── Days a week, weeks in words ──────────────────────────────────────────────

test('days a week from the monthly number (17 file, section 15)', () => {
  const text = (n: number, sunday: boolean) => weekNeedText(weekNeed(n, sunday));
  assert.deepEqual([8, 12, 10, 11, 15].map((n) => text(n, false)),
    ['2 days a week', '3 days a week', '2 days + 1 day with 0.50 a week', '2 days + 1 day with 0.75 a week', '3 days + 1 day with 0.75 a week']);
  assert.deepEqual([8, 12, 10, 11, 15].map((n) => text(n, true)), ['Sunday + 1 day a week', 'Sunday + 2 days a week', 'Sunday + 1 day + 1 day with 0.50 a week',
    'Sunday + 1 day + 1 day with 0.75 a week', 'Sunday + 2 days + 1 day with 0.75 a week']);
  assert.deepEqual([text(4, true), text(2, true), text(1, false), text(0, false)], ['Sunday a week', 'Sunday with 0.50 a week', '1 day with 0.25 a week', '']);
  for (let n = 0; n <= 28; n++) for (const sunday of [true, false]) { const w = weekNeed(n, sunday); assert.equal(w.sundays + 4 * w.days + w.rest, n); }
});

test('weeks in words, and the first day of the week', () => {
  assert.deepEqual([15, 5, 7, 1, 10].map(weeksText), ['every week', '1st and 3rd', '1st, 2nd and 3rd', '1st', '2nd and 4th']);
  assert.deepEqual([15, 5, 7, 1, 10].map(weeksIn), [4, 2, 3, 1, 2]);
  try {
    setWeekStart(6);
    assert.deepEqual(weekdaysInOrder(), [6, 0, 1, 2, 3, 4, 5]);
  } finally {
    setWeekStart(0);
  }
  assert.deepEqual(weekdaysInOrder(), [0, 1, 2, 3, 4, 5, 6]);
});

// ── A proposal in numbers ────────────────────────────────────────────────────

test('the summary of a proposal', () => {
  const plan: WeeklyPlan = {
    version: 1,
    classes: [klass('S', 0, '17:00', ['a', 'b', 'c']), klass('S', 1, '17:00', ['a', ['c', 5]]), klass(null, 6, '09:00', ['d', 'a']), klass('G', 2, '17:00', [['d', 3]])],
    short: [
      { student_id: 'b', reason: 'no_seat', second_coach: [{ class_key: null, weekday: 3, start: '17:00', minutes: 60, coach_id: 'coach-2', weeks: 15 }] },
      { student_id: 'e', reason: 'no_time', second_coach: [] },
    ],
  };
  const all = [person('a', 'S', 12), person('b', 'S', 8), person('c', 'S', 6), person('d', 'G', 6), person('e', 'G', 8), person('f', 'G', 8, true)];
  assert.deepEqual(summaryOf(plan, all), { students: 5, covered: 3, covered_with_second_coach: 4, half_times: 2, classes_week: 4, classes_month: 14 });
  assert.deepEqual(summaryOf({ version: 1, classes: [], short: [] }, []), { students: 0, covered: 0, covered_with_second_coach: 0, half_times: 0, classes_week: 0, classes_month: 0 });
});
