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
  assert.equal((await engine()).count, 12, 'one number for the whole academy: a type’s own is kept, not used');
  await t.service(`update public.academy_settings set quota_scope = 'batch_type' where id = 1`);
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
  await t.service(`update public.academy_settings set quota_scope = 'academy' where id = 1`);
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

const quotas = () => t.service(`select month, quota, source from public.monthly_quotas where student_id = $1 order by month`, [id]);
const shown = async (month: string, sid = id) => {
  const [r] = await t.service(`select quota, quota_source from public.attendance_quota_rows($1, $2, $3)`, [admin, month, sid]);
  return r && [r.quota, r.quota_source];
};

test('Attendance: a new own number counts from this month on, also over a number typed there; a month that is over keeps its number', async () => {
  await t.service(`update public.students set start_date = '2030-01-01' where id = $1`, [id]);
  for (const m of ['2030-02', '2030-03', '2030-04']) await one(`select public.set_monthly_quota($1, $2, $3, 9)`, [admin, id, m]);
  await save(id, { monthly_classes: 10 });
  assert.deepEqual(await quotas(), [
    { month: '2030-02', quota: 9, source: 'manual' }, { month: '2030-03', quota: 10, source: 'scheduler' }, { month: '2030-04', quota: 10, source: 'scheduler' }]);
  const n = await one(`select count(*)::int from public.attendance_audit where student_id = $1 and action = 'quota_set' and meta ->> 'why' = 'own_monthly_classes_changed'`, [id]);
  assert.equal(n, 2, 'each changed month is in the audit log');
  await save(id, { monthly_classes: null });
  assert.deepEqual((await quotas()).map((q: any) => q.quota), [9, 12, 12], 'empty = the number in Settings again');
});

test('a new start date also counts at once over a number typed in Attendance; a month that is over keeps its number', async () => {
  await save(id, { monthly_classes: 12 });
  await t.service(`update public.students set start_date = '2030-01-01' where id = $1`, [id]);
  for (const m of ['2030-02', '2030-03', '2030-04']) await one(`select public.set_monthly_quota($1, $2, $3, 9)`, [admin, id, m]);
  await t.service(`update public.students set start_date = '2030-03-18' where id = $1`, [id]);
  const share = (month: string) => one(`select public.student_month_share($1, $2, 12)`, [id, month]);
  const [march, april] = [await share('2030-03'), await share('2030-04')];
  assert.ok(march < 12 && april === 12, 'joins during March: a share of March, all of April');
  assert.deepEqual(await quotas(), [
    { month: '2030-02', quota: 9, source: 'manual' }, { month: '2030-03', quota: march, source: 'scheduler' }, { month: '2030-04', quota: april, source: 'scheduler' }]);
  const n = await one(`select count(*)::int from public.attendance_audit where student_id = $1 and action = 'quota_set' and meta ->> 'why' = 'start_date_changed'`, [id]);
  assert.equal(n, 2, 'each changed month is in the audit log');
  await t.service(`update public.students set start_date = '2030-01-01' where id = $1`, [id]);
  await save(id, { monthly_classes: null });
});

test('a month without a saved number shows the own number at once, else the Settings number; a past month stays empty', async () => {
  await save(id, { monthly_classes: 7 });
  assert.deepEqual([await shown('2030-05'), await shown('2030-01')], [[7, 'own'], [null, null]]);
  const month = await one(`select public.student_month_json($1, '2030-05')`, [id]);
  assert.equal(month.counts.promised, 7, 'the student’s profile says the same');
  await save(id, { monthly_classes: null });
  assert.deepEqual(await shown('2030-05'), [12, 'default']);
});

test('the share is the engine’s: full weeks for who starts during the month, break days taken out', async () => {
  const share = (month: string, n: number) => one(`select public.student_month_share($1, $2, $3)`, [id, month, n]);
  const start = (d: string, free: object = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((k) => [k, [['17:00', '21:00']]]))) =>
    t.service(`update public.students set start_date = $2, availability = $3::jsonb where id = $1`, [id, d, JSON.stringify(free)]);
  // The owner's own table for January 2027, count 12
  for (const [d, want] of [['01', 12], ['11', 9], ['16', 6], ['20', 3], ['25', 3], ['28', 0]] as const) {
    await start(`2027-01-${d}`);
    assert.equal(await share('2027-01', 12), want, `joins on the ${d}`);
  }
  assert.equal(await share('2026-12', 12), 0, 'not there yet');
  await start('2027-01-11', { 6: [['10:00', '12:00']] });
  assert.equal(await share('2027-01', 12), 3, 'only Sundays: never more than the dates they can come');
  await start('2027-01-01');
  const breaks = (list: object[]) => t.service(`insert into scheduler.student_prefs (student_id, data_json) values ($1, $2)
    on conflict (student_id) do update set data_json = excluded.data_json`, [id, JSON.stringify({ breaks: list })]);
  await breaks([{ break_id: 'B1', start_date: '2027-04-16', status: 'active' }]);
  assert.deepEqual([await share('2027-04', 12), await share('2027-04', 9), await share('2027-05', 12)], [6, 4, 0]);
  await breaks([{ break_id: 'B1', start_date: '2027-04-16', status: 'cancelled' }]);
  assert.equal(await share('2027-04', 12), 12);
});

