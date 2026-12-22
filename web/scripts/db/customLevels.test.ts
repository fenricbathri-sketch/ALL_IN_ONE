/**
 * Customizable levels (docs/LEVELS_CUSTOMIZABLE_PLAN_2026-12-22.md, owner decisions 2026-12-22) — npm run test:db
 * Clevermate keeps its ten levels and its IDs. An academy that keeps Levels 1–3 sees only those in the profile and the tournament
 * targets; nobody new lands on a removed level; a removed level nothing used can be deleted; the ID start is the academy's own.
 * Made-up names only.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, TestDb } from './harness';

const EVENINGS = { 0: [['17:00', '21:00']], 2: [['17:00', '21:00']], 4: [['17:00', '21:00']] };
let t: TestDb;
let admin: string, owner: string, coach: string;
const one = async (sql: string, params: unknown[] = []) => Object.values((await t.service(sql, params))[0])[0] as any;
const cfg = (): Promise<any> => one(`select public.academy_config_json()`);
const save = (c: any) => one(`select public.academy_config_save($1, $2::jsonb, $3)`, [admin, JSON.stringify(c), c.version]);
const addStudent = async (name: string, level: number) =>
  (await one(`select public.student_save($1, null, $2::jsonb)`, [admin, JSON.stringify({ full_name: name, level, batch_type: 'G', availability: EVENINGS, region_timezone: 'Asia/Kolkata' })])).id as string;
const code = (id: string) => one(`select student_code from public.students where id = $1`, [id]);
const progress = async (id: string) => (await one(`select public.student_progress($1, $2)`, [admin, id])).levels.map((l: any) => l.level);
const targets = async () => (await one(`select public.tournament_targets_get($1)`, [admin])).map((l: any) => l.level);
const del = (level: number, version: number | null = null, actor = admin) =>
  one(`select public.academy_level_delete($1, $2::smallint, $3)`, [actor, level, version]);
const audits = (action: string) => one(`select count(*)::int from public.audit_logs where action = $1`, [action]);

let three: string, five: string;
before(async () => {
  t = await createTestDb();
  admin = await t.createAccount({ role: 'admin' });
  owner = await t.createAccount({ role: 'super_admin' });
  coach = await t.createAccount({ role: 'coach' });
});
after(async () => t.close());

test('Clevermate: ID start CM, the same IDs, the levels around a student as before, ten tournament targets', async () => {
  assert.equal(await one(`select student_id_start from public.academy_settings where id = 1`), 'CM');
  three = await addStudent('Tara Demo', 3);
  five = await addStudent('Farah Demo', 5);
  const one1 = await addStudent('Ola Demo', 1);
  const ten = await addStudent('Tenzin Demo', 10);
  assert.deepEqual([await code(three), await code(five), await code(one1), await code(ten)], ['CMG3001', 'CMG5001', 'CMG1001', 'CMG10001']);
  assert.deepEqual([await progress(three), await progress(one1), await progress(ten)], [[2, 3, 4], [1, 2], [9, 10]]);
  assert.deepEqual(await targets(), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  await t.service(`update public.students set status = 'past' where id = any($1::uuid[])`, [[one1, ten, five]]);
});

test('Levels 4–10 removed: the profile and the targets show 1–3, nobody new lands on a removed level, the upload asks', async () => {
  await t.service(`insert into public.coach_level_priority (level, profile_id, rank) values (4, $1, 1)`, [coach]);
  const c = await cfg();
  for (const l of c.levels) if (l.number >= 4) l.active = false;
  const r = await save(c);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(await progress(three), [2, 3], 'no next level after the last one in use');
  assert.deepEqual(await progress(five), [3, 5], 'a past student on a removed level still sees it, with the level in use before it');
  assert.deepEqual(await targets(), [1, 2, 3]);
  assert.match((await one(`select public.tournament_targets_save($1, '{"5": 3}'::jsonb)`, [owner])).message, /no level 5 in use/);
  assert.equal((await one(`select public.tournament_targets_save($1, '{"3": 2}'::jsonb)`, [owner])).ok, true);
  await assert.rejects(t.service(`insert into public.students (full_name, level, batch_type) values ('Nova Demo', 6, 'G')`), /Level 6 is removed/);
  await assert.rejects(t.service(`update public.students set level = 7 where id = $1`, [three]), /Level 7 is removed/);
  await assert.rejects(t.service(`update public.students set status = 'current' where id = $1`, [five]), /Level 5 is removed/);
  // the engine's upload: a removed level is like an unknown one, asked for in the Action Center
  await t.service(`insert into scheduler.students (student_id, student_name, student_level, batch_type, region_timezone, required_classes, data_json)
                   values ('ZZUP1', 'Upload Demo', 'Level 8', 'Group', 'IST', 12, '{}')`);
  assert.deepEqual((await t.service(`select level, level_unresolved from public.students where student_code = 'ZZUP1'`))[0], { level: 1, level_unresolved: true });
  await t.service(`update scheduler.students set student_level = 'Level 9' where student_id = 'ZZUP1'`);
  assert.deepEqual((await t.service(`select level, level_unresolved from public.students where student_code = 'ZZUP1'`))[0], { level: 1, level_unresolved: true });
});

test('Delete: only a removed level nothing used; topics, coach rows and target go; audited; Coach refused', async () => {
  await assert.rejects(del(4, null, coach));
  const rights = await t.service<any>(`select r.rolname from pg_roles r where r.rolname in ('anon', 'authenticated')
    and has_function_privilege(r.rolname, 'public.academy_level_delete(uuid, smallint, bigint)', 'execute')`);
  assert.deepEqual(rights, []);
  assert.equal((await del(3)).error, 'in_use');
  const used = await del(5);
  assert.deepEqual([used.ok, used.error], [false, 'used']);
  assert.match(used.message, /1 student has it/);
  assert.match((await del(10)).message, /1 student has it/);
  assert.equal((await del(4, 1)).error, 'conflict', 'an old version of the settings');
  const c = await cfg();
  const topics = await one(`select count(*)::int from public.curriculum_topics where level_number = 4`);
  const r = await del(4, c.version);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.version, c.version + 1);
  assert.deepEqual(r.config.levels.map((l: any) => l.number), [1, 2, 3, 5, 6, 7, 8, 9, 10]);
  assert.equal(await one(`select count(*)::int from public.curriculum_topics where level_number = 4`), 0);
  assert.equal(await one(`select count(*)::int from public.coach_level_priority where level = 4`), 0);
  assert.equal(await one(`select count(*)::int from public.level_tournament_targets where level_number = 4`), 0);
  const [a] = await t.service<any>(`select actor_user_id, metadata from public.audit_logs where action = 'academy_config.level_deleted' order by id desc limit 1`);
  assert.deepEqual([a.actor_user_id, a.metadata.level_number, a.metadata.topics, a.metadata.coach_rows], [admin, 4, topics, 1]);
  assert.equal(await one(`select action from public.curriculum_versions order by version desc limit 1`), 'level_deleted');
  assert.ok(!(await one(`select grand_groups from public.academy_settings where id = 1`)).flat().includes(4), 'out of the grand tournament groups');
  for (const n of [6, 7, 8, 9]) assert.equal((await del(n)).ok, true, `level ${n}`);
  assert.equal(await audits('academy_config.level_deleted'), 5);
  // the number can be used again: a new Level 4, with nothing of the old one
  const now = await cfg();
  now.levels.push({ number: 4, name: 'Fresh Four', sort_order: 4, active: true });
  assert.equal((await save(now)).ok, true);
  assert.deepEqual([await one(`select name from public.curriculum_levels where level_number = 4`), await one(`select count(*)::int from public.curriculum_topics where level_number = 4`)], ['Fresh Four', 0]);
  assert.deepEqual(await progress(three), [2, 3, 4]);
});

test('ID start: the academy’s own for new students, IDs already given stay; audited; checked', async () => {
  assert.equal((await one(`select public.academy_id_start_save($1, ' rca ')`, [admin])).student_id_start, 'RCA');
  const id = await addStudent('Rhea Demo', 2);
  assert.deepEqual([await code(id), await code(three)], ['RCAG2001', 'CMG3001']);
  const [a] = await t.service<any>(`select metadata from public.audit_logs where action = 'settings.student_id_start_saved' order by id desc limit 1`);
  assert.deepEqual(a.metadata.changes.student_id_start, { from: 'CM', to: 'RCA' });
  assert.equal((await one(`select public.academy_id_start_save($1, 'R-1')`, [admin])).error, 'invalid_input');
  assert.equal((await one(`select public.academy_id_start_save($1, 'RCA')`, [admin])).changed, false);
  await assert.rejects(one(`select public.academy_id_start_save($1, 'XX')`, [coach]));
  assert.equal(await audits('settings.student_id_start_saved'), 1);
  // Excel: a new student gets the academy's ID; a file ID that is another student's is not kept as an old ID
  const r = await one(`select public.excel_start_save($1, $2::jsonb)`, [admin, JSON.stringify({ people: [
    { key: 'a', kind: 'student', action: 'new', person: { name: 'Ira Demo', id: 'old-77', level: 2, batch_type: 'G' } },
    { key: 'b', kind: 'student', action: 'new', person: { name: 'Isha Demo', id: 'CMG3001', level: 2, batch_type: 'G' } }] })]);
  assert.equal(r.clean, true, JSON.stringify(r));
  assert.match(r.notes.map((n: any) => n.text).join(' '), /CMG3001 in the file belongs to another student/);
  const rows = await t.service<any>(`select full_name, student_code, previous_codes from public.students where full_name in ('Ira Demo', 'Isha Demo') order by full_name`);
  assert.deepEqual(rows.map((x: any) => [x.full_name, x.student_code, x.previous_codes]), [['Ira Demo', 'RCAG2002', ['OLD-77']], ['Isha Demo', 'RCAG2003', []]]);
  await one(`select public.academy_id_start_save($1, 'CM')`, [admin]);
});

test('Rare cases: remove → back → remove keeps the coach rows; all but one; the last level stays; Excel and a slot window', async () => {
  // everybody current on Level 1, so the other levels can be removed
  await t.service(`update public.students set level = 1 where status = 'current'`);
  await t.service(`insert into public.coach_level_priority (level, profile_id, rank) values (2, $1, 1) on conflict do nothing`, [coach]);
  const setActive = async (on: (n: number) => boolean) => {
    const c = await cfg();
    for (const l of c.levels) l.active = on(l.number);
    return save(c);
  };
  // removed, brought back, removed again: every save works and the coach's row stays (Bring back brings the coach back)
  for (const back of [false, true, false]) {
    const r = await setActive((n) => n !== 2 || back);
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(await one(`select count(*)::int from public.coach_level_priority where level = 2 and profile_id = $1`, [coach]), 1);
  }
  // all but one: only Level 1 in use
  assert.equal((await setActive((n) => n === 1)).ok, true);
  assert.deepEqual(await targets(), [1]);
  assert.deepEqual(await progress(three), [1], 'one level: no level before or after it');
  // the last level can't be removed, nor deleted
  const last = await setActive(() => false);
  assert.equal(last.ok, false);
  assert.match(JSON.stringify(last), /At least one level must stay active/);
  assert.equal((await del(1)).error, 'in_use');
  // an Excel file naming a removed level: the dry run says so for that student, before anything is saved
  const dry = await one(`select public.excel_start_save($1, $2::jsonb, true)`, [admin, JSON.stringify({ people: [
    { key: 'c', kind: 'student', action: 'new', person: { name: 'Oren Demo', id: null, level: 3, batch_type: 'G' } }] })]);
  assert.equal(dry.clean, false);
  assert.match(JSON.stringify(dry.errors), /Level 3 is removed/);
  assert.equal(await one(`select count(*)::int from public.students where full_name = 'Oren Demo'`), 0);
  // a slot window only for a removed, never-used level blocks its Delete until the window changes
  await t.service(`update public.academy_slot_windows set levels = array[4]::smallint[] where (weekday, name) = (select weekday, name from public.academy_slot_windows order by weekday, name limit 1)`);
  assert.equal((await del(4)).error, 'window');
  await t.service(`update public.academy_slot_windows set levels = '{}' where levels = array[4]::smallint[]`);
  assert.equal((await del(4)).ok, true);
  assert.deepEqual((await cfg()).levels.filter((l: any) => l.active).map((l: any) => l.number), [1]);
});

const delType = (code: string, version: number | null = null, actor = admin) =>
  one(`select public.academy_batch_type_delete($1, $2, $3)`, [actor, code, version]);
const addType = async (code: string, name: string, engine = code, aliases: string[] = []) => {
  const c = await cfg();
  const g = c.batch_types.find((b: any) => b.code === 'G');
  c.batch_types.push({ ...g, code, engine_code: engine, name, aliases, sort_order: c.batch_types.length + 1, active: true, student_id_prefix: null });
  return save(c);
};
const typeActive = async (code: string, on: boolean) => {
  const c = await cfg();
  c.batch_types.find((b: any) => b.code === code).active = on;
  return save(c);
};

test('Batch type Delete: only a hidden type nothing used, under any spelling; slot windows and tournaments let go; audited', async () => {
  for (const r of [await addType('ZA', 'Trial Demo'), await addType('ZB', 'Used Demo', 'ZB', ['ZBX'])]) assert.equal(r.ok, true, JSON.stringify(r));
  // an older type keeps another code for the engine (like Squad: S / L)
  await t.service(`update public.academy_batch_types set engine_code = 'ZBE' where code = 'ZB'`);
  const rights = await t.service<any>(`select r.rolname from pg_roles r where r.rolname in ('anon', 'authenticated')
    and has_function_privilege(r.rolname, 'public.academy_batch_type_delete(uuid, text, bigint)', 'execute')`);
  assert.deepEqual(rights, []);
  await assert.rejects(delType('ZA', null, coach));
  assert.equal((await delType('ZA')).error, 'in_use');
  assert.equal((await delType('ZZ')).error, 'not_found');
  for (const code of ['ZA', 'ZB']) assert.equal((await typeActive(code, false)).ok, true, code);
  // used under the engine's code (an ID was given) and under another spelling (the engine's batches): refused, it stays hidden
  await t.service(`insert into public.student_id_counters (batch_type, level, last_number) values ('ZBE', 1, 5)`);
  const used = await delType('ZB');
  assert.deepEqual([used.ok, used.error], [false, 'used']);
  assert.match(used.message, /student IDs were given with it/);
  await t.service(`delete from public.student_id_counters where batch_type = 'ZBE'`);
  await t.service(`insert into scheduler.batches (batch_id, batch_name, level, batch_type, data_json) values ('zz_demo_batch', 'Demo batch', '1', 'zbx', '{}')`);
  assert.match((await delType('ZB')).message, /batches of the engine have it/);
  // a slot window only for it blocks (empty would mean every type); one naming another type too lets go of it
  const first = `(weekday, name) = (select weekday, name from public.academy_slot_windows order by weekday, name limit 1)`;
  await t.service(`update public.academy_slot_windows set batch_types = array['ZA'] where ${first}`);
  assert.equal((await delType('ZA')).error, 'window');
  await t.service(`update public.academy_slot_windows set batch_types = array['ZA', 'G'] where ${first}`);
  await t.service(`update public.academy_settings set tournament_batch_types = array['G', 'ZA'] where id = 1`);
  assert.equal((await delType('ZA', 1)).error, 'conflict', 'an old version of the settings');
  const c = await cfg();
  const r = await delType('ZA', c.version);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.version, c.version + 1);
  assert.ok(!r.config.batch_types.some((b: any) => b.code === 'ZA'));
  assert.equal(await one(`select count(*)::int from public.academy_batch_types where code = 'ZA'`), 0);
  assert.deepEqual(await one(`select batch_types from public.academy_slot_windows where ${first}`), ['G']);
  assert.deepEqual(await one(`select tournament_batch_types from public.academy_settings where id = 1`), ['G']);
  const [a] = await t.service<any>(`select actor_user_id, metadata from public.audit_logs where action = 'academy_config.batch_type_deleted' order by id desc limit 1`);
  assert.deepEqual([a.actor_user_id, a.metadata.code, a.metadata.row.name], [admin, 'ZA', 'Trial Demo']);
  assert.equal(await one(`select reason from public.academy_config_versions order by version desc limit 1`), 'Batch type ZA deleted');
  // nothing left names it: the next Settings save works; the code can be used again
  const again = await cfg();
  assert.equal((await save(again)).ok, true, 'a save right after the delete');
  assert.equal((await addType('ZA', 'Trial Again')).ok, true);
  assert.equal(await audits('academy_config.batch_type_deleted'), 1);
  assert.equal(await one(`select count(*)::int from public.academy_batch_types where code = 'ZB'`), 1, 'the used type stays');
});
