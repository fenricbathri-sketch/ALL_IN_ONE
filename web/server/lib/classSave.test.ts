/**
 * APP-01 (2026-12-23): a class log is shown as saved only when the database confirmed it. A lost connection, a lost reply
 * after the commit, a failed roster or topic write and a double click all end in exactly one complete class after a retry
 * with the same id, and never in "saved" while it was not.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from '../../src/lib/api';
import { CLASS_GROUPS, classAsSaved, saveClassChange, saveClassCore, SaveNotConfirmedError, type ClassSaveDeps } from '../../src/lib/classSave';
import { changedFields, startFrom } from '../../src/lib/formChanges';

type Row = Record<string, unknown>;

/** An in-memory stand-in for the batches table, the roster route and the topics route. */
function fakeDb() {
  const rows = new Map<string, Row>();
  const students = new Map<string, string[]>();
  const topics = new Map<string, string[]>();
  const fail = { update: '', insert: '', insertAfterCommit: '', students: '', topics: '', duplicateOnce: false };
  const net = () => { throw new TypeError('Failed to fetch'); };
  const deps: ClassSaveDeps = {
    async update(id, fields) {
      if (fail.update === 'net') net();
      if (fail.update) return { rows: 0, error: { message: fail.update, code: '42501' } };
      if (!rows.has(id)) return { rows: 0, error: null };
      rows.set(id, { ...rows.get(id), ...fields });
      return { rows: 1, error: null };
    },
    async insert(id, createdAt, fields) {
      if (fail.insert === 'net') net();
      if (fail.duplicateOnce) {            // another click saved the same class a moment earlier
        fail.duplicateOnce = false;
        rows.set(id, { id, created_at: createdAt, ...fields, note: 'first click' });
        return { error: { message: 'duplicate key value violates unique constraint "batches_pkey"', code: '23505' } };
      }
      if (rows.has(id)) return { error: { message: 'duplicate key', code: '23505' } };
      rows.set(id, { id, created_at: createdAt, ...fields });
      if (fail.insertAfterCommit === 'net') { fail.insertAfterCommit = ''; net(); }   // committed, the reply is lost
      return { error: null };
    },
    async putStudents(id, ids) {
      if (fail.students === 'net') net();
      if (fail.students) throw new Error(fail.students);
      students.set(id, ids);
    },
    async saveTopics(id, list) {
      if (fail.topics === 'net') net();
      if (fail.topics) throw new Error(fail.topics);
      topics.set(id, list.map((t) => t.name));
      return list.map((t) => t.name).join(', ');
    },
  };
  return { rows, students, topics, fail, deps };
}

const FIELDS = { user_id: 'u1', work_date: '2027-01-04', class_name: 'Test class', topic: '', updated_at: '2027-01-04T10:00:00Z' };
const ID = '11111111-1111-4111-8111-111111111111';
const TOPICS = [{ name: 'Forks' } as any];

test('offline before the commit: not shown as saved, nothing written, a retry saves it once', async () => {
  const db = fakeDb();
  db.fail.update = 'net';
  await assert.rejects(saveClassCore(db.deps, ID, '2027-01-04T10:00:00Z', FIELDS, ['S1'], TOPICS), (e: any) => {
    assert.ok(e instanceof SaveNotConfirmedError, 'a not-confirmed error, never a success');
    assert.equal(e.classId, ID);
    assert.match(e.message, /press Save again/);
    return true;
  });
  assert.equal(db.rows.size, 0);
  db.fail.update = '';
  const r = await saveClassCore(db.deps, ID, '2027-01-04T10:00:00Z', FIELDS, ['S1'], TOPICS);
  assert.equal(r.topic, 'Forks');
  assert.equal(db.rows.size, 1);
  assert.deepEqual(db.students.get(ID), ['S1']);
});

