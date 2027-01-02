/**
 * Finish class, a waiting request sent again: what an Admin corrected in its class log meanwhile stays, and the coach sees it
 * (owner 2027-01-02: "we are always go with the last update"; migration 20261231262000) — npm run test:db. Made-up names only.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, TestDb } from './harness';
import { finishLog } from '../../server/routes/attendance';
import { EMPTY_LOG, sentLog, type FinishLog } from '../../src/features/attendance/editRequest';

let t: TestDb;
let owner: string, admin: string, coach: string, other: string, s1: string, s2: string;
const day = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
const rpc = async (fn: string, args: unknown[]) => (await t.service(`select public.${fn}(${args.map((_, i) => '$' + (i + 1)).join(', ')}) r`, args))[0].r;
/** As the form and the server do it: everything, and the names of what differs from what the form opened with. */
const send = async (start: string, students: string[], opened: FinishLog, now: FinishLog, who = coach) => {
  const log = JSON.parse(JSON.stringify(sentLog(opened, now)));
  const r = await rpc('finish_class', [who, null, JSON.stringify({ date: day, start_time: start }), `{${students.join(',')}}`, JSON.stringify(finishLog(log))]);
  assert.equal(r.ok, true, JSON.stringify(r));
  return r;
};
const manual = (name: string) => ({ id: name, kind: 'manual', topic_id: null, name }) as unknown as FinishLog['topics'][number];
const first: FinishLog = { class_type: 'general', homework: 'Page 10', notes: 'Went well', topics: [manual('Forks')] };
/** What a person reads with their own rights. */
const read = async (who: string, id: string) => (await t.as(who, `select homework, notes, class_type, topic from public.batches where id = $1`, [id]))[0];
const correct = (id: string, fields: string) => t.as(admin, `update public.batches set ${fields} where id = $1`, [id]);

before(async () => {
  t = await createTestDb();
  owner = await t.createAccount({ role: 'super_admin' });
  admin = await t.createAccount({ role: 'admin' });
  coach = await t.createAccount({ role: 'coach' });
  other = await t.createAccount({ role: 'coach' });
  await rpc('attendance_set_approvers', [owner, '{' + admin + '}']);
  [s1, s2] = await Promise.all(['One', 'Two'].map(async (n) =>
    (await t.service(`insert into public.students (full_name, level, assigned_coach_id, joining_date) values ($1, 3, $2, '2026-01-01') returning id`, ['Made Up ' + n, coach]))[0].id));
});
after(async () => t.close());

test('the coach sent page 10, the Admin made it page 12: sent again for the attendance, it stays page 12, also after the approval', async () => {
  const r = await send('09:00', [s1, s2], EMPTY_LOG, first);
  await correct(r.class_log_id, `homework = 'Page 12'`);
  assert.equal((await read(coach, r.class_log_id)).homework, 'Page 12', 'the coach reads the corrected value while the request waits');
  // the form was open since before the correction: it still shows page 10, and only one student is unticked
  const again = await send('09:00', [s1], first, first);
  assert.deepEqual([again.request_id, again.class_log_id, again.replaced], [r.request_id, r.class_log_id, true]);
  const now = { homework: 'Page 12', notes: 'Went well', class_type: 'general', topic: 'Forks' };
  assert.deepEqual(await read(coach, r.class_log_id), now);
  const ok = await rpc('attendance_review', [admin, r.request_id, `{${s1}}`, '[]', null]);
  assert.equal(ok.ok, true, JSON.stringify(ok));
  assert.deepEqual(await read(coach, r.class_log_id), now);
  assert.deepEqual(await read(admin, r.class_log_id), now);
});

test('each detail by itself: type, note and topics an Admin corrected stay, what the coach changed is saved', async () => {
  const r = await send('10:00', [s1], EMPTY_LOG, first);
  await correct(r.class_log_id, `class_type = 'demo', notes = 'Corrected note'`);
  await t.as(admin, `select public.set_class_topics($1, '[{"name":"Pins"}]')`, [r.class_log_id]);
  await send('10:00', [s1], first, { ...first, homework: 'Page 11' });
  assert.deepEqual(await read(coach, r.class_log_id), { homework: 'Page 11', notes: 'Corrected note', class_type: 'demo', topic: 'Pins' });
  assert.deepEqual((await t.service(`select name from public.batch_topics where batch_id = $1`, [r.class_log_id])).map((x) => x.name), ['Pins']);
});

