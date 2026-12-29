/**
 * One monthly quota for the whole academy, or one per batch type; the student's own number wins (owner 2026-12-29) — npm run test:db
 * The engine's side of it: scheduler/tests/test_monthly_quota_scope.py. Made-up names only.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, TestDb } from './harness';

const MIGRATION = '20261231256000_monthly_quota_scope.sql';
const EVENINGS = { 0: [['17:00', '21:00']], 2: [['17:00', '21:00']] };
let t: TestDb;
let admin: string, coach: string;
const ids: Record<string, string> = {};
const one = async (sql: string, params: unknown[] = []) => Object.values((await t.service(sql, params))[0])[0] as any;
const cfg = () => one(`select public.academy_config_json()`);
const saveStudent = (id: string | null, f: object) => one(`select public.student_save($1, $2, $3::jsonb)`, [admin, id, JSON.stringify(f)]);
async function saveConfig(change: (c: any) => void, who = admin) {
  const c = await cfg();
  change(c);
  const run = (hash: string | null) => one(`select public.academy_config_save($1, $2::jsonb, $3, $4)`, [who, JSON.stringify(c), c.version, hash]);
  const r = await run(null);
  return r.error === 'needs_confirm' ? run(r.impact_hash) : r;
}
const type = (c: any, code: string) => c.batch_types.find((b: any) => b.code === code);
/** The number everywhere it is worked out: the engine's view and its text, the publish function, Attendance and the profile. */
async function count(name: string) {
  const [r] = await t.service<any>(`select v.required_classes n, v.data_json from scheduler.students v join public.students s on s.student_code = v.student_id where s.id = $1`, [ids[name]]);
  const same = [
    JSON.parse(r.data_json).required_classes,
    await one(`select required_classes from public.scheduler_required_classes() where student_id = $1`, [ids[name]]),
    (await t.service<any>(`select quota from public.attendance_quota_rows($1, '2030-05', $2)`, [admin, ids[name]]))[0].quota,
    (await one(`select public.student_month_json($1, '2030-05')`, [ids[name]])).counts.promised,
  ];
  assert.deepEqual(same, [r.n, r.n, r.n, r.n], 'every place says the same');
  return r.n;
}

before(async () => {
  t = await createTestDb();
  await t.db.exec(`create or replace function public.att_today() returns date language sql stable as $$ select date '2030-03-15' $$`);
  admin = await t.createAccount({ role: 'admin' });
  coach = await t.createAccount({ role: 'coach' });
  for (const [name, batch_type, own] of [['Single', 'I', null], ['Squad', 'S', null], ['Grouped', 'G', null], ['Own', 'G', 20]] as const) {
    const r = await saveStudent(null, { full_name: `Made Up ${name}`, level: 3, batch_type, availability: EVENINGS, joining_date: '2026-01-01', monthly_classes: own });
    assert.equal(r.ok, true, JSON.stringify(r));
    ids[name] = r.id;
  }
});
after(async () => t.close());
const all = async () => [await count('Single'), await count('Squad'), await count('Grouped'), await count('Own')];

test('one number for the whole academy: everyone follows it, only a student’s own number differs', async () => {
  assert.equal((await cfg()).scheduling.quota_scope, 'academy');
  assert.deepEqual(await all(), [12, 12, 12, 20]);
  const r = await saveConfig((c) => { c.scheduling.monthly_quota = 10; type(c, 'G').monthly_quota = 8; });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(await all(), [10, 10, 10, 20], 'the number of a batch type is kept, not used');
});

test('a number per batch type: each one in use needs it, also a new one', async () => {
  const r = await saveConfig((c) => { c.scheduling.quota_scope = 'batch_type'; });
  assert.deepEqual([r.ok, r.status, Object.keys(r.details).sort()], [false, 422, ['batch_types.I.monthly_quota', 'batch_types.S.monthly_quota']]);
  const set = await saveConfig((c) => { c.scheduling.quota_scope = 'batch_type'; type(c, 'I').monthly_quota = 4; type(c, 'S').monthly_quota = 31; });
  assert.equal(set.ok, true, JSON.stringify(set));
  assert.deepEqual(await all(), [4, 31, 8, 20]);
  const fresh = (n?: number) => (c: any) => void c.batch_types.push({ code: 'Q', name: 'Quartet', min_size: 2, max_size: 4, ...(n ? { monthly_quota: n } : {}) });
  assert.ok((await saveConfig(fresh())).details['batch_types.Q.monthly_quota']);
  assert.equal((await saveConfig(fresh(17))).ok, true);
  ids.New = (await saveStudent(null, { full_name: 'Made Up New', level: 3, batch_type: 'Q', availability: EVENINGS, joining_date: '2026-01-01' })).id;
  assert.equal(await count('New'), 17);
  assert.ok((await saveConfig((c) => { c.scheduling.quota_scope = 'week'; })).details['scheduling.quota_scope']);
  await assert.rejects(saveConfig((c) => { c.scheduling.quota_scope = 'academy'; }, coach), /Admins only/);
});

