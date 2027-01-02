/**
 * Absolute Weekly Schedule, step L4a: changing the saved week (docs/features/17_absolute_weekly_schedule.md, section 17) — npm run test:db
 *   - each operation: what it does, what stops it, which problems a reason lets pass; an old page; a preview writes nothing
 *   - Undo of each operation, newest first, also in a later month: the rows are exactly as before
 *   - a proposal becomes the week; the real week (mode "on", which only step L6 sets): chosen days, planned changes, a class of today that has begun
 *   - who may; Force delete and Clear all data
 * Each test starts with an empty week and is taken back at its end, so they do not depend on each other. Made-up names only.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, TestDb } from './harness';

let t: TestDb;
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const PIN = '4826', STALE = 'stale: The week has changed. Look again.';
let owner: string, admin: string, c1: string, c2: string;
const S: Record<string, string> = {};                                               // the students A to H: all Squad, Level 3
const names = new Map<string, string>();

/** A test with an empty week and the usual settings: what it writes is taken back at the end. */
const week = (title: string, f: () => Promise<void>) => test(title, async () => {
  await t.db.exec('begin');
  try { await f(); } finally { await t.db.exec('rollback'); }
});
const sql = async (text: string, params: unknown[] = []): Promise<any[]> => (await t.db.query<any>(text, params as any[])).rows;
/** One value, asked as the server asks. An error takes back only this one call. */
async function one(text: string, params: unknown[] = []): Promise<any> {
  await t.db.exec('savepoint s; set local role service_role');
  try {
    const [row] = await sql(text, params);
    await t.db.exec('reset role; release savepoint s');
    return Object.values(row ?? { x: undefined })[0];
  } catch (err) {
    await t.db.exec('rollback to savepoint s; release savepoint s');
    throw err;
  }
}
const read = () => one(`select public.weekly_plan_read($1)`, [admin]);
/** With what a page knows that was loaded just now, unless the test says something else. */
const change = async (input: any, save = true, who = admin) => one(`select public.weekly_plan_change($1, $2::jsonb, $3)`, [who, JSON.stringify({ seen: (await read()).revisions, ...input }), save]);
const look = (input: any) => change(input, false);
const undo = (r: { id: string } | string, who = admin) => one(`select public.weekly_plan_undo($1, $2, 'zz_test_ reason')`, [who, typeof r === 'string' ? r : r.id]);
const today = (day: string) => sql(`create or replace function public.ist_today() returns date language sql stable set search_path = '' as $$ select '${day}'::date $$`);
const real = (from: string) => sql(`update public.weekly_plan_state set mode = 'on', on_from = $1::text::date`, [from]);   // only step L6 does this in the app
const settings = (text: string) => sql(`update public.academy_settings set ${text} where id = 1`);

const cls = (weekday: number, start: string, coach: string | null = c1, more: object = {}) => ({ kind: 'regular', batch_type: 'S', weekday, start, coach_id: coach, ...more });
const sunday = (start: string, more: object = {}) => ({ kind: 'tournament', weekday: 6, start, ...more });
const add = (c: object, who: string, more: object = {}) => change({ op: 'add', class: c, students: [...who].map((s) => ({ student_id: S[s] })), ...more });
const into = (key: string, who: string, more: object = {}) => add({ class_id: key }, who, more);
/** The time of a student that runs now or is planned. */
const time = async (who: string) => (await sql(`select id from public.weekly_times where student_id = $1 and (valid_to is null or (valid_to >= public.ist_today() and valid_to >= valid_from))
  order by valid_from, (valid_to is null) desc limit 1`, [S[who]]))[0].id as string;
const offTime = async (who: string) => (await read()).week.flatMap((c: any) => c.off).find((o: any) => o.student_id === S[who]).time_id as string;
const allow = (rule: string, amount: number, who?: string, value = '') => [{ rule, amount, value, reason: 'zz_test_ agreed', ...(who ? { student_id: S[who] } : {}) }];

/** "Tue 17:00 c1 [A B/5] off[C]": B only in weeks 1 and 3, C is switched off. */
const says = (classes: any[]): string => classes.map((c) => {
  const who = (list: any[]) => list.map((s) => `${names.get(s.student_id)}${s.weeks === 15 ? '' : `/${s.weeks}`}`).sort().join(' ');
  return `${DAYS[c.weekday]} ${c.start} ${names.get(c.coach_id) ?? '-'} [${who(c.students)}]${c.off.length ? ` off[${who(c.off)}]` : ''}`;
}).sort((x, y) => DAYS.indexOf(x.slice(0, 3)) - DAYS.indexOf(y.slice(0, 3)) || (x < y ? -1 : 1)).join(' | ') || 'nothing';
const problems = (list: any[]) => [...new Set(list.map((p) => [p.rule, names.get(p.student_id) ?? names.get(p.coach_id), p.facts.why, p.amount, p.allowed ? 'allowed' : p.override].filter((x) => x !== undefined).join(' ')))].sort().join('; ');
/** An answer in one line: "before => after", or why it was refused. */
const line = (r: any): string => (r.ok ? `${says(r.before)} => ${says(r.after)}` : `${r.error}: ${r.details?.problems ? problems(r.details.problems) : r.message}`);
const now = async () => says((await read()).week);
const weekOn = async (day: string): Promise<any[]> => (await sql(`select app_private.weekly_plan_week($1) as w`, [day]))[0].w;
/** Everything that is written about the week, the days too. */
const rows = async () => JSON.stringify([
  await sql(`select class_id, weekday, start_time, minutes, coach_id, valid_from::text, valid_to::text from public.weekly_class_terms order by class_id, valid_from, created_at, id`),
  await sql(`select id, class_id, student_id, weeks, valid_from::text, valid_to::text, started_as, ended_as, previous_id from public.weekly_times order by id`)]);

before(async () => {
  t = await createTestDb();
  await today('2030-01-16');                                                        // a Wednesday the clock has not reached: no class of today has begun
  owner = await t.createAccount({ role: 'super_admin' });
  admin = await t.createAccount({ role: 'admin' });
  await sql(`update public.app_settings set recovery_owner_id = $1 where id = 1`, [owner]);
  for (const n of ['c1', 'c2']) {
    const coach = await t.createAccount({ role: 'coach' });
    names.set(coach, n);
    await sql(`insert into public.coach_scheduling (profile_id, engine_key) values ($1, $2) on conflict (profile_id) do update set engine_key = $2`, [coach, n === 'c1' ? 'TRAINERA' : 'TRAINERB']);
  }
  [c1, c2] = [...names.keys()];
  for (const [n, x] of [...'ABCDEFGH'].entries()) {
    S[x] = (await sql(`insert into public.students (full_name, level, assigned_coach_id, joining_date, student_code, batch_type) values ($1, 3, $2, '2026-01-01', $3, 'S') returning id`, [`Test Pupil ${x}`, c1, `ZZT0100${n}`]))[0].id;
    names.set(S[x], x);
  }
});
after(() => t.close());

