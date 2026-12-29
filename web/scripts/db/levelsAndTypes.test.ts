/**
 * Dynamic academy configuration, step 2 (docs/features/14_dynamic_academy_config.md §2.2 and §2.3) — npm run test:db
 * Any number of levels and batch types. For Clevermate nothing changes: the engine gets the same rows, new students the same
 * IDs. An academy with 12 levels and 5 types of its own can be saved, used, changed and hidden. Made-up names only.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { classKindMigration, createTestDb, TestDb } from './harness';

const MIGRATION = '20261231190000_dynamic_levels_and_types.sql';
const EVENINGS = { 0: [['17:00', '21:00']], 2: [['17:00', '21:00']], 4: [['17:00', '21:00']] };

let t: TestDb;
let admin: string, owner: string, coach: string;
const one = async (sql: string, params: unknown[] = [], db = t) => Object.values((await db.service(sql, params))[0])[0] as any;
const cfg = (): Promise<any> => one(`select public.academy_config_json()`);
const save = (c: any, confirm: string | null = null) =>
  one(`select public.academy_config_save($1, $2::jsonb, $3, $4)`, [admin, JSON.stringify(c), c.version, confirm]);
const preview = (c: any) => one(`select public.academy_config_preview($1::jsonb)`, [JSON.stringify(c)]);
const type = (c: any, code: string) => c.batch_types.find((b: any) => b.code === code);
const level = (c: any, n: number) => c.levels.find((l: any) => l.number === n);
const addStudent = (name: string, fields: Record<string, unknown>) =>
  one(`select public.student_save($1, null, $2::jsonb)`, [admin, JSON.stringify({ full_name: name, level: 3, batch_type: 'G', availability: EVENINGS, region_timezone: 'Asia/Kolkata', ...fields })]);
const engineRow = async (code: string) => {
  const [r] = await t.service(`select batch_type, student_level, required_classes, data_json from scheduler.students where student_id = $1`, [code]);
  return { ...r, data: JSON.parse(r.data_json) };
};

before(async () => {
  t = await createTestDb();
  admin = await t.createAccount({ role: 'admin' });
  owner = await t.createAccount({ role: 'super_admin' });
  coach = await t.createAccount({ role: 'coach' });
});
after(async () => t.close());

test('Clevermate: the engine gets the same rows, and new students the same IDs, as before this step', async () => {
  const rows = async (db: PGlite) => {
    const out: Record<string, any> = {};
    for (const v of ['students', 'engine_join_history', 'engine_waiting_list', 'clevermate_config']) out[v] = (await db.query(`select * from scheduler.${v} x order by x::text`)).rows;
    return out;
  };
  // (two students with the same level and type: their IDs show the counter goes on where it was)
  const add = (db: PGlite, name: string, level: number, bt: string | null, more = '') =>
    db.query<any>(`insert into public.students (full_name, level, batch_type, availability${more ? ', status, left_on' : ''})
                   values ($1, $2, $3, $4::jsonb${more}) returning id, student_code`, [name, level, bt, JSON.stringify(EVENINGS)]).then((r) => r.rows[0]);
  let had: any;
  const ids: string[] = [];
  const db = await createTestDb({
    migration: MIGRATION,
    run: async (d) => {
      for (const [bt, lv] of [['G', 3], ['S', 4], ['L', 4], ['I', 10], ['G', 3]] as const) ids.push((await add(d, `Test ${bt} ${lv} ${ids.length}`, lv, bt)).student_code);
      await d.query(`insert into public.students (full_name, level, student_code) values ('Test No Type', 2, 'ZZ00001')`);
      await add(d, 'Test Past Squad', 5, 'S', `, 'past', date '2026-03-01'`);
      const w = (await add(d, 'Test Waiting', 6, 'S')).id;
      await d.query(`insert into public.engine_waiting_list (student_id, weekday, start_time) values ($1, 2, '19:00')`, [w]);
      had = await rows(d);
    },
  });
  try {
    assert.deepEqual(ids, ['CMG3001', 'CMS4001', 'CMS4002', 'CMI10001', 'CMG3002']);
    assert.equal(had.students.length, 8);
    assert.equal(had.students.find((s: any) => s.student_id === 'ZZ00001').batch_type, 'G', 'no type yet = the biggest shared type');
    const now = await rows(db.db);
    const plain = (x: any) => x.map((r: any) => ({ ...r, config: undefined }));
    for (const v of ['students', 'engine_join_history', 'engine_waiting_list']) assert.deepEqual(plain(now[v]), plain(had[v]), v);
    const { windows, engine_rules, coach_breaks, updated_at, ...config } = JSON.parse(now.clevermate_config[0].config);       // (these came later: step 4, and the recorded breaks, 20261231243000)
    delete config.scheduling.move_classes_of_closed_days;
    delete config.scheduling.quota_scope;                                                              // (monthly quota per type, 20261231256000)
    for (const b of config.batch_types) delete b.cover_max_classes;                                    // (same coach per type, 20261231239000)
    const { updated_at: was, ...hadConfig } = classKindMigration(JSON.parse(had.clevermate_config[0].config));   // (class kind, 20261231250000: its time)
    assert.deepEqual(config, hadConfig);
    assert.deepEqual([(await add(db.db, 'Test Next Squad', 4, 'L')).student_code, (await add(db.db, 'Test Next Group', 3, 'G')).student_code], ['CMS4003', 'CMG3003']);
    // the same words mean the same types
    for (const [word, code] of [['g', 'G'], ['S', 'S'], ['l', 'S'], [' squad ', 'S'], ['Individual', 'I'], ['Pair', null], ['', null], [null, null]])
      assert.equal(await one(`select public.batch_type_code($1)`, [word], db), code, String(word));
    assert.equal(await one(`select app_private.batch_type_choice() from (select set_config('x.y', '', true)) x`, [], { service: (q: string) => db.db.query(q).then((r) => r.rows) } as any),
      'Choose Individual, Squad or Group.');
    assert.equal(await one(`select public.level_from_name('Beginner 1')`, [], db), 3);
    assert.equal(await one(`select public.level_from_name('Unassigned')`, [], db), null);
    assert.equal(await one(`select public.level_from_name('Chess Explorer')`, [], db), 1);
  } finally {
    await db.close();
  }
});

/** Two more levels and two more types (12 levels, 5 types), added to the standard. */
function bigger(c: any): any {
  const n = structuredClone(c);
  n.levels.push({ number: 11, name: 'Candidate Lab' }, { number: 12, name: 'Master Room', short_code: 'MR', tournament_day: 'sunday', rating_min: 1900 });
  n.batch_types.push({ code: 'P', name: 'Pair', min_size: 2, max_size: 2, aliases: ['Duo', '1-to-2'], monthly_quota: 8, student_id_prefix: 'DUO' },
    { code: 'POD', name: 'Pod', min_size: 3, max_size: 6, under_size_policy: 'allow', distribution_weight: 2 });
  return n;
}

