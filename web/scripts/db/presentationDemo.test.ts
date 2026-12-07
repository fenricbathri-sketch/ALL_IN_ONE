/**
 * The client-presentation demo set (`npm run seed:demo -- --set=presentation`, owner 2026-12-06) — npm run test:db
 *   - levels 1–5: two coaches each (main first, second choice after), 5 students each: 1 Individual, 2 Squad, 2 Group
 *   - everyone free on Sunday plus two weekday evenings; the two students of a batch share their days
 *   - the students go to their level's main coach and get a Clevermate ID; the engine sees all 25
 *   - the academy's morning setting is left alone; --remove takes everything away again
 * Invented names only.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createTestDb, TestDb } from './harness';
import { demoCoachAvailability } from '../demo/data';
import { buildPresentationData, PRESENTATION_COACHES } from '../demo/presentation';

let t: TestDb;
let superA: string;
const ids: Record<string, string> = {};

before(async () => {
  t = await createTestDb();
  superA = await t.createAccount({ role: 'super_admin' });
  for (const c of PRESENTATION_COACHES) {
    const id = randomUUID();
    await t.db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, `${c.username}@accounts.clevermate.invalid`]);
    await t.db.query(`insert into public.profiles (id, username, full_name, role, account_status, must_change_password, is_demo)
      values ($1, $2, $3, 'coach', 'active', true, true)`, [id, c.username, c.name]);
    ids[c.username] = id;
  }
});
after(async () => t.close());

test('the set: 5 levels × (1 Individual, 2 Squad, 2 Group); Sunday for all plus two weekdays; a batch shares its days', () => {
  const { students, batches } = buildPresentationData();
  assert.equal(students.length, 25);
  assert.equal(new Set(students.map((s) => s.name)).size, 25, 'every name once');
  for (let level = 1; level <= 5; level++) {
    const mine = students.filter((s) => s.level === level);
    assert.deepEqual(['I', 'S', 'G'].map((ty) => mine.filter((s) => s.batch_type === ty).length), [1, 2, 2], `level ${level}`);
    assert.equal(PRESENTATION_COACHES.filter((c) => c.level === level).length, 2);
  }
  for (const s of students) {
    const free = Object.entries(s.availability).filter(([, w]) => w.length).map(([d]) => Number(d)).sort();
    assert.equal(free.length, 3, s.name);
    assert.ok(free.includes(6), `${s.name}: Sunday`);
  }
  for (const b of batches) {
    const days = b.student_names.map((n) => JSON.stringify(students.find((s) => s.name === n)!.availability));
    assert.equal(new Set(days).size, 1, `${b.batch_name}: one set of days`);
  }
  // all four weekday pairs the owner named are used
  const pairs = new Set(students.map((s) => Object.entries(s.availability).filter(([d, w]) => d !== '6' && w.length).map(([d]) => d).sort().join('+')));
  assert.deepEqual([...pairs].sort(), ['0+1', '0+3', '1+2', '4+5']);
});

test('seeded: coaches ranked per level, students with their main coach and an ID, the engine sees them; --remove clears it', async () => {
  const { students, batches } = buildPresentationData();
  const avail = demoCoachAvailability();
  const ordered = [...PRESENTATION_COACHES.filter((c) => !c.assist), ...PRESENTATION_COACHES.filter((c) => c.assist)];
  const morningBefore = (await t.service<any>(`select public.academy_config_json() -> 'morning' m`))[0].m;
  const payload = {
    coaches: ordered.map((c) => ({ profile_id: ids[c.username], level: c.level, engine_key: c.name.toUpperCase(), ...avail, ...(c.assist ? { assist: true } : {}) })),
    students, batches,
  };
  const r = (await t.service<any>(`select public.demo_seed($1, $2::jsonb) r`, [superA, JSON.stringify(payload)]))[0].r;
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.students_created, 25);

  for (let level = 1; level <= 5; level++) {
    const [main, second] = PRESENTATION_COACHES.filter((c) => c.level === level);
    const prio = (await t.service<any>(`select profile_id from public.coach_level_priority where level = $1 order by rank`, [level])).map((x: any) => x.profile_id);
    assert.deepEqual(prio, [ids[main.username], ids[second.username]], `level ${level}: main coach first, then the second`);
    const coachesOfStudents = await t.service<any>(`select distinct assigned_coach_id c from public.students where level = $1`, [level]);
    assert.deepEqual(coachesOfStudents.map((x: any) => x.c), [ids[main.username]]);
  }
  assert.equal((await t.service<any>(`select count(*)::int n from public.students where student_code is null`))[0].n, 0, 'every student has a Clevermate ID');
  assert.equal((await t.service<any>(`select count(*)::int n from scheduler.students`))[0].n, 25, 'the engine sees all 25');
  assert.deepEqual((await t.service<any>(`select public.academy_config_json() -> 'morning' m`))[0].m, morningBefore, 'morning setting untouched');

  const again = (await t.service<any>(`select public.demo_seed($1, $2::jsonb) r`, [superA, JSON.stringify(payload)]))[0].r;
  assert.equal(again.students_created + again.students_updated + again.batches_changed, 0, 'a second run changes nothing');

  const gone = (await t.service<any>(`select public.demo_remove($1) r`, [superA]))[0].r;
  assert.equal(gone.ok, true, JSON.stringify(gone));
  assert.equal((await t.service<any>(`select count(*)::int n from public.students`))[0].n, 0);
});
