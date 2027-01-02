/**
 * Migration 20261231261000 (docs/PLAN_no_silent_overwrite_2027-01-01.md): two people, one record, in the forms after the student form.
 * For each form: different fields are both kept; the same field stops the second save, which then keeps nothing; the same value and a
 * repeated save are no conflict; without "seen" it is saved as before; a coach is refused. npm run test:db. Made-up names only.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, TestDb } from './harness';

let t: TestDb;
let admin: string, coach: string, pupil: string;
const one = async (sql: string, params: unknown[] = []) => Object.values((await t.service(sql, params))[0] ?? { x: undefined })[0] as any;
const j = (v: unknown) => JSON.stringify(v);

before(async () => {
  t = await createTestDb();
  admin = await t.createAccount({ role: 'admin' });
  coach = await t.createAccount({ role: 'coach' });
  pupil = await one(`insert into public.students (full_name, level) values ('Made Up Pupil', 4) returning id`);
});
after(async () => t.close());

// ───────────────────────────── shared ─────────────────────────────

test('what counts as the same value', async () => {
  // as the owner of the database: nobody else reaches app_private, the server neither
  const text = async (k: string, v: unknown) => (await t.db.query<{ x: string }>(`select app_private.form_field_text($1, $2::jsonb) x`, [k, j(v)])).rows[0].x;
  await assert.rejects(t.service(`select app_private.form_field_text('notes', '1'::jsonb)`), /permission denied/);
  for (const v of [null, '', '  ', []]) assert.equal(await text('notes', v), '', j(v));
  assert.equal(await text('position', 3), await text('position', '3'));
  assert.equal(await text('notes', ' two  words '), 'two words');
  assert.equal(await text('awards', ['medal', 'trophy']), await text('awards', ['trophy', 'medal', 'medal']));
  assert.notEqual(await text('daily_caps', [4, 2]), await text('daily_caps', [2, 4]), 'the limits of the days keep their order');
  assert.equal(await text('general_availability', { 0: [['17:00', '18:00']] }), await text('general_availability', { 0: [['17:00', '18:00']], 1: [] }));
  assert.equal(await text('times', { 2: [['09:00', '10:00']], 3: [] }), await text('times', { 2: [['09:00', '10:00']] }));
  assert.notEqual(await text('is_flex', false), await text('is_flex', true));
  assert.equal(await text('aliases', ['b \n c', 'a']), await text('aliases', ['A', 'B C']), 'stored in capitals');
  assert.equal(await text('engine_key', 'coach one'), 'COACH ONE');
  assert.notEqual(await text('notes', 'one'), await text('notes', 'ONE'));
});

// ───────────────────────────── 1. outside tournament results ─────────────────────────────

const newRecord = async (fields: object = {}) =>
  (await one(`select public.records_save($1, null, $2::jsonb)`, [admin, j({ student_id: pupil, tournament_name: 'Made Up Open', location: 'City A', category: 'fide', fide_format: 'rapid', fide_rating: '1200', position: '3', awards: ['medal'], ...fields })])).id as string;
const saveRecord = (id: string, fields: object, seen: object = {}, who = admin) =>
  one(`select public.records_save_checked($1, $2, $3::jsonb, $4::jsonb)`, [who, id, j(fields), j(seen)]);
const record = (id: string) => one(`select to_jsonb(r) from public.tournament_records r where id = $1`, [id]);

test('results: two people, two fields: both stay', async () => {
  const id = await newRecord();
  assert.equal((await saveRecord(id, { location: 'City B' }, { location: 'City A' })).ok, true);
  assert.equal((await saveRecord(id, { notes: 'Second person' }, { notes: null })).ok, true);
  const r = await record(id);
  assert.deepEqual([r.location, r.notes, r.position, r.awards], ['City B', 'Second person', 3, ['medal']]);
});

test('results: the same field: the second is stopped, sees the value of now, and nothing of that save is kept', async () => {
  const id = await newRecord();
  await saveRecord(id, { position: '2' }, { position: 3 });
  const r = await saveRecord(id, { position: '5', notes: 'Mine' }, { position: 3, notes: null });
  assert.deepEqual([r.ok, r.status, r.error, r.details], [false, 409, 'stale', { current: { position: 2 } }]);
  assert.deepEqual([(await record(id)).position, (await record(id)).notes], [2, null]);
  // the person has seen it and decides for their own value
  assert.equal((await saveRecord(id, { position: '5', notes: 'Mine' }, { position: 2, notes: null })).ok, true);
  assert.deepEqual([(await record(id)).position, (await record(id)).notes], [5, 'Mine']);
});

test('results: the same value, and the same save once more, are no conflict', async () => {
  const id = await newRecord();
  for (let i = 0; i < 2; i++)
    assert.equal((await saveRecord(id, { awards: ['trophy', 'medal'], tournament_name: 'Made  Up Cup ' }, { awards: ['medal'], tournament_name: 'Made Up Open' })).ok, true, `save ${i + 1}`);
  assert.deepEqual([(await record(id)).awards, (await record(id)).tournament_name], [['medal', 'trophy'], 'Made Up Cup']);
});

test('results: without "seen" it is saved as before (a window opened before the update)', async () => {
  const id = await newRecord();
  await saveRecord(id, { location: 'City B' }, { location: 'City A' });
  assert.equal((await saveRecord(id, { location: 'City C' })).ok, true);
  assert.equal((await record(id)).location, 'City C');
});

test('results: one takes the FIDE category away, the other changes the rating: a conflict, no mixture', async () => {
  const id = await newRecord();
  await saveRecord(id, { category: 'state', fide_format: '', fide_id: '', fide_rating: '' }, { category: 'fide', fide_format: 'rapid', fide_id: null, fide_rating: 1200 });
  const r = await saveRecord(id, { category: 'fide', fide_format: 'rapid', fide_id: '', fide_rating: '1300' }, { category: 'fide', fide_format: 'rapid', fide_id: null, fide_rating: 1200 });
  assert.equal(r.error, 'stale');
  assert.deepEqual(r.details.current, { category: 'state', fide_format: null, fide_id: null, fide_rating: null });
});

test('results: category and FIDE details are answered together, so "Use theirs" never makes a mixture', async () => {
  const seen = { category: 'fide', fide_format: 'rapid', fide_id: null, fide_rating: 1200 };
  const theirs = { category: 'fide', fide_format: 'rapid', fide_id: null, fide_rating: 1300 };
  // the other person corrected only the rating; this one takes the category away, or writes an ID
  for (const mine of [{ category: 'state', fide_format: '', fide_id: '', fide_rating: '' }, { category: 'fide', fide_format: 'rapid', fide_id: '12345678', fide_rating: '1200' }]) {
    const id = await newRecord();
    await saveRecord(id, { category: 'fide', fide_format: 'rapid', fide_id: '', fide_rating: '1300' }, seen);
    const r = await saveRecord(id, { ...mine, notes: 'Mine' }, { ...seen, notes: null });
    assert.deepEqual([r.error, r.details.current], ['stale', theirs], j(mine));
  }
  // another field alone brings none of them
  const id = await newRecord();
  await saveRecord(id, { position: '2' }, { position: 3 });
  assert.deepEqual((await saveRecord(id, { category: 'fide', fide_format: 'rapid', fide_id: '', fide_rating: '1300', position: '5' }, { ...seen, position: 3 })).details.current, { position: 2 });
});

test('results: a refused link to an academy tournament keeps nothing of the save', async () => {
  const id = await newRecord();
  await assert.rejects(saveRecord(id, { location: 'City B', session_id: '00000000-0000-4000-8000-000000000001' }, { location: 'City A', session_id: null }), /not a tournament/);
  assert.equal((await record(id)).location, 'City A');
  assert.equal((await saveRecord(id, { session_id: '' }, { session_id: null })).ok, true, 'no tournament stays no tournament');
});

test('results: a deleted one says so, a coach is refused, nobody reaches the function from a browser', async () => {
  const id = await newRecord();
  await assert.rejects(saveRecord(id, { notes: 'x' }, {}, coach), /Admins only/);
  await one(`select public.records_delete($1, $2)`, [admin, id]);
  assert.equal((await saveRecord(id, { notes: 'x' }, { notes: null })).status, 404);
  await assert.rejects(t.as(admin, `select public.records_save_checked($1, $2, '{}'::jsonb, '{}'::jsonb)`, [admin, id]), /permission denied/);
});

// ───────────────────────────── 2. compensation requests ─────────────────────────────

const WEEK = { Tuesday: [{ start: '17:00', end: '19:00' }] };
let studentNo = 0;
const newRequest = async () => {
  const student = await one(`insert into public.students (full_name, level, joining_date, student_code, batch_type, assigned_coach_id) values ($1, 3, '2026-01-01', $2, 'G', $3) returning id`,
    [`Made Up Owed ${++studentNo}`, `NSOW${String(studentNo).padStart(4, '0')}`, coach]);
  const r = await one(`select public.compensation_request_create($1, $2, to_char(public.ist_today(), 'YYYY-MM'), 2, $3::jsonb, false, null)`, [admin, student, j(WEEK)]);
  assert.equal(r.ok, true, j(r));
  return r.request.id as string;
};
const saveRequest = (id: string, fields: object, seen: object = {}, who = admin) =>
  one(`select public.compensation_request_update_checked($1, $2, $3::jsonb, $4::jsonb)`, [who, id, j(fields), j(seen)]);
const request = (id: string) => one(`select to_jsonb(r) from public.compensation_requests r where id = $1`, [id]);

test('requests: two people, two fields: both stay, a value that is not sent is never written back', async () => {
  const id = await newRequest();
  assert.equal((await saveRequest(id, { count: 4 }, { count: 2 })).ok, true);
  assert.equal((await saveRequest(id, { note: 'Second person' }, { note: null })).ok, true);
  const r = await request(id);
  assert.deepEqual([r.requested_count, r.note, r.available_timings, r.sunday_override], [4, 'Second person', WEEK, false]);
});

test('requests: the same field stops the second save and nothing of it is kept; the same value is no conflict', async () => {
  const id = await newRequest();
  await saveRequest(id, { count: 4 }, { count: 2 });
  const r = await saveRequest(id, { count: 5, note: 'Mine' }, { count: 2, note: null });
  assert.deepEqual([r.status, r.error, r.details], [409, 'stale', { current: { count: 4 } }]);
  assert.deepEqual([(await request(id)).requested_count, (await request(id)).note], [4, null]);
  assert.equal((await saveRequest(id, { count: 4 }, { count: 2 })).ok, true, 'the same Save once more');
  const times = { Sunday: [{ start: '10:00', end: '12:00' }], Tuesday: WEEK.Tuesday };
  await saveRequest(id, { windows: times, sunday_override: true }, { windows: WEEK, sunday_override: false });
  const s = await saveRequest(id, { windows: { Monday: [{ start: '17:00', end: '18:00' }] }, sunday_override: false }, { windows: WEEK, sunday_override: false });
  assert.deepEqual(s.details.current, { windows: times, sunday_override: true }, 'the times and the override come together');
  // the other person changed only the times, this one adds Sunday: both halves come, or "Use theirs" would keep an override without a time
  const other = await newRequest(), monday = { Monday: [{ start: '17:00', end: '18:00' }] };
  await saveRequest(other, { windows: monday, sunday_override: false }, { windows: WEEK, sunday_override: false });
  const o = await saveRequest(other, { windows: times, sunday_override: true }, { windows: WEEK, sunday_override: false });
  assert.deepEqual(o.details.current, { windows: monday, sunday_override: false });
});

test('requests: nothing changed writes nothing; the older rules still answer; a coach is refused', async () => {
  const id = await newRequest();
  const audits = () => one(`select count(*)::int from public.audit_logs where target_id = $1 and action = 'compensation_request.updated'`, [id]);
  const before = (await request(id)).updated_at;
  assert.equal((await saveRequest(id, {}, {})).request.id, id);
  assert.deepEqual([(await request(id)).updated_at, await audits()], [before, 0]);
  await assert.rejects(saveRequest(id, { count: 11 }, { count: 2 }), /1 to 10/);
  await assert.rejects(saveRequest(id, { count: 3 }, {}, coach), /Admins only/);
  await one(`select public.compensation_request_cancel($1, $2, 'Made up reason')`, [admin, id]);
  assert.equal((await saveRequest(id, { count: 3 }, { count: 9 })).error, 'conflict', 'cancelled comes before "stale"');
  assert.equal((await saveRequest('00000000-0000-4000-8000-000000000001', { count: 3 })).status, 404);
  await assert.rejects(t.as(admin, `select public.compensation_request_update_checked($1, $2, '{}'::jsonb, '{}'::jsonb)`, [admin, id]), /permission denied/);
});

// ───────────────────────────── 3. coach rules ─────────────────────────────

const DAY = { 0: [['17:00', '20:00']] };
const newCoach = async () => {
  const id = await t.createAccount({ role: 'coach' });
  assert.equal((await one(`select public.coach_rules_save($1, $2, $3::jsonb, '{}'::jsonb)`, [admin, id, j({ monthly_max: 40, general_availability: DAY, preferred_availability: {}, aliases: ['OLD NAME'] })])).ok, true);
  return id;
};
const saveRules = (id: string, fields: object, seen: object = {}, limits: object = {}, who = admin) =>
  one(`select public.coach_rules_save_checked($1, $2, $3::jsonb, $4::jsonb, $5::jsonb)`, [who, id, j(fields), j(limits), j(seen)]);
const rules = (id: string) => one(`select to_jsonb(c) from public.coach_scheduling c where profile_id = $1`, [id]);

test('coach rules: different fields are both kept, also a limit and a FIDE rating', async () => {
  const id = await newCoach();
  assert.equal((await saveRules(id, { monthly_max: 50 }, { monthly_max: 40 })).ok, true);
  assert.equal((await saveRules(id, { special_comments: 'Second person', fide_rapid: 1500 }, { special_comments: '', fide_rapid: null, max_per_week: null }, { max_per_week: 12 })).ok, true);
  const r = await rules(id);
  assert.deepEqual([r.monthly_max, r.special_comments, r.max_per_week, r.aliases], [50, 'Second person', 12, ['OLD NAME']]);
  assert.equal(await one(`select fide_rapid::int from public.profiles where id = $1`, [id]), 1500);
});

test('coach rules: the same rule, limit or rating stops the second save; nothing of it is kept', async () => {
  const id = await newCoach();
  await saveRules(id, { monthly_max: 50, fide_blitz: 1400 }, { monthly_max: 40, fide_blitz: null, max_in_a_row: null }, { max_in_a_row: 3 });
  const r = await saveRules(id, { monthly_max: 60, fide_blitz: 1450, is_flex: true }, { monthly_max: 40, fide_blitz: null, max_in_a_row: null, is_flex: false }, { max_in_a_row: 4 });
  assert.deepEqual([r.status, r.error, r.details], [409, 'stale', { current: { monthly_max: 50, fide_blitz: 1400, max_in_a_row: 3 } }]);
  const now = await rules(id);
  assert.deepEqual([now.monthly_max, now.max_in_a_row, now.is_flex], [50, 3, false]);
});

test('coach rules: the coach changed their own free times meanwhile: the Admin is asked first', async () => {
  const id = await newCoach();
  const own = { 0: [['17:00', '19:00']], 2: [['17:00', '20:00']] };
  assert.equal((await one(`select public.coach_own_availability_save($1, $2::jsonb)`, [id, j(own)])).ok, true);
  const seen = { general_availability: (DAY as object), preferred_availability: {} };
  const r = await saveRules(id, { general_availability: { 0: [['18:00', '20:00']] }, preferred_availability: {} }, seen);
  assert.equal(r.error, 'stale');
  assert.deepEqual(Object.keys(r.details.current), ['general_availability']);
  assert.equal((await saveRules(id, { monthly_max: 45 }, { monthly_max: 40 })).ok, true, 'another rule can be saved all the same');
  // only the preferred times: checked against the hours of now, which stay the coach's
  assert.equal((await saveRules(id, { preferred_availability: { 2: [['17:00', '18:00']] } }, { preferred_availability: {} })).ok, true);
  assert.deepEqual((await rules(id)).general_availability[2], [['17:00', '20:00']]);
  assert.equal((await saveRules(id, { preferred_availability: { 4: [['17:00', '18:00']] } }, { preferred_availability: { 2: [['17:00', '18:00']] } })).error, 'invalid_input');
});

test('coach rules: the same values in another writing are no conflict; without "seen" as before; a coach is refused', async () => {
  const id = await newCoach();
  const fields = { aliases: ['new name', 'OLD NAME'], daily_caps: [3, 3, 3, 3, 3, 3, 0], general_availability: { 0: [['17:00', '20:00']], 1: [], 6: [] }, preferred_availability: {} };
  for (let i = 0; i < 2; i++)
    assert.equal((await saveRules(id, fields, { aliases: ['OLD NAME'], daily_caps: [4, 4, 4, 4, 4, 5, 2], general_availability: {}, preferred_availability: {} })).ok, true, `save ${i + 1}`);
  assert.equal((await saveRules(id, { monthly_max: 70 })).ok, true);
  await assert.rejects(saveRules(id, { monthly_max: 80 }, {}, {}, coach), /Admins only/);
  await assert.rejects(t.as(admin, `select public.coach_rules_save_checked($1, $2, '{}'::jsonb, '{}'::jsonb, '{}'::jsonb)`, [admin, id]), /permission denied/);
});

// ───────────────────────────── 3b. the coach's own free times ─────────────────────────────

const saveOwn = (id: string, hours: object, seen: object = {}) =>
  one(`select public.coach_own_availability_save_checked($1, $2::jsonb, $3::jsonb)`, [id, j(hours), j(seen)]);
const ownAudits = (id: string) => one(`select count(*)::int from public.audit_logs where target_id = $1 and action = 'coach.scheduling_updated' and metadata ->> 'self' = 'true'`, [id]);

test('own hours: an Admin changed them meanwhile: the coach is asked first, sees only the hours, and nothing is written', async () => {
  const id = await newCoach();
  const admins = { 0: [['17:00', '21:00']] }, mine = { 0: [['17:00', '20:00']], 2: [['18:00', '20:00']] };
  assert.equal((await saveRules(id, { general_availability: admins, preferred_availability: {}, special_comments: 'Only for Admins' }, { general_availability: DAY, preferred_availability: {} })).ok, true);
  // other names in "seen" are not compared and never answered
  const r = await saveOwn(id, mine, { general_availability: DAY, special_comments: 'guess', monthly_max: 1 });
  assert.deepEqual([r.ok, r.status, r.error, Object.keys(r.details.current)], [false, 409, 'stale', ['general_availability']]);
  assert.deepEqual(r.details.current.general_availability[0], [['17:00', '21:00']]);
  assert.deepEqual([(await rules(id)).general_availability[2], await ownAudits(id)], [[], 0]);
  // the coach has seen them and decides for their own
  assert.equal((await saveOwn(id, mine, { general_availability: r.details.current.general_availability })).ok, true);
  assert.deepEqual([(await rules(id)).general_availability[2], await ownAudits(id)], [[['18:00', '20:00']], 1]);
});

test('own hours: another rule changed, the same hours, and the same save once more, are no conflict', async () => {
  const id = await newCoach();
  const mine = { 0: [['17:00', '20:00']], 2: [['18:00', '20:00']] };
  await saveRules(id, { monthly_max: 55 }, { monthly_max: 40 });
  const first = await saveOwn(id, mine, { general_availability: DAY });
  assert.deepEqual([first.ok, first.changed], [true, true]);
  const again = await saveOwn(id, { ...mine, 1: [] }, { general_availability: DAY });
  assert.deepEqual([again.ok, again.changed, await ownAudits(id)], [true, false, 1]);
  const second = await saveOwn(id, { 0: [['17:00', '20:00']] }, { general_availability: first.general_availability });
  assert.deepEqual([second.ok, second.changed], [true, true], 'the card goes on from the answer of the last save');
  assert.equal((await rules(id)).monthly_max, 55);
});

test('own hours: without "seen" as before; no rules yet; a paused coach and an Admin are refused, not asked', async () => {
  const id = await newCoach();
  assert.equal((await saveOwn(id, { 3: [['17:00', '19:00']] })).ok, true);
  const fresh = await t.createAccount({ role: 'coach' });
  await one(`delete from public.coach_scheduling where profile_id = $1`, [fresh]);
  assert.equal((await saveOwn(fresh, DAY, { general_availability: {} })).ok, true);
  assert.equal((await saveOwn(fresh, { 1: [['17:00', '19:00']] }, { general_availability: {} })).error, 'stale', 'empty hours were seen, others are there now');
  await one(`update public.coach_profiles set coach_status = 'inactive' where user_id = $1`, [id]);
  assert.equal((await saveOwn(id, DAY, { general_availability: {} })).status, 403);
  assert.equal((await saveOwn(admin, DAY, { general_availability: {} })).status, 403);
  await assert.rejects(t.as(id, `select public.coach_own_availability_save_checked($1, '{}'::jsonb, '{}'::jsonb)`, [id]), /permission denied/);
});

// ───────────────────────────── 4. accounts ─────────────────────────────

const newAccount = async () => {
  const id = await t.createAccount({ role: 'coach' });
  await one(`update public.profiles set phone = '1111111', contact_email = 'one@example.test', availability = 'Old note' where id = $1`, [id]);
  await one(`update public.coach_profiles set specialization = 'Endgames', experience = '5 years' where user_id = $1`, [id]);
  return id;
};
const saveAccount = (who: string, id: string, fields: object, seen: object = {}) =>
  one(`select public.account_save_checked($1, $2, $3::jsonb, $4::jsonb)`, [who, id, j(fields), j(seen)]);
const account = (id: string) => one(`select to_jsonb(p) || jsonb_build_object('specialization', c.specialization, 'experience', c.experience, 'coach_status', c.coach_status)
  from public.profiles p left join public.coach_profiles c on c.user_id = p.id where p.id = $1`, [id]);

test('accounts: an Admin and the person change different details: all are kept, in both tables', async () => {
  const id = await newAccount();
  assert.equal((await saveAccount(admin, id, { full_name: 'Made Up Name', specialization: 'Openings' }, { full_name: 'x', specialization: 'Endgames' })).error, 'stale', 'the name was another one');
  const name = (await account(id)).full_name;
  assert.equal((await saveAccount(admin, id, { full_name: 'Made Up Name', specialization: 'Openings' }, { full_name: name, specialization: 'Endgames' })).ok, true);
  assert.equal((await saveAccount(id, id, { phone: '2222222', experience: '6 years' }, { phone: '1111111', experience: '5 years' })).ok, true);
  const a = await account(id);
  assert.deepEqual([a.full_name, a.specialization, a.phone, a.experience, a.availability, a.contact_email], ['Made Up Name', 'Openings', '2222222', '6 years', 'Old note', 'one@example.test']);
});

test('accounts: the same detail stops the second save, also its changed status; an emptied box counts as a change', async () => {
  const id = await newAccount();
  await saveAccount(id, id, { phone: '2222222' }, { phone: '1111111' });
  const r = await saveAccount(admin, id, { phone: '3333333', availability: 'Mine', account_status: 'inactive' }, { phone: '1111111', availability: 'Old note' });
  assert.deepEqual([r.status, r.error, r.details], [409, 'stale', { current: { phone: '2222222' } }]);
  let a = await account(id);
  assert.deepEqual([a.phone, a.availability, a.account_status], ['2222222', 'Old note', 'active']);
  assert.equal((await saveAccount(admin, id, { contact_email: null }, { contact_email: 'one@example.test' })).ok, true);
  const e = await saveAccount(id, id, { contact_email: 'two@example.test' }, { contact_email: 'one@example.test' });
  assert.deepEqual(e.details, { current: { contact_email: null } });
  assert.equal((await saveAccount(admin, id, { contact_email: null }, { contact_email: 'one@example.test' })).ok, true, 'the same Save once more');
  assert.equal((await saveAccount(admin, id, { phone: '4444444' })).ok, true, 'without "seen" as before');
  a = await account(id);
  assert.deepEqual([a.phone, a.contact_email], ['4444444', null]);
});

test('accounts: who may save what; the guards of the owner and of the last Super Admin keep their words', async () => {
  const id = await newAccount();
  const boss = await t.createAccount({ role: 'super_admin' });
  const refused = (who: string, target: string, fields: object, why: RegExp) => assert.rejects(saveAccount(who, target, fields), why, j(fields));
  await refused(coach, id, { phone: '9' }, /Admins only/);
  await refused(id, id, { full_name: 'Another' }, /Admins only/);
  await refused(id, id, { coach_status: 'inactive' }, /Admins only/);
  await refused(admin, boss, { phone: '9' }, /Only a Super Admin can manage|Nobody else can change it/);
  await refused(admin, id, { role: 'admin' }, /Only a Super Admin can change roles/);
  await refused(boss, boss, { account_status: 'inactive' }, /own account|permanent|last active/);
  await refused(admin, admin, { specialization: 'x' }, /no coach profile/);
  const off = await t.createAccount({ role: 'coach' });
  await one(`update public.profiles set account_status = 'inactive' where id = $1`, [off]);
  await refused(off, off, { phone: '9' }, /Not authorized/);
  assert.equal((await saveAccount(admin, '00000000-0000-4000-8000-000000000001', { phone: '9' })).status, 404);
  assert.equal((await saveAccount(admin, id, { role: 'coach', account_status: 'inactive', coach_status: 'inactive' })).ok, true, 'the same role is no role change');
  const a = await account(id);
  assert.deepEqual([a.role, a.account_status, a.coach_status], ['coach', 'inactive', 'inactive']);
  await assert.rejects(t.as(admin, `select public.account_save_checked($1, $2, '{}'::jsonb, '{}'::jsonb)`, [admin, id]), /permission denied/);
});

// ───────────────────────────── 5. class logs ─────────────────────────────

let pupils: string[], topicIds: string[];
/** A saved class of the coach: one linked student, one topic. The browser calls the function itself, so every save runs as the person. */
const newClass = async (owner = coach, fields: object = {}) => {
  pupils ??= [pupil, await one(`insert into public.students (full_name, level) values ('Second Made Up', 4) returning id`), await one(`insert into public.students (full_name, level) values ('Third Made Up', 4) returning id`)];
  topicIds ??= (await t.service(`select id from public.curriculum_topics where deleted_at is null and not is_other order by level_number, position limit 3`)).map((r) => r.id);
  const row = { work_date: '2027-01-04', start_time: '06:00 PM', end_time: '07:00 PM', class_name: 'Made Up Pupil', topic: 'Old text', homework: 'Page 1', notes: 'Own note', ...fields };
  const id = (await t.as(owner, `insert into public.batches (user_id, ${Object.keys(row).join(', ')}) values ($1, ${Object.keys(row).map((_, i) => `$${i + 2}`).join(', ')}) returning id`, [owner, ...Object.values(row)]))[0].id as string;
  const r = await saveClass(id, { student_ids: [pupils[0]], topics: [topic(0)] }, {}, owner);
  assert.equal(r.ok, true, j(r));
  return id;
};
const topic = (n: number, finished = true) => ({ topic_id: topicIds[n], finished });
const saveClass = async (id: string, fields: object, seen: object = {}, who = coach) =>
  (await t.as(who, `select public.class_log_save_checked($1, $2::jsonb, $3::jsonb) r`, [id, j(fields), j(seen)]))[0].r;
