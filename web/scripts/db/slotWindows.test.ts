/**
 * Named opening windows (docs/features/14_dynamic_academy_config.md §2.4), step 4b — npm run test:db
 * The windows are the one place for opening times: hours and morning follow from them, and a page that only knows hours and
 * morning still changes the right window.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { classKindMigration, createTestDb, MIGRATIONS_DIR, TestDb } from './harness';

const MIGRATION = '20261231210000_slot_windows.sql';
const PLAIN = { class_minutes: null, slot_step_minutes: null, batch_types: [], levels: [], active: true, kind: 'standard' };
const win = (weekday: number, name: string, opens: string, closes: string, more = {}) => ({ weekday, name, opens, closes, ...PLAIN, ...more });
const short = (c: any, weekday?: number) => c.windows.filter((w: any) => weekday === undefined || w.weekday === weekday)
  .map((w: any) => `${w.weekday} ${w.name} ${w.opens}-${w.closes}${w.kind === 'standard' ? '' : ' ask'}${w.active ? '' : ' off'}`);
const day = (c: any, weekday: number) => c.hours.find((h: any) => h.weekday === weekday);

let t: TestDb;
let admin: string, coach: string;
const cfg = async (db = t) => (await db.service(`select public.academy_config_json() c`))[0].c;
const save = async (config: any, db = t) => (await db.service(`select public.academy_config_save($1, $2::jsonb, $3) r`,
  [admin, JSON.stringify(config), (await cfg(db)).version]))[0].r;
/** The change saved, or the errors it is refused for. */
const change = async (edit: (c: any) => void) => {
  const c = await cfg();
  edit(c);
  const r = await save(c);
  return r.ok ? r.config : { errors: r.details, message: r.message };
};
const withoutWindows = ({ windows, ...c }: any) => c;

before(async () => {
  t = await createTestDb();
  admin = await t.createAccount({ role: 'admin' });
  coach = await t.createAccount({ role: 'coach' });
});
after(async () => t.close());

/** The copies for the database's own functions always say what the document says. */
async function copiesAgree(db = t) {
  const c = await cfg(db);
  const hours = await db.service(`select weekday, is_open, public.hhmm(opens) opens, public.hhmm(closes) closes from public.academy_hours order by weekday`);
  assert.deepEqual(hours, c.hours);
  const [m] = await db.service(`select morning_enabled enabled, morning_days days, public.hhmm(morning_opens) opens, public.hhmm(morning_closes) closes from public.academy_settings`);
  assert.deepEqual(m, c.morning);
}

test('the standard academy starts with the windows its hours and morning already say', async () => {
  const c = await cfg();
  assert.deepEqual(short(c, 0), ['0 Morning 06:00-08:00 ask off', '0 Evening 17:00-21:00']);
  assert.deepEqual(short(c, 6), ['6 Day 09:00-15:00']);
  assert.equal(c.windows.length, 13);
  await copiesAgree();
});

test('an academy with its own hours keeps them: a closed day with a morning, morning on two days', async () => {
  let had: any;
  const own = await createTestDb({
    migration: MIGRATION,
    run: async (db) => {
      await db.exec(`
        update public.academy_hours set is_open = false, opens = null, closes = null where weekday in (2, 6);
        update public.academy_hours set opens = '13:30', closes = '18:00' where weekday = 5;
        update public.academy_settings set morning_enabled = true, morning_days = '{1,2}', morning_opens = '07:00', morning_closes = '09:00', version = version + 1 where id = 1;`);
      had = (await db.query<any>(`select public.academy_config_json() c`)).rows[0].c;
    },
  });
  try {
    const now = await cfg(own);
    const { engine_rules, ...known } = withoutWindows(now);              // (the engine rules came one migration later)
    const { move_classes_of_closed_days, quota_scope, ...scheduling } = known.scheduling;   // (both came later)
    known.batch_types = known.batch_types.map(({ cover_max_classes, ...b }: any) => b);   // (same coach per type, 20261231239000)
    // (class kind, 20261231250000, came later: the Sunday pairs, no limits, one version)
    const { updated_at: was, ...expected } = classKindMigration(structuredClone(had));
    const { updated_at: is, ...rest } = known;
    assert.deepEqual({ ...rest, scheduling }, expected, 'nothing else in the document changed');
    assert.deepEqual(short(now).filter((s: string) => /^[1256]/.test(s)),
      ['1 Morning 07:00-09:00 ask', '1 Evening 17:00-21:00', '2 Morning 07:00-09:00 ask', '5 Afternoon 13:30-18:00']);
    await copiesAgree(own);
    await own.db.exec(fs.readFileSync(path.join(MIGRATIONS_DIR, MIGRATION), 'utf8'));
    assert.deepEqual(await cfg(own), now, 'a second run changes nothing');
  } finally {
    await own.close();
  }
});