week('a new class, students into it, a full class, two at once, two on one day', async () => {
  const made = await add(cls(1, '17:00'), 'AB');
  assert.deepEqual([made.saved, made.first_day, line(made)], [true, '2030-01-01', 'nothing => Tue 17:00 c1 [A B]'], 'a plan counts from the 1st of the month');
  const key = made.after[0].key;
  assert.equal(line(await add(cls(1, '17:30'), 'C')), 'does_not_fit: COACH_NO_OVERLAP c1 overlap 1 never');
  assert.equal(line(await add(cls(1, '17:30', c2), 'A')), 'does_not_fit: STUDENT_ONE_A_DAY A 2 with_reason; STUDENT_TWO_AT_ONCE A 1 never');
  assert.equal(line(await add(cls(1, '19:00', c2), 'A')), 'does_not_fit: STUDENT_ONE_A_DAY A 2 with_reason');
  const second = await add(cls(1, '19:00', c2), 'A', { allow: allow('STUDENT_ONE_A_DAY', 2, 'A', '1') });
  assert.equal(problems(second.problems), 'STUDENT_ONE_A_DAY A 2 allowed');
  assert.equal(line(await undo(second)), 'Tue 19:00 c2 [A] => nothing');
  assert.equal(line(await undo(second)), 'conflict: This change is undone, so there is nothing to undo.');

  assert.equal(line(await into(key, 'CD')), 'Tue 17:00 c1 [A B] => Tue 17:00 c1 [A B C D]');
  assert.equal(line(await into(key, 'E')), 'does_not_fit: CLASS_SIZE 5 with_reason');
  assert.equal(line(await into(key, 'E', { allow: allow('CLASS_SIZE', 4) })), 'does_not_fit: CLASS_SIZE 5 with_reason', 'a reason for 4 is none for 5');
  assert.equal(line(await into(key, 'E', { allow: [{ ...allow('CLASS_SIZE', 5)[0], reason: '  ' }] })), 'does_not_fit: CLASS_SIZE 5 with_reason', 'blanks are no reason');
  const five = await into(key, 'E', { allow: allow('CLASS_SIZE', 5) });
  assert.equal(says(five.after), 'Tue 17:00 c1 [A B C D E]');
  assert.deepEqual(five.after[0].students.find((s: any) => s.student_id === S.E).allowed.map((a: any) => [a.rule, a.amount, a.reason]), [['CLASS_SIZE', 5, 'zz_test_ agreed']]);
  assert.equal(line(await change({ op: 'weeks', time_id: await time('B'), weeks: 7 })), 'Tue 17:00 c1 [A B C D E] => Tue 17:00 c1 [A B/7 C D E]', 'no new problem: it was five before');
});

week('weeks of the month: who shares a seat, who does not', async () => {
  const key = (await change({ op: 'add', class: cls(1, '17:00'), students: [{ student_id: S.A, weeks: 5 }, { student_id: S.B }, { student_id: S.C }, { student_id: S.D }] })).after[0].key;
  const e = (weeks: number) => look({ op: 'add', class: { class_id: key }, students: [{ student_id: S.E, weeks }] });
  assert.equal(problems((await e(10)).problems), '', 'A in weeks 1 and 3, E in weeks 2 and 4: four at a time');
  assert.equal(problems((await e(3)).problems), 'CLASS_SIZE 5 with_reason', 'both in week 1');
  assert.equal((await into(key, 'E', { students: [{ student_id: S.E, weeks: 1 }], allow: allow('CLASS_SIZE', 5) })).ok, true);
  const f = (weeks: number) => look({ op: 'add', class: { class_id: key }, students: [{ student_id: S.F, weeks }] });
  assert.equal(problems((await f(2)).problems), '', 'week 2 has three');
  assert.equal(problems((await f(4)).problems), 'CLASS_SIZE 5 with_reason', 'five in week 1 were agreed, in week 3 nobody was asked');
  assert.equal(problems((await f(13)).problems), 'CLASS_SIZE 6 with_reason', 'one line, with the week that gets fullest');
  assert.equal(problems((await look({ op: 'add', class: cls(1, '17:30', c2), students: [{ student_id: S.A, weeks: 10 }] })).problems), '', 'the other weeks are free');
  assert.equal(problems((await look({ op: 'add', class: cls(1, '17:30', c2), students: [{ student_id: S.A, weeks: 4 }] })).problems), 'STUDENT_ONE_A_DAY A 2 with_reason; STUDENT_TWO_AT_ONCE A 1 never');
});

week('the monthly number: never more; a number that was lowered later does not stop a move or an OFF', async () => {
  await sql(`update public.students set monthly_classes = 6 where id = $1`, [S.G]);
  await add(cls(0, '19:00'), 'G');
  assert.equal(line(await add(cls(1, '19:00'), 'G')), 'does_not_fit: STUDENT_MONTHLY_COUNT G 8 never');
  assert.equal(line(await add(cls(1, '19:00'), 'G', { allow: allow('STUDENT_MONTHLY_COUNT', 8, 'G') })), 'does_not_fit: STUDENT_MONTHLY_COUNT G 8 never', 'no reason helps');
  const two = await change({ op: 'add', class: cls(1, '19:00'), students: [{ student_id: S.G, weeks: 5 }] });
  assert.equal(says(two.after), 'Tue 19:00 c1 [G/5]');
  await sql(`update public.students set monthly_classes = 4 where id = $1`, [S.G]);
  const moved = await change({ op: 'add', class: cls(3, '19:00'), students: [{ student_id: S.G, weeks: 5, replaces: two.after[0].students[0].time_id }] });
  assert.equal(line(moved), 'Tue 19:00 c1 [G/5] => Thu 19:00 c1 [G/5]');
  const there = moved.after[0].students[0].time_id;
  assert.equal(line(await change({ op: 'weeks', time_id: there, weeks: 7 })), 'does_not_fit: STUDENT_MONTHLY_COUNT G 7 never');
  assert.equal(line(await change({ op: 'off', time_ids: [there] })), 'Thu 19:00 c1 [G/5] => Thu 19:00 c1 [] off[G/5]');
});