/** The whole class: row, students, topics. */
const classOf = (id: string) => one(`select to_jsonb(b) || jsonb_build_object(
    'student_ids', (select coalesce(jsonb_agg(s.student_id), '[]'::jsonb) from public.batch_students s where s.batch_id = b.id),
    'topics', (select coalesce(jsonb_agg(coalesce(x.topic_id::text, x.name) || case when x.finished then '' else ' (continuing)' end order by x.position), '[]'::jsonb) from public.batch_topics x where x.batch_id = b.id))
  from public.batches b where b.id = $1`, [id]);

test('class logs: the coach and an Admin change different things: all stay, also what the form never shows', async () => {
  const id = await newClass();
  const first = await saveClass(id, { homework: 'Page 2', topics: [topic(0, false), { name: 'Made up topic' }] }, { homework: 'Page 1', topics: [topic(0)] });
  assert.deepEqual([first.ok, first.class.homework, 'deleted_at' in first.class], [true, 'Page 2', false]);
  const second = await saveClass(id, { class_status: 'completed', class_name: 'Made Up Pupil, Second Made Up', student_ids: [pupils[0], pupils[1]] },
    { class_status: 'scheduled', class_name: 'Made Up Pupil', student_ids: [pupils[0]] }, admin);
  assert.deepEqual([second.ok, second.class.homework, second.class.class_status], [true, 'Page 2', 'completed'], 'the answer is the class as it is now, with the other change');
  const c = await classOf(id);
  assert.deepEqual([c.homework, c.class_status, c.class_name, c.notes, c.topics], ['Page 2', 'completed', 'Made Up Pupil, Second Made Up', 'Own note', [`${topicIds[0]} (continuing)`, 'Made up topic']]);
  assert.deepEqual([...c.student_ids].sort(), [pupils[0], pupils[1]].sort());
  assert.match(c.topic, /\(continuing\), Made up topic$/, 'the text of the topics follows');
});

