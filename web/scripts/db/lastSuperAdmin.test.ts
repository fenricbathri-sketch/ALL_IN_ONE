/**
 * The academy can never be left without an active Super Admin, whoever asks (also the server's secret key).
 * scripts/test-security.ts tries this on the live database; this proves the protection offline first.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, TestDb } from './harness';

let t: TestDb;
let first: string, second: string;
const LAST = /last active Super Admin cannot be/;

const active = async () =>
  (await t.service(`select count(*)::int n from public.profiles where role = 'super_admin' and account_status = 'active'`))[0].n;

before(async () => {
  t = await createTestDb();
  first = await t.createAccount({ role: 'super_admin' });
  second = await t.createAccount({ role: 'super_admin', coach: true });
  // No owner recorded: the owner's own protection must not be what refuses here.
  assert.equal((await t.service(`select public.owner_account_id() id`))[0].id, null);
});
after(async () => t.close());

test('one statement that switches off every Super Admin is refused as a whole', async () => {
  await assert.rejects(t.service(`update public.profiles set account_status = 'inactive' where role = 'super_admin'`), LAST);
  assert.equal(await active(), 2, 'nobody was switched off');
});

test('one statement that demotes or deletes every Super Admin is refused as a whole', async () => {
  await assert.rejects(t.service(`update public.profiles set role = 'admin' where role = 'super_admin'`), LAST);
  await assert.rejects(t.service(`delete from public.profiles where role = 'super_admin'`), LAST);
  assert.equal(await active(), 2);
});

test('one of two may go; the last one may not be switched off, demoted or deleted', async () => {
  await t.service(`update public.profiles set account_status = 'inactive' where id = $1`, [second]);
  assert.equal(await active(), 1);
  await assert.rejects(t.service(`update public.profiles set account_status = 'inactive' where id = $1`, [first]), LAST);
  await assert.rejects(t.service(`update public.profiles set role = 'admin' where id = $1`, [first]), LAST);
  await assert.rejects(t.service(`delete from public.profiles where id = $1`, [first]), LAST);
  await assert.rejects(t.db.query(`delete from auth.users where id = $1`, [first]), LAST);
  assert.equal(await active(), 1);
});