week('an old page: every operation is refused and nothing is written', async () => {
  const key = (await add(cls(1, '17:00'), 'AB')).after[0].key;
  await change({ op: 'off', time_ids: [await time('B')] });
  const was = await rows();
  const operations: Record<string, any> = {
    add: { op: 'add', class: { class_id: key }, students: [{ student_id: S.C }] },
    move: { op: 'add', class: cls(2, '17:00', c2), students: [{ student_id: S.A, replaces: await time('A') }] },
    weeks: { op: 'weeks', time_id: await time('A'), weeks: 5 }, off: { op: 'off', time_ids: [await time('A')] }, on: { op: 'on', time_id: await offTime('B') },
    delete: { op: 'delete', time_ids: [await time('A')] }, 'delete what is off': { op: 'delete', time_ids: [await offTime('B')] },
    class: { op: 'class', class_id: key, weekday: 4 }, delete_class: { op: 'delete_class', class_id: key },
  };
  for (const [name, input] of Object.entries(operations)) {
    for (const seen of [{ [key]: 1 }, {}]) assert.equal(line(await change({ ...input, seen })), STALE, `${name}, ${JSON.stringify(seen)}`);
  }
  assert.equal(await rows(), was);
});

week('every operation, and Undo from the last to the first: each time exactly as before', async () => {
  const first = await add(cls(1, '17:00'), 'AB'), key = first.after[0].key;
  const steps: [any, string][] = [
    [async () => ({ op: 'add', class: { class_id: key }, students: [{ student_id: S.C }] }), 'Tue 17:00 c1 [A B] => Tue 17:00 c1 [A B C]'],
    [async () => ({ op: 'add', class: cls(2, '17:00', c2), students: [{ student_id: S.A, replaces: await time('A') }] }), 'Tue 17:00 c1 [A B C] => Tue 17:00 c1 [B C] | Wed 17:00 c2 [A]'],
    [async () => ({ op: 'weeks', time_id: await time('B'), weeks: 5 }), 'Tue 17:00 c1 [B C] => Tue 17:00 c1 [B/5 C]'],
    [async () => ({ op: 'off', time_ids: [await time('C')] }), 'Tue 17:00 c1 [B/5 C] => Tue 17:00 c1 [B/5] off[C]'],
    [async () => ({ op: 'on', time_id: await offTime('C') }), 'Tue 17:00 c1 [B/5] off[C] => Tue 17:00 c1 [B/5 C]'],
    [async () => ({ op: 'off', time_ids: [await time('C')] }), 'Tue 17:00 c1 [B/5 C] => Tue 17:00 c1 [B/5] off[C]'],
    [async () => ({ op: 'add', class: { class_id: key }, students: [{ student_id: S.C, weeks: 10 }] }), 'Tue 17:00 c1 [B/5] off[C] => Tue 17:00 c1 [B/5 C/10]'],
    [async () => ({ op: 'off', time_ids: [await time('C')] }), 'Tue 17:00 c1 [B/5 C/10] => Tue 17:00 c1 [B/5] off[C/10]'],
    [async () => ({ op: 'delete', time_ids: [await offTime('C')] }), 'Tue 17:00 c1 [B/5] off[C/10] => Tue 17:00 c1 [B/5]'],
    [async () => ({ op: 'class', class_id: key, weekday: 4, start: '18:00' }), 'Tue 17:00 c1 [B/5] => Fri 18:00 c1 [B/5]'],
    [async () => ({ op: 'class', class_id: key, coach_id: c2 }), 'Fri 18:00 c1 [B/5] => Fri 18:00 c2 [B/5]'],
    [async () => ({ op: 'delete_class', class_id: key }), 'Fri 18:00 c2 [B/5] => nothing'],
  ];
  const done: { id: string; said: string; was: string }[] = [];
  for (const [input, said] of steps) {
    const was = await rows(), r = await change(await input());
    assert.equal(line(r), said);
    await sql(`update public.change_sets set applied_at = clock_timestamp() where id = $1`, [r.id]);     // the clock of a transaction stands still
    done.push({ id: r.id, said, was });
  }
  assert.equal(line(await undo(done[0])), 'changed_since: One of these classes was changed after this. Undo the newer change first.');
  for (const d of done.reverse()) {
    assert.equal(line(await undo(d)), d.said.split(' => ').reverse().join(' => '));
    assert.equal(await rows(), d.was, `after the Undo of: ${d.said}`);
  }
  await undo(first);
  assert.equal(await rows(), '[[],[]]');
});

week('a preview writes nothing; a save moves only its own counter and writes one line for the audit', async () => {
  const key = (await add(cls(1, '17:00'), 'A')).after[0].key;
  const all = async () => JSON.stringify([await rows(), await one('select public.live_version()'), await sql('select * from public.weekly_plan_state'), await sql('select id, revision from public.weekly_classes order by id'),
    await sql('select count(*)::int from public.change_sets'), await sql('select count(*)::int from public.audit_logs')]);
  const was = await all();
  const r = await look({ op: 'add', class: cls(2, '17:00', c2), students: [{ student_id: S.A, replaces: await time('A') }] });
  assert.deepEqual([r.saved, r.id, r.weeks.map((w: any) => [w.day, says(w.before), says(w.week)]), r.touched.length, r.revision],
    [false, undefined, [['2030-01-01', 'Tue 17:00 c1 [A]', 'Wed 17:00 c2 [A]']], 2, (await read()).revision], 'for the engine: the whole week after it; a class without students is not shown');
  for (const input of [{ op: 'class', class_id: key, weekday: 3 }, { op: 'off', time_ids: [await time('A')] }, { op: 'delete_class', class_id: key }]) assert.equal((await look(input)).saved, false);
  assert.equal(await all(), was);

  const v0 = await one('select public.live_version()');
  const s = await add(cls(1, '19:00', c2), 'A', { allow: allow('STUDENT_ONE_A_DAY', 2, 'A', '1') });
  await undo(s);
  const v1 = await one('select public.live_version()');
  assert.deepEqual(Object.keys(v1).filter((k) => v1[k] !== v0[k]), ['audit_version', 'weekly_plan_version'], 'no month changed: the engine keeps what it has read');
  const log = await sql(`select action, actor_user_id, metadata from public.audit_logs where target_id = $1 order by metadata ->> 'first_day', action`, [s.id]);
  assert.deepEqual(log.map((l) => [l.action, l.actor_user_id, l.metadata.module, l.metadata.title, l.metadata.reason]), [
    ['weekly_plan.class_added', admin, 'schedule', 'Tue 7:00 PM', 'zz_test_ agreed'], ['weekly_plan.undone', admin, 'schedule', 'Tue 7:00 PM', 'zz_test_ reason']]);
  assert.ok(!JSON.stringify(log).includes('Test Pupil'), 'ids, no names');
});

