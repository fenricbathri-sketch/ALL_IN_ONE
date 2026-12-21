/**
 * Excel start, step 2 (docs/PLAN_excel_start_2026-12-21.md section 3) — npm run test:db
 * The student's own classes a month wins over the batch type's number, which wins over the academy's: the same number for the
 * engine and for Attendance. Made-up names only.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, TestDb } from './harness';

const EVENINGS = { 0: [['17:00', '21:00']], 2: [['17:00', '21:00']] };
let t: TestDb;
let admin: string, coach: string, id: string, code: string;
const one = async (sql: string, params: unknown[] = []) => Object.values((await t.service(sql, params))[0])[0] as any;
const save = (sid: string | null, fields: Record<string, unknown>, who = admin) => one(`select public.student_save($1, $2, $3::jsonb)`, [who, sid, JSON.stringify(fields)]);
const engine = async () => {
  const [r] = await t.service(`select required_classes, data_json from scheduler.students where student_id = $1`, [code]);
  const d = JSON.parse(r.data_json);
  const fn = await one(`select required_classes from public.scheduler_required_classes() where student_code = $1`, [code]);
  assert.deepEqual([d.required_classes, fn], [r.required_classes, r.required_classes], 'the view, its text and the function agree');
  return { count: r.required_classes, own: d.own_monthly_classes };
};
const audits = () => one(`select count(*)::int from public.audit_logs where target_id = $1 and metadata -> 'changes' ? 'monthly_classes'`, [id]);

before(async () => {
  t = await createTestDb();
  await t.db.exec(`create or replace function public.att_today() returns date language sql stable as $$ select date '2030-03-15' $$`);
  admin = await t.createAccount({ role: 'admin' });
  coach = await t.createAccount({ role: 'coach' });
  const r = await save(null, { full_name: 'Made Up One', level: 3, batch_type: 'G', availability: EVENINGS });
  id = r.id; code = r.student_code;
});
after(async () => t.close());

test('own number, then the batch type, then the academy; empty goes back to Settings', async () => {
  assert.deepEqual(await engine(), { count: 12, own: undefined }, 'no own number: the academy’s, and nothing new in the text');
  await t.service(`update public.academy_batch_types set monthly_quota = 8 where code = 'G'`);
  assert.equal((await engine()).count, 8);
  const version = () => one(`select version::text from scheduler.data_version where id = 1`);
  const v0 = await version();
  assert.equal((await save(id, { monthly_classes: 10 })).ok, true);
  assert.deepEqual(await engine(), { count: 10, own: 10 });
  assert.notEqual(await version(), v0, 'the engine is told at once');
  assert.equal((await save(id, { full_name: 'Made Up Uno' })).ok, true);
  assert.equal((await engine()).count, 10, 'a save that does not send the number keeps it');
  await save(id, { monthly_classes: null });
  assert.deepEqual(await engine(), { count: 8, own: undefined });
  await t.service(`update public.academy_batch_types set monthly_quota = null where code = 'G'`);
  assert.equal((await engine()).count, 12);
});

test('only 1 to 31; a coach is refused; every change is in the audit log, no change is not', async () => {
  for (const bad of [0, 32, -1, 'ten', 4.5]) {
    const r = await save(id, { monthly_classes: bad });
    assert.equal(r.ok, false, String(bad));
    assert.ok(r.details.monthly_classes);
  }
  await assert.rejects(save(id, { monthly_classes: 5 }, coach), /Admins only/);
  await assert.rejects(t.as(coach, `update public.students set monthly_classes = 5 where id = '${id}'`), /permission denied/);
  const n = await audits();
  await save(id, { monthly_classes: 6 });
  await save(id, { monthly_classes: 6 });
  assert.equal(await audits(), n + 1);
});

test('Attendance: a number typed for a month ahead follows the student’s own number; this month stays', async () => {
  for (const m of ['2030-03', '2030-04']) await one(`select public.set_monthly_quota($1, $2, $3, 9)`, [admin, id, m]);
  await save(id, { monthly_classes: 10 });
  const rows = await t.service(`select month, quota, source from public.monthly_quotas where student_id = $1 order by month`, [id]);
  assert.deepEqual(rows, [{ month: '2030-03', quota: 9, source: 'manual' }, { month: '2030-04', quota: 10, source: 'scheduler' }]);
});
