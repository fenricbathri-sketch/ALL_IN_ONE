/**
 * Group K, K3: Tournament Age Segregation rules (docs/features/10 §4 items 2.2–2.3 and the Phase 3 list) —
 * npm run test:unit / test:offline
 *   • exact calendar age, checked against an independent count of birthdays over thousands of date pairs
 *   • 29 February: the birthday counts on 1 March in other years; strict 'YYYY-MM-DD' parsing; the India date at midnight
 *   • missing / invalid DOB (null, empty, not a date, future, under 2, over 100) is set apart, never placed in a category
 *   • Under 7 … Under 30 (24, no "Open"), overlapping: age 5 → 24 categories, 9 → 21 (not Under 9), 14 → 16, 30+ → none
 *   • the cutoff-day boundary (turning 10 ON the cutoff vs the day after) and the calendar-year (1 January) rule
 *   • a student appears at most once per category, in every higher one up to Under 30
 *   • (K4) the page's clusters: each student listed once at their youngest category, counts = the category counts;
 *     the cutoff pickers never build a date that does not exist
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AGE_CATEGORIES, calculateExactAge, categoriesFor, categoryLabel, checkDob, clustersOf, eligibleFrom, inCategory, segregate,
  shortDateOf, ymdFromParts,
} from '../../shared/ageSegregation';
import { academyToday, addDaysYmd, daysInMonth } from '../../shared/coachAttendance';

/** Independent check: birthdays passed = anniversaries on or before ref (a 29 Feb birthday falls on 1 Mar in other years). */
function birthdaysPassed(dob: string, ref: string): number {
  const [y, m, d] = dob.split('-').map(Number);
  let n = 0;
  for (let k = 1; ; k++) {
    const yy = y + k;
    const ann = m === 2 && d === 29 && daysInMonth(yy, 2) === 28 ? `${yy}-03-01` : `${yy}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (ann > ref) return n;
    n++;
  }
}

test('exact age = the number of birthdays passed, for thousands of date pairs (leap years and month ends included)', () => {
  let pairs = 0;
  // every day of 2008–2012 as a birthday (two leap years) against three references, …
  for (let dob = '2008-01-01'; dob <= '2012-12-31'; dob = addDaysYmd(dob, 1)) {
    for (const ref of ['2023-02-28', '2024-02-29', '2025-03-01']) {
      assert.equal(calculateExactAge(dob, ref), birthdaysPassed(dob, ref), `${dob} → ${ref}`);
      pairs++;
    }
  }
  // … and the hard birthdays against every day of 2023–2024
  for (const dob of ['2012-02-28', '2012-02-29', '2012-03-01', '2011-12-31', '2012-01-01', '2000-02-29']) {
    for (let ref = '2023-01-01'; ref <= '2024-12-31'; ref = addDaysYmd(ref, 1)) {
      assert.equal(calculateExactAge(dob, ref), birthdaysPassed(dob, ref), `${dob} → ${ref}`);
      pairs++;
    }
  }
  assert.ok(pairs > 9000);
});

test('the birthday itself counts; the day before does not; born after the reference date → negative', () => {
  assert.equal(calculateExactAge('2016-06-15', '2026-06-14'), 9);
  assert.equal(calculateExactAge('2016-06-15', '2026-06-15'), 10);
  assert.equal(calculateExactAge('2016-06-15', '2026-06-16'), 10);
  assert.equal(calculateExactAge('2026-06-15', '2026-06-15'), 0);
  assert.equal(calculateExactAge('2026-06-16', '2026-06-15'), -1);
  assert.equal(calculateExactAge('2027-01-01', '2026-12-31'), -1);
});

test('29 February: the age goes up on 1 March in a year without 29 February, on 29 February in a leap year', () => {
  assert.equal(calculateExactAge('2016-02-29', '2025-02-28'), 8);
  assert.equal(calculateExactAge('2016-02-29', '2025-03-01'), 9);
  assert.equal(calculateExactAge('2016-02-29', '2028-02-28'), 11);
  assert.equal(calculateExactAge('2016-02-29', '2028-02-29'), 12);
  // 2100 is not a leap year; 2000 was
  assert.equal(calculateExactAge('2096-02-29', '2100-02-28'), 3);
  assert.equal(calculateExactAge('2096-02-29', '2100-03-01'), 4);
  assert.equal(calculateExactAge('1996-02-29', '2000-02-29'), 4);
});

test('dates are strict YYYY-MM-DD calendar dates; anything else gives no age', () => {
  for (const bad of ['2015-2-3', '2015-02-30', '2023-02-29', '2100-02-29', '2015/02/03', '03-02-2015', '2015-02-03T00:00:00Z', ' 2015-02-03', '', 'abc']) {
    assert.equal(calculateExactAge(bad, '2026-01-01'), null, bad);
    assert.equal(calculateExactAge('2015-02-03', bad), null, bad);
  }
  assert.equal(calculateExactAge('2024-02-29', '2026-01-01'), 1, '29 Feb 2024 exists');
});

test("ages follow the academy's (India) date: a birthday starts at midnight in India, not in UTC", () => {
  const before = academyToday(new Date('2026-03-14T18:29:59Z')); // 23:59:59 IST on the 14th
  const after = academyToday(new Date('2026-03-14T18:30:00Z')); // 00:00 IST on the 15th (still the 14th in UTC)
  assert.deepEqual([before, after], ['2026-03-14', '2026-03-15']);
  assert.equal(calculateExactAge('2016-03-15', before), 9);
  assert.equal(calculateExactAge('2016-03-15', after), 10);
});

test('missing / invalid DOB: null, empty, not a date, in the future, under 2, over 100 — 2 and 100 themselves are fine', () => {
  const today = '2026-06-15';
  const problem = (dob: unknown) => { const c = checkDob(dob, today); return c.problem ?? `ok ${c.age}`; };
  assert.equal(problem(null), 'missing');
  assert.equal(problem(undefined), 'missing');
  assert.equal(problem(''), 'missing');
  assert.equal(problem('   '), 'missing');
  assert.equal(problem('2015-02-30'), 'invalid');
  assert.equal(problem('15/02/2015'), 'invalid');
  assert.equal(problem(20150215), 'invalid');
  assert.equal(problem('2026-06-16'), 'future');
  assert.equal(problem('2026-06-15'), 'too_young');
  assert.equal(problem('2024-06-16'), 'too_young', 'one day short of 2');
  assert.equal(problem('2024-06-15'), 'ok 2');
  assert.equal(problem('1926-06-15'), 'ok 100');
  assert.equal(problem('1925-06-14'), 'too_old', '101');
  assert.equal(problem('1926-06-16'), 'ok 99');
});

test('24 categories, Under 7 … Under 30, and no "Open" category anywhere', () => {
  assert.equal(AGE_CATEGORIES.length, 24);
  assert.deepEqual([AGE_CATEGORIES[0], AGE_CATEGORIES[23]], [7, 30]);
  const labels = AGE_CATEGORIES.map(categoryLabel);
  assert.equal(labels[0], 'Under 7');
  assert.equal(labels[23], 'Under 30');
  assert.ok(!labels.some((l) => /open/i.test(l)));
  assert.equal(new Set(labels).size, 24);
});

test('overlapping eligibility: age 5 → all 24; age 9 → Under 10 … 30 (21); age 14 → Under 15 … 30 (16); 29 → Under 30; 30+ → none', () => {
  const cutoff = '2026-06-15';
  const dobForAge = (age: number) => `${2026 - age}-01-10`;
  const cats = (age: number) => categoriesFor(dobForAge(age), cutoff);
  assert.equal(cats(5).length, 24);
  assert.deepEqual([cats(5)[0], cats(5)[23]], [7, 30]);
  assert.equal(cats(9).length, 21);
  assert.equal(cats(9)[0], 10);
  assert.ok(!cats(9).includes(9));
  assert.equal(cats(14).length, 16);
  assert.equal(cats(14)[0], 15);
  assert.ok(!cats(14).includes(14));
  assert.deepEqual(cats(29), [30]);
  assert.deepEqual(cats(30), []);
  assert.deepEqual(cats(45), []);
  assert.equal(cats(2).length, 24);
  // every list is "from … to 30" with no gaps and no repeats
  for (let age = 0; age <= 40; age++) {
    const c = cats(age);
    assert.deepEqual(c, AGE_CATEGORIES.filter((n) => n > age), `age ${age}`);
  }
});

test('the cutoff-day boundary: turning 10 ON the cutoff date → 10 (Under 11 up); the day after → 9 (Under 10 up)', () => {
  const cutoff = '2026-06-15';
  assert.equal(calculateExactAge('2016-06-15', cutoff), 10);
  assert.equal(eligibleFrom('2016-06-15', cutoff), 11);
  assert.equal(calculateExactAge('2016-06-16', cutoff), 9);
  assert.equal(eligibleFrom('2016-06-16', cutoff), 10);
  // 29 Feb birthday, cutoff 28 Feb of a common year: still the younger age
  assert.equal(eligibleFrom('2016-02-29', '2026-02-28'), 10);
  assert.equal(eligibleFrom('2016-02-29', '2026-03-01'), 11);
  // not yet born on the cutoff date → in no category
  assert.equal(eligibleFrom('2026-06-16', cutoff), null);
});

test('calendar-year (1 January) rule: birth year ≥ Y − N, the same as "age on 31 Dec of Y − 1 is under N"', () => {
  // cutoff in 2026: born in 2016 → Under 10 (whatever the day); the exact rule would say Under 11 for a January birthday
  assert.equal(eligibleFrom('2016-01-01', '2026-03-01', 'calendar_year'), 10);
  assert.equal(eligibleFrom('2016-01-01', '2026-03-01', 'exact'), 11);
  assert.equal(eligibleFrom('2016-12-31', '2026-03-01', 'calendar_year'), 10);
  assert.equal(eligibleFrom('2015-12-31', '2026-03-01', 'calendar_year'), 11);
  assert.equal(eligibleFrom('1996-06-01', '2026-03-01', 'calendar_year'), 30);
  assert.equal(eligibleFrom('1995-06-01', '2026-03-01', 'calendar_year'), null);
  // the two forms of the rule agree for every birthday of 2010–2012 and every N
  for (let dob = '2010-01-01'; dob <= '2012-12-31'; dob = addDaysYmd(dob, 1)) {
    const from = eligibleFrom(dob, '2026-07-01', 'calendar_year');
    for (const n of AGE_CATEGORIES) {
      const byYear = Number(dob.slice(0, 4)) >= 2026 - n;
      const byDec31 = calculateExactAge(dob, '2025-12-31')! < n;
      assert.equal(byYear, byDec31);
      assert.equal(from !== null && n >= from, byYear, `${dob} Under ${n}`);
    }
  }
  // born after the cutoff date → none, under this rule too
  assert.equal(eligibleFrom('2026-07-02', '2026-07-01', 'calendar_year'), null);
});

test('segregate: invalid DOBs set apart, a student listed twice counts once, each category counts each student once', () => {
  const today = '2026-06-15';
  const roster = [
    { student_id: 'a', date_of_birth: '2021-01-10', name: 'Five' },
    { student_id: 'b', date_of_birth: '2017-01-10', name: 'Nine' },
    { student_id: 'b', date_of_birth: '2017-01-10', name: 'Nine again' },
    { student_id: 'c', date_of_birth: '2012-01-10', name: 'Fourteen' },
    { student_id: 'd', date_of_birth: '1990-01-10', name: 'Thirty-six' },
    { student_id: 'e', date_of_birth: null, name: 'No DOB' },
    { student_id: 'f', date_of_birth: '2027-01-01', name: 'Future' },
    { student_id: 'g', date_of_birth: '2025-12-01', name: 'Baby' },
  ];
  const s = segregate(roster, { today, cutoff: today, rule: 'exact' });
  assert.equal(s.total, 7);
  assert.deepEqual(s.valid.map((x) => [x.student_id, x.age, x.eligible_from]), [['a', 5, 7], ['b', 9, 10], ['c', 14, 15], ['d', 36, null]]);
  assert.deepEqual(s.invalid.map((x) => [x.student_id, x.problem]), [['e', 'missing'], ['f', 'future'], ['g', 'too_young']]);
  assert.equal(s.valid.find((x) => x.student_id === 'b')!.name, 'Nine', 'the first listing wins');
  const count = (n: number) => s.categories.find((c) => c.n === n)!.count;
  assert.equal(s.categories.length, 24);
  assert.deepEqual([count(7), count(9), count(10), count(14), count(15), count(30)], [1, 1, 2, 2, 3, 3]);
  for (const c of s.categories) {
    const members = s.valid.filter((x) => inCategory(x, c.n)).map((x) => x.student_id);
    assert.equal(new Set(members).size, members.length, `no duplicates in ${c.label}`);
    assert.equal(members.length, c.count);
  }
  // the cutoff moves age on cutoff and categories, not today's age
  const later = segregate(roster, { today, cutoff: '2027-02-01', rule: 'exact' });
  const b = later.valid.find((x) => x.student_id === 'b')!;
  assert.deepEqual([b.age, b.age_on_cutoff, b.eligible_from], [9, 10, 11]);
  assert.throws(() => segregate(roster, { today, cutoff: '2026-02-30', rule: 'exact' }));
});

test('clusters (the page): Under 7 upwards, everyone listed once, each count the same as the category count', () => {
  const kids = [
    ['a', '2021-06-01'], // 5 → Under 7
    ['b', '2018-06-01'], // 8 → Under 9
    ['c', '2018-07-01'], // 8 → Under 9
    ['d', '2012-02-01'], // 14 → Under 15
    ['e', '1990-01-01'], // 36 → no category
  ].map(([student_id, date_of_birth]) => ({ student_id, date_of_birth }));
  const s = segregate(kids, { today: '2026-12-07', cutoff: '2027-01-01', rule: 'exact' });
  const c = clustersOf(s.valid);
  assert.deepEqual(c.clusters.map((x) => x.n), [7, 8, 9, 10, 11, 12, 13, 14, 15], 'in order, stopping at the last category anyone joins');
  assert.deepEqual(c.clusters.map((x) => x.newcomers.length), [1, 0, 2, 0, 0, 0, 0, 0, 1]);
  for (const x of c.clusters) assert.equal(x.eligible, s.categories.find((k) => k.n === x.n)!.count, x.label);
  assert.deepEqual(c.same, { from: 16, eligible: 4 });
  assert.deepEqual(c.none.map((x) => x.student_id), ['e']);
  const listed = [...c.clusters.flatMap((x) => x.newcomers), ...c.none].map((x) => x.student_id).sort();
  assert.deepEqual(listed, ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(clustersOf([]), { clusters: [], same: null, none: [] });
  assert.deepEqual(clustersOf([{ eligible_from: 30 }]).same, null, 'nothing is left after Under 30');
});

test('the cutoff pickers always give a real date, shown without any time zone', () => {
  assert.equal(ymdFromParts(2027, 1, 1), '2027-01-01');
  assert.equal(ymdFromParts(2027, 2, 31), '2027-02-28');
  assert.equal(ymdFromParts(2028, 2, 31), '2028-02-29');
  assert.equal(ymdFromParts(2027, 4, 31), '2027-04-30');
  assert.equal(shortDateOf('2027-01-01'), '01 Jan 2027');
  assert.equal(shortDateOf('12/01/2027'), '12/01/2027');
});
