/**
 * Old demo / old-engine leftovers (migration 20261231170000, owner 2026-12-15) — npm run test:db
 *   - the leftovers go: empty demo batches, the demo month, old Action Center history, the old academy's saved
 *     configuration, the inactive coordinator the old engine created; a hidden copy and one audit row are kept
 *   - current data stays: own batches, the December draft, own Action Center history, active coach rules
 *   - running it again changes nothing
 * Made-up names only.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createTestDb, MIGRATIONS_DIR, TestDb } from './harness';

let t: TestDb;
const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, '20261231170000_remove_old_data.sql'), 'utf8');
const rows = async (q: string, a: unknown[] = []) => (await t.db.query<any>(q, a)).rows;
const keys = async () => (await rows(`select key from scheduler.active_metadata where key like 'action%' or key in ('demo_seed', 'system_config') order by key`)).map((r) => r.key);
const snapshots = async () => (await rows(`select count(*)::int n from app_private.purge_snapshots`))[0].n;

const batch = (id: string, demo: boolean) =>
  rows(`insert into scheduler.batches (batch_id, batch_name, level, batch_type, fixed_trainer, data_json) values ($1, $1, 'Level 1', 'G', 'Unassigned', $2)`,
    [id, JSON.stringify({ batch_id: id, student_ids: [], ...(demo ? { is_demo: true } : {}) })]);
const meta = (key: string, value: unknown) =>
  rows(`insert into scheduler.active_metadata (key, value) values ($1, $2) on conflict (key) do update set value = excluded.value`, [key, JSON.stringify(value)]);

before(async () => {
  t = await createTestDb();
  await batch('DEMO-L1-G1', true);
  await batch('OWN-1', false);
  await rows(`insert into public.schedule_months (month, state, build_summary) values ('2026-11', 'locked', '{"schedule_id": "SCH_7DAF0420"}'), ('2026-12', 'draft', '{"schedule_id": "SCH_OWN"}')`);
  await meta('action_done:2026-11', [{ at: '2026-11-17T01:00:00', title: 'old' }]);
  await meta('action_done:2026-12', [{ at: '2026-11-17T02:00:00', title: 'old' }, { at: '2026-12-15T02:49:25', title: 'own' }]);
  await meta('action_snoozed:2026-11', []);
  await meta('action_snoozed:2026-12', ['MISSING-OWN']);
  await meta('demo_seed', { coach_ids: [] });
  await meta('system_config', { coach_priority: { 'Basic 1': [] } });
  await rows(`insert into scheduler.coach_rules (coach_name, active, data_json) values ('HEMA', false, '{}'), ('OWN COACH', true, '{}')`);
});
after(async () => t.close());

test('the leftovers go, current data stays, and a second run changes nothing', async () => {
  for (const run of [1, 2]) {
    await t.db.exec(sql);
    assert.deepEqual((await rows(`select batch_id from scheduler.batches`)).map((r) => r.batch_id), ['OWN-1'], `run ${run}`);
    assert.deepEqual((await rows(`select month from public.schedule_months`)).map((r) => r.month), ['2026-12']);
    assert.deepEqual(await keys(), ['action_done:2026-12', 'action_snoozed:2026-12']);
    const done = JSON.parse((await rows(`select value from scheduler.active_metadata where key = 'action_done:2026-12'`))[0].value);
    assert.deepEqual(done.map((d: any) => d.title), ['own']);
    assert.deepEqual((await rows(`select coach_name from scheduler.coach_rules`)).map((r) => r.coach_name), ['OWN COACH']);
    assert.equal(await snapshots(), 1);
    assert.equal((await rows(`select count(*)::int n from public.audit_logs where action = 'data.old_removed'`))[0].n, 1);
  }
});

test('a month with real classes, or a demo in use, is never removed', async () => {
  await rows(`insert into public.students (full_name, level, joining_date, student_code, is_demo) values ('Demo Pupil', 1, '2026-01-01', 'ZZDEMO1', true)`);
  await batch('DEMO-L2-G1', true);
  await rows(`insert into public.schedule_months (month, state, build_summary) values ('2026-11', 'locked', '{"schedule_id": "SCH_REAL"}')`);
  await t.db.exec(sql);
  assert.equal((await rows(`select count(*)::int n from scheduler.batches where batch_id = 'DEMO-L2-G1'`))[0].n, 1);
  assert.equal((await rows(`select count(*)::int n from public.schedule_months where month = '2026-11'`))[0].n, 1);
});
