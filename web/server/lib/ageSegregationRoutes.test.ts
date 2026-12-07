/**
 * Group K, K3: the Tournament Age Segregation route, run through its REAL handler with a fake roster.
 * npm run test:unit / test:offline
 *   • staff only, behind the Contacts PIN (page 'contacts'), read-only (CQ1)
 *   • tournament date → today, cutoff → tournament date, rule → exact, unless given; bad input never reaches the database
 *   • the answer: totals, Under 7 … Under 30 counts, the students with live age / age on cutoff / youngest category, the
 *     missing / invalid DOBs apart — and only the roster's fixed columns (anything else the database sent is dropped)
 */
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { HttpError } from '../core/http';
import type { RouteContext } from '../core/router';
import { ageDeps, ageSegregationRoutes, AgeRosterRow, ROSTER_FIELDS } from '../routes/ageSegregation';

const ADMIN = '22222222-2222-4222-8222-222222222222';
const ACTOR = { id: ADMIN, role: 'admin', username: 'admin1', fullName: 'Admin One', email: 'a@x.invalid', isCoach: false, canApprove: false } as any;
const original = { ...ageDeps };

const student = (id: string, name: string, dob: string | null, o: Partial<AgeRosterRow> = {}): AgeRosterRow => ({
  student_id: id, full_name: name, name_keep_exact: false, student_code: `ZZ${id}`, date_of_birth: dob, level: 3, level_name: 'Level 3',
  batch_type: 'G', batch_type_name: 'Group', batch_id: 'B1', batch_name: 'G Level 3 Batch 1', coach_id: 'c1', coach_name: 'Coach Test',
  coach_source: 'assigned', ...o,
});

let calls: string[];
beforeEach(() => {
  calls = [];
  Object.assign(ageDeps, {
    today: () => '2026-06-15',
    roster: async (actor: string) => {
      calls.push(actor);
      return [
        student('1', 'Zed Ten On Cutoff', '2016-06-15'),
        student('2', 'Amy Ten Next Day', '2016-06-16'),
        // a column the page must never get, even if the database ever sent one
        { ...student('3', 'Bea Five', '2021-01-10'), parent_phone: '+91 00000 00000' } as AgeRosterRow,
        student('4', 'Cal No DOB', null),
        student('5', 'Dee Thirty One', '1995-01-10'),
      ];
    },
  } as any);
});
after(() => Object.assign(ageDeps, original));

const route = ageSegregationRoutes[0];
const ctx = (query = ''): RouteContext => ({
  req: { method: 'GET', path: '/' } as any, actor: ACTOR, params: {}, query: new URLSearchParams(query), body: undefined, cookies: {}, setCookies: [],
});
const call = async (query = '') => (await route.handler(ctx(query))).body as any;
const refused = async (query: string, re: RegExp) => {
  await assert.rejects(route.handler(ctx(query)), (e: any) => e instanceof HttpError && e.status === 400 && re.test(e.message));
  assert.equal(calls.length, 0, 'never reached the database');
};

test('one route: GET, staff only, behind the Contacts PIN (it shows dates of birth)', () => {
  assert.equal(ageSegregationRoutes.length, 1);
  assert.deepEqual([route.method, route.path, route.auth, route.page], ['GET', '/api/contacts/age-segregation', 'staff', 'contacts']);
});

test('defaults: today, cutoff = tournament date, exact rule; the turning-10 boundary on the cutoff day', async () => {
  const b = await call();
  assert.deepEqual(calls, [ADMIN]);
  assert.deepEqual([b.today, b.tournament_date, b.cutoff, b.rule], ['2026-06-15', '2026-06-15', '2026-06-15', 'exact']);
  assert.deepEqual(b.totals, { students: 5, valid: 4, invalid: 1 });
  assert.equal(b.categories.length, 24);
  assert.deepEqual(b.students.map((s: any) => [s.full_name, s.age, s.age_on_cutoff, s.eligible_from]), [
    ['Amy Ten Next Day', 9, 9, 10], ['Bea Five', 5, 5, 7], ['Dee Thirty One', 31, 31, null], ['Zed Ten On Cutoff', 10, 10, 11],
  ]);
  assert.deepEqual(b.invalid.map((s: any) => [s.full_name, s.problem, s.problem_text]), [['Cal No DOB', 'missing', 'No date of birth']]);
  const count = (n: number) => b.categories.find((c: any) => c.n === n).count;
  assert.deepEqual([count(7), count(10), count(11), count(30)], [1, 2, 3, 3]);
  assert.ok(!b.categories.some((c: any) => /open/i.test(c.label)));
});

test('a tournament date sets the cutoff unless one is given; the calendar-year rule', async () => {
  const t = await call('tournament_date=2026-06-16');
  assert.deepEqual([t.tournament_date, t.cutoff], ['2026-06-16', '2026-06-16']);
  assert.equal(t.students.find((s: any) => s.full_name === 'Amy Ten Next Day').eligible_from, 11, 'turns 10 on the new cutoff');
  assert.equal(t.students.find((s: any) => s.full_name === 'Amy Ten Next Day').age, 9, "today's age does not move");
  const c = await call('tournament_date=2026-12-01&cutoff=2026-01-01&rule=calendar_year');
  assert.deepEqual([c.tournament_date, c.cutoff, c.rule], ['2026-12-01', '2026-01-01', 'calendar_year']);
  assert.equal(c.students.find((s: any) => s.full_name === 'Zed Ten On Cutoff').eligible_from, 10, 'born in 2016 → Under 10 for 2026');
});

test('only the fixed roster columns (plus the worked-out age fields) reach the page', async () => {
  const b = await call();
  const allowed = new Set<string>([...ROSTER_FIELDS, 'age', 'age_on_cutoff', 'eligible_from']);
  for (const s of b.students) assert.deepEqual(Object.keys(s).filter((k) => !allowed.has(k)), [], s.full_name);
  assert.ok(!JSON.stringify(b).includes('+91'), 'no phone number anywhere');
  const inv = new Set<string>([...ROSTER_FIELDS, 'problem', 'problem_text']);
  for (const s of b.invalid) assert.deepEqual(Object.keys(s).filter((k) => !inv.has(k)), []);
});

test('bad input is refused before the database: dates, out-of-range dates, the rule', async () => {
  await refused('cutoff=2026-02-30', /cutoff date/);
  await refused('cutoff=15-06-2026', /cutoff date/);
  await refused('tournament_date=2026-6-1', /tournament date/);
  await refused('cutoff=1899-12-31', /cutoff date/);
  await refused('cutoff=2200-01-01', /cutoff date/);
  await refused('rule=open', /rule/);
  await refused('rule=EXACT', /rule/);
});