test('a page that only knows hours and morning changes the windows, with or without sending them along', async () => {
  for (const sent of [(c: any) => c, withoutWindows]) {
    const start = await cfg();
    const send = async (edit: (c: any) => void) => {
      const c = structuredClone(await cfg());
      edit(c);
      const r = await save(sent(c));
      assert.equal(r.ok, true, JSON.stringify(r));
      await copiesAgree();
      return r;
    };
    let r = await send(() => {});                                  // (a first save puts some lists in order)
    r = await send((c) => (day(c, 0).closes = '22:00'));
    assert.deepEqual(short(r.config, 0), ['0 Morning 06:00-08:00 ask off', '0 Evening 17:00-22:00']);
    assert.deepEqual([...r.changed].sort(), ['hours', 'windows']);

    // closed: the window is kept, switched off; open again: the same window
    r = await send((c) => (day(c, 1).is_open = false));
    assert.deepEqual(short(r.config, 1), ['1 Morning 06:00-08:00 ask off', '1 Evening 17:00-21:00 off']);
    assert.deepEqual(day(r.config, 1), { weekday: 1, is_open: false, opens: null, closes: null });
    r = await send((c) => Object.assign(day(c, 1), { is_open: true, opens: '17:00', closes: '21:00' }));
    assert.deepEqual(short(r.config, 1), ['1 Morning 06:00-08:00 ask off', '1 Evening 17:00-21:00']);

    r = await send((c) => (c.morning = { enabled: true, days: [4, 0], opens: '07:00', closes: '09:00' }));
    assert.deepEqual(short(r.config).filter((s: string) => s.includes('Morning')), ['0 Morning 07:00-09:00 ask', '4 Morning 07:00-09:00 ask']);
    assert.deepEqual(r.config.morning, { enabled: true, days: [0, 4], opens: '07:00', closes: '09:00' });
    r = await send((c) => (c.morning.enabled = false));
    assert.deepEqual(r.config.morning, { enabled: false, days: [0, 4], opens: '07:00', closes: '09:00' });

    r = await send((c) => Object.assign(c, { hours: start.hours, morning: start.morning }));
    assert.deepEqual(r.config.windows, start.windows, 'back to the standard');
  }
});

test('several named windows a day: hours and morning follow, and so does everything that reads them', async () => {
  const start = await cfg();
  const now = await change((c) => {
    c.windows = [
      ...c.windows.filter((w: any) => w.weekday > 1),
      win(0, 'Evening', '17:00', '21:00'), win(0, 'After school', '14:00', '16:00', { batch_types: ['G'], levels: [3, 1, 3], slot_step_minutes: 30 }),
      win(0, 'Before school', '06:00', '07:00', { kind: 'permission_only' }),
      { weekday: 1, name: ' Only then ', opens: '17:00', closes: '18:00' },       // everything else: the usual value
    ];
  });
  assert.deepEqual(short(now, 0), ['0 Before school 06:00-07:00 ask', '0 After school 14:00-16:00', '0 Evening 17:00-21:00']);
  assert.deepEqual(now.windows.find((w: any) => w.name === 'After school'), win(0, 'After school', '14:00', '16:00', { batch_types: ['G'], levels: [1, 3], slot_step_minutes: 30 }));
  assert.deepEqual(now.windows.find((w: any) => w.weekday === 1), win(1, 'Only then', '17:00', '18:00'));
  assert.deepEqual(day(now, 0), { weekday: 0, is_open: true, opens: '14:00', closes: '21:00' });
  assert.deepEqual(now.morning, { enabled: true, days: [0], opens: '06:00', closes: '07:00' });
  await copiesAgree();
  assert.deepEqual((await t.service(`select public.engine_config_json() c`))[0].c.windows, now.windows, 'the engine gets them');
  const [a] = await t.service(`select metadata from public.audit_logs where action = 'academy_config.updated' order by id desc limit 1`);
  assert.deepEqual(a.metadata.changes.windows.to, now.windows);

  // A setting of one window, the rest left out
  const one = await change((c) => (c.windows = c.windows.map((w: any) => (w.name === 'After school' ? { weekday: 0, name: 'After school', levels: [] } : w))));
  assert.deepEqual(one.windows.find((w: any) => w.name === 'After school'), win(0, 'After school', '14:00', '16:00', { batch_types: ['G'], slot_step_minutes: 30 }));

  // The old page: another setting is fine, this day is not (it can't say which window it means)
  const other = await change((c) => { delete c.windows; c.scheduling.monthly_quota = 10; day(c, 1).closes = '19:00'; });
  assert.deepEqual([other.scheduling.monthly_quota, short(other, 1)], [10, ['1 Only then 17:00-19:00']]);
  assert.match((await change((c) => (day(c, 0).closes = '20:00'))).errors['hours.0'], /several opening windows/);
  // … but closing and opening the whole day is
  const closed = await change((c) => (day(c, 0).is_open = false));
  assert.deepEqual(short(closed, 0), ['0 Before school 06:00-07:00 ask', '0 After school 14:00-16:00 off', '0 Evening 17:00-21:00 off']);
  const open = await change((c) => Object.assign(day(c, 0), { is_open: true, opens: '14:00', closes: '21:00' }));
  assert.deepEqual(short(open, 0), short(one, 0));

  const back = await save({ ...start, version: undefined });
  assert.equal(back.ok, true, JSON.stringify(back));
  assert.deepEqual(withoutWindows({ ...back.config, version: 0, updated_at: 0 }), withoutWindows({ ...start, version: 0, updated_at: 0 }));
  assert.deepEqual(back.config.windows, start.windows);
});

