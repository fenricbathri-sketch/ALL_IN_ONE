/**
 * Absolute Weekly Schedule, step L2b (docs/features/17_absolute_weekly_schedule.md, sections 8 and 10) — npm run test:db
 *   - the seven tables are closed to every browser, also a Super Admin's; the functions belong to the server's key
 *   - a search: staff only, one at a time, an automatic one never twice for the same input, an old one counts as failed,
 *     the answer is saved once, the newest ten and the newest good one stay, one audit line, only its own counter moves
 *   - the tables refuse what the design forbids; a change on the first day leaves an empty row
 *   - Force delete of a student or a coach, coaching only, and Clear all data
 *   - start times up to 180 minutes apart
 * Made-up names only.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createTestDb, MIGRATIONS_DIR, TestDb } from './harness';

const TABLES = ['weekly_classes', 'weekly_class_terms', 'weekly_times', 'weekly_choices', 'weekly_months', 'weekly_proposals', 'weekly_plan_state'];
const PIN = '4826';
let t: TestDb;
let owner: string, admin: string, coach: string, both: string, a: string, b: string;

const one = async (sql: string, params: unknown[] = []) => Object.values((await t.service(sql, params))[0] ?? { x: undefined })[0] as any;
const start = (auto = false, hash = 'h1', who = admin) => one(`select public.weekly_plan_search_start($1, $2, $3)`, [who, auto, hash]);
const finish = (id: string, state = 'ok', plan: unknown = { version: 1, classes: [], short: [] }, message: string | null = null) =>
  one(`select public.weekly_plan_search_finish($1, $2, $3::jsonb, $4::jsonb, $5)`, [id, state, JSON.stringify(plan), '{"students":2}', message]);
const read = (who = admin) => one(`select public.weekly_plan_read($1)`, [who]);
const versions = () => one(`select public.live_version()`);
const student = (name: string, code: string) =>
  one(`insert into public.students (full_name, level, assigned_coach_id, joining_date, student_code, batch_type) values ($1, 3, $2, '2026-01-01', $3, 'S') returning id`, [name, coach, code]);
const weekClass = async (coachId: string | null, students: string[], kind = 'regular') => {
  const c = await one(`insert into public.weekly_classes (kind, batch_type, source) values ($1, $2, 'person') returning id`, [kind, kind === 'regular' ? 'S' : null]);
  await t.service(`insert into public.weekly_class_terms (class_id, weekday, start_time, minutes, coach_id, valid_from) values ($1, 1, '17:00', 60, $2, '2027-01-01')`, [c, coachId]);
  for (const s of students) await t.service(`insert into public.weekly_times (class_id, student_id, valid_from, started_as) values ($1, $2, '2027-01-01', 'joined')`, [c, s]);
  return c as string;
};

const chooseCoach = (c: string, who: string) =>
  one(`insert into public.weekly_choices (class_id, class_date, what, coach_id, made_by) values ($1, '2027-01-03', 'tournament_coach', $2, 'person') returning id`, [c, who]);

before(async () => {
  t = await createTestDb();
  owner = await t.createAccount({ role: 'super_admin' });
  await t.db.query(`update public.app_settings set recovery_owner_id = $1 where id = 1`, [owner]);
  admin = await t.createAccount({ role: 'admin' });
  coach = await t.createAccount({ role: 'coach' });
  both = await t.createAccount({ role: 'admin', coach: true });
  a = await student('Test Pupil A', 'ZZT00001');
  b = await student('Test Pupil B', 'ZZT00002');
  await one(`select public.force_pin_set($1, null, $2)`, [owner, PIN]);
});
after(() => t.close());

test('no browser reaches a table or a function, not even a Super Admin', async () => {
  for (const table of TABLES) {
    for (const who of [coach, admin, owner]) {
      await assert.rejects(t.as(who, `select * from public.${table}`), /permission denied/, `${table} read`);
      await assert.rejects(t.as(who, `delete from public.${table}`), /permission denied/, `${table} delete`);
    }
    await assert.rejects(t.anon(`select * from public.${table}`), /permission denied/);
    assert.equal(await one(`select relrowsecurity from pg_class where oid = ('public.' || $1)::regclass`, [table]), true, `${table} row security`);
  }
  for (const call of [`weekly_plan_read('${owner}')`, `weekly_plan_search_start('${owner}', false, 'x')`,
    `weekly_plan_search_task(gen_random_uuid(), 'x')`, `weekly_plan_search_finish(gen_random_uuid(), 'ok', '{}', '{}', '')`]) {
    await assert.rejects(t.as(owner, `select public.${call}`), /permission denied/, call);
    await assert.rejects(t.anon(`select public.${call}`), /permission denied/, call);
  }
});

test('a coach is refused by the functions themselves', async () => {
  await assert.rejects(read(coach));
  await assert.rejects(start(false, 'h', coach));
  assert.equal(await one(`select count(*)::int from public.weekly_proposals`), 0);
});

test('a search: one at a time, saved once, its own counter only, one audit line', async () => {
  const v0 = await versions();
  const s = await start();
  assert.equal(s.ok, true);
  assert.deepEqual([(await start()).error, (await start(true, 'other')).error], ['search_running', 'search_running']);
  assert.equal(await one(`select public.weekly_plan_search_task($1, 'task-1')`, [s.id]), true);
  let r = await read();
  assert.equal(r.proposal, null);
  assert.deepEqual([r.last_search.state, r.last_search.task_id, r.mode], ['running', 'task-1', 'proposal']);
  assert.equal((await finish(s.id)).ok, true);
  assert.equal((await finish(s.id, 'failed')).error, 'not_running', 'a second page brings the same answer: nothing changes');
  assert.equal(await one(`select public.weekly_plan_search_task($1, 'late')`, [s.id]), false);
  r = await read();
  assert.deepEqual([r.proposal.id, r.proposal.plan.version, r.last_search.state], [s.id, 1, 'ok']);
  const v1 = await versions();
  assert.ok(v1.weekly_plan_version > v0.weekly_plan_version);
  assert.equal(v1.schedule_version, v0.schedule_version, 'the engine keeps its caches');
  const log = await t.service<any>(`select actor_user_id, metadata from public.audit_logs where action = 'weekly_plan.search'`);
  assert.equal(log.length, 1);
  assert.deepEqual([log[0].actor_user_id, log[0].metadata.automatic], [admin, false]);
});

test('an automatic search never runs twice in a row for the same input, also after a failure; a person may', async () => {
  assert.equal((await start(true, 'h1')).error, 'already_searched');
  const s = await start(true, 'h2');
  await finish(s.id, 'failed', {}, 'The engine was restarted.');
  assert.equal((await start(true, 'h2')).error, 'already_searched');
  assert.equal((await start(true, 'h1')).error, 'already_searched', 'the newest good proposal still counts after a failure');
  const r = await read();
  assert.equal(r.last_search.message, 'The engine was restarted.');
  assert.equal(r.proposal.input_hash, 'h1', 'the last good proposal stays visible');
  const again = await start(false, 'h2');
  assert.equal(again.ok, true);
  await t.service(`update public.weekly_proposals set started_at = now() - interval '11 minutes' where id = $1`, [again.id]);
  const next = await start(false, 'h3');
  assert.equal(next.ok, true, 'a search older than 10 minutes blocks nobody');
  assert.match(await one(`select message from public.weekly_proposals where id = $1`, [again.id]), /too long/);
  await finish(next.id, 'failed', {});
});

test('the newest ten stay, and the newest good one however many fail after it', async () => {
  for (let i = 0; i < 14; i++) await finish((await start(false, `f${i}`)).id, 'failed', {});
  assert.equal(await one(`select count(*)::int from public.weekly_proposals`), 11);
  assert.equal((await read()).proposal.input_hash, 'h1');
});

test('a change that is taken back is searched again by itself: an older search with the same data does not count', async () => {
  const s = await start(true, 'h4');
  await finish(s.id);
  assert.equal((await start(true, 'h4')).error, 'already_searched');
  const back = await start(true, 'h1');
  assert.equal(back.ok, true);
  await finish(back.id);
  assert.equal((await read()).proposal.id, back.id);
});

test('what the page reads: current students with their number and break, no contact data', async () => {
  const r = await read();
  const s = r.students.find((x: any) => x.id === a);
  assert.deepEqual(Object.keys(s).sort(), ['batch_type', 'code', 'id', 'level', 'monthly', 'name', 'on_break', 'start_date']);
  assert.equal(s.on_break, false);
  assert.ok(s.monthly >= 1);
});

test('the tables refuse what the design forbids', async () => {
  const c = await weekClass(coach, [a]);
  const bad = (sql: string, params: unknown[] = []) => assert.rejects(t.service(sql, params), /violates check|duplicate key/);
  await bad(`insert into public.weekly_classes (kind, source) values ('regular', 'person')`);
  await bad(`insert into public.weekly_classes (kind, batch_type, source) values ('tournament', 'S', 'person')`);
  await bad(`insert into public.weekly_times (class_id, student_id, weeks, valid_from, started_as) values ($1, $2, 16, '2027-01-01', 'added')`, [c, b]);
  await bad(`update public.weekly_class_terms set minutes = 181 where class_id = $1`, [c]);
  await bad(`update public.weekly_times set valid_to = '2026-12-30', ended_as = 'off' where class_id = $1`, [c]);
  await bad(`update public.weekly_times set valid_to = '2027-02-01' where class_id = $1`, [c]);
  await t.service(`update public.weekly_times set valid_to = '2026-12-31', ended_as = 'moved' where class_id = $1`, [c]);  // changed on its first day
  const choice = `insert into public.weekly_choices (class_id, class_date, what, student_id, new_date, made_by) values ($1, $2, $3, $4, $5, 'app')`;
  await t.service(choice, [c, '2027-01-26', 'other_date', null, '2027-01-31']);
  await bad(choice, [c, '2027-01-26', 'other_date', null, '2027-01-30']);
  await t.service(choice, [c, null, 'student_date', a, '2027-01-30']);
  await t.service(choice, [c, null, 'student_date', b, '2027-01-30']);
  await bad(choice, [c, null, 'student_date', a, '2027-01-30']);
  await bad(choice, [c, null, 'other_date', null, '2027-01-30']);
  await t.service(`update public.weekly_choices set withdrawn_at = now() where class_date = '2027-01-26'`);
  await t.service(choice, [c, '2027-01-26', 'other_date', null, '2027-01-30']);
});

test('coaching taken away, the account stays: the class of the week says "Coach needed"', async () => {
  const c = await weekClass(both, [a]);
  const choice = await chooseCoach(c, both);
  const p = await start(false, 'names-both');
  await finish(p.id, 'ok', { version: 1, classes: [{ key: 'c1', coach_id: both, students: [] }], short: [] });
  await t.db.query(`select set_config('clevermate.purge', 'on', false)`);
  await t.db.query(`select app_private.account_purge_one($1, $2, true)`, [owner, both]);
  await t.db.query(`select set_config('clevermate.purge', 'off', false)`);
  assert.equal(await one(`select count(*)::int from public.profiles where id = $1`, [both]), 1);
  assert.deepEqual(await t.service(`select coach_id from public.weekly_class_terms where class_id = $1`, [c]), [{ coach_id: null }]);
  assert.equal(await one(`select coach_id from public.weekly_choices where id = $1`, [choice]), null);
  assert.equal(await one(`select count(*)::int from public.weekly_times where class_id = $1`, [c]), 1, 'the students stay');
  assert.equal(await one(`select count(*)::int from public.weekly_proposals where id = $1`, [p.id]), 0, 'a proposal that names them goes');
});

test('Force delete of a coach and of a student', async () => {
  const gone = await t.createAccount({ role: 'coach' });
  const c = await weekClass(gone, [a, b]);
  const choice = await chooseCoach(c, gone);
  assert.equal((await one(`select public.account_force_delete($1, $2, $3)`, [owner, PIN, gone])).ok, true);
  assert.deepEqual(await t.service(`select coach_id from public.weekly_class_terms where class_id = $1`, [c]), [{ coach_id: null }]);
  assert.equal(await one(`select coach_id from public.weekly_choices where id = $1`, [choice]), null);
  const withA = await start(false, 'names-a');
  await finish(withA.id, 'ok', { version: 1, classes: [], short: [{ student_id: a, reason: 'no_time' }] });
  const withB = await start(false, 'names-b');
  await finish(withB.id, 'ok', { version: 1, classes: [], short: [{ student_id: b, reason: 'no_time' }] });
  assert.equal((await one(`select public.students_force_delete($1, $2, $3)`, [owner, PIN, `{${a}}`])).ok, true);
  assert.equal(await one(`select count(*)::int from public.weekly_times where student_id = $1`, [a]), 0);
  assert.equal(await one(`select count(*)::int from public.weekly_choices where student_id = $1`, [a]), 0);
  assert.equal(await one(`select count(*)::int from public.weekly_times where class_id = $1 and student_id = $2`, [c, b]), 1);
  assert.deepEqual((await t.service<any>(`select id from public.weekly_proposals where state = 'ok' and input_hash like 'names-%'`)).map((x) => x.id), [withB.id]);
});

test('Clear all data empties them and sets the one row back', async () => {
  await t.service(`update public.weekly_plan_state set mode = 'on', on_from = '2027-02-01'`);
  await t.service(`insert into public.weekly_months (month, written_at) values ('2027-01', now())`);
  assert.equal((await one(`select public.data_clear_all($1, $2)`, [owner, PIN])).ok, true);
  for (const table of TABLES.filter((x) => x !== 'weekly_plan_state')) assert.equal(await one(`select count(*)::int from public.${table}`), 0, table);
  assert.deepEqual(await t.service(`select mode, on_from from public.weekly_plan_state`), [{ mode: 'proposal', on_from: null }]);
});

test('start times may be 180 minutes apart, not more', async () => {
  const c = await one(`select public.academy_config_json()`);
  const errors = (step: number) => one(`select public.academy_config_errors($1::jsonb)`, [JSON.stringify({ ...c, slot_step_minutes: step })]);
  assert.equal((await errors(180)).slot_step_minutes, undefined);
  assert.match((await errors(181)).slot_step_minutes, /15–180/);
  await t.service(`update public.academy_settings set slot_step_minutes = 180 where id = 1`);
  await assert.rejects(t.service(`update public.academy_settings set slot_step_minutes = 181 where id = 1`), /violates check/);
});

test('the migration may run a second time: nothing is lost, nothing doubles', async () => {
  await t.service(`update public.academy_settings set slot_step_minutes = 60 where id = 1`);
  const before = [(await read()).revision, await one(`select count(*)::int from public.weekly_proposals`), await one(`select count(*)::int from public.live_counters`)];
  await t.db.exec(fs.readFileSync(path.join(MIGRATIONS_DIR, '20261231257000_weekly_plan.sql'), 'utf8'));
  assert.deepEqual([(await read()).revision, await one(`select count(*)::int from public.weekly_proposals`), await one(`select count(*)::int from public.live_counters`)], before);
});