test('a student who left keeps what the leaving set', async () => {
  await save(id, { monthly_classes: 8 });
  await one(`select public.student_left_recorded($1, $2, '2030-03-20', 'Moved away')`, [admin, id]);
  const before = await quotas();
  assert.equal(before[2].quota, 0);
  await t.service(`update public.students set monthly_classes = 11 where id = $1`, [id]);
  assert.deepEqual(await quotas(), before);
  assert.deepEqual(await shown('2030-06'), undefined, 'not listed in a month after they left');
});

test('SCH-04: the database share and the engine share come from one table (scheduler/tests/data/joiner_share_parity.json)', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const file = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../../../scheduler/tests/data/joiner_share_parity.json');
  const { cases } = JSON.parse(fs.readFileSync(file, 'utf8'));
  const r = await save(null, { full_name: 'Made Up Joiner', level: 3, batch_type: 'G', availability: EVENINGS });
  const sid = r.id || r.student_id;
  const hours = (days: string) => {
    const evening = [['17:00', '21:00']];
    if (days === 'none') return null;
    if (days === 'explicit_empty') return {};
    const keys = days === 'all' ? [0, 1, 2, 3, 4, 5, 6] : days === 'mondays' ? [0] : [6];
    return Object.fromEntries(keys.map((k) => [k, evening]));
  };
  for (const c of cases) {
    const free = hours(c.days);
    await t.service(`update public.students set start_date = $2, availability = $3::jsonb where id = $1`, [sid, c.start, free === null ? null : JSON.stringify(free)]);
    assert.equal(await one(`select public.student_month_share($1, $2, $3)`, [sid, c.month, c.count]), c.want, `${c.month} joins ${c.start}, free days ${c.days}, count ${c.count}`);
  }
  // what the engine is sent for "no free time saved" (the Python side of the table relies on it)
  await t.service(`update public.students set availability = null where id = $1`, [sid]);
  const [row] = await t.service(`select data_json from scheduler.students where student_id = (select student_code from public.students where id = $1)`, [sid]);
  const sent = JSON.parse(row.data_json);
  assert.equal(sent.availability_missing, true);
  assert.deepEqual(sent.availability, {});
});

// DB-03 (full fix 2026-12-23): a break month is never taken out twice. The engine gets the raw count (the view) and applies its own
// break rule once (owner Q74/Q75: the count minus the booked classes the break takes out; effective_schedule_service). A change of
// the own count writes the new number at once (owner 2026-12-21) from the raw count with the calendar share, never from the stored
// number; it is provisional until the re-sync the same request queues (people.ts) publishes the engine's number. A month that is
// over keeps its number.
test('DB-03: a new own count in a break month: computed from the raw count, never from the stored number; past months kept', async () => {
  const fresh = await save(null, { full_name: 'Made Up Three', level: 3, batch_type: 'G', availability: EVENINGS });
  const sid = fresh.id;
  await t.service(`update public.students set start_date = '2029-01-01' where id = $1`, [sid]);
  await t.service(`insert into scheduler.student_prefs (student_id, data_json) values ($1, $2)
    on conflict (student_id) do update set data_json = excluded.data_json`,
    [sid, JSON.stringify({ breaks: [{ break_id: 'B9', start_date: '2030-03-20', status: 'active', applied_on: '2030-03-14' }] })]);
  const row = (m: string, q: number) => t.service(`insert into public.monthly_quotas (student_id, month, quota, source) values ($1, $2, $3, 'scheduler')
    on conflict (student_id, month) do update set quota = excluded.quota, source = 'scheduler'`, [sid, m, q]);
  const quota = (m: string) => one(`select quota from public.monthly_quotas where student_id = $1 and month = $2`, [sid, m]);
  await row('2030-02', 7); await row('2030-03', 8); await row('2030-04', 12);   // 8 = the engine's number: 12 minus 4 booked classes on break days
  await save(sid, { monthly_classes: 16 });
  const march = await quota('2030-03');
  assert.equal(march, await one(`select public.student_month_share($1, '2030-03', 16)`, [sid]));
  assert.equal(march, 10, '16 x 19 of 31 days (break from the 20th), not 8 scaled or 8 minus anything');
  assert.deepEqual([await quota('2030-02'), await quota('2030-04')], [7, 0], 'a month that is over keeps its number; April is all break');
  const [v] = await t.service(`select required_classes from scheduler.students where student_id = $1`, [fresh.student_code]);
  assert.equal(v.required_classes, 16, 'the engine gets the raw count and takes the break out once itself');
  // inverse: another stored number gives the same answer (the stored number is never the starting point)
  await row('2030-03', 3);
  await save(sid, { monthly_classes: 15 });
  await save(sid, { monthly_classes: 16 });
  assert.equal(await quota('2030-03'), march);
  // clearing the own count goes back to the batch type's / academy's number, the same way
  await save(sid, { monthly_classes: null });
  assert.equal(await quota('2030-03'), await one(`select public.student_month_share($1, '2030-03', $2)`, [sid, 12]));
  assert.equal(await quota('2030-02'), 7);
});