test('class logs: a conflict in the class, its students or its topics keeps nothing of all three', async () => {
  const id = await newClass();
  const seen = { homework: 'Page 1', class_name: 'Made Up Pupil', student_ids: [pupils[0]], topics: [topic(0)], class_status: 'scheduled' };
  await saveClass(id, { homework: 'Admin', student_ids: [pupils[1]], topics: [topic(1)] }, {}, admin);
  const before = await classOf(id);
  const same = { homework: 'Admin', student_ids: [pupils[1]], topics: [topic(1)] };
  for (const [field, mine] of Object.entries({ homework: 'Mine', student_ids: [pupils[2]], topics: [topic(2)] })) {
    const r = await saveClass(id, { ...same, class_status: 'completed', [field]: mine }, seen);
    assert.deepEqual([r.ok, r.status, r.error, Object.keys(r.details.current)], [false, 409, 'stale', [field]], field);
    assert.deepEqual(await classOf(id), before, `${field}: nothing was written`);
    // the names behind the ids, for the question in the form
    assert.deepEqual(r.details.students, field === 'student_ids' ? [{ student_id: pupils[1], typed_name: 'Second Made Up' }] : undefined);
    assert.deepEqual(r.details.topics?.map((x: any) => [x.topic_id, x.kind, x.finished]), field === 'topics' ? [[topicIds[1], 'curriculum', true]] : undefined);
  }
  // "Keep mine": the coach has seen the values of now
  assert.equal((await saveClass(id, { homework: 'Mine', topics: [topic(2)] }, { homework: 'Admin', topics: [topic(1)] })).ok, true);
  const c = await classOf(id);
  assert.deepEqual([c.homework, c.topics, c.student_ids], ['Mine', [topicIds[2]], [pupils[1]]]);
});

