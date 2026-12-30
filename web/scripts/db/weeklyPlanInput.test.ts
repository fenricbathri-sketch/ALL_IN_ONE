/**
 * Absolute Weekly Schedule, step L2f (migration 20261231258000; docs/features/17_absolute_weekly_schedule.md, section 10) — npm run test:db
 *   - only the server's key may call the two functions; a coach is refused the names by the function itself
 *   - the fingerprint changes with everything that can change a weekly time, and with nothing else
 *   - the names: coaches and batches, no contact data
 *   - 200 students: under a second (it was 4.6 s, asked at every look and every 3 seconds during a search)
 * Made-up names only.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createTestDb, MIGRATIONS_DIR, TestDb } from './harness';
import { buildDemoData, DEMO_ASSIST_COACHES, DEMO_COACHES, demoCoachAvailability } from '../demo/data';

let t: TestDb;
let owner: string, admin: string, coach: string, a: string, b: string;

const one = async (sql: string, params: unknown[] = []) => Object.values((await t.service(sql, params))[0] ?? { x: undefined })[0] as any;
const hash = (program = 1) => one(`select public.weekly_plan_input_hash($1)`, [program]) as Promise<string>;
const student = (name: string, code: string | null) =>
  one(`insert into public.students (full_name, level, assigned_coach_id, joining_date, student_code, batch_type) values ($1, 3, $2, '2026-01-01', $3, 'S') returning id`, [name, coach, code]);
/** The first day of a month, counted from the academy's today. */
const first = (months: number) => one(`select (date_trunc('month', public.ist_today()::timestamp) + make_interval(months => $1))::date::text`, [months]);

/** Runs a change and says whether the fingerprint is another one. */
async function changes(what: string, expected: boolean, sql: string, params: unknown[] = []) {
  const was = await hash();
  await t.service(sql, params);
  const is = await hash();
  assert.equal(is !== was, expected, `${what}: expected ${expected ? 'another' : 'the same'} fingerprint`);
}

before(async () => {
  t = await createTestDb();
  owner = await t.createAccount({ role: 'super_admin' });
  admin = await t.createAccount({ role: 'admin' });
  coach = await t.createAccount({ role: 'coach', fullName: 'Test Coach One' });
  a = await student('Test Pupil A', 'ZZT00001');
  b = await student('Test Pupil B', 'ZZT00002');
});
after(() => t.close());

test('no browser may call them, and the names are for staff only', async () => {
  for (const who of [coach, admin, owner]) {
    await assert.rejects(t.as(who, `select public.weekly_plan_input_hash(1)`), /permission denied/);
    await assert.rejects(t.as(who, `select public.weekly_plan_names($1)`, [who]), /permission denied/);
  }
  await assert.rejects(t.anon(`select public.weekly_plan_input_hash(1)`), /permission denied/);
  await assert.rejects(one(`select public.weekly_plan_names($1)`, [coach]), /Admins only/);
});

test('a fingerprint is 64 signs, the same twice, and another one for another search program', async () => {
  const h = await hash();
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.equal(await hash(), h);
  assert.notEqual(await hash(2), h);
});

test('what can change a weekly time changes it', async () => {
  await changes('usual times', true, `update public.students set availability = '{"1": [["17:00", "18:00"]]}'::jsonb where id = $1`, [a]);
  await changes('level', true, `update public.students set level = 4 where id = $1`, [a]);
  await changes('batch type', true, `update public.students set batch_type = 'G' where id = $1`, [a]);
  await changes('own monthly number', true, `update public.students set monthly_classes = 6 where id = $1`, [a]);
  await changes('preferred start', true, `insert into public.student_time_prefs (student_id, ranked_starts) values ($1, '{17:00}')`, [a]);
  await changes('how strict', true, `update public.student_time_prefs set strictness = 'strict' where student_id = $1`, [a]);
  await changes('preferred coach', true, `update public.students set preferred_coach_id = $2 where id = $1`, [a, coach]);
  await changes('a coach\'s hours', true, `update public.coach_scheduling set general_availability = '{"1": [["17:00", "21:00"]]}'::jsonb where profile_id = $1`, [coach]);
  await changes('a coach\'s limits', true, `update public.coach_scheduling set daily_caps = '{3,4,4,4,4,5,2}' where profile_id = $1`, [coach]);
  await changes('the academy\'s monthly number', true, `update public.academy_settings set monthly_quota = case when monthly_quota = 8 then 10 else 8 end where id = 1`);
  await changes('the class length', true, `update public.academy_settings set class_minutes = 90 where id = 1`);
  await changes('a new student', true, `insert into public.students (full_name, level, assigned_coach_id, joining_date, student_code, batch_type) values ('Test Pupil C', 3, $1, '2026-01-01', 'ZZT00003', 'S')`, [coach]);
});