test('an older page that does not know the choice keeps it', async () => {
  const r = await saveConfig((c) => { delete c.scheduling.quota_scope; });
  assert.deepEqual([r.ok, r.config.scheduling.quota_scope], [true, 'batch_type']);
});

test('another batch type brings its number at once, unless the student has their own; a month that is over and the same number stay', async () => {
  const months = async (n: string) => (await t.service<any>(`select month, quota, source from public.monthly_quotas where student_id = $1 order by month`, [ids[n]])).map((q) => [q.month, q.quota, q.source]);
  for (const n of ['Grouped', 'Own']) for (const m of ['2030-02', '2030-04']) await one(`select public.set_monthly_quota($1, $2, $3, 9)`, [admin, ids[n], m]);
  await saveStudent(ids.Grouped, { batch_type: 'I' });
  await saveStudent(ids.Own, { batch_type: 'I' });
  assert.deepEqual([await count('Grouped'), await count('Own')], [4, 20]);
  assert.deepEqual(await months('Grouped'), [['2030-02', 9, 'manual'], ['2030-04', 4, 'scheduler']]);
  assert.deepEqual(await months('Own'), [['2030-02', 9, 'manual'], ['2030-04', 9, 'manual']], 'their own number did not change');
  const n = await one(`select count(*)::int from public.attendance_audit where student_id = $1 and meta ->> 'why' = 'batch_type_changed'`, [ids.Grouped]);
  assert.equal(n, 1);
});

test('counted by usual weekdays, another batch type leaves the saved months alone', async () => {
  await t.service(`update public.academy_settings set quota_mode = 'usual_weekdays' where id = 1`);
  await one(`select public.set_monthly_quota($1, $2, '2030-06', 9)`, [admin, ids.Single]);
  await saveStudent(ids.Single, { batch_type: 'S' });
  const [q] = await t.service<any>(`select quota, source from public.monthly_quotas where student_id = $1 and month = '2030-06'`, [ids.Single]);
  assert.deepEqual([q.quota, q.source], [9, 'manual']);
  await t.service(`update public.academy_settings set quota_mode = 'fixed' where id = 1`);
});

test('back to one number: everyone follows the academy again, the types keep theirs', async () => {
  const r = await saveConfig((c) => { c.scheduling.quota_scope = 'academy'; });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(await all(), [10, 10, 10, 20]);
  assert.equal(type(r.config, 'Q').monthly_quota, 17);
  const again = await saveConfig((c) => { c.scheduling.quota_scope = 'batch_type'; });
  assert.deepEqual([again.ok, await count('New')], [true, 17]);
});

test('every batch type can be taken out of the tournaments', async () => {
  const r = await saveConfig((c) => { c.tournaments.batch_types = []; });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual((await one(`select public.engine_config_json()`)).tournaments.batch_types, []);
});

test('the update changes nobody’s number, and running it again keeps the choice', async () => {
  let had: any[] = [];
  const old = await createTestDb({
    migration: MIGRATION,
    run: async (db) => {
      await db.exec(`update public.academy_batch_types set monthly_quota = 8 where code = 'G';
        insert into public.students (full_name, level, batch_type, status, monthly_classes, student_code)
        values ('Made Up A', 3, 'G', 'current', null, 'ZZT1'), ('Made Up B', 3, 'I', 'current', null, 'ZZT2'), ('Made Up C', 3, 'S', 'current', 5, 'ZZT3');`);
      had = (await db.query(`select student_code, required_classes from public.scheduler_required_classes() order by 1`)).rows as any[];
    },
  });
  try {
    const now = () => old.service(`select student_code, required_classes from public.scheduler_required_classes() order by 1`);
    assert.deepEqual(had.map((x) => x.required_classes), [8, 12, 5]);
    assert.deepEqual(await now(), had);
    const c = Object.values((await old.service(`select public.academy_config_json()`))[0])[0] as any;
    assert.deepEqual([c.scheduling.quota_scope, ...c.batch_types.map((b: any) => b.monthly_quota)], ['batch_type', 12, 12, 8]);
    assert.deepEqual(Object.values((await old.service(`select public.academy_config_errors(public.academy_config_json())`))[0])[0], {}, 'the next save is not refused');
  } finally {
    await old.close();
  }
});