test('class logs: two that belong together are answered together, so "Use theirs" never makes a mixture', async () => {
  const stale = async (id: string, theirs: object, mine: object, seen: object) => {
    assert.equal((await saveClass(id, theirs, {}, admin)).ok, true);
    const r = await saveClass(id, mine, seen);
    assert.equal(r.error, 'stale', j(r));
    return r.details;
  };
  // the Admin moved the start, the coach the end
  let d = await stale(await newClass(), { start_time: '05:00 PM' }, { start_time: '06:00 PM', end_time: '08:00 PM' }, { start_time: '06:00 PM', end_time: '07:00 PM' });
  assert.deepEqual(d.current, { start_time: '05:00 PM', end_time: '07:00 PM' });
  // the Admin wrote homework, the coach made it a demo class (which has none)
  d = await stale(await newClass(), { homework: 'Theirs' }, { class_type: 'demo', homework: '' }, { class_type: 'general', homework: 'Page 1' });
  assert.deepEqual(d.current, { class_type: 'general', homework: 'Theirs' });
  // the Admin's save linked another student without a new name text, the coach changed the students
  d = await stale(await newClass(), { student_ids: [pupils[0], pupils[1]] }, { class_name: 'Third Made Up', student_ids: [pupils[2]] }, { class_name: 'Made Up Pupil', student_ids: [pupils[0]] });
  assert.equal(d.current.class_name, 'Made Up Pupil');
  assert.deepEqual([...d.current.student_ids].sort(), [pupils[0], pupils[1]].sort());
  assert.equal(d.students.length, 2);
  // a half that was not sent is not answered
  assert.deepEqual((await stale(await newClass(), { homework: 'Theirs' }, { homework: 'Mine' }, { homework: 'Page 1' })).current, { homework: 'Theirs' });
});