week('a coach with several classes at once: as Settings and the coach’s own rule say', async () => {
  const at = (start: string, who: string) => add(cls(4, start, c2), who);
  const no = (why: string, amount = 1) => `does_not_fit: COACH_NO_OVERLAP c2 ${why} ${amount} never`;
  const halfPast = async () => (await read()).week.find((c: any) => c.start === '17:30').key;
  await at('17:00', 'A');
  assert.equal(line(await at('17:30', 'B')), no('overlap'), 'one at a time');
  await settings('one_class_at_a_time = false, max_parallel_classes = 2');
  assert.equal(line(await at('17:30', 'B')), no('alone'), 'this batch type runs only alone');
  await sql(`update public.academy_batch_types set can_run_parallel = true where code in ('S', 'I')`);
  assert.equal((await at('17:30', 'B')).ok, true);
  assert.equal(line(await at('17:15', 'C')), no('classes', 3));
  assert.equal((await at('18:00', 'C')).ok, true, '17:30 and 18:00: still two at once');
  await settings('max_parallel_classes = 3');
  await sql(`update public.students set level = 4 where id = $1`, [S.D]);
  assert.equal(line(await at('17:15', 'D')), no('level'));
  await settings('parallel_same_level_only = false');
  assert.equal((await at('17:15', 'D')).ok, true);
  await settings('max_students_at_once = 3');
  assert.equal(line(await into(await halfPast(), 'H')), no('students', 4));
  await sql(`update public.coach_scheduling set parallel_mode = 'parallel', max_students_at_once = 5 where profile_id = $1`, [c2]);
  assert.equal((await into(await halfPast(), 'H')).ok, true, 'this coach may have five');
  await sql(`update public.coach_scheduling set parallel_mode = 'one_only' where profile_id = $1`, [c2]);
  assert.equal(line(await at('16:30', 'E')), no('overlap'));
  assert.equal((await add(cls(5, '17:00', c2), 'E')).ok, true, 'what is there already does not block another day');
});

week('a coach with more at once than is allowed today: another time of that day is looked at for itself; who goes is in nobody’s way', async () => {
  await settings('one_class_at_a_time = false, max_parallel_classes = 3');
  await sql(`update public.academy_batch_types set can_run_parallel = true where code = 'S'`);
  for (const who of 'ABC') await add(cls(4, '17:00', c2), who);
  await settings('max_parallel_classes = 2');
  for (const who of 'DE') await add(cls(4, '19:00', c2), who);
  const r = await look({ op: 'add', class: cls(4, '19:00', c2), students: [{ student_id: S.F }] });
  assert.deepEqual([problems(r.problems), r.problems[0].value], ['COACH_NO_OVERLAP c2 classes 3 never', '4 19:00']);

  await sql(`update public.students set level = 4 where id in ($1, $2)`, [S.G, S.H]);
  const two = (await change({ op: 'add', class: cls(5, '17:00', c2), students: [{ student_id: S.A }, { student_id: S.G }] })).after[0].key;
  assert.equal((await add(cls(5, '17:00', c2), 'BH')).ok, true, 'Level 3 and 4 in both');
  const off = await change({ op: 'off', time_ids: [(await read()).week.find((c: any) => c.key === two).students.find((x: any) => x.student_id === S.G).time_id] });
  assert.equal(line(off), 'Sat 17:00 c2 [A G] => Sat 17:00 c2 [A] off[G]', 'now they have other levels side by side, but taking out is never refused');
  assert.equal((await undo(off)).ok, true);
  await sql(`update public.students set level_unresolved = true where id = $1`, [S.C]);
  assert.equal(problems((await look({ op: 'add', class: cls(0, '17:00', c2), students: [{ student_id: S.C }] })).problems), '');
  await add(cls(0, '17:00', c2), 'D');
  assert.equal(problems((await look({ op: 'add', class: cls(0, '17:00', c2), students: [{ student_id: S.C }] })).problems), 'COACH_NO_OVERLAP c2 level 1 never', 'nobody knows the level yet');
});

week('people: a coach who stopped, a student who left, is on a break, or does not exist', async () => {
  const key = (await add(cls(5, '17:00', c2), 'E')).after[0].key;
  await sql(`update public.coach_profiles set coach_status = 'inactive' where user_id = $1`, [c2]);
  assert.equal(line(await into(key, 'F')), 'does_not_fit: COACH_ACTIVE c2 1 never');
  assert.equal(line(await add(cls(2, '20:00', c2), 'F')), 'does_not_fit: COACH_ACTIVE c2 1 never');
  assert.equal(line(await change({ op: 'off', time_ids: [await time('E')] })), 'Sat 17:00 c2 [E] => Sat 17:00 c2 [] off[E]', 'who is there can go');
  assert.equal((await change({ op: 'class', class_id: key, coach_id: c1 })).ok, true, 'and the class can get another coach');
  await sql(`insert into scheduler.student_prefs (student_id, data_json) values ($1, $2) on conflict (student_id) do update set data_json = excluded.data_json`,
    [S.F, JSON.stringify({ breaks: [{ break_id: 'x1', start_date: '2030-01-10', end_date: '2030-03-01', status: 'active' }] })]);
  assert.equal(line(await add(cls(2, '20:00'), 'F')), 'does_not_fit: STUDENT_ON_BREAK F 1 never');
  await sql(`update public.students set status = 'past' where id = $1`, [S.H]);
  assert.equal(line(await add(cls(2, '20:00'), 'H')), 'does_not_fit: STUDENT_ACTIVE_DATES H 1 never');
  assert.equal(line(await change({ op: 'add', class: cls(2, '20:00'), students: [{ student_id: '11111111-1111-4111-8111-111111111111' }] })), STALE);
});