test('the last update counts: the coach changes the same detail after the Admin, also to nothing', async () => {
  const r = await send('11:00', [s1], EMPTY_LOG, first);
  await correct(r.class_log_id, `homework = 'Page 12'`);
  const seen: FinishLog = { ...first, homework: 'Page 12' };
  await send('11:00', [s1], seen, { ...seen, homework: 'Page 15' });
  assert.equal((await read(admin, r.class_log_id)).homework, 'Page 15');
  await send('11:00', [s1], { ...seen, homework: 'Page 15' }, { ...seen, homework: '', topics: [] });
  const b = await read(admin, r.class_log_id);
  assert.deepEqual([b.homework, b.topic, b.notes], ['', '', 'Went well']);
});

test('"Log a class" opened empty for a class that already waits: its class log is not emptied', async () => {
  const r = await send('12:00', [s1], EMPTY_LOG, first);
  const again = await send('12:00', [s1, s2], EMPTY_LOG, EMPTY_LOG);
  assert.equal(again.class_log_id, r.class_log_id);
  assert.deepEqual(await read(coach, r.class_log_id), { homework: 'Page 10', notes: 'Went well', class_type: 'general', topic: 'Forks' });
});

test('withdrawn while the form was open: the new class log has everything the form showed, nothing is lost', async () => {
  const seen: FinishLog = { ...first, class_type: 'demo' };
  const r = await send('15:00', [s1, s2], EMPTY_LOG, seen);
  assert.equal((await rpc('attendance_withdraw', [coach, r.request_id])).ok, true);
  const again = await send('15:00', [s1], seen, seen);
  assert.equal(again.replaced, false);
  assert.notEqual(again.class_log_id, r.class_log_id);
  assert.deepEqual(await read(coach, again.class_log_id), { homework: 'Page 10', notes: 'Went well', class_type: 'demo', topic: 'Forks' });
  assert.deepEqual((await t.service(`select name from public.batch_topics where batch_id = $1`, [again.class_log_id])).map((x) => x.name), ['Forks']);
});

test('a class already approved is not changed by a form that was still open', async () => {
  const r = await send('16:00', [s1], EMPTY_LOG, first);
  await correct(r.class_log_id, `homework = 'Page 12'`);
  assert.equal((await rpc('attendance_review', [admin, r.request_id, `{${s1}}`, '[]', null])).ok, true);
  await assert.rejects(send('16:00', [s1], first, { ...first, homework: 'Page 11' }), /already reviewed/);
  assert.equal((await read(coach, r.class_log_id)).homework, 'Page 12');
  assert.equal((await t.service(`select count(*)::int n from public.batches where user_id = $1 and work_date = $2 and start_time = '04:00 PM'`, [coach, day]))[0].n, 1, 'no second class log');
});

test('a first class with nothing written is saved as a general class; an older window that sends everything works as before', async () => {
  const r = await send('13:00', [s1], EMPTY_LOG, EMPTY_LOG);
  assert.deepEqual(await read(coach, r.class_log_id), { homework: '', notes: '', class_type: 'general', topic: '' });
  const old = finishLog({ class_type: 'demo', homework: 'Page 1', notes: '', topics: [] });
  assert.equal((await rpc('finish_class', [coach, null, JSON.stringify({ date: day, start_time: '13:00' }), `{${s1}}`, JSON.stringify(old)])).ok, true);
  assert.deepEqual(await read(coach, r.class_log_id), { homework: 'Page 1', notes: '', class_type: 'demo', topic: '' });
});

test('another coach never reaches this class log, and nobody calls the function from the browser', async () => {
  const r = await send('14:00', [s1], EMPTY_LOG, first);
  const theirs = await send('14:00', [s2], EMPTY_LOG, { ...first, homework: 'Mine' }, other);
  assert.notEqual(theirs.class_log_id, r.class_log_id);
  assert.equal((await read(coach, r.class_log_id)).homework, 'Page 10');
  assert.equal(await read(other, r.class_log_id), undefined);
  for (const run of [(q: string) => t.as(coach, q), (q: string) => t.anon(q)]) {
    await assert.rejects(run(`select public.finish_class('${coach}', null, '{}', '{}', '{}')`), /permission denied/);
  }
});