test('class logs: the same Save once more (a lost answer) and the same values are no conflict; nothing changed writes nothing', async () => {
  const id = await newClass();
  const mine = { homework: ' Page  9 ', student_ids: [pupils[1], pupils[0]], topics: [{ name: '  Two   words ' }, { ...topic(1), description: '' }] };
  const seen = { homework: 'Page 1', student_ids: [pupils[0]], topics: [topic(0)] };
  for (let i = 0; i < 2; i++) assert.equal((await saveClass(id, mine, seen)).ok, true, `save ${i + 1}`);
  assert.equal((await saveClass(id, { ...mine, student_ids: [pupils[0], pupils[1]] }, seen, admin)).ok, true, 'somebody else with the same values, the students in another order');
  const before = await classOf(id);
  assert.deepEqual(before.topics, ['Two words', topicIds[1]]);
  assert.equal((await saveClass(id, {}, {})).class.homework, before.homework);
  assert.deepEqual(await classOf(id), before, 'also updated_at');
});

test('class logs: a refused student or topic keeps nothing of the save; without "seen" it is saved as before', async () => {
  const id = await newClass();
  const before = await classOf(id);
  const nobody = '00000000-0000-4000-8000-000000000001';
  await assert.rejects(saveClass(id, { homework: 'x', topics: [topic(1)], student_ids: [nobody] }, { homework: 'Page 1' }), /does not exist/);
  await assert.rejects(saveClass(id, { homework: 'x', topics: [{ topic_id: nobody }] }), /no longer in the curriculum/);
  await assert.rejects(saveClass(id, { student_ids: null }), /must be a list/);
  await assert.rejects(saveClass(id, { end_time: '05:00 PM', start_time: '06:00 PM' }), /end time must be after/);
  assert.deepEqual(await classOf(id), before);
  assert.equal((await saveClass(id, { homework: 'Page 7' })).ok, true);
  assert.equal((await classOf(id)).homework, 'Page 7');
});

