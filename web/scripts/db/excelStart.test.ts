/**
 * Excel start, steps 3 and 4 (docs/PLAN_excel_start_2026-12-21.md) — npm run test:db
 * The check saves nothing; Save writes people, questions and seats in one transaction; an answered card releases its classes;
 * a date of birth never leaves the database except to the server's own matching; coaches and browsers are refused.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, TestDb } from './harness';

let t: TestDb;
let admin: string, coach: string, known: string;
const FREE = { 0: [['17:00', '20:00']] };
const one = async (sql: string, params: unknown[] = []) => Object.values((await t.service(sql, params))[0])[0] as any;
const save = (plan: unknown, dry = false, who = admin) => one(`select public.excel_start_save($1, $2::jsonb, $3)`, [who, JSON.stringify(plan), dry]);
const list = () => one(`select public.excel_questions_list($1)`, [admin]);
const answer = (id: string, a: string, person: string | null = null) => one(`select public.excel_question_answer($1, $2, $3, $4)`, [admin, id, a, person]);
const ready = (id: string) => one(`select public.excel_seats_ready($1, $2)`, [admin, id]);
const count = (table: string) => one(`select count(*)::int from ${table}`);
const student = (key: string, name: string, extra = {}) => ({ key, kind: 'student', action: 'new', person: { name, level: 2, batch_type: 'G', ...extra } });
const seat = (date: string, s: string, c: string) => ({ date, start: '17:00', student: s, coach: c, coach_name: 'Coach Made Up' });

before(async () => {
  t = await createTestDb();
  await t.db.exec(`create or replace function public.att_today() returns date language sql stable as $$ select date '2026-03-15' $$`);
  admin = await t.createAccount({ role: 'admin' });
  coach = await t.createAccount({ role: 'coach', username: 'made_up', fullName: 'Coach Made Up' });
  known = (await one(`select public.student_save($1, null, $2::jsonb)`, [admin, JSON.stringify({ full_name: 'Kavi Demo', level: 3, batch_type: 'G', availability: FREE })])).id;
  assert.ok(known);
});
after(async () => t.close());

const plan = () => ({
  month: '2026-03', file_name: 'start.xlsx', publish: true,
  people: [
    student('s1', 'Arun Demo', { id: 'DEMO01', dob: '2015-02-03', monthly_classes: 4, free: FREE }),
    { key: 's2', kind: 'student', action: 'ask', why: 'Same name, no ID.', candidates: [known], person: { name: 'Kavi Demo', level: 4, batch_type: 'G', dob: '2014-01-01' } },
    { key: 'c1', kind: 'coach', action: 'same', id: coach, person: { name: 'Coach Made Up', levels: [2, 4], dob: '1990-04-12', designation: 'Coach', free: FREE } },
  ],
  seats: [seat('2026-03-04', 's1', 'c1'), seat('2026-03-04', 's2', 'c1'), seat('2026-03-11', 's2', 'c1')],
});

test('the check does the same work and saves nothing', async () => {
  const before = [await count('public.students'), await count('public.audit_logs'), await count('public.coach_level_priority')];
  const r = await save(plan(), true);
  assert.deepEqual([r.clean, r.errors, r.seats, r.questions], [true, [], 3, 1]);
  assert.deepEqual([await count('public.students'), await count('public.audit_logs'), await count('public.coach_level_priority')], before);
  assert.equal(await count('public.excel_imports'), 0);
});

test('one person that cannot be saved stops everything, and says who', async () => {
  const p = plan();
  p.people.push(student('s9', 'No Type Demo', { batch_type: null }), student('s8', 'Bad Id Demo', { id: 'DEMO/01' }));
  const r = await save(p);
  assert.equal(r.clean, false);
  assert.deepEqual(r.errors.map((e: any) => e.key), ['s9', 's8']);
  assert.match(r.errors[0].text, /batch type is missing/);
  assert.match(r.errors[1].text, /an ID only letters/);
  assert.equal(await one(`select count(*)::int from public.students where full_name = 'Arun Demo'`), 0);
});

let imp: string;
test('Save: person, private birthday, levels at the end of the list, one audit row; nothing private in the card', async () => {
  const r = await save(plan());
  assert.equal(r.clean, true);
  imp = r.import_id;
  // a new student gets the academy's own ID; the file's ID is kept as an old ID (owner 2026-12-22)
  const [s] = await t.service(`select s.student_code, s.previous_codes, s.monthly_classes, s.availability, s.joining_date::text jd, c.date_of_birth::text dob from public.students s join public.student_contacts c on c.student_id = s.id where s.full_name = 'Arun Demo'`);
  assert.deepEqual([s.student_code, s.previous_codes, s.monthly_classes, s.jd, s.dob], ['CMG2001', ['DEMO01'], 4, '2026-03-01', '2015-02-03']);
  assert.deepEqual(s.availability['0'], [['17:00', '20:00']]);
  assert.equal(await one(`select count(*)::int from public.coach_level_priority where profile_id = $1 and level in (2, 4)`, [coach]), 2);
  assert.equal(await one(`select count(*)::int from public.audit_logs where action = 'excel_start.saved'`), 1);
  assert.equal(await one(`select count(*)::int from public.audit_logs where metadata::text like '%2015-02-03%' or metadata::text like '%1990-04-12%'`), 0, 'no birthday in the audit');
  const l = await list();
  assert.deepEqual([l.questions.length, l.questions[0].seats, l.questions[0].person.has_dob, l.questions[0].candidates[0].name], [1, 2, true, 'Kavi Demo']);
  assert.deepEqual(l.questions[0].person.classes, [{ weekday: 2, start: '17:00', coach: 'Coach Made Up' }]);
  assert.doesNotMatch(JSON.stringify(l), /2014-01-01/);
  assert.deepEqual([l.waiting.length, l.waiting[0].seats], [1, 1]);
  assert.equal(await one(`select public.excel_questions_count($1)`, [admin]), 2);
});

test('the classes that are clear go first; an answered card releases the rest; an answer counts once', async () => {
  const a = await ready(imp);
  assert.deepEqual(a.seats.map((x: any) => [x.n, x.student_id, x.date]), [[1, 'CMG2001', '2026-03-04']]);
  assert.equal(a.seats[0].coach, await one(`select engine_key from public.coach_scheduling where profile_id = $1`, [coach]));
  assert.equal((await one(`select public.excel_seats_placed($1, $2, '{1}')`, [admin, imp])).left, 2);
  const q = (await list()).questions[0].id;
  assert.equal((await answer(q, 'same', coach)).status, 422, 'only one of the people on the card');
  const r = await answer(q, 'same', known);
  assert.deepEqual([r.ok, r.person_id, r.month], [true, known, '2026-03']);
  assert.equal(await one(`select level from public.students where id = $1`, [known]), 4);
  assert.deepEqual(await one(`select person from public.excel_questions where id = $1`, [q]), {}, 'the birthday is not kept in the card');
  assert.equal((await answer(q, 'new')).status, 409);
  assert.deepEqual((await ready(imp)).seats.map((x: any) => x.n), [2, 3]);
  await one(`select public.excel_seats_placed($1, $2, '{2,3}')`, [admin, imp]);
  assert.deepEqual(await list(), { questions: [], waiting: [] });
});

test('left out: the classes go too; a new person; close gives the rest up', async () => {
  const ask = (key: string, name: string) => ({ ...student(key, name), action: 'ask', why: 'Close name.', candidates: [known] });
  const r = await save({ month: '2026-04', people: [ask('a', 'Kavya Demo'), ask('b', 'Kavin Demo'), ask('c', 'Kavit Demo'), { key: 'c1', kind: 'coach', action: 'same', id: coach, person: { name: 'x' } }],
    seats: ['a', 'b', 'c'].map((k) => seat('2026-04-01', k, 'c1')) });
  const id = Object.fromEntries((await list()).questions.map((q: any) => [q.name, q.id]));
  await answer(id['Kavya Demo'], 'left_out');
  const made = await answer(id['Kavin Demo'], 'new');
  assert.notEqual(made.person_id, known);
  assert.deepEqual((await ready(r.import_id)).seats.map((x: any) => x.n), [2]);
  assert.equal((await one(`select public.excel_import_close($1, $2)`, [admin, r.import_id])).ok, true);
  assert.deepEqual(await list(), { questions: [], waiting: [] });
  assert.equal(await one(`select count(*)::int from public.students where full_name = 'Kavin Demo'`), 1, 'who was saved stays');
});

test('a known student keeps what the file does not say; free times outside the hours are a note', async () => {
  const r = await save({ people: [{ key: 's', kind: 'student', action: 'same', id: known, person: { name: 'Kavi Demo', free: { 0: [['02:00', '03:00']] } } }] });
  assert.match(r.notes[0].text, /outside the academy/);
  assert.deepEqual((await t.service(`select level, batch_type from public.students where id = $1`, [known]))[0], { level: 4, batch_type: 'G' });
  const h = (await t.service(`select public.hhmm(opens) a, public.hhmm(closes) b from public.academy_hours where weekday = 0`))[0];
  const cut = await save({ people: [{ key: 's', kind: 'student', action: 'same', id: known, person: { name: 'Kavi Demo', free: { 0: [['06:00', '23:30']] } } }] });
  assert.ok(cut.notes.some((n: any) => /Free times of 1 person were cut/.test(n.text)));
  assert.deepEqual(await one(`select availability -> '0' from public.students where id = $1`, [known]), [[h.a, h.b]], 'the part inside the hours is kept');
});

test('a second upload of a month closes the first; a changed academy or a lost place refuses', async () => {
  const c1 = { key: 'c1', kind: 'coach', action: 'same', id: coach, person: { name: 'x' } };
  const ask = { ...student('a', 'Kavya Demo'), action: 'ask', candidates: [known] };
  const v1 = await save({ month: '2026-05', people: [ask, c1], seats: [seat('2026-05-04', 'a', 'c1')] });
  const v2 = await save({ month: '2026-05', people: [ask, c1], seats: [seat('2026-05-05', 'a', 'c1')] });
  assert.match(v2.notes[0].text, /1 open question of an earlier upload/);
  const l = await list();
  assert.deepEqual([l.questions.length, (await ready(v1.import_id)).total, (await ready(v2.import_id)).total], [1, 0, 1]);
  assert.equal((await save({ students_n: 1, people: [] })).status, 409);
  await one(`select public.excel_import_close($1, $2)`, [admin, v2.import_id]);
});

test('free times: a day that cannot be read keeps the old one; a person deleted for good leaves nothing', async () => {
  const id = (await one(`select public.student_save($1, null, $2::jsonb)`, [admin, JSON.stringify({ full_name: 'Zoya Demo', level: 2, batch_type: 'G', availability: { 0: [['17:00', '19:00']], 1: [['18:00', '20:00']] } })])).id;
  const r = await save({ people: [{ key: 's', kind: 'student', action: 'same', id, person: { name: 'Zoya Demo', free: { 0: [['17:00', '18:30'], ['18:00', '20:00']] }, free_unread: ['1'] } }] });
  assert.match(r.notes[0].text, /replace the ones in the app for: Zoya Demo/);
  const av = await one(`select availability from public.students where id = $1`, [id]);
  assert.deepEqual([av['0'], av['1'], av['2']], [[['17:00', '20:00']], [['18:00', '20:00']], []]);
  await save({ month: '2026-06', people: [{ key: 's', kind: 'student', action: 'same', id, person: { name: 'Zoya Demo' } }, { ...student('q', 'Zoya D'), action: 'ask', candidates: [id, known] }, { key: 'c', kind: 'coach', action: 'same', id: coach, person: { name: 'x' } }],
    seats: [seat('2026-06-01', 's', 'c')] });
  await t.service(`delete from public.students where id = $1`, [id]);
  const l = await list();
  assert.deepEqual([l.waiting.length, l.questions[0].candidates.map((c: any) => c.id)], [0, [known]]);
});

test('coaches and browsers are refused', async () => {
  for (const sql of [`select public.excel_people($1)`, `select public.excel_questions_list($1)`, `select public.excel_questions_count($1)`])
    await assert.rejects(t.service(sql, [coach]), /Admins only/);
  await assert.rejects(save({ people: [] }, false, coach), /Admins only/);
  for (const who of [coach, admin]) {
    await assert.rejects(t.as(who, `select * from public.excel_questions`), /permission denied/);
    await assert.rejects(t.as(who, `select public.excel_people('${admin}')`), /permission denied/);
  }
});
