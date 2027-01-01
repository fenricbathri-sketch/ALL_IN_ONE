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
  const text = (k: string, v: unknown) => one(`select app_private.form_field_text($1, $2::jsonb)`, [k, j(v)]);
  for (const v of [null, '', '  ', []]) assert.equal(await text('notes', v), '', j(v));
  assert.equal(await text('position', 3), await text('position', '3'));
  assert.equal(await text('notes', ' two  words '), 'two words');
  assert.equal(await text('awards', ['medal', 'trophy']), await text('awards', ['trophy', 'medal', 'medal']));
  assert.notEqual(await text('daily_caps', [4, 2]), await text('daily_caps', [2, 4]), 'the limits of the days keep their order');
  assert.equal(await text('general_availability', { 0: [['17:00', '18:00']] }), await text('general_availability', { 0: [['17:00', '18:00']], 1: [] }));
  assert.equal(await text('times', { 2: [['09:00', '10:00']], 3: [] }), await text('times', { 2: [['09:00', '10:00']] }));
  assert.notEqual(await text('is_flex', false), await text('is_flex', true));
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