test('levels and types are added with the standard for everything the page leaves out, and they are audited', async () => {
  const c = await cfg();
  const r = await save(bigger(c));
  assert.equal(r.ok, true, JSON.stringify(r));
  const now = await cfg();
  assert.equal(now.levels.length, 12);
  assert.deepEqual(level(now, 11), { number: 11, name: 'Candidate Lab', short_code: 'L11', sort_order: 11, rating_min: null, rating_max: null,
    isolated: false, tournament_day: 'none', tournament_group: null, active: true });
  assert.equal(level(now, 12).short_code, 'MR');
  assert.deepEqual(type(now, 'P'), { code: 'P', name: 'Pair', min_size: 2, max_size: 2, one_on_one: false, under_size_policy: 'flag', aliases: ['Duo', '1-to-2'],
    engine_code: 'P', sort_order: 4, monthly_quota: 8, class_minutes: null, level_mixing: null, can_run_parallel: false, distribution_weight: 1,
    fill_order: 'fill_existing_first', cover_max_classes: null, student_id_prefix: 'DUO', active: true });
  assert.deepEqual([type(now, 'POD').sort_order, type(now, 'POD').under_size_policy], [4, 'allow']);
  for (const old of c.batch_types) assert.deepEqual(type(now, old.code), old);
  for (const old of c.levels) assert.deepEqual(level(now, old.number), old);
  // a reminder for a level nobody teaches, never a block
  const p = await preview(bigger(c));
  assert.deepEqual(p.errors, {});
  const [a] = await t.service(`select metadata from public.audit_logs where action = 'academy_config.updated' order by id desc limit 1`);
  // ("tournaments": a save keeps who plays in alphabetical order, as before this step)
  assert.deepEqual(Object.keys(a.metadata.changes).filter((k) => k !== 'tournaments').sort(), ['batch_types', 'levels']);
  assert.ok(a.metadata.impact.every((i: any) => i.severity === 'info'));
  assert.deepEqual(a.metadata.impact.map((i: any) => i.key), ['level_without_coach_11', 'level_without_coach_12', 'min_raised_P', 'batch_type_rules', 'rules'],
    'Pair is flagged when it is too small; Pod ("allow") is not');
  // an empty syllabus, as its own version of the curriculum; and a name the engine knows
  assert.equal(await one(`select count(*)::int from public.curriculum_topics where level_number > 10`), 0);
  const v = await t.service(`select summary, changed_by from public.curriculum_versions where action = 'level_added' order by version`);
  assert.deepEqual(v.map((x: any) => [x.summary, x.changed_by]), [['Level 11 added: "Candidate Lab"', admin], ['Level 12 added: "Master Room"', admin]]);
  assert.equal(await one(`select version from public.curriculum_state where id = 1`), await one(`select max(version) from public.curriculum_versions`));
  for (const [word, n] of [['Level 12', 12], ['master room', 12], ['MR', 12], ['L11', 11]]) assert.equal(await one(`select public.level_from_name($1)`, [word]), n);
});