week('a break: asked for one student or for all at once, the answer is the same', async () => {
  const breaks: Record<string, object[]> = {
    A: [{ start_date: '2030-01-10', end_date: '2030-01-20' }], B: [{ start_date: '2030-01-10', end_date: null }], C: [{ start_date: '2030-01-10', end_date: '2030-01-20', status: 'cancelled' }],
    D: [{ start_date: '2030-01-10', end_date: '2030-02-20', status: 'resumed', resumed_on: '2030-01-16' }], E: [{ start_date: '2030-01-10', end_date: '2030-01-20', applied_on: '2030-01-16' }],
    F: [{ start_date: '2029-11-01', end_date: '2029-12-01', status: 'resumed' }, { start_date: '2030-01-16', end_date: '2030-01-17' }],
  };
  for (const [who, list] of Object.entries(breaks)) {
    await sql(`insert into scheduler.student_prefs (student_id, data_json) values ($1, $2) on conflict (student_id) do update set data_json = excluded.data_json`,
      [S[who], JSON.stringify({ breaks: list.map((b, n) => ({ break_id: `x${n}`, status: 'active', ...b })) })]);
  }
  const all: Record<string, string> = {}, each: Record<string, string> = {}, who = (list: any[]) => list.map((r) => names.get(r.id)).sort().join('');
  for (const day of ['2029-11-15', '2030-01-09', '2030-01-10', '2030-01-15', '2030-01-16', '2030-01-17', '2030-01-20', '2030-01-21', '2030-06-01']) {
    all[day] = who(await sql(`select b as id from app_private.students_on_break($1) b`, [day]));
    each[day] = who(await sql(`select s.id from public.students s where public.student_on_break(s.id, $1)`, [day]));
  }
  assert.deepEqual(all, each);
  assert.deepEqual([all['2030-01-09'], all['2030-01-15'], all['2030-01-16']], ['', 'ABD', 'ABEF'], 'a cancelled one never, one that was ended early until the day before');
});

week('tournaments: on a Sunday, without a coach, as long as somebody says. Every other class is as long as Settings say', async () => {
  const s = await add(sunday('11:00', { minutes: 90 }), 'ABCDEFGH'), key = s.after[0].key;
  assert.deepEqual([says(s.after), s.after[0].minutes, problems(s.problems)], ['Sun 11:00 - [A B C D E F G H]', 90, ''], 'no most number of players');
  assert.equal(says((await change({ op: 'class', class_id: key, start: '12:00', minutes: 120 })).after), 'Sun 12:00 - [A B C D E F G H]');
  const refused: [string, any][] = [
    ['A tournament is on a Sunday.', { op: 'add', class: sunday('11:00', { weekday: 1 }), students: [{ student_id: S.A }] }], ['A tournament is on a Sunday.', { op: 'class', class_id: key, weekday: 0 }],
    ['The coach of a tournament is chosen for each Sunday.', { op: 'add', class: sunday('14:00', { coach_id: c1 }), students: [{ student_id: S.A }] }],
    ['The coach of a tournament is chosen for each Sunday.', { op: 'class', class_id: key, coach_id: c1 }],
    ['Every class takes 60 minutes, as set in Settings.', { op: 'add', class: cls(3, '17:00', c1, { minutes: 90 }), students: [{ student_id: S.A }] }],
    ['A class ends on the day it starts.', { op: 'class', class_id: key, start: '22:30' }], ['A class ends on the day it starts.', { op: 'add', class: cls(3, '23:30'), students: [{ student_id: S.A }] }],
    ['Choose at least one student.', { op: 'add', class: cls(3, '17:00'), students: [] }], ['Choose a coach.', { op: 'add', class: cls(3, '17:00', null), students: [{ student_id: S.A }] }],
    ['Choose a coach.', { op: 'add', class: cls(3, '17:00', S.A), students: [{ student_id: S.A }] }], ['Choose a batch type that is in use.', { op: 'add', class: cls(3, '17:00', c1, { batch_type: 'XX' }), students: [{ student_id: S.A }] }],
    ['This batch does not exist any more.', { op: 'add', class: cls(3, '17:00', c1, { batch_id: 'nope' }), students: [{ student_id: S.A }] }],
    ['That time belongs to another student.', { op: 'add', class: cls(3, '17:00'), students: [{ student_id: S.B, replaces: await time('A') }] }],
    ['Nothing changes.', { op: 'add', class: { class_id: key }, students: [{ student_id: S.A, replaces: await time('A') }] }], ['Nothing changes.', { op: 'weeks', time_id: await time('A'), weeks: 15 }],
    ['Nothing changes.', { op: 'class', class_id: key, start: '12:00' }], ['Unknown change.', { op: 'take_over' }], ['Unknown change.', { op: 'undo' }],
  ];
  for (const [message, input] of refused) await assert.rejects(change(input), (e: any) => e.code === '22023' && e.message === message, `${message} ${JSON.stringify(input)}`);
  const usual = await add(cls(3, '17:00'), 'A');
  assert.equal(usual.after[0].minutes, 60);
  await settings('class_minutes = 45');
  assert.equal(says((await change({ op: 'class', class_id: usual.after[0].key, start: '18:00' })).after), 'Thu 18:00 c1 [A]', 'an older class keeps its length');
});

week('the audit names every student a change is about', async () => {
  const about = async (r: any) => (await sql(`select metadata -> 'students' as who from public.audit_logs where target_id = $1 order by action = 'weekly_plan.undone' desc limit 1`, [r.id]))[0].who?.map((id: string) => names.get(id)).sort().join('');
  const made = await add(cls(1, '17:00'), 'AB'), key = made.after[0].key;
  assert.equal(await about(made), 'AB');
  assert.equal(await about(await into(key, 'C')), 'C', 'not the ones who were there already');
  assert.equal(await about(await change({ op: 'class', class_id: key, weekday: 3 })), 'ABC', 'the class itself is another one: all of them');
  const gone = await change({ op: 'delete_class', class_id: key });
  assert.equal(await about(gone), 'ABC');
  await undo(gone);
  assert.equal(await about(gone), 'ABC', 'Undo too');
});