test('what cannot change a weekly time does not', async () => {
  await changes('a new name', false, `update public.students set full_name = 'Test Pupil Renamed' where id = $1`, [a]);
  await changes('a temporary change', false, `update public.student_time_prefs set temporary_overrides = '[{"start": "2027-01-04", "end": "2027-01-10", "availability": {}}]'::jsonb where student_id = $1`, [a]);
  await changes('a note about where a time is from', false, `update public.student_time_prefs set source = 'inferred', source_note = 'made-up' where student_id = $1`, [a]);
  await changes('a comment about a coach', false, `update public.coach_scheduling set special_comments = 'made-up' where profile_id = $1`, [coach]);
  await changes('a holiday', false, `insert into public.holidays (name, dates, scope) values ('Made-up Festival', array[public.ist_today() + 5], 'academy')`);
  await changes('the counter of the settings', false, `update public.academy_settings set version = version + 1, updated_at = now() where id = 1`);
});

test('a start date counts only as "in the week or not"', async () => {
  const [thisMonth, nextMonth, later, muchLater] = await Promise.all([0, 1, 2, 3].map(first));
  await t.service(`update public.students set start_date = $2 where id = $1`, [b, thisMonth]);
  await changes('starts next month instead', false, `update public.students set start_date = $2 where id = $1`, [b, nextMonth]);
  await changes('starts after the end of next month', true, `update public.students set start_date = $2 where id = $1`, [b, later]);
  await changes('starts even later', false, `update public.students set start_date = $2 where id = $1`, [b, muchLater]);
  await changes('starts now after all', true, `update public.students set start_date = $2 where id = $1`, [b, thisMonth]);
});

test('the names: coaches with "active", batches, nothing else', async () => {
  await t.service(`insert into scheduler.batches (batch_id, batch_name, level, batch_type, data_json) values ('ZZB1', 'Made-up batch', 'Level 3', 'L', '{}')`);
  const n = await one(`select public.weekly_plan_names($1)`, [admin]);
  assert.deepEqual(Object.keys(n).sort(), ['batches', 'coaches']);
  assert.deepEqual(n.batches, [{ id: 'ZZB1', name: 'Made-up batch' }]);
  assert.deepEqual(n.coaches.find((c: any) => c.id === coach), { id: coach, name: 'Test Coach One', active: true });
  await t.service(`update public.coach_profiles set coach_status = 'inactive' where user_id = $1`, [coach]);
  assert.equal((await one(`select public.weekly_plan_names($1)`, [admin])).coaches.find((c: any) => c.id === coach).active, false);
});

test('the migration may run a second time', async () => {
  const h = await hash();
  await t.db.exec(fs.readFileSync(path.join(MIGRATIONS_DIR, '20261231258000_weekly_plan_routes.sql'), 'utf8'));
  assert.equal(await hash(), h);
  await assert.rejects(t.as(admin, `select public.weekly_plan_input_hash(1)`), /permission denied/);
});

test('200 students: the fingerprint takes under a second and still sees a change of one of them', async () => {
  // A database of its own with the made-up academy, the way scripts/stand-in.ts fills it
  const big = await createTestDb();
  try {
    const boss = await big.createAccount({ role: 'super_admin', fullName: 'zz Owner' });
    const { students, batches } = buildDemoData();
    const hours = demoCoachAvailability();
    const coaches = [];
    for (const [list, assist] of [[DEMO_COACHES, false], [DEMO_ASSIST_COACHES, true]] as const) {
      for (const c of list) coaches.push({ profile_id: await big.createAccount({ role: 'coach', username: c.username, fullName: c.name }), level: c.level, engine_key: c.name.toUpperCase(), ...hours, ...(assist ? { assist: true } : {}) });
    }
    await big.db.query(`update public.profiles set is_demo = true where id in (${coaches.map((c) => `'${c.profile_id}'`).join(', ')})`);
    await big.service(`select public.demo_seed($1, $2::jsonb)`, [boss, JSON.stringify({ coaches, students, batches, morning: { enabled: true, days: [0, 1, 2, 3, 4, 5] } })]);
    const count = (await big.service<{ n: number }>(`select count(*)::int as n from public.students where status = 'current' and student_code is not null`))[0].n;
    assert.ok(count >= 200, `the made-up academy has ${count} students`);

    const print = async () => (await big.service<{ h: string }>(`select public.weekly_plan_input_hash(1) as h`))[0].h;
    const times: number[] = [];
    for (let i = 0; i < 3; i++) {
      const from = performance.now();
      await print();
      times.push(Math.round(performance.now() - from));
    }
    console.log(`fingerprint of ${count} students: ${times.join(', ')} ms`);
    assert.ok(Math.min(...times) < 1_000, `took ${times.join(', ')} ms`);

    const was = await print();
    await big.service(`update public.students set availability = '{"1": [["17:00", "18:00"]]}'::jsonb where id = (select id from public.students where status = 'current' and student_code is not null order by student_code desc limit 1)`);
    assert.notEqual(await print(), was, 'one changed student changes it');
  } finally {
    await big.close();
  }
});