test('a student of a new type and level: ID, classes a month, the engine, class, attendance and target', async () => {
  const r = await addStudent('Test Pair One', { level: 12, batch_type: 'duo' });
  assert.equal(r.ok, true, JSON.stringify(r));
  const s = (await t.service(`select id, student_code, batch_type, level from public.students where full_name = 'Test Pair One'`))[0];
  assert.deepEqual([s.student_code, s.batch_type, s.level], ['DUO12001', 'P', 12]);
  const row = await engineRow('DUO12001');
  assert.deepEqual([row.batch_type, row.student_level, row.required_classes, row.data.batch_type, row.data.batch, row.data.required_classes], ['P', 'Level 12', 12, 'P', 'P', 12],
    'one number for the whole academy: Pair’s own 8 is kept, not used (monthlyQuotaScope.test.ts has the other choice)');
  await addStudent('Test Pod One', { level: 11, batch_type: 'POD' });
  assert.equal((await engineRow('CMPOD11001')).required_classes, 12);
  // the engine's own way in (Excel upload), with any spelling
  await t.service(`insert into scheduler.students (student_id, student_name, student_level, batch_type, region_timezone, required_classes, data_json)
                   values ('ZZPOD1', 'Test Pod Two', 'Level 12', 'Pod', 'IST', 12, '{}')`);
  assert.deepEqual((await t.service(`select level, batch_type from public.students where student_code = 'ZZPOD1'`))[0], { level: 12, batch_type: 'POD' });
  assert.equal(await one(`select count(*)::int from public.student_level_history h join public.students x on x.id = h.student_id where x.student_code = 'DUO12001' and h.level = 12`), 1);

  const day = await one(`select (public.att_today() + 1)::text`);
  await t.service(`select public.publish_class_sessions($1, $2::jsonb)`, [day.slice(0, 7), JSON.stringify([
    { session_key: 'ZZ-P', date: day, start_time: '18:00', end_time: '19:00', coach_id: coach, coach_name: 'ZZ', batch_type: 'P', level: 12, level_name: 'Level 12', student_ids: [s.id] },
    { session_key: 'ZZ-L', date: day, start_time: '19:00', end_time: '20:00', coach_id: coach, coach_name: 'ZZ', batch_type: 'L', level: 4, level_name: 'Level 4', student_ids: [] }])]);
  await t.service(`select public.coach_attendance_sync($1, $2, null)`, [admin, day.slice(0, 7)]);
  const att = await t.service(`select class_type_code c, class_type_snapshot n, level_number l from public.coach_attendance_records order by start_time`);
  assert.deepEqual(att, [{ c: 'P', n: 'Pair', l: 12 }, { c: 'S', n: 'Squad', l: 4 }]);
  assert.equal((await one(`select public.tournament_targets_save($1, '{"12": 3}')`, [owner])).ok, true);
  assert.match((await one(`select public.tournament_targets_save($1, '{"13": 3}')`, [owner])).message, /no level 13/);
});