week('a proposal becomes the week: once, in place of another one, undone, too old, in use', async () => {
  const proposal = async (classes: any[], hash?: string): Promise<string> => one(`insert into public.weekly_proposals (state, input_hash, started_at, finished_at, plan, summary)
    values ('ok', $1, clock_timestamp(), now(), $2::jsonb, '{}') returning id`, [hash ?? await one('select public.weekly_plan_input_hash(1)'), JSON.stringify({ version: 1, short: [], classes: classes.map((c, n) => ({ key: `c${n}`, kind: 'regular',
    batch_type: 'S', minutes: 60, level_from: 3, level_to: 3, batch_id: null, coach_id: c1, ...c, students: c.students.map(([s, weeks]: [string, number]) => ({ student_id: S[s], weeks })) })) })]);
  const take = (id: string, replace: number | null = null, who = admin) => one(`select public.weekly_plan_take_over($1, $2, 1, $3)`, [who, id, replace]);
  const revision = async () => (await read()).revision;
  const tue = { weekday: 1, start: '17:00', students: [['A', 15], ['B', 5]] }, sun = { kind: 'tournament', batch_type: null, coach_id: null, weekday: 6, start: '11:00', students: [['A', 15], ['C', 15]] };
  const first = await proposal([tue, sun]);
  const r1 = await take(first);
  assert.deepEqual([r1.ok, r1.first_day, await now()], [true, '2030-01-01', 'Tue 17:00 c1 [A B/5] | Sun 11:00 - [A C]']);
  assert.ok((await read()).proposal.accepted_at);
  assert.equal((await take(first)).error, 'week_exists');
  assert.equal((await take(first, 1)).error, 'week_exists', 'an old page');
  await add(cls(3, '18:00', c2), 'C');
  const r2 = await take(await proposal([{ ...tue, weekday: 2 }]), await revision());
  assert.equal(await now(), 'Wed 17:00 c1 [A B/5]');
  await undo(r2);
  assert.equal(await now(), 'Tue 17:00 c1 [A B/5] | Thu 18:00 c2 [C] | Sun 11:00 - [A C]', 'the old week is back, with the change by hand');
  assert.equal((await read()).proposal.accepted_at, null);
  await undo(r1);
  assert.equal(await now(), 'Thu 18:00 c2 [C]');
  assert.equal((await take(await proposal([tue], 'of other data'), await revision())).error, 'proposal_old');
  assert.equal(line(await take(await proposal([tue, { ...tue, start: '17:30', students: [['C', 15]] }]), await revision())), 'does_not_fit: COACH_NO_OVERLAP c1 overlap 1 never');
  await assert.rejects(take(await proposal([]), await revision()), (e: any) => e.code === '22023');
  assert.equal(await now(), 'Thu 18:00 c2 [C]');

  // the academy's Excel: two tournaments at the same time with the same wish, a coach who has stopped since, and more players than Settings say
  await sql(`update public.coach_profiles set coach_status = 'inactive' where user_id = $1`, [c2]);
  await settings('tournament_max_size = 2');
  const sundays = [{ ...sun, coach_id: c2, students: [['A', 15], ['B', 15], ['C', 15]] }, { ...sun, coach_id: c2, students: [['D', 15], ['E', 15]] }];
  const r3 = await take(await proposal([tue, ...sundays]), await revision());
  assert.deepEqual([r3.ok, problems(r3.problems), await now()], [true, 'CLASS_SIZE 3 with_reason', 'Tue 17:00 c1 [A B/5] | Sun 11:00 c2 [A B C] | Sun 11:00 c2 [D E]']);
  assert.equal(line(await into(r3.after?.[0]?.key ?? (await read()).week.find((c: any) => c.weekday === 1).key, 'C')), 'Tue 17:00 c1 [A B/5] => Tue 17:00 c1 [A B/5 C]', 'and nothing of it is in the way of another change');
  assert.equal(line(await take(await proposal([{ ...tue, coach_id: c2 }]), await revision())), 'does_not_fit: COACH_ACTIVE c2 1 never', 'for a regular class it is');

  const good = await proposal([tue]);
  await real('2030-01-01');
  assert.equal((await take(good, await revision())).error, 'week_is_on');
});

week('the real week: a chosen day, a planned change that is changed again, Undo on the same and on a later day', async () => {
  const key = (await add(cls(1, '17:00'), 'AB')).after[0].key;
  await real('2030-01-01');
  for (const [from, message] of [['2030-01-15', 'A change cannot begin in the past.'], ['2031-02-01', 'A change can begin within a year.']]) {
    await assert.rejects(change({ op: 'off', time_ids: [await time('A')], from }), (e: any) => e.message === message);
  }
  const to = async (c: object, from?: string) => change({ op: 'add', class: c, students: [{ student_id: S.A, replaces: await time('A') }], ...(from ? { from } : {}) });
  const wed = await to(cls(2, '17:00', c2), '2030-02-01');
  assert.deepEqual([wed.first_day, await now()], ['2030-02-01', 'Tue 17:00 c1 [A B]'], 'today is as it was');
  const was = await rows(), thu = await to(cls(3, '18:00', c2), '2030-01-20');
  assert.deepEqual(thu.dropped.map((d: any) => [names.get(d.student_id), d.from]), [['A', '2030-02-01']], 'the planned Wednesday ends, and the person is told');
  await undo(thu);
  assert.equal(await rows(), was, 'still ahead: exactly as before');
  const again = await to(cls(3, '18:00', c2));
  assert.deepEqual([again.first_day, await now()], ['2030-01-16', 'Tue 17:00 c1 [B] | Thu 18:00 c2 [A]']);
  await today('2030-01-21');
  const back = await undo(again);
  assert.deepEqual([back.first_day, await now()], ['2030-01-21', 'Tue 17:00 c1 [A B]'], 'from today on, not backwards');
  await today('2030-02-01');
  assert.equal(await now(), 'Tue 17:00 c1 [B] | Wed 17:00 c2 [A]', 'and the planned Wednesday is back');

  const off = await change({ op: 'off', time_ids: [await time('B')] });
  const other = await add(cls(1, '17:30', c2), 'B');
  assert.equal(line(await undo(off)), 'does_not_fit: STUDENT_ONE_A_DAY B 2 with_reason; STUDENT_TWO_AT_ONCE B 1 never', 'the time is taken now');
  await undo(other);
  assert.equal((await undo(off)).ok, true);
  await change({ op: 'class', class_id: key, weekday: 4, from: '2030-02-25' });
  const coach = await change({ op: 'class', class_id: key, coach_id: c2 });
  assert.deepEqual([says(coach.after), coach.dropped.map((d: any) => [d.class_id === key, d.student_id, d.from])], ['Tue 17:00 c2 [B]', [[true, null, '2030-02-25']]]);
});

