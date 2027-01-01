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
  assert.deepEqual(r.details.current, { category: 'state', fide_format: null, fide_rating: null });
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