test('wrong windows are refused with the day and the reason; nothing is saved', async () => {
  const c = await cfg();
  const wrong: [string, any[] | any, string, RegExp][] = [
    ['not a list', null, 'windows', /missing/],
    ['no weekday', [win(9, 'A', '10:00', '12:00')], 'windows', /weekday/],
    ['no name', [win(1, '', '10:00', '12:00')], 'windows.1', /name/],
    ['two of one name', [win(1, 'Late', '10:00', '12:00'), win(1, 'late', '13:00', '15:00')], 'windows.1', /own name/],
    ['closes first', [win(1, 'A', '12:00', '10:00')], 'windows.1', /before it closes/],
    ['no time', [win(1, 'A', '25:00', '26:00')], 'windows.1', /HH:MM/],
    ['too short', [win(1, 'A', '10:00', '10:45')], 'windows.1', /one class long/],
    ['overlap', [win(1, 'A', '10:00', '12:00'), win(1, 'B', '11:30', '13:00')], 'windows.1', /overlap/],
    ['kind', [win(1, 'A', '10:00', '12:00', { kind: 'secret' })], 'windows.1', /everybody/],
    ['in use', [win(1, 'A', '10:00', '12:00', { active: null })], 'windows.1', /in use/],
    ['start times', [win(1, 'A', '10:00', '12:00', { slot_step_minutes: 5 })], 'windows.1', /15–120/],
    ['batch type', [win(1, 'A', '10:00', '12:00', { batch_types: ['ZZ'] })], 'windows.1', /batch types/],
    ['level', [win(1, 'A', '10:00', '12:00', { levels: [99] })], 'windows.1', /levels/],
    ['never open', [win(1, 'A', '10:00', '12:00', { kind: 'permission_only' })], 'hours', /at least one day/],
    ['tournament in the break', [win(6, 'A', '08:00', '10:30'), win(6, 'B', '11:30', '15:00')], 'tournaments.sunday_slots', /break/],
  ];
  for (const [name, windows, key, text] of wrong) {
    const r = await save({ ...c, windows });
    assert.equal(r.error, 'invalid_input', `${name}: ${JSON.stringify(r)}`);
    assert.match(r.details[key] || '', text, `${name}: ${JSON.stringify(r.details)}`);
  }
  // Windows that follow each other are fine, also one that is switched off under another
  const r = (await t.service(`select public.academy_config_preview($1::jsonb) r`, [JSON.stringify({ ...c, windows: [
    win(1, 'Afternoon', '14:00', '17:00'), win(1, 'Evening', '17:00', '21:00'), win(1, 'Summer', '15:00', '19:00', { active: false }), win(6, 'Day', '09:00', '15:00')] })]))[0].r;
  assert.deepEqual(r.errors, {});
  assert.deepEqual(await cfg(), c);
});

test('an upcoming class in the new break, or on a new day off, is listed before saving', async () => {
  const c = await cfg();
  await t.service(`insert into public.class_sessions (session_key, class_date, start_time, end_time, coach_name, level, batch_type, status)
    values ('W-1', '2099-01-05', '18:00', '19:00', 'COACH', 3, 'G', 'scheduled'), ('W-2', '2099-01-05', '19:00', '20:00', 'COACH', 3, 'G', 'scheduled')`);   // a Monday
  const outside = async (windows: any[]) => ((await t.service(`select public.academy_config_preview($1::jsonb) r`, [JSON.stringify({ ...c, windows })]))[0].r)
    .impact.find((i: any) => i.key === 'outside_hours')?.count ?? 0;
  const rest = c.windows.filter((w: any) => w.weekday !== 0);
  assert.equal(await outside([...rest, win(0, 'A', '17:00', '18:30'), win(0, 'B', '19:00', '21:00')]), 1, 'the 6 PM class runs into the break');
  assert.equal(await outside([...rest, win(0, 'A', '17:00', '18:30'), win(0, 'B', '18:30', '21:00')]), 0, 'no break: nothing is cut');
  assert.equal(await outside(rest), 2);
  await t.service(`delete from public.class_sessions where session_key in ('W-1', 'W-2')`);
});

test('everybody with an account may read the windows, nobody writes them directly', async () => {
  assert.equal((await t.as(coach, `select count(*)::int n from public.academy_slot_windows`))[0].n, 13);
  for (const user of [admin, coach]) {
    await assert.rejects(t.as(user, `update public.academy_slot_windows set name = name`), /permission denied/);
    await assert.rejects(t.as(user, `delete from public.academy_slot_windows where weekday = 0`), /permission denied/);
    await assert.rejects(t.as(user, `select app_private.cfg_write_hours('{}'::jsonb)`), /permission denied/);
  }
  await assert.rejects(t.anon(`select * from public.academy_slot_windows`), /permission denied/);
});
