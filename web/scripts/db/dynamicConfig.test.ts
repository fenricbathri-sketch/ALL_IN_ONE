/**
 * Dynamic academy configuration (docs/features/14_dynamic_academy_config.md), step 1 — npm run test:db
 * The new settings are stored, read, checked and audited, and everything the engine and the pages knew before is the same.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { classKindMigration, createTestDb, MIGRATIONS_DIR, TestDb } from './harness';
import { ENGINE_CONFIG_FILE } from './engineConfig';
import { configFromVersion } from '../../shared/academyConfig';

const MIGRATION = '20261231180000_dynamic_config_model.sql';
const read = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'));
/** What the engine read before this work began (recorded with the golden snapshot, never written again). */
const BEFORE = read(path.join(path.dirname(ENGINE_CONFIG_FILE), 'config_before.json'));

/** Everything the document got with step 1 (opening windows and engine rules with step 4); a list entry is "*". */
const NEW_KEYS = [
  'basics', 'coach_rules', 'timetable', 'windows', 'engine_rules',
  ...['monthly_quota', 'class_minutes', 'level_mixing', 'can_run_parallel', 'distribution_weight', 'fill_order', 'cover_max_classes', 'student_id_prefix', 'active']
    .map((k) => `batch_types.*.${k}`),
  ...['short_code', 'rating_min', 'rating_max'].map((k) => `levels.*.${k}`),
  'tournaments.enabled', 'tournaments.sunday_enabled', 'tournaments.per_student_per_month', 'tournaments.grand.date_rule',
  'scheduling.max_classes_per_student_per_day', 'scheduling.regular_classes_on_sunday',
  'scheduling.move_classes_of_closed_days',
  'scheduling.quota_scope',              // one monthly number, or one per batch type (20261231256000)
  'coach_breaks',                        // recorded breaks stop new classes (20261231243000)
];

