/**
 * The setup wizard (docs/features/14_dynamic_academy_config.md §3) — npm run test:db
 * Every template is accepted by the database, one after the other on the same academy; only a Super Admin may do it, and only while
 * the academy has no current students.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, TestDb } from './harness';
import { configFromTemplate, TEMPLATES } from '../../shared/academyTemplates';
import type { AcademyConfig } from '../../shared/academyConfig';

let t: TestDb;
let owner: string, admin: string, coach: string;
const cfg = async (): Promise<AcademyConfig> => (await t.service<any>(`select public.academy_config_json() c`))[0].c;
const apply = async (config: unknown, version: number, actor = owner) =>
  (await t.service<any>(`select public.academy_setup_apply($1, $2::jsonb, $3) r`, [actor, JSON.stringify(config), version]))[0].r;
const state = async () => (await t.service<any>(`select public.academy_setup_state() s`))[0].s;
const template = (key: string) => TEMPLATES.find((x) => x.key === key)!.config;

before(async () => {
  t = await createTestDb();
  owner = await t.createAccount({ role: 'super_admin' });
  admin = await t.createAccount({ role: 'admin' });
  coach = await t.createAccount({ role: 'coach' });
});
after(async () => t.close());

test('a Coach, an Admin and the browser itself cannot use the setup', async () => {
  const now = await cfg();
  for (const who of [coach, admin]) await assert.rejects(apply(configFromTemplate(template('blank'), now), now.version, who), /Super Admins only/);
  const rights = await t.service<any>(`select r.rolname from pg_roles r where r.rolname in ('anon', 'authenticated')
    and (has_function_privilege(r.rolname, 'public.academy_setup_apply(uuid, jsonb, bigint, text, text)', 'execute') or has_function_privilege(r.rolname, 'public.academy_setup_state()', 'execute'))`);
  assert.deepEqual(rights, []);
  assert.equal((await cfg()).version, now.version);
});

for (const { key } of [...TEMPLATES, TEMPLATES[0]]) {
  test(`template ${key}: saved as it is, the levels nothing used are deleted, the rest is hidden`, async () => {
    const before = await cfg();
    const wanted = template(key);
    const r = await apply(configFromTemplate(wanted, before), before.version);
    assert.equal(r.ok, true, JSON.stringify(r));
    const now = await cfg();
    assert.equal(now.basics!.template_key, key);
    assert.equal(now.basics!.setup_done, true);
    assert.deepEqual(now.hours, wanted.hours, 'the hours in the file are those of its windows');
    assert.deepEqual(now.coach_rules, wanted.coach_rules);
    assert.deepEqual(now.scheduling, wanted.scheduling);
    assert.deepEqual(now.timetable, wanted.timetable);
    assert.deepEqual(now.levels.filter((l) => l.active), wanted.levels);
    // owner 2026-12-22: a level the academy does not keep and that nothing used is deleted, so the next new one takes the next number
    assert.deepEqual(now.levels.filter((l) => !l.active), [], 'the levels nothing used are deleted');
    assert.deepEqual(now.batch_types.filter((b) => b.active).map((b) => [b.code, b.name, b.min_size, b.max_size, b.one_on_one]),
      wanted.batch_types.map((b) => [b.code, b.name, b.min_size, b.max_size, b.one_on_one]));
    for (const b of before.batch_types) assert.equal(now.batch_types.find((x) => x.code === b.code)?.engine_code, b.engine_code);
    for (const [rule, value] of Object.entries(wanted.engine_rules!)) assert.deepEqual(now.engine_rules![rule], value, rule);
  });
}

test('the new names are audited and in the curriculum history; a refused setup renames nothing', async () => {
  const now = await cfg();
  const draft = configFromTemplate(template('blank'), now);
  const names = async () => (await t.service<any>(`select name from public.curriculum_levels order by level_number`)).map((x: any) => x.name);
  const old = await names();

  const bad = structuredClone(draft);
  bad.batch_types[0].max_size = 99;
  const r = await apply(bad, now.version);
  assert.deepEqual([r.ok, r.error, Object.keys(r.details)], [false, 'invalid_input', ['batch_types.G.size']]);
  const twice = structuredClone(draft);
  twice.levels[0].name = twice.levels[1].name.toUpperCase();
  assert.ok((await apply(twice, now.version)).details['levels.1.name'], 'two levels with one name');
  const stale = await apply(draft, now.version - 1);
  assert.equal(stale.error, 'stale');
  assert.deepEqual(await names(), old, 'nothing was renamed');

  assert.equal((await apply(draft, now.version)).ok, true);
  assert.equal((await names())[0], 'Beginner');
  const [audit] = await t.service<any>(`select actor_user_id, metadata from public.audit_logs where action = 'curriculum.level_renamed' order by id desc limit 1`);
  assert.deepEqual([audit.actor_user_id, audit.metadata.from, audit.metadata.to], [owner, old[0], 'Beginner']);
  const [version] = await t.service<any>(`select action, changed_by from public.curriculum_versions where action = 'level_renamed' order by version desc limit 1`);
  assert.deepEqual([version.action, version.changed_by], ['level_renamed', owner]);
});

test('with a current student the setup is refused and changes nothing; a past one does not matter', async () => {
  const id = (await t.service<any>(`insert into public.students (full_name, level, joining_date) values ('Made-up Student', 1, '2026-01-01') returning id`))[0].id;
  assert.equal((await state()).can_apply, false);
  const now = await cfg();
  const r = await apply(configFromTemplate(template('clevermate_standard'), now), now.version);
  assert.deepEqual([r.ok, r.error, r.status], [false, 'has_students', 409]);
  assert.deepEqual(await cfg(), now);
  await t.service(`delete from public.students where id = $1`, [id]);
  assert.deepEqual(await state(), { setup_done: true, can_apply: true });
});