test('class logs: a deleted one is never "saved"; its coach, its deletion and its date of creation cannot be changed here', async () => {
  const id = await newClass();
  const other = await t.createAccount({ role: 'coach' });
  const old = await classOf(id);
  assert.equal((await saveClass(id, { user_id: other, deleted_at: '2027-01-01', created_at: '2020-01-01', id: other }, {}, admin)).ok, true, 'left out, as if not sent');
  assert.deepEqual(await classOf(id), old);
  await one(`update public.batches set deleted_at = now() where id = $1`, [id]);
  for (const who of [coach, admin]) {
    const r = await saveClass(id, { homework: 'x' }, { homework: 'Page 1' }, who);
    assert.deepEqual([r.ok, r.status, r.error], [false, 404, 'not_found']);
  }
  assert.equal((await saveClass('00000000-0000-4000-8000-000000000001', { homework: 'x' })).status, 404, 'never makes a class');
  assert.equal((await classOf(id)).homework, 'Page 1');
});

test('class logs: another coach, a switched-off account and a visitor are refused; the audit row names the person', async () => {
  const id = await newClass();
  const other = await t.createAccount({ role: 'coach' });
  await assert.rejects(saveClass(id, { homework: 'x' }, {}, other), /your own classes/);
  await assert.rejects(saveClass(id, {}, { homework: 'a guess' }, other), /your own classes/, 'no reading either');
  await assert.rejects(t.anon(`select public.class_log_save_checked($1, '{}'::jsonb, '{}'::jsonb)`, [id]), /permission denied/);
  await assert.rejects(one(`select public.class_log_save_checked($1, '{}'::jsonb, '{}'::jsonb)`, [id]), /Not authorized/, 'the server has nobody to ask for');
  await saveClass(id, { homework: 'By the Admin', student_ids: [pupils[1]] }, {}, admin);
  const rows = await t.service(`select action, metadata -> 'fields' as fields from public.audit_logs where target_id = $1 and actor_user_id = $2 order by id`, [id, admin]);
  assert.deepEqual(rows, [{ action: 'class.update', fields: ['homework'] }, { action: 'class_log.students_linked', fields: null }]);
  await one(`update public.profiles set account_status = 'inactive' where id = $1`, [other]);
  const own = await newClass(admin);
  await assert.rejects(saveClass(own, { homework: 'x' }, {}, other), /Not authorized/);
});