test('a student is never given a level or type that does not exist; the answer names the academy’s own types', async () => {
  const wrong = await addStudent('Test Wrong', { level: 13, batch_type: 'X' });
  assert.deepEqual(wrong.details, { level: 'Choose an active level.', batch_type: 'Choose Individual, Squad, Group, Pair or Pod.' });
  await assert.rejects(t.service(`insert into public.students (full_name, level, batch_type) values ('Test Wrong', 3, 'X')`), /There is no batch type "X"/);
  await assert.rejects(t.service(`insert into public.students (full_name, level, batch_type) values ('Test Wrong', 13, 'G')`), /There is no level 13/);
});

test('a level or type in use can’t be hidden; a hidden one stays with past students and takes no new ones', async () => {
  let c = await cfg();
  const hide = () => { const n = structuredClone(c); type(n, 'P').active = false; level(n, 12).active = false; return n; };
  const r = await save(hide());
  assert.equal(r.error, 'blocked');
  const blocks = r.impact.filter((i: any) => i.severity === 'block');
  assert.deepEqual(blocks.map((i: any) => [i.key, i.count]), [['level_in_use_12', 2], ['type_in_use_P', 1]]);
  assert.deepEqual(blocks[1].items, ['Test Pair One (DUO12001)']);
  await t.service(`update public.students set status = 'past' where level = 12`);
  const done = await save(hide());
  assert.equal(done.ok, true, JSON.stringify(done));
  // the past student keeps the type, also for the engine; nobody new gets it, and the student comes back with another one
  assert.equal((await engineRow('DUO12001')).batch_type, 'P');
  assert.equal((await addStudent('Test Pair Two', { batch_type: 'P' })).details.batch_type, 'Choose Individual, Squad, Group or Pod.');
  await assert.rejects(t.service(`update public.students set status = 'current' where student_code = 'DUO12001'`), /The batch type Pair is hidden/);
  // a removed level takes nobody back either (owner 2026-12-22): the student comes back on a level in use
  await assert.rejects(t.service(`update public.students set status = 'current', batch_type = 'S' where student_code = 'DUO12001'`), /Level 12 is removed/);
  await t.service(`update public.students set status = 'current', batch_type = 'S', level = 11 where student_code = 'DUO12001'`);
  // ... and back: nothing was lost
  c = await cfg();
  const back = structuredClone(c);
  type(back, 'P').active = true;
  level(back, 12).active = true;
  assert.equal((await save(back)).ok, true);
  assert.deepEqual([type(await cfg(), 'P').student_id_prefix, level(await cfg(), 12).name], ['DUO', 'Master Room']);
});