const isObject = (v: any) => !!v && typeof v === 'object' && !Array.isArray(v);
/** The part of `now` that `known` has too; the paths of everything else are collected in `added`. */
function knownPart(now: any, known: any, added = new Set<string>(), at = ''): any {
  if (Array.isArray(now) && Array.isArray(known)) return now.map((v, i) => knownPart(v, known[i], added, `${at}.*`));
  if (!isObject(now) || !isObject(known)) return now;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(now)) {
    const p = at ? `${at}.${k}` : k;
    if (k in known) out[k] = knownPart(v, known[k], added, p);
    else added.add(p);
  }
  return out;
}
const without = (o: any, ...keys: string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
/** A document as a save stores it: who plays tournaments is a set, kept in alphabetical order. */
const stored = (c: any) => {
  const n: any = structuredClone(without(c, 'version', 'updated_at'));
  n.tournaments.batch_types.sort();
  return n;
};
const type = (c: any, code: string) => c.batch_types.find((b: any) => b.code === code);
const level = (c: any, n: number) => c.levels.find((l: any) => l.number === n);

let t: TestDb;
let admin: string, coach: string;
const cfg = async (db = t) => (await db.service(`select public.academy_config_json() c`))[0].c;
const engine = async (db = t) => (await db.service(`select public.engine_config_json() c`))[0].c;
const save = async (config: any, version: number, db = t, actor = admin) =>
  (await db.service(`select public.academy_config_save($1, $2::jsonb, $3) r`, [actor, JSON.stringify(config), version]))[0].r;
const preview = async (config: any) => (await t.service(`select public.academy_config_preview($1::jsonb) r`, [JSON.stringify(config)]))[0].r;
const lastAudit = async (db = t) =>
  (await db.service(`select metadata from public.audit_logs where action = 'academy_config.updated' order by id desc limit 1`))[0].metadata;

before(async () => {
  t = await createTestDb();
  admin = await t.createAccount({ role: 'admin' });
  coach = await t.createAccount({ role: 'coach' });
});
after(async () => t.close());

test('the engine still gets the configuration of before this work; the new settings are only added', async () => {
  const added = new Set<string>();
  const now = knownPart(without(await engine(), 'updated_at'), BEFORE, added);
  // the only values that differ: what class kind (20261231250000, owner 2026-12-23) writes, the Sunday pairs and no limits
  assert.deepEqual(without(now, 'version'), without(classKindMigration(structuredClone(BEFORE)), 'version'));
  assert.deepEqual([...added].sort(), [...NEW_KEYS].sort());
});

test('Clevermate standard (the template file) is the configuration a migrated database has', async () => {
  const template = read(path.resolve(MIGRATIONS_DIR, '../../shared/academyTemplates/clevermate_standard.json'));
  assert.deepEqual(without(await cfg(), 'version', 'updated_at'), template,
    'a migration changed the standard settings: change web/shared/academyTemplates/clevermate_standard.json too');
});

/** Every new setting at a value that is not the standard. */
function ownSettings(c: any): any {
  const n = structuredClone(c);
  n.basics = { mode: 'hybrid', timezone: 'Asia/Dubai', week_starts_on: 6, level_display: 'name', template_key: 'small_academy', setup_done: false };
  n.coach_rules = { one_class_at_a_time: false, max_parallel_classes: 3, max_students_at_once: 12, parallel_same_level_only: false };
  n.timetable = { style: 'mixed', new_students_policy: 'fill_free_seats_first' };
  Object.assign(type(n, 'G'), { monthly_quota: 8, class_minutes: 60, level_mixing: 'neighbour_levels', can_run_parallel: true, distribution_weight: 1.5,
    fill_order: 'balance_sizes', cover_max_classes: 5, student_id_prefix: 'GRP', active: false });
  Object.assign(level(n, 3), { short_code: 'TS', rating_min: 400, rating_max: 900 });
  Object.assign(n.tournaments, { enabled: false, sunday_enabled: false, per_student_per_month: 2 });
  n.tournaments.grand.date_rule = 'last_saturday';
  Object.assign(n.scheduling, { regular_classes_on_sunday: true, move_classes_of_closed_days: false });
  return n;
}

test('new settings are saved, audited topic by topic, and what a document leaves out keeps its value', async () => {
  const c = await cfg();
  const own = ownSettings(c);
  const r = await save(own, c.version);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(stored(await cfg()), stored(own));
  const topics = ['basics', 'batch_types', 'coach_rules', 'levels', 'scheduling', 'timetable', 'tournaments'];
  assert.deepEqual([...r.changed].sort(), topics);
  const a = await lastAudit();
  assert.deepEqual(Object.keys(a.changes).sort(), topics);
  assert.equal(a.changes.coach_rules.from.one_class_at_a_time, true);
  assert.equal(a.changes.coach_rules.to.one_class_at_a_time, false);
  assert.equal(a.changes.basics.to.timezone, 'Asia/Dubai');

  // A page (or an older version) that does not know the new settings changes one it knows
  const older = knownPart(await cfg(), BEFORE);
  assert.equal(older.coach_rules, undefined);
  assert.equal(type(older, 'G').monthly_quota, undefined);
  older.scheduling.monthly_quota = 14;
  const p = await preview(older);
  assert.deepEqual(p.errors, {});
  assert.deepEqual(p.impact.map((i: any) => i.key), ['scheduling']);
  const r2 = await save(older, r.version);
  assert.equal(r2.ok, true, JSON.stringify(r2));
  assert.deepEqual(r2.changed, ['scheduling']);
  const expected = structuredClone(own);
  expected.scheduling.monthly_quota = 14;
  assert.deepEqual(stored(await cfg()), stored(expected));

  // One setting of a topic, and "empty" where a setting may be empty
  const one = structuredClone(older);
  one.coach_rules = { max_students_at_once: null };
  type(one, 'G').monthly_quota = null;
  type(one, 'G').cover_max_classes = null;                    // empty = no limit
  const r3 = await save(one, r2.version);
  assert.deepEqual([...r3.changed].sort(), ['batch_types', 'coach_rules']);
  const now = await cfg();
  assert.deepEqual(now.coach_rules, { ...own.coach_rules, max_students_at_once: null });
  assert.deepEqual(type(now, 'G'), { ...type(own, 'G'), monthly_quota: null, cover_max_classes: null });

  const back = await save(without(c, 'version'), r3.version); // the standard again, for the tests below
  assert.equal(back.ok, true, JSON.stringify(back));
  assert.deepEqual(stored(await cfg()), stored(c));
});

test('a topic every page sends, a level, a batch type or a weekday that is missing is still an error', async () => {
  const c = await cfg();
  for (const key of ['batch_types', 'levels', 'hours', 'morning', 'tournaments', 'scheduling', 'class_minutes', 'slot_step_minutes']) {
    const r = await save(without(c, key), c.version);
    assert.equal(r.error, 'invalid_input', key);
    assert.ok(r.details[key], `${key}: ${JSON.stringify(r.details)}`);
  }
  for (const key of ['batch_types', 'levels', 'hours']) {
    const r = await save({ ...c, [key]: c[key].slice(1) }, c.version);
    assert.ok(r.details?.[key], `${key}: ${JSON.stringify(r)}`);
  }
  assert.equal((await cfg()).version, c.version);
});

test('wrong values of the new settings are refused by name', async () => {
  const c = await cfg();
  const wrong: [string, (n: any) => void, string][] = [
    ['mode', (n) => (n.basics.mode = 'sometimes'), 'basics.mode'],
    ['time zone', (n) => (n.basics.timezone = 'Mars/Crater'), 'basics.timezone'],
    ['empty time zone', (n) => (n.basics.timezone = null), 'basics.timezone'],
    ['first weekday', (n) => (n.basics.week_starts_on = 7), 'basics.week_starts_on'],
    ['level display', (n) => (n.basics.level_display = 'colour'), 'basics.level_display'],
    ['template', (n) => (n.basics.template_key = 'No Spaces Please'), 'basics.template_key'],
    ['setup done', (n) => (n.basics.setup_done = null), 'basics.setup_done'],
    ['classes a month of a type', (n) => (type(n, 'G').monthly_quota = 32), 'batch_types.G.monthly_quota'],
    ['length of a type', (n) => (type(n, 'G').class_minutes = 20), 'batch_types.G.class_minutes'],
    ['levels of a type', (n) => (type(n, 'G').level_mixing = 'mixed'), 'batch_types.G.level_mixing'],
    ['weight', (n) => (type(n, 'G').distribution_weight = 0), 'batch_types.G.distribution_weight'],
    ['empty weight', (n) => (type(n, 'G').distribution_weight = null), 'batch_types.G.distribution_weight'],
    ['fill order', (n) => (type(n, 'G').fill_order = 'random'), 'batch_types.G.fill_order'],
    ['second coach below 0', (n) => (type(n, 'G').cover_max_classes = -1), 'batch_types.G.cover_max_classes'],
    ['second coach above 31', (n) => (type(n, 'G').cover_max_classes = 32), 'batch_types.G.cover_max_classes'],
    ['second coach in halves', (n) => (type(n, 'S').cover_max_classes = 2.5), 'batch_types.S.cover_max_classes'],
    ['second coach as a word', (n) => (type(n, 'I').cover_max_classes = 'many'), 'batch_types.I.cover_max_classes'],
    ['ID start', (n) => (type(n, 'G').student_id_prefix = 'too long!'), 'batch_types.G.student_id_prefix'],
    ['active', (n) => (type(n, 'G').active = null), 'batch_types.G.active'],
    ['one-on-one beside another class', (n) => (type(n, 'I').can_run_parallel = true), 'batch_types.I.can_run_parallel'],
    ['short name', (n) => (level(n, 3).short_code = 'much too long'), 'levels.3.short_code'],
    ['short name of another level', (n) => (level(n, 3).short_code = 'l4'), 'levels.3.short_code'],
    ['ratings', (n) => Object.assign(level(n, 3), { rating_min: 900, rating_max: 400 }), 'levels.3.rating'],
    ['Friday tournament', (n) => (level(n, 3).tournament_day = 'friday'), 'levels.3.tournament_day'],
    ['one class at a time', (n) => (n.coach_rules.one_class_at_a_time = null), 'coach_rules.one_class_at_a_time'],
    ['classes at once', (n) => (n.coach_rules.max_parallel_classes = 7), 'coach_rules.max_parallel_classes'],
    ['students at once', (n) => (n.coach_rules.max_students_at_once = 1), 'coach_rules.max_students_at_once'],
    ['tournaments on or off', (n) => (n.tournaments.enabled = 'yes'), 'tournaments.enabled'],
    ['tournaments a month', (n) => (n.tournaments.per_student_per_month = 11), 'tournaments.per_student_per_month'],
    ['day of the grand tournament', (n) => (n.tournaments.grand.date_rule = 'fifth_saturday'), 'tournaments.grand_date'],
    ['classes a day', (n) => (n.scheduling.max_classes_per_student_per_day = 5), 'scheduling.max_classes_per_student_per_day'],
    // not built in the engine yet (cfg_check_not_built)
    ['own length of a type', (n) => (type(n, 'G').class_minutes = 90), 'batch_types.G.class_minutes'],
    ['own length of a window', (n) => (n.windows.find((w: any) => w.weekday === 0).class_minutes = 90), 'windows.0'],
    ['two classes a day', (n) => (n.scheduling.max_classes_per_student_per_day = 2), 'scheduling.max_classes_per_student_per_day'],
    ['classes on Sunday', (n) => (n.scheduling.regular_classes_on_sunday = 'maybe'), 'scheduling.regular_classes_on_sunday'],
    ['timetable style', (n) => (n.timetable.style = 'copy'), 'timetable.style'],
    ['follow with a fixed count', (n) => (n.timetable.style = 'follow'), 'timetable.style'],
    ['new students', (n) => (n.timetable.new_students_policy = null), 'timetable.new_students_policy'],
  ];
  for (const [name, change, key] of wrong) {
    const n = structuredClone(c);
    change(n);
    const r = await save(n, c.version);
    assert.equal(r.error, 'invalid_input', `${name}: ${JSON.stringify(r)}`);
    assert.ok(r.details[key], `${name}: ${JSON.stringify(r.details)}`);
    assert.deepEqual((await preview(n)).errors, r.details, name);
  }
  assert.equal((await cfg()).version, c.version, 'nothing was saved');
});

test('only staff change the configuration, and only through the server', async () => {
  const c = await cfg();
  await assert.rejects(save(c, c.version, t, coach), /Admins only/);
  for (const user of [admin, coach]) {
    const json = JSON.stringify(c);
    await assert.rejects(t.as(user, `select public.academy_config_save($1, $2::jsonb, $3)`, [user, json, c.version]), /permission denied/);
    await assert.rejects(t.as(user, `select public.academy_config_preview($1::jsonb)`, [json]), /permission denied/);
    await assert.rejects(t.as(user, `select public.academy_config_errors($1::jsonb)`, [json]), /permission denied/);
    await assert.rejects(t.as(user, `select app_private.cfg_json(public.default_academy())`), /permission denied/);
    await assert.rejects(t.as(user, `select app_private.cfg_write_coach_rules($1::jsonb)`, [json]), /permission denied/);
    for (const [table, column] of [['academy_settings', 'one_class_at_a_time'], ['academy_batch_types', 'active'], ['academy_hours', 'is_open'],
      ['curriculum_levels', 'short_code'], ['coach_scheduling', 'parallel_mode']]) {
      await assert.rejects(t.as(user, `update public.${table} set ${column} = ${column}`), /permission denied/, table);
    }
  }
  // the document has the engine rules in it: a signed-in browser gets it from the server only
  for (const user of [admin, coach]) await assert.rejects(t.as(user, `select public.academy_config_json()`), /permission denied/);
  await assert.rejects(t.anon(`select public.academy_config_json()`), /permission denied/);
});

test('an academy with its own settings keeps every one of them; only the Friday tournament goes', async () => {
  let had: any;
  const own = await createTestDb({
    migration: MIGRATION,
    run: async (db) => {
      await db.exec(`
        insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000000c1', 'zz_test_coach@accounts.clevermate.invalid');
        insert into public.profiles (id, username, full_name, role, account_status, must_change_password)
          values ('00000000-0000-4000-8000-0000000000c1', 'zz_test_coach', 'Test coach', 'coach', 'active', false);
        update public.academy_hours set is_open = false, opens = null, closes = null where weekday = 2;
        update public.academy_hours set opens = '10:00', closes = '18:00' where weekday = 6;
        update public.academy_batch_types set name = 'Team', min_size = 5, max_size = 9, under_size_policy = 'block' where code = 'G';
        update public.curriculum_levels set name = 'Own name', isolated = true, tournament_group = 2 where level_number = 5;
        update public.curriculum_levels set active = false where level_number = 10;
        update public.curriculum_levels set tournament_day = 'friday' where level_number = 8;
        update public.academy_settings set version = version + 1, class_minutes = 45, slot_step_minutes = 30, morning_enabled = true, morning_days = '{1,3}',
          tournament_mode = 'manual', tournament_sunday_slots = '{10:00,12:30}', tournament_max_size = 16, tournament_batch_types = '{G}',
          coordinator_profile_id = '00000000-0000-4000-8000-0000000000c1', monthly_quota = 8, quota_mode = 'usual_weekdays', level_mixing = 'mixed',
          grand_enabled = false, grand_groups = '[[3,4]]', academy_id = null where id = 1;
      `);
      had = (await db.query<any>(`select public.engine_config_json() c`)).rows[0].c;
    },
  });
  try {
    const now = knownPart(await engine(own), had);
    assert.equal(level(had, 8).tournament_day, 'friday');
    const expected = structuredClone(had);
    level(expected, 8).tournament_day = 'none';
    // then class kind (20261231250000, owner 2026-12-23): the owner's Sunday pairs and no limits replace the academy's own
    // tournament groups and cap (level 8, no Friday tournament any more, plays Sundays with level 7)
    classKindMigration(expected);
    assert.deepEqual(without(now, 'version', 'updated_at'), without(expected, 'version', 'updated_at'));
    assert.equal(now.version, had.version + 3);

    const v = await own.service(`select version, reason, config from public.academy_config_versions order by version desc limit 3`);
    assert.match(v[0].reason, /class kind/);
    assert.match(v[1].reason, /^Clevermate standard/);
    assert.match(v[2].reason, /no Friday tournament/);
    assert.deepEqual(v[0].config, knownPart(await cfg(own), v[0].config), 'the last version is the whole configuration (the windows say the same again)');
    const a = await own.service(`select metadata from public.audit_logs where action = 'academy_config.updated' order by id desc limit 3`);
    const friday = a.map((x: any) => x.metadata).find((m: any) => m.changes.levels && !/class kind/.test(String(m.reason)));
    assert.equal(level({ levels: friday.changes.levels.from }, 8).tournament_day, 'friday');
    assert.equal(level({ levels: friday.changes.levels.to }, 8).tournament_day, 'none');

    // Once more: nothing changes
    const done = await cfg(own);
    await own.db.exec(fs.readFileSync(path.join(MIGRATIONS_DIR, MIGRATION), 'utf8'));
    const older: any = without(structuredClone(done), 'windows', 'engine_rules');     // (this file's reader is from before step 4)
    delete older.scheduling.move_classes_of_closed_days;
    delete older.scheduling.quota_scope;                                              // (monthly quota per type, 20261231256000)
    for (const b of older.batch_types) delete b.cover_max_classes;                     // (same coach per type, 20261231239000)
    assert.deepEqual(await cfg(own), older);
    assert.equal((await own.service(`select count(*)::int n from public.academy_config_versions where version > $1`, [done.version]))[0].n, 0);
  } finally {
    await own.close();
  }
});

test('going back to an older version: checked and saved like any change', async () => {
  const first = await cfg();
  const added = await save({
    ...first,
    levels: [...first.levels, { ...first.levels[0], number: 48, name: 'zz test level', sort_order: 99, short_code: 'ZZ' }],
    scheduling: { ...first.scheduling, monthly_quota: 9 },
  }, first.version);
  assert.equal(added.ok, true, JSON.stringify(added));
  const old = (await t.service<any>(`select config from public.academy_config_versions where version = $1`, [first.version]))[0].config;
  const back = await save(configFromVersion(old, added.config), added.version);
  assert.equal(back.ok, true, JSON.stringify(back));
  assert.equal(back.config.scheduling.monthly_quota, first.scheduling.monthly_quota);
  assert.equal(back.config.levels.find((l: any) => l.number === 48).active, false, 'a level added since is hidden, not removed');
  assert.deepEqual(back.config.windows, first.windows);
  assert.deepEqual(back.config.engine_rules, added.config.engine_rules);
});

test('time zone (step 7a): the date of the database follows the setting; a signed-out browser can’t ask for it', async () => {
  const now = await cfg();
  const away = await save({ ...now, basics: { ...now.basics, timezone: 'Pacific/Kiritimati' } }, now.version);
  assert.equal(away.ok, true, JSON.stringify(away));
  const [r] = await t.service<any>(`select public.academy_tz() tz, public.att_today() = (now() at time zone 'Pacific/Kiritimati')::date as same,
    has_function_privilege('anon', 'public.academy_tz()', 'execute') as anon`);
  assert.deepEqual([r.tz, r.same, r.anon], ['Pacific/Kiritimati', true, false]);
  const back = await save({ ...away.config, basics: now.basics }, away.version);
  assert.equal(back.ok, true, JSON.stringify(back));
  assert.equal((await t.service<any>(`select public.academy_tz() tz`))[0].tz, now.basics.timezone);
});
