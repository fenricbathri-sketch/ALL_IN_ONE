/**
 * The engine rules (docs/features/14_dynamic_academy_config.md §2.8), step 4c — npm run test:db
 * One row per rule. Values saved before the step are taken over; the policy page, the engine's settings and the configuration
 * all write the same rows; advanced rules need a Super Admin.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createTestDb, MIGRATIONS_DIR, TestDb } from './harness';

const MIGRATION = '20261231220000_engine_rules.sql';
let t: TestDb;
let admin: string, owner: string, coach: string;
const one = async (sql: string, params: unknown[] = [], db = t) => Object.values((await db.service(sql, params))[0])[0] as any;
const cfg = (db = t) => one(`select public.academy_config_json()`, [], db);
const policy = (db = t) => one(`select policy from scheduler.engine_policy`, [], db);
const audits = () => t.service(`select action, metadata from public.audit_logs order by id desc`);
const savePolicy = (p: any, who = admin) => one(`select public.engine_policy_save($1, $2::jsonb)`, [who, JSON.stringify(p)]);
const saveRules = (r: any, who = admin) => one(`select public.engine_rules_save($1, $2::jsonb)`, [who, JSON.stringify(r)]);
const saveConfig = (c: any, who = admin) => one(`select public.academy_config_save($1, $2::jsonb, $3)`, [who, JSON.stringify(c), c.version]);

before(async () => {
  t = await createTestDb();
  admin = await t.createAccount({ role: 'admin' });
  owner = await t.createAccount({ role: 'super_admin' });
  coach = await t.createAccount({ role: 'coach' });
});
after(async () => t.close());

test('a new academy has every rule at its default, and the engine gets them', async () => {
  const c = await cfg();
  const rows = await t.service(`select key, value, default_value, name, meaning, rule_group from public.academy_engine_rules`);
  assert.equal(rows.length, 74);
  for (const r of rows as any[]) {
    assert.deepEqual(r.value, r.default_value, r.key);
    assert.deepEqual(c.engine_rules[r.key], r.value);
    assert.ok(r.name && r.meaning && r.rule_group, r.key);
  }
  const odd = await t.db.query(`select r.key from public.academy_engine_rules r where app_private.engine_rule_problem(r, r.default_value) is not null`);
  assert.deepEqual(odd.rows, [], 'a default value the check refuses');
  assert.deepEqual((await one(`select public.engine_config_json()`)).engine_rules, c.engine_rules);
});

test('values saved before this step are taken over, once; a name or value the engine ignored is not', async () => {
  const own = await createTestDb({
    migration: MIGRATION,
    run: async (db) => {
      await db.query(`update public.engine_policy set policy = $1::jsonb where id = 1`, [JSON.stringify({
        engine_version: 'shadow', golden_slots: { Monday: ['18:30'] }, churn_moves_per_month: 5, premiums: { strict: 0, flexible_normal: 70 }, unknown_field: 1,
        flexible_order: ['25:00'], weights: { joins_batch: { value: 75, label: 'x' }, rank_2nd: { value: -11, label: 'x' }, same_coach: { value: 99, label: 'not read' } },
      })]);
      await db.query(`insert into scheduler.active_metadata (key, value) values ('engine_settings', $1) on conflict (key) do update set value = excluded.value`,
        [JSON.stringify({ capacities: {}, objective_weights: { classes_covered: 900.5, joins_batch: 61, made_up: 3, same_coach: 'many' } })]);
    },
  });
  try {
    const c = await cfg(own);
    const standard = (await cfg()).engine_rules;
    const changed = Object.fromEntries(Object.entries(c.engine_rules).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(standard[k])));
    assert.deepEqual(changed, { golden_slots: { Monday: ['18:30'] }, churn_moves_per_month: 5, premium_flexible_normal: 70,
      cost_join: -75, cost_rank_2nd: 11, score_classes_covered: 900.5, score_joins_batch: 61 });
    const p = await policy(own);
    assert.deepEqual([p.engine_version, p.churn_moves_per_month, p.premiums.flexible_normal, p.weights.joins_batch.value], ['shadow', 5, 70, 75],
      'an engine of before this step still reads them in the old shape');
    await own.service(`update scheduler.active_metadata set value = '{"objective_weights": {"joins_batch": 5}}' where key = 'engine_settings'`);
    await own.db.exec(fs.readFileSync(path.join(MIGRATIONS_DIR, MIGRATION), 'utf8'));
    const older: any = structuredClone(c);
    delete older.scheduling.quota_scope;                 // (that older file's reader does not know it: 20261231256000)
    assert.deepEqual(await cfg(own), older, 'a second run changes nothing');
  } finally {
    await own.close();
  }
});

test('the policy page keeps its shape: what it sends goes into the rules, with a version and one audit line', async () => {
  const before = await cfg();
  const p = (await one(`select public.engine_policy_get($1)`, [admin])).policy;
  assert.deepEqual(await savePolicy(p), { ok: true, changed: [] });
  assert.equal((await cfg()).version, before.version, 'saving the same again makes no version');

  const r = await savePolicy({ ...p, makeup_policy: 'none', engine_version: 'shadow', premiums: { ...p.premiums, strict: 1 } });
  assert.deepEqual(r, { ok: true, changed: ['makeup_policy', 'premium_strict'] });
  const now = await cfg();
  assert.deepEqual([now.version, now.engine_rules.makeup_policy, now.engine_rules.premium_strict], [before.version + 1, 'none', 1]);
  assert.equal((await policy()).engine_version, 'shadow');
  assert.equal(now.engine_rules.engine_version, undefined, 'which engine builds is not a rule: undo never changes it');
  const [a] = await audits() as any[];
  assert.equal(a.action, 'settings.engine_policy_saved');
  assert.deepEqual(a.metadata.changes, { makeup_policy: { from: 'within_month', to: 'none' }, premium_strict: { from: 0, to: 1 }, engine_version: { from: null, to: 'shadow' } });
  assert.deepEqual((await one(`select config from public.academy_config_versions order by version desc limit 1`)).engine_rules, now.engine_rules);

  assert.equal((await savePolicy({ engine_version: 'v9' })).status, 422);
  const bad = await savePolicy({ pressure_quiet_days: 0, engine_version: 'v1' });
  assert.deepEqual([bad.status, bad.message], [422, 'Quiet weekday after … days: Enter a whole number from 1 to 365.']);
  assert.equal((await policy()).engine_version, 'shadow', 'nothing of a refused policy is saved');
  assert.equal((await savePolicy({ engine_version: 'v1', makeup_policy: 'within_month', premiums: { strict: 0 } })).ok, true);
});

test('the rules are a topic of the configuration: kept when left out, changed one by one, refused by name', async () => {
  const first = await cfg();
  const c = (await saveConfig(first)).config;              // (a first save puts the tournament types in order)
  const { engine_rules, ...older } = c;
  const r = await saveConfig({ ...older, scheduling: { ...older.scheduling, monthly_quota: 11 } });
  assert.deepEqual(r.changed, ['scheduling']);
  const r2 = await saveConfig({ ...r.config, engine_rules: { score_same_coach: 20.5 } });
  assert.deepEqual(r2.changed, ['engine_rules']);
  assert.deepEqual(r2.config.engine_rules, { ...engine_rules, score_same_coach: 20.5 });
  for (const [key, value, why] of [
    ['golden_enabled', 'yes', /on or off/], ['held_seats_per_golden_group_batch', 1.5, /whole number/], ['pressure_quiet_factor', 6, /0 to 5/],
    ['cost_join', null, /number/], ['makeup_policy', 'later', /within_month/], ['golden_slots', { Monday: '19:00' }, /weekday/], ['golden_slots', { Funday: ['19:00'] }, /weekday/],
    ['golden_slots', { Monday: ['7 PM'] }, /HH:MM/], ['flexible_order', ['18:00', 5], /HH:MM/], ['release_mode_weekdays', ['Mon'], /weekdays/], ['release_mode_months', ['2027-13'], /YYYY-MM/],
    ['golden_hour', true, /no such rule/],
  ] as [string, any, RegExp][]) {
    const bad = await saveConfig({ ...r2.config, engine_rules: { [key]: value } });
    assert.match(bad.details?.[`engine_rules.${key}`] || '', why, `${key}: ${JSON.stringify(bad)}`);
    assert.equal((await saveRules({ [key]: value })).status, 422);
  }
  assert.equal((await saveConfig({ ...r2.config, engine_rules: [] })).error, 'invalid_input');
  assert.equal((await saveConfig({ ...r2.config, scheduling: { ...r2.config.scheduling, move_classes_of_closed_days: null } })).error, 'invalid_input');
  const back = await saveConfig({ ...c, version: r2.version });
  assert.deepEqual(back.config.engine_rules, engine_rules);
});

test('advanced rules: an Admin sees them, only a Super Admin changes them', async () => {
  const c = await cfg();
  assert.equal((await saveConfig({ ...c, engine_rules: { limit_build_seconds: 20 } })).status, 403);
  assert.equal((await saveRules({ limit_build_seconds: 20 })).status, 403);
  assert.equal((await saveRules({ limit_build_seconds: 10, score_coach_load: -2 })).ok, true, 'sent along unchanged');
  assert.deepEqual((await saveRules({ limit_build_seconds: 20 }, owner)).changed, ['limit_build_seconds']);
  assert.equal((await saveRules({ limit_build_seconds: 10 }, owner)).ok, true);
});

test('coaches and browsers do not reach the rules', async () => {
  await assert.rejects(saveRules({ score_coach_load: 1 }, coach), /Admins only/);
  for (const user of [admin, owner, coach]) {
    await assert.rejects(t.as(user, `select * from public.academy_engine_rules`), /permission denied/);
    await assert.rejects(t.as(user, `select public.engine_rules_save($1, '{}'::jsonb)`, [user]), /permission denied/);
    await assert.rejects(t.as(user, `select public.engine_policy_json()`), /permission denied/);
  }
  await assert.rejects(t.anon(`select * from public.academy_engine_rules`), /permission denied/);
});