test('order, other spellings and the rule for small classes can change; code and one-on-one can’t', async () => {
  const c = await cfg();
  const n = structuredClone(c);
  type(n, 'G').sort_order = 9;
  type(n, 'S').aliases = ['L', 'Team'];
  type(n, 'S').under_size_policy = 'block';
  level(n, 12).sort_order = 1;
  const r = await save(n);
  assert.equal(r.ok, true, JSON.stringify(r));
  const now = await cfg();
  assert.deepEqual(now.batch_types.map((b: any) => b.code), ['I', 'S', 'P', 'POD', 'G']);
  assert.deepEqual(now.levels.slice(0, 3).map((l: any) => l.number), [1, 12, 2]);
  assert.equal(await one(`select public.batch_type_code('team')`), 'S');

  const wrong: [string, (x: any) => void, string][] = [
    ['a type is missing', (x) => x.batch_types.pop(), 'batch_types'],
    ['a type twice', (x) => x.batch_types.push(structuredClone(type(x, 'P'))), 'batch_types'],
    ['no active type', (x) => x.batch_types.forEach((b: any) => (b.active = false)), 'batch_types'],
    ['code too long', (x) => x.batch_types.push({ code: 'TOOBIG', name: 'Z', min_size: 2, max_size: 3 }), 'batch_types.TOOBIG.code'],
    ['small letters', (x) => x.batch_types.push({ code: 'ab', name: 'Z', min_size: 2, max_size: 3 }), 'batch_types.ab.code'],
    ['the engine’s code of another type', (x) => x.batch_types.push({ code: 'L', name: 'Lesson', min_size: 2, max_size: 3 }), 'batch_types.L.code'],
    ['another type’s spelling as the code', (x) => x.batch_types.push({ code: 'DUO', name: 'Z', min_size: 2, max_size: 3 }), 'batch_types.DUO.code'],
    ['another type’s name', (x) => x.batch_types.push({ code: 'Q', name: 'pair', min_size: 2, max_size: 3 }), 'batch_types.Q.name'],
    ['another type’s code as a spelling', (x) => (type(x, 'P').aliases = ['g']), 'batch_types.P.aliases'],
    ['a word the engine keeps', (x) => x.batch_types.push({ code: 'T', name: 'Trio', min_size: 3, max_size: 3 }), 'batch_types.T.code'],
    ['a different code for the engine', (x) => x.batch_types.push({ code: 'Q', engine_code: 'QQ', name: 'Z', min_size: 2, max_size: 3 }), 'batch_types.Q.engine_code'],
    ['one-on-one changed', (x) => Object.assign(type(x, 'I'), { one_on_one: false, max_size: 2 }), 'batch_types.I.one_on_one'],
    ['one-on-one with two', (x) => x.batch_types.push({ code: 'Q', name: 'Z', min_size: 1, max_size: 2, one_on_one: true }), 'batch_types.Q.size'],
    ['shared with one', (x) => x.batch_types.push({ code: 'Q', name: 'Z', min_size: 1, max_size: 1 }), 'batch_types.Q.size'],
    ['rule for small classes', (x) => (type(x, 'P').under_size_policy = 'ignore'), 'batch_types.P.under_size_policy'],
    ['place in the list', (x) => (type(x, 'P').sort_order = 0), 'batch_types.P.sort_order'],
    ['a level is missing', (x) => x.levels.pop(), 'levels'],
    ['a level twice', (x) => x.levels.push({ number: 3, name: 'Again', short_code: 'AG' }), 'levels'],
    ['level 51', (x) => x.levels.push({ number: 51, name: 'Too far' }), 'levels.51.number'],
    ['a level without a name', (x) => x.levels.push({ number: 13 }), 'levels.13.name'],
    ['a level with another one’s name', (x) => x.levels.push({ number: 13, name: 'master room' }), 'levels.13.name'],
    ['tournament for a type that does not exist', (x) => x.tournaments.batch_types.push('Q'), 'tournaments.batch_types'],
  ];
  for (const [name, change, key] of wrong) {
    const x = structuredClone(now);
    change(x);
    const e = await save(x);
    assert.equal(e.error, 'invalid_input', `${name}: ${JSON.stringify(e)}`);
    assert.ok(e.details[key], `${name}: ${JSON.stringify(e.details)}`);
  }
  assert.equal((await cfg()).version, now.version, 'nothing was saved');
});

test('the new helpers are for the server only', async () => {
  for (const user of [admin, coach]) {
    await assert.rejects(t.as(user, `select public.batch_type_code('G')`), /permission denied/);
    await assert.rejects(t.as(user, `select * from app_private.main_batch_type`), /permission denied/);
    await assert.rejects(t.as(user, `select app_private.batch_type_choice()`), /permission denied/);
  }
});
