/**
 * CUST-09 (2026-12-23) — npm run test:db
 * Delete in Settings erases a level or batch type for good, and its number or code can be used again. The engine's history can
 * still bring old work back: a month plan's saved versions (Month plans → Versions → Use), a schedule run (lock), a change of
 * the schedule (Undo, deleted-class Restore) and the recycle bin (Restore). While any of them names the level or type, Delete
 * is refused, so restored work can never land on a new definition. Free text and the configuration history never count.
 * Made-up names only.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, TestDb } from './harness';

let t: TestDb;
let admin: string;
const one = async (sql: string, params: unknown[] = []) => Object.values((await t.service(sql, params))[0])[0] as any;
const cfg = (): Promise<any> => one(`select public.academy_config_json()`);
const save = (c: any) => one(`select public.academy_config_save($1, $2::jsonb, $3)`, [admin, JSON.stringify(c), c.version]);
const del = (level: number) => one(`select public.academy_level_delete($1, $2::smallint, null)`, [admin, level]);
const delType = (code: string) => one(`select public.academy_batch_type_delete($1, $2, null)`, [admin, code]);
const exists = (level: number) => one(`select count(*)::int from public.curriculum_levels where level_number = $1`, [level]);
const typeExists = (code: string) => one(`select count(*)::int from public.academy_batch_types where code = $1`, [code]);
const audits = (action: string) => one(`select count(*)::int from public.audit_logs where action = $1`, [action]);
const cls = (level: string, type = 'G') => ({ class_id: 'zz_c', date: '2027-01-04', day: 'Monday', time_slot: '17:00-18:00', coach_name: 'Coach Demo',
  student_level: level, batch_type: type, student_ids: ['ZZS1'], student_names: ['Demo Pupil'] });

const baseline = (month: string, status: string, classes: unknown, students: unknown = []) =>
  t.service(`insert into scheduler.absolute_baselines (month, version, status, students_data_json, classes_data_json, created_at)
             values ($1, (select coalesce(max(version), 0) + 1 from scheduler.absolute_baselines where month = $1), $2, $3, $4, '2027-01-01T00:00:00')`,
            [month, status, typeof students === 'string' ? students : JSON.stringify(students), typeof classes === 'string' ? classes : JSON.stringify(classes)]);
const run = (id: string, classes: unknown[]) =>
  t.service(`insert into scheduler.schedules (schedule_id, status, start_date, end_date, total_students, scheduled_students, unscheduled_students,
             accountability_passed, data_json, created_at) values ($1, 'Draft', '2027-02-01', '2027-02-28', 1, 1, 0, 1, $2, '2027-01-20T00:00:00')`,
            [id, JSON.stringify({ schedule_id: id, scheduled_classes: classes, unscheduled_records: [] })]);
const change = (id: string, after: unknown, status = 'active', reason = 'Demo change') =>
  t.service(`insert into scheduler.exception_records (id, month, date, start_time, coach_id, class_key, action_type, affected_student_ids_json,
             after_json, subtype, reason, created_at, status) values ($1, '2027-01', '2027-01-11', '17:00', 'Coach Demo', 'k', 'add', '["ZZS1"]', $2,
             'normal_assignment', $3, '2027-01-02T00:00:00', $4)`, [id, after === null ? null : JSON.stringify(after), reason, status]);
const bin = (id: string, type: string, data: unknown, scope = 'archive') =>
  t.service(`insert into scheduler.deleted_records (record_id, record_type, record_name, deletion_scope, deleted_at, data_json)
             values ($1, $2, 'Demo record', $3, '2027-01-03T00:00:00', $4)`, [id, type, scope, JSON.stringify(data)]);

before(async () => {
  t = await createTestDb();
  admin = await t.createAccount({ role: 'admin' });
  // Levels 5–9 removed; two extra hidden types, one with an engine code and an alias
  const c = await cfg();
  for (const l of c.levels) if (l.number >= 5 && l.number <= 9) l.active = false;
  const g = c.batch_types.find((b: any) => b.code === 'G');
  c.batch_types.push({ ...g, code: 'ZA', engine_code: 'ZA', name: 'Demo Pairs', aliases: ['ZAX'], sort_order: 90, active: false, student_id_prefix: null });
  c.batch_types.push({ ...g, code: 'ZB', engine_code: 'ZB', name: 'Demo Trio', aliases: [], sort_order: 91, active: false, student_id_prefix: null });
  const r = await save(c);
  assert.equal(r.ok, true, `${r.error} ${r.message}`);
  // an older type keeps another code for the engine (like Squad: S / L)
  await t.service(`update public.academy_batch_types set engine_code = 'ZAE' where code = 'ZA'`);
});
after(async () => t.close());

test('A level only a saved version of a month plan has: refused, under its number or its name; it stays removed', async () => {
  await baseline('2027-01', 'Superseded', [cls('Level 7')]);
  const r = await del(7);
  assert.deepEqual([r.ok, r.error], [false, 'used'], `${r.error} ${r.message}`);
  assert.match(r.message, /month plan/);
  assert.equal(await exists(7), 1, 'level 7 is still there (removed, can be brought back)');
  // the engine of an older academy names levels (level 5 is called Strategy Player): the name counts the same
  await baseline('2027-01', 'Draft', [cls('Strategy Player')]);
  assert.match((await del(5)).message, /month plan/);
  // the month plan's students also count (a type has no history table of its own)
  await baseline('2027-03', 'Active', [], [{ student_id: 'ZZS2', student_level: 'Level 2', batch_type: 'ZB' }]);
  assert.match((await delType('ZB')).message, /month plan/);
  assert.equal(await audits('academy_config.level_deleted'), 0, 'a refused Delete writes nothing');
});

test('A schedule run, a change of the schedule and the recycle bin count too; a restored bin record does not', async () => {
  await run('zz_run_feb', [cls('Level 9')]);
  assert.match((await del(9)).message, /schedule run/);
  // an alias, written in small letters, inside the change's class
  await change('zz_ex_1', { class: cls('Level 2', 'zax') });
  const r = await delType('ZA');
  assert.deepEqual([r.ok, r.error], [false, 'used'], `${r.error} ${r.message}`);
  assert.match(r.message, /change of the schedule/);
  assert.equal(await typeExists('ZA'), 1);
  // a change set aside or undone can come back as well
  await t.service(`update scheduler.exception_records set status = 'reverted' where id = 'zz_ex_1'`);
  assert.match((await delType('ZA')).message, /change of the schedule/);
  // a deleted batch waits in the recycle bin with its level ("8", the engine's batch form)
  await bin('zz_bin_batch', 'batch', { batch_id: 'zz_b', batch_name: 'Demo batch', level: '8', batch_type: 'G', student_ids: [] });
  assert.match((await del(8)).message, /recycle bin/);
  // once restored, the bin no longer holds it (the batch itself is checked where it lives now)
  await t.service(`update scheduler.deleted_records set deletion_scope = 'restored_active' where record_id = 'zz_bin_batch'`);
  assert.equal((await del(8)).ok, true);
  assert.equal(await exists(8), 0);
});

test('Free text, the configuration history and unreadable rows never block; the number can then be used again', async () => {
  // Level 6: only words in a reason, the audit trail and the settings versions mention it; one stored plan is not valid JSON
  await change('zz_ex_2', { note: 'moved from Level 6 to Level 2', class: cls('Level 2') }, 'active', 'Level 6 class moved');
  await baseline('2027-04', 'Superseded', '{not json', '[]');
  assert.ok(JSON.stringify(await one(`select config from public.academy_config_versions order by version desc limit 1`)).includes('"number":6'));
  // a coach in the recycle bin is not work: qualifications go with the level, as they do for active coaches
  await bin('zz_bin_coach', 'coach', { coach_name: 'Coach Demo', levels_handled: ['Level 6'], qualified_levels_priority: { 'Level 6': 1 } });
  const r = await del(6);
  assert.equal(r.ok, true, `${r.error} ${r.message}`);
  assert.equal(await audits('academy_config.level_deleted'), 2, 'levels 8 and 6');
  const c = await cfg();
  c.levels.push({ number: 6, name: 'Fresh Six', sort_order: 6, active: true });
  assert.equal((await save(c)).ok, true);
  assert.equal(await one(`select name from public.curriculum_levels where level_number = 6`), 'Fresh Six');
  // ZB: once the month plan that had its student is gone, nothing else holds it
  await t.service(`delete from scheduler.absolute_baselines where month = '2027-03'`);
  assert.equal((await delType('ZB')).ok, true);
});

test('Review fixes: a tournament group\'s levels and a digit inside a level name do not count', async () => {
  // Level 1 removed; a run has a mixed Sunday tournament for the group 1–3 (the settings' group, not the players' levels) and a
  // class of "Beginner 1" (an older academy's name for level 3)
  const c = await cfg();
  c.levels.find((l: any) => l.number === 1).active = false;
  const saved = await save(c);
  assert.equal(saved.ok, true, `${saved.error} ${saved.message}`);
  await run('zz_run_sun', [{ ...cls('MIXED'), tournament: { kind: 'sunday', label: 'Sunday tournament', levels: ['Level 1', 'Level 2', 'Level 3'] } },
                           cls('Beginner 1')]);
  const r = await del(1);
  assert.equal(r.ok, true, `${r.error} ${r.message}`);
  // the same name does count for its own level (3 is in use, so only the reason is compared)
  assert.equal(((await t.db.query<any>(`select app_private.level_used_by(3::smallint) x`)).rows[0]).x, 'a schedule run has it');
});
