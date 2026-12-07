/**
 * Which account is the owner is staff-only (migration 20261231020000_app_settings_owner_private, security sweep
 * 2026-12-06) — npm run test:db
 *   - a Coach reads the academy settings the app needs, but not recovery_owner_id (nor "select *")
 *   - Admins and Super Admins get the owner's id from app_owner_id(); a Coach gets null; signed-out callers nothing
 *   - every other column stays readable (a new column must be granted on purpose: this test names it)
 *   - no policy and no caller-rights function reads the hidden column (they would break for signed-in users)
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, TestDb } from './harness';

let t: TestDb;
let owner: string, admin: string, coach: string;

before(async () => {
  t = await createTestDb();
  owner = await t.createAccount({ role: 'super_admin' });
  await t.db.query(`update public.app_settings set recovery_owner_id = $1 where id = 1`, [owner]);
  admin = await t.createAccount({ role: 'admin' });
  coach = await t.createAccount({ role: 'coach' });
});
after(async () => t.close());

test('a Coach reads the settings the app needs, never the owner id', async () => {
  const rows = await t.as<any>(coach, `select academy_name, fees_module_enabled, coach_can_delete_month, archive_retention_days, accent, logo_version from public.app_settings`);
  assert.equal(rows.length, 1);
  for (const who of [coach, admin, owner]) {
    await assert.rejects(t.as(who, `select recovery_owner_id from public.app_settings`), /permission denied/);
    await assert.rejects(t.as(who, `select * from public.app_settings`), /permission denied/);
  }
  await assert.rejects(t.anon(`select academy_name from public.app_settings`), /permission denied/);
});

test('app_owner_id(): the owner id for Admins and Super Admins, null for a Coach, refused when signed out', async () => {
  assert.equal((await t.as<any>(owner, `select public.app_owner_id() id`))[0].id, owner);
  assert.equal((await t.as<any>(admin, `select public.app_owner_id() id`))[0].id, owner);
  assert.equal((await t.as<any>(coach, `select public.app_owner_id() id`))[0].id, null);
  await assert.rejects(t.anon(`select public.app_owner_id()`), /permission denied/);
});

test('every other column stays readable; a new column is private until granted', async () => {
  const cols = (await t.db.query<any>(`select a.attname from pg_attribute a where a.attrelid = 'public.app_settings'::regclass
    and a.attnum > 0 and not a.attisdropped and a.attname <> 'recovery_owner_id' order by a.attnum`)).rows.map((r: any) => r.attname as string);
  const notReadable = (await t.db.query<any>(`select c from unnest($1::text[]) c
    where not has_column_privilege('authenticated', 'public.app_settings', c, 'SELECT')`, [cols])).rows.map((r: any) => r.c);
  assert.deepEqual(notReadable, [], `app_settings columns the browser cannot read (grant them in a migration if a screen needs them): ${notReadable.join(', ')}`);
  for (const c of ['academy_name', 'accent', 'logo_version', 'fees_module_enabled']) assert.ok(cols.includes(c), c);
});

test('no policy and no caller-rights function reads recovery_owner_id', async () => {
  const policies = (await t.db.query<any>(`select schemaname || '.' || tablename || ' ' || policyname p from pg_policies
    where coalesce(qual, '') || coalesce(with_check, '') ilike '%recovery_owner_id%'`)).rows.map((r: any) => r.p);
  assert.deepEqual(policies, []);
  const fns = (await t.db.query<any>(`select n.nspname || '.' || p.proname f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'scheduler', 'app_private') and not p.prosecdef and p.prosrc ilike '%recovery_owner_id%'`)).rows.map((r: any) => r.f);
  assert.deepEqual(fns, []);
});