week('the real week: ON that is undone later, and a class that begins later', async () => {
  await real('2030-01-01');
  const key = (await add(cls(1, '17:00'), 'AB')).after[0].key;
  await today('2030-01-18'); await change({ op: 'off', time_ids: [await time('A')] });
  await today('2030-01-20'); const on = await change({ op: 'on', time_id: await offTime('A') });
  await today('2030-01-21'); await undo(on);
  assert.equal(await now(), 'Tue 17:00 c1 [B] off[A]', 'off again, and still in the list');
  await change({ op: 'on', time_id: await offTime('A') });
  const later = (await add(cls(3, '17:00', c2), 'C', { from: '2030-02-01' })).after[0].key;
  assert.ok((await read()).revisions[later], 'the page knows a class that begins later');
  const moved = await change({ op: 'add', class: { class_id: later }, students: [{ student_id: S.A, replaces: await time('A') }] });
  assert.deepEqual([moved.first_day, says(moved.after), await now()], ['2030-02-01', 'Tue 17:00 c1 [B] | Thu 17:00 c2 [A C]', 'Tue 17:00 c1 [A B]'], 'no gap in between');
  await change({ op: 'off', time_ids: [await time('B')], from: '2030-03-01' });
  const b = (await sql(`select id from public.weekly_times where student_id = $1 and ended_as = 'off'`, [S.B]))[0].id;
  assert.deepEqual(line(await change({ op: 'on', time_id: b })), 'Tue 17:00 c1 [] off[B] => Tue 17:00 c1 [B]', 'ON before the OFF has come');
  assert.equal(says((await change({ op: 'class', class_id: key, weekday: 0 })).after), 'Mon 17:00 c1 [A B]');
});

week('the real week: what is planned for later ends with an OFF and is named; an end that is planned stays', async () => {
  const key = (await add(cls(1, '17:00'), 'ABCD')).after[0].key;
  await real('2030-01-01');
  const later = '2030-02-01', dropped = (r: any) => r.dropped.map((d: any) => `${names.get(d.student_id) ?? 'class'} ${d.from}`).join(', ');
  const places = async (day: string) => says(await weekOn(day));
  const a = await time('A'), move = await change({ op: 'add', class: cls(2, '17:00', c2), students: [{ student_id: S.A, replaces: a }], from: later });
  assert.equal(await places(later), 'Tue 17:00 c1 [B C D] | Wed 17:00 c2 [A]');
  const was = await rows(), off = await change({ op: 'off', time_ids: [a] });
  assert.deepEqual([line(off), dropped(off), await places(later)], ['Tue 17:00 c1 [A B C D] => Tue 17:00 c1 [B C D] off[A]', `A ${later}`, 'Tue 17:00 c1 [B C D] off[A]']);
  await undo(off);
  assert.equal(await rows(), was, 'the planned Wednesday too');
  await undo(move);

  await change({ op: 'off', time_ids: [await time('B')], from: later });
  const weeks = await change({ op: 'weeks', time_id: await time('B'), weeks: 5 });
  assert.deepEqual([says(weeks.after), weeks.after[0].students.find((s: any) => s.student_id === S.B).until, await places(later)],
    ['Tue 17:00 c1 [A B/5 C D]', '2030-01-31', 'Tue 17:00 c1 [A C D] off[B/5]'], 'the OFF of February is still planned');
  const end = await change({ op: 'delete_class', class_id: key, from: later });
  assert.deepEqual([end.first_day, (await read()).week[0].until], [later, '2030-01-31']);
  const out = await change({ op: 'add', class: cls(3, '17:00', c2), students: [{ student_id: S.C, replaces: await time('C') }] });
  assert.deepEqual([await now(), await places(later)], ['Tue 17:00 c1 [A B/5 D] | Thu 17:00 c2 [C]', 'Thu 17:00 c2 [C]'], 'who is moved out of a class that ends does not end with it');
  const into = await change({ op: 'add', class: { class_id: key }, students: [{ student_id: S.C, replaces: out.after.find((c: any) => c.key !== key).students[0].time_id }] });
  assert.deepEqual([await places(later), into.after.find((c: any) => c.key === key).students.find((s: any) => s.student_id === S.C).until], ['nothing', '2030-01-31'], 'and a place ends with its class');
});

week('the real week: an ON that is planned and taken back again', async () => {
  const key = (await add(cls(1, '17:00'), 'AB')).after[0].key;
  await real('2030-01-01');
  await change({ op: 'off', time_ids: [await time('A')] });
  const later = '2030-02-01', since = async (day: string) => (await weekOn(day))[0].off.map((o: any) => `${names.get(o.student_id)} ${o.since}`).join();
  await change({ op: 'on', time_id: await offTime('A'), from: later });
  assert.deepEqual([await since('2030-01-20'), await since('2030-02-05'), says(await weekOn('2030-02-05'))], ['', '', 'Tue 17:00 c1 [A B]']);
  const planned = await time('A'), was = await rows();
  const off = await change({ op: 'off', time_ids: [planned] });
  assert.deepEqual([await since('2030-01-20'), await since('2030-02-05')], ['A 2030-01-16', 'A 2030-01-16'], 'once in the list, and since the first OFF');
  const on = await change({ op: 'on', time_id: await offTime('A') });
  assert.deepEqual([on.first_day, await now()], ['2030-01-16', 'Tue 17:00 c1 [A B]']);
  await undo(on); await undo(off);
  assert.equal(await rows(), was);
  const gone = await change({ op: 'delete', time_ids: [planned] });
  assert.deepEqual([says(await weekOn('2030-01-20')), says(await weekOn('2030-02-05'))], ['Tue 17:00 c1 [B]', 'Tue 17:00 c1 [B]'], 'out of the list, not back to the first OFF');
  await undo(gone);
  assert.equal(await rows(), was);
  await change({ op: 'class', class_id: key, coach_id: c2, from: '2030-02-25' });
  const r = await look({ op: 'add', class: { class_id: key }, students: [{ student_id: S.C }] });
  assert.deepEqual(r.weeks.map((w: any) => `${w.day} ${says(w.before)} => ${says(w.week)}`), ['2030-01-16 Tue 17:00 c1 [B] => Tue 17:00 c1 [B C]',
    `${later} Tue 17:00 c1 [A B] => Tue 17:00 c1 [A B C]`, '2030-02-25 Tue 17:00 c2 [A B] => Tue 17:00 c2 [A B C]'], 'the engine is asked for each of these days');
});