test('the reply is lost after the commit: the retry with the same id updates, exactly one class', async () => {
  const db = fakeDb();
  db.fail.insertAfterCommit = 'net';
  await assert.rejects(saveClassCore(db.deps, ID, 'c', FIELDS, ['S1'], TOPICS), SaveNotConfirmedError);
  assert.equal(db.rows.size, 1, 'the database has it, but the page did not hear back');
  await saveClassCore(db.deps, ID, 'c', { ...FIELDS, class_name: 'Test class (edited)' }, ['S1', 'S2'], TOPICS);
  assert.equal(db.rows.size, 1, 'never a second class');
  assert.equal(db.rows.get(ID)?.class_name, 'Test class (edited)');
  assert.deepEqual(db.students.get(ID), ['S1', 'S2']);
});

test('a roster or topics failure after the class row: an error that says what is missing; the retry completes it', async () => {
  for (const part of ['students', 'topics'] as const) {
    const db = fakeDb();
    db.fail[part] = 'server said no';
    await assert.rejects(saveClassCore(db.deps, ID, 'c', FIELDS, ['S1'], TOPICS), (e: any) => {
      assert.ok(!(e instanceof SaveNotConfirmedError));
      assert.match(e.message, part === 'students' ? /students could not be linked/ : /topics could not be saved/);
      assert.match(e.message, /press Save again/);
      return true;
    });
    db.fail[part] = 'net';
    await assert.rejects(saveClassCore(db.deps, ID, 'c', FIELDS, ['S1'], TOPICS), SaveNotConfirmedError);
    db.fail[part] = '';
    await saveClassCore(db.deps, ID, 'c', FIELDS, ['S1'], TOPICS);
    assert.equal(db.rows.size, 1);
    assert.deepEqual(db.students.get(ID), ['S1']);
    assert.deepEqual(db.topics.get(ID), ['Forks']);
  }
});

test('a double click (the same id saved twice at once): the second one updates the first, one class', async () => {
  const db = fakeDb();
  db.fail.duplicateOnce = true;
  await saveClassCore(db.deps, ID, 'c', { ...FIELDS, class_name: 'second click' }, undefined, undefined);
  assert.equal(db.rows.size, 1);
  assert.equal(db.rows.get(ID)?.class_name, 'second click');
});

test('a refusal is passed on as a refusal (never kept as if saved)', async () => {
  const db = fakeDb();
  db.fail.update = 'permission denied for table batches';
  await assert.rejects(saveClassCore(db.deps, ID, 'c', FIELDS), /do not have permission/);
  db.fail.update = 'Only an active coach can own a class';
  await assert.rejects(saveClassCore(db.deps, ID, 'c', FIELDS), /not an active coach/);
  assert.equal(db.rows.size, 0);
});

test('a network error the client returns (not throws) is also "not confirmed"', async () => {
  const db = fakeDb();
  const deps: ClassSaveDeps = { ...db.deps, update: async () => ({ rows: 0, error: { message: 'TypeError: Failed to fetch' } }) };
  await assert.rejects(saveClassCore(deps, ID, 'c', FIELDS), SaveNotConfirmedError);
});

test('a new class that was deleted before its second try: never "saved"', async () => {
  const db = fakeDb();
  const deps: ClassSaveDeps = { ...db.deps, update: async () => ({ rows: 0, error: null }), insert: async () => ({ error: { message: 'duplicate key', code: '23505' } }) };
  await assert.rejects(saveClassCore(deps, ID, 'c', FIELDS, ['S1'], TOPICS), /deleted meanwhile/);
  assert.equal(db.students.size + db.topics.size, 0, 'and its students and topics are not touched');
});

// ───────────────────────────── an edited class: two people, one class ─────────────────────────────

