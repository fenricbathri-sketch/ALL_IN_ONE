/**
 * SCH-09 (full fix 2026-12-23): a build whose clash check could not run keeps its plan and says "not checked" in the month's
 * build summary (it survives a reload). A later check that worked clears that mark and records the counts, audited, once; a
 * published month and a month that was checked are never changed. Run: npx tsx --test scripts/db/buildClashCheck.test.ts
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, TestDb } from './harness';

let t: TestDb;
let admin: string, coach: string;
before(async () => {
  t = await createTestDb();
  admin = await t.createAccount({ role: 'admin' });
  coach = await t.createAccount({ role: 'coach' });
});
after(async () => t.close());

const build = (month: string, summary: Record<string, unknown>, task: string) =>
  t.service(`select public.schedule_month_record_build($1, $2, 'straight', $3::jsonb, $4)`, [admin, month, JSON.stringify(summary), task]);
const checked = async (actor: string, month: string, aside: number, left: number) =>
  (await t.service(`select public.schedule_month_clash_checked($1, $2, $3, $4) r`, [actor, month, aside, left]))[0].r;
const summaryOf = async (month: string) => (await t.service(`select build_summary s from public.schedule_months where month = $1`, [month]))[0].s;
const audits = async () => (await t.service(`select count(*)::int n from public.audit_logs where action = 'schedule.clash_checked'`))[0].n;

test('a failed check stays marked across reads; a later check that worked clears it once, audited', async () => {
  await build('2030-01', { classes: 40, students: 10, clash_check: 'failed', schedule_id: 'S1' }, 'T1');
  assert.equal((await summaryOf('2030-01')).clash_check, 'failed', 'what a reload shows');
  await assert.rejects(checked(coach, '2030-01', 0, 0), /Admins only/);
  assert.equal(await audits(), 0);

  const r = await checked(admin, '2030-01', 2, 1);
  assert.deepEqual(r, { ok: true, recorded: true, changes_set_aside: 2, changes_left: 1 });
  const s = await summaryOf('2030-01');
  assert.equal(s.clash_check, undefined);
  assert.equal(s.changes_set_aside, 2);
  assert.equal(s.changes_left, 1);
  assert.equal(s.classes, 40, 'the rest of the summary is kept');
  assert.equal(await audits(), 1);

  // a second press (or a retry after a lost reply) records nothing
  assert.deepEqual(await checked(admin, '2030-01', 0, 0), { ok: true, recorded: false });
  assert.equal((await summaryOf('2030-01')).changes_set_aside, 2);
  assert.equal(await audits(), 1);
});

test('zero found = no counts in the summary (0 is "nothing to say"); refusals change nothing', async () => {
  await build('2030-02', { classes: 5, clash_check: 'failed' }, 'T2');
  await checked(admin, '2030-02', 0, 0);
  const s = await summaryOf('2030-02');
  assert.equal(s.clash_check, undefined);
  assert.equal('changes_set_aside' in s, false);
  assert.equal('changes_left' in s, false);

  assert.equal((await checked(admin, '2030-09', 0, 0)).error, 'not_built');
  await assert.rejects(checked(admin, '2030-13', 0, 0), /YYYY-MM/);
  await assert.rejects(checked(admin, '2030-02', -1, 0), /0 or more/);

  await build('2030-03', { classes: 5, clash_check: 'failed' }, 'T3');
  await t.service(`select public.schedule_month_set_locked($1, '2030-03', true, '{"sessions": 5}'::jsonb)`, [admin]);
  assert.equal((await checked(admin, '2030-03', 1, 0)).error, 'locked');
  assert.equal((await summaryOf('2030-03')).clash_check, 'failed', 'a published month is never changed here');
});

test('a month built with a check that worked is left as it is', async () => {
  await build('2030-04', { classes: 9, changes_set_aside: 3 }, 'T4');
  assert.deepEqual(await checked(admin, '2030-04', 0, 0), { ok: true, recorded: false });
  assert.equal((await summaryOf('2030-04')).changes_set_aside, 3);
});