week('the real week: a class of today that has begun, or has attendance, counts from tomorrow', async () => {
  await today('2026-12-01');                                                        // a Tuesday the clock has passed: every time of it is over
  await real('2026-11-01');
  const key = (await add(cls(1, '17:00'), 'B', { from: '2026-12-02' })).after[0].key;
  await sql(`update public.weekly_class_terms set valid_from = '2026-11-01'`); await sql(`update public.weekly_times set valid_from = '2026-11-01'`);
  const day = async () => (await look({ op: 'off', time_ids: [await time('B')] })).first_day;
  assert.equal(await day(), '2026-12-02', 'no saved date yet: its weekly time says it');
  assert.equal((await look({ op: 'add', class: cls(1, '09:00', c2), students: [{ student_id: S.A }] })).first_day, '2026-12-02', 'a new class at a time that has passed');
  assert.equal((await look({ op: 'add', class: cls(3, '09:00', c2), students: [{ student_id: S.A }] })).first_day, '2026-12-01', 'on another weekday');
  await sql(`insert into public.class_sessions (session_key, class_date, start_time, coach_id) values ($1, '2026-12-01', '17:00', $2)`, [`wk:${key}:2026-12-01`, c1]);
  assert.equal(await day(), '2026-12-02', 'it has begun');
  await sql(`update public.class_sessions set status = 'cancelled'`);
  assert.equal(await day(), '2026-12-01', 'it was cancelled');

  await today('2030-01-15');                                                        // a Tuesday the clock has not reached
  await sql(`update public.class_sessions set session_key = $1, class_date = '2030-01-15', status = 'scheduled'`, [`wk:${key}:2030-01-15`]);
  assert.equal(await day(), '2030-01-15', 'it has not begun');
  await sql(`insert into public.attendance_requests (session_key, coach_id, class_date, start_time) values ($1, $2, '2030-01-15', '17:00')`, [`wk:${key}:2030-01-15`, c1]);
  assert.equal(await day(), '2030-01-16', 'attendance waits for approval');
  await sql(`update public.attendance_requests set status = 'withdrawn'`);
  assert.equal(await day(), '2030-01-15', 'the coach took it back');
  await sql(`insert into public.attendance_records (student_id, class_date, session_key, coach_id, source) values ($1, '2030-01-15', $2, $3, 'direct')`, [S.B, `wk:${key}:2030-01-15`, c1]);
  assert.equal(await day(), '2030-01-16', 'an approver wrote it down directly');
});

week('a plan that is undone in a later month is exactly as before', async () => {
  const first = await add(cls(1, '17:00'), 'AB'), key = first.after[0].key, done: [any, string][] = [];
  for (const [day, input] of [['2030-01-20', { op: 'add', class: { class_id: key }, students: [{ student_id: S.C }] }], ['2030-02-10', { op: 'class', class_id: key, weekday: 3 }], ['2030-03-05', { op: 'delete_class', class_id: key }]] as const) {
    await today(day);
    const was = await rows();
    done.push([await change(input), was]);
  }
  for (const [r, was] of done.reverse()) { assert.equal((await undo(r)).ok, true); assert.equal(await rows(), was); }
  await undo(first);
  assert.equal(await rows(), '[[],[]]');
});

week('Undo brings back what was there before, also what a rule would stop today', async () => {
  const key = (await add(cls(1, '17:00'), 'ABCDE', { allow: allow('CLASS_SIZE', 5) })).after[0].key;
  assert.equal(line(await undo(await change({ op: 'delete_class', class_id: key }))), 'nothing => Tue 17:00 c1 [A B C D E]');
  await add(cls(2, '17:00', c2), 'F');
  await sql(`update public.students set monthly_classes = 2 where id = $1`, [S.F]);
  assert.equal(line(await undo(await change({ op: 'off', time_ids: [await time('F')] }))), 'Wed 17:00 c2 [] off[F] => Wed 17:00 c2 [F]');
});

week('saved only on the week that was looked at', async () => {
  const input = { op: 'add', class: cls(1, '17:00'), students: [{ student_id: S.A }] };
  const { revision } = await look(input);
  await add(cls(4, '17:00', c2), 'D');
  const r = await change({ ...input, checked: revision });
  assert.deepEqual([r.ok, r.error], [false, 'moved_on']);
  assert.equal((await change({ ...input, checked: revision + 1 })).saved, true);
});

week('Force delete of a student or a coach, and Clear all data: what is left, and what Undo says then', async () => {
  await one(`select public.force_pin_set($1, null, $2)`, [owner, PIN]);
  const r1 = await add(cls(1, '17:00'), 'AB'), r2 = await add(cls(2, '17:00', c2), 'A');
  const off = await change({ op: 'off', time_ids: [r2.after[0].students[0].time_id] });
  await one(`select public.students_force_delete($1, $2, $3)`, [owner, PIN, [S.A]]);
  assert.equal(await now(), 'Tue 17:00 c1 [B]', 'a class without students is not shown');
  for (const r of [off, r1]) { const u = await undo(r); assert.deepEqual([u.ok, u.status], [false, 409]); }
  assert.equal(problems((await look({ op: 'add', class: cls(2, '17:30', c2), students: [{ student_id: S.C }] })).problems), '', 'and does not block its coach');
  await one(`select public.account_force_delete($1, $2, $3)`, [owner, PIN, c1]);
  assert.equal(await now(), 'Tue 17:00 - [B]');
  const key = (await read()).week[0].key;
  assert.equal(says((await change({ op: 'class', class_id: key, coach_id: c2 })).after), 'Tue 17:00 c2 [B]', 'it gets another coach');
  await one(`select public.data_clear_all($1, $2)`, [owner, PIN]);
  assert.deepEqual([await now(), await rows(), (await sql(`select count(*)::int n from public.change_sets where kind = 'weekly_plan'`))[0].n], ['nothing', '[[],[]]', 0]);
  assert.equal((await undo(r2)).error, 'not_found');
});

week('who may: a coach, a switched-off Admin and an unknown account are refused, for a look too', async () => {
  const r = await add(cls(1, '17:00'), 'A');
  const gone = await t.createAccount({ role: 'admin' });
  await sql(`update public.profiles set account_status = 'inactive' where id = $1`, [gone]);
  for (const who of [c1, gone, '11111111-1111-4111-8111-111111111111']) {
    for (const call of [() => change({ op: 'off', time_ids: [] }, false, who), () => change({ op: 'off', time_ids: [] }, true, who), () => undo(r, who),
      () => one(`select public.weekly_plan_take_over($1, $2, 1)`, [who, r.id]), () => one(`select public.weekly_plan_read($1)`, [who])]) await assert.rejects(call(), (e: any) => e.code === '42501');
  }
  assert.equal(await now(), 'Tue 17:00 c1 [A]');
});

test('no browser may call a function, not even a Super Admin’s', async () => {
  const some = '11111111-1111-4111-8111-111111111111';
  for (const call of [`public.weekly_plan_change('${owner}', '{}', true)`, `public.weekly_plan_take_over('${owner}', '${some}', 1)`, `public.weekly_plan_undo('${owner}', '${some}')`, `public.weekly_plan_read('${owner}')`,
    `app_private.weekly_plan_run('${owner}', '{}', true)`]) {
    await assert.rejects(t.as(owner, `select ${call}`), /permission denied/, call);
    await assert.rejects(t.anon(`select ${call}`), /permission denied/, call);
  }
});