const SAVED = {
  id: ID, user_id: 'u1', work_date: '2027-01-04', start_time: '6:00 PM', end_time: '07:00 PM', class_name: 'Made Up One, ', topic: 'Forks', homework: ' Page 1 ',
  class_type: 'general' as const, class_status: 'scheduled' as const, syllabus_id: null, notes: 'Own note', created_at: 'c', updated_at: 'u',
};
const openedClass = () => startFrom({ fields: classAsSaved(SAVED), seen: { ...SAVED } }, { student_ids: ['S1'], topics: [] });
const now = (over: object = {}) => ({ ...classAsSaved({ ...SAVED, student_ids: ['S1'] }), topics: [], ...over });

test('an edited class: a field nobody touched is never sent, whatever its writing in the database', () => {
  assert.deepEqual(changedFields(openedClass(), now(), { groups: CLASS_GROUPS }), { fields: {}, seen: {} });
  assert.deepEqual(changedFields(openedClass(), now({ class_status: 'completed' }), { groups: CLASS_GROUPS }), { fields: { class_status: 'completed' }, seen: { class_status: 'scheduled' } });
  assert.ok(!('notes' in now()), 'the form does not show the notes, so it never sends them');
});

test('an edited class: times, name and students, type and homework are sent together, with what the database had', () => {
  const change = (over: object) => changedFields(openedClass(), now(over), { groups: CLASS_GROUPS });
  assert.deepEqual(change({ end_time: '08:00 PM' }), { fields: { start_time: '06:00 PM', end_time: '08:00 PM' }, seen: { start_time: '6:00 PM', end_time: '07:00 PM' } });
  assert.deepEqual(change({ student_ids: ['S1', 'S2'] }), { fields: { class_name: 'Made Up One', student_ids: ['S1', 'S2'] }, seen: { class_name: 'Made Up One, ', student_ids: ['S1'] } });
  assert.deepEqual(change({ class_type: 'demo', homework: '' }), { fields: { class_type: 'demo', homework: '' }, seen: { class_type: 'general', homework: ' Page 1 ' } });
});

test('an edited class: only given fields are written the way of the form; students in any order are the same', () => {
  assert.deepEqual(classAsSaved({ homework: ' x ' }), { homework: 'x' });
  assert.deepEqual(classAsSaved({ class_type: 'demo', homework: 'x' }), { class_type: 'demo', homework: '' });
  assert.deepEqual(classAsSaved({ student_ids: ['b', 'a'] }), { student_ids: ['a', 'b'] });
});

test('an edited class: somebody else changed the same: an error with their values, one request, nothing else follows', async () => {
  let calls = 0;
  const details = { current: { homework: 'Theirs' } };
  await assert.rejects(saveClassChange(async () => (calls++, { data: { ok: false, status: 409, error: 'stale', message: 'Nothing was saved.', details }, error: null }), ID, { fields: { homework: 'x' }, seen: { homework: 'y' } }),
    (e: any) => e instanceof ApiError && e.status === 409 && e.code === 'stale' && e.details === details);
  assert.equal(calls, 1);
});

test('an edited class: the answer is the class of the database; no connection is "not confirmed"; a refusal stays one', async () => {
  const change = { fields: { homework: 'x' }, seen: { homework: 'y' } };
  assert.deepEqual(await saveClassChange(async (id, c) => ({ data: { ok: true, class: { id, ...c.fields, class_status: 'completed' } }, error: null }), ID, change), { id: ID, homework: 'x', class_status: 'completed' });
  await assert.rejects(saveClassChange(async () => { throw new TypeError('Failed to fetch'); }, ID, change), SaveNotConfirmedError);
  await assert.rejects(saveClassChange(async () => ({ data: null, error: { message: 'TypeError: Failed to fetch' } }), ID, change), SaveNotConfirmedError);
  await assert.rejects(saveClassChange(async () => ({ data: null, error: { message: 'You can only change your own classes.', code: '42501' } }), ID, change), /do not have permission/);
  await assert.rejects(saveClassChange(async () => ({ data: { ok: false, status: 404, error: 'not_found', message: 'This class was deleted meanwhile. Nothing was saved.' }, error: null }), ID, change), /deleted meanwhile/);
});
