/**
 * Dashboard links (migration 20261231060000_dashboard_links) against real Postgres (PGlite). npm run test:db / test:offline
 *   • every signed-in role reads; nobody writes the table directly; a Coach is refused every write function
 *   • Admins and Super Admins set and remove, one audit row each with the old and new value
 *   • https:// only (javascript:, http:, data: and friends refused), label 1–30, icons from the fixed set, slots 1–4
 *   • the editor's account can be force-deleted (updated_by is cleared, the link stays)
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, TestDb } from './harness';

let t: TestDb;
let owner: string, admin: string, coach: string;

const set = (who: string, slot: number, label: string, url: string, icon = 'globe') =>
  t.as(who, `select public.dashboard_link_set($1::smallint, $2, $3, $4) r`, [slot, label, url, icon]).then((r) => r[0].r);
const remove = (who: string, slot: number) => t.as(who, `select public.dashboard_link_remove($1::smallint) r`, [slot]).then((r) => r[0].r);
const audits = () => t.db.query<any>(`select actor_user_id, action, target_id, metadata from public.audit_logs where action like 'dashboard_link.%' order by id`).then((r) => r.rows);

before(async () => {
  t = await createTestDb();
  owner = await t.createAccount({ role: 'super_admin' });
  await t.db.query(`update public.app_settings set recovery_owner_id = $1 where id = 1`, [owner]);
  admin = await t.createAccount({ role: 'admin' });
  coach = await t.createAccount({ role: 'coach' });
});
after(async () => t.close());

test('an Admin sets a link; every role reads it; one audit row with the old and the new value', async () => {
  const r = await set(admin, 1, 'Academy site', 'https://example.com/academy');
  assert.equal(r.ok, true);
  for (const who of [owner, admin, coach]) {
    assert.deepEqual((await t.as(who, `select slot, label, url, icon from public.dashboard_links`)).map((x: any) => [x.slot, x.label, x.url, x.icon]),
      [[1, 'Academy site', 'https://example.com/academy', 'globe']]);
  }
  await set(owner, 1, 'Our site', 'https://example.org/', 'link');
  const a = await audits();
  assert.equal(a.length, 2);
  assert.deepEqual([a[0].actor_user_id, a[0].action, a[0].target_id, a[0].metadata.before], [admin, 'dashboard_link.set', '1', null]);
  assert.deepEqual(a[1].metadata.before, { label: 'Academy site', url: 'https://example.com/academy', icon: 'globe' });
  assert.deepEqual(a[1].metadata.after, { label: 'Our site', url: 'https://example.org/', icon: 'link' });
});

test('a Coach reads but is refused every write — through the functions and the table', async () => {
  await assert.rejects(set(coach, 2, 'Meeting link', 'https://example.com/meet', 'video'), /Only Admins/);
  await assert.rejects(remove(coach, 1), /Only Admins/);
  await assert.rejects(t.as(coach, `insert into public.dashboard_links (slot, label, url, icon) values (3, 'x', 'https://example.com', 'link')`), /permission denied/);
  await assert.rejects(t.as(coach, `update public.dashboard_links set url = 'https://evil.example' where slot = 1`), /permission denied/);
  await assert.rejects(t.as(coach, `delete from public.dashboard_links where slot = 1`), /permission denied/);
  // Admins cannot write the table directly either: only through the audited functions
  await assert.rejects(t.as(admin, `update public.dashboard_links set url = 'https://x.example' where slot = 1`), /permission denied/);
  await assert.rejects(t.anon(`select * from public.dashboard_links`), /permission denied/);
  await assert.rejects(t.anon(`select public.dashboard_link_set(1::smallint, 'x', 'https://example.com', 'link')`), /permission denied/);
  await assert.rejects(t.db.query(`select public.dashboard_link_set(1::smallint, 'x', 'https://example.com', 'link')`), /Only Admins/, 'no sign-in identity');
  assert.equal((await audits()).length, 2, 'nothing refused was audited as a change');
});

test('only https:// links; label 1–30; icons from the set; slots 1–4', async () => {
  for (const bad of ['javascript:alert(1)', 'http://example.com', 'data:text/html,hi', 'https://', 'https:// example.com', 'ftp://example.com',
    'https://example.com/"onmouseover', `https://example.com/${'a'.repeat(2040)}`, 'JAVASCRIPT:alert(1)', '//example.com']) {
    await assert.rejects(set(admin, 2, 'Meeting link', bad, 'video'), /https:\/\//, bad.slice(0, 40));
  }
  await assert.rejects(set(admin, 2, '', 'https://example.com', 'video'), /label/);
  await assert.rejects(set(admin, 2, 'x'.repeat(31), 'https://example.com', 'video'), /label/);
  await assert.rejects(set(admin, 2, 'Meet', 'https://example.com', 'rocket'), /icons/);
  await assert.rejects(set(admin, 5, 'Meet', 'https://example.com', 'video'), /slot/);
  await assert.rejects(t.db.query(`insert into public.dashboard_links (slot, label, url, icon) values (4, 'x', 'javascript:alert(1)', 'link')`), /check constraint/,
    'the table refuses a bad link even from the database owner');
  const ok = await set(admin, 2, '  Meeting link  ', `https://example.com/${'a'.repeat(2000)}`, 'video');
  assert.equal(ok.link.label, 'Meeting link', 'trimmed');
});

test('remove: one audit row with the old value; removing an empty slot changes and audits nothing', async () => {
  const before = (await audits()).length;
  assert.deepEqual(await remove(admin, 2), { ok: true, removed: true });
  const a = await audits();
  assert.equal(a.length, before + 1);
  assert.deepEqual([a.at(-1).action, a.at(-1).metadata.after, a.at(-1).metadata.before.icon], ['dashboard_link.remove', null, 'video']);
  assert.deepEqual(await remove(admin, 2), { ok: true, removed: false });
  assert.equal((await audits()).length, before + 1);
  assert.deepEqual((await t.as(coach, `select slot from public.dashboard_links`)).map((x: any) => x.slot), [1], 'the unset icon is gone for everyone');
});

test('the Admin who edited a link can still be force-deleted: the link stays, without their name', async () => {
  await set(admin, 3, 'Calendar', 'https://example.com/cal', 'calendar');
  await t.service(`select public.force_pin_set($1, null, '4826')`, [owner]);
  const r = (await t.service(`select public.account_force_delete($1, '4826', $2) r`, [owner, admin]))[0].r;
  assert.equal(r.ok, true, JSON.stringify(r));
  const row = (await t.db.query<any>(`select updated_by from public.dashboard_links where slot = 3`)).rows[0];
  assert.equal(row.updated_by, null);
});
