/**
 * Current-password checks lock like the PINs (migration 20261231010000_password_check_lockout, security sweep
 * 2026-12-06) — npm run test:db
 *   - 5 wrong passwords in 15 minutes refuse every further check for 15 minutes, a right one included; the lock is audited once
 *   - a right password ends the count; the lock lifts by itself after 15 minutes
 *   - attempts sent at once count before they are checked: never more than 5 guesses
 *   - one person's lock never touches another's; browsers can neither read the attempts nor call the functions
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, TestDb } from './harness';

let t: TestDb;
let superA: string, admin: string, coach: string;

const begin = async (who: string, purpose = 'password_change') =>
  (await t.service<any>(`select public.password_check_begin($1, $2) r`, [who, purpose]))[0].r;
const end = async (who: string, attempt: number, success: boolean) =>
  (await t.service<any>(`select public.password_check_end($1, $2, $3) r`, [who, attempt, success]))[0].r;
const tryOnce = async (who: string, right: boolean) => {
  const b = await begin(who);
  if (b.ok) await end(who, b.attempt, right);
  return b;
};
const lockouts = async (who: string) =>
  (await t.service<any>(`select count(*)::int n from public.audit_logs where action = 'security.password_lockout' and actor_user_id = $1`, [who]))[0].n;
/** Moves someone's attempts into the past (the database owner may; the app roles may not). */
const age = (who: string, minutes: number) =>
  t.db.query(`update public.password_check_attempts set attempted_at = attempted_at - make_interval(mins => $2) where user_id = $1`, [who, minutes]);

before(async () => {
  t = await createTestDb();
  superA = await t.createAccount({ role: 'super_admin' });
  admin = await t.createAccount({ role: 'admin' });
  coach = await t.createAccount({ role: 'coach' });
});
after(async () => t.close());

test('5 wrong passwords lock every check for 15 minutes, the right password included; audited once', async () => {
  for (let i = 0; i < 5; i++) assert.equal((await tryOnce(superA, false)).ok, true, `attempt ${i + 1} is checked`);
  const refused = await begin(superA, 'page_pin');
  assert.equal(refused.ok, false);
  assert.equal(refused.error, 'locked');
  assert.equal(refused.status, 429);
  assert.ok(refused.retry_after > 0 && refused.retry_after <= 900, String(refused.retry_after));
  assert.match(refused.message, /Too many wrong passwords\. Try again in 15 minutes\./);
  assert.equal((await begin(superA)).ok, false, 'still locked: the right password is never even checked');
  assert.equal(await lockouts(superA), 1, 'the attempt that locked is audited, once');
  assert.equal((await begin(admin)).ok, true, "someone else's lock is not yours");
  await t.service(`select public.password_check_end($1, (select max(id) from public.password_check_attempts where user_id = $1), true)`, [admin]);

  await age(superA, 16);
  const again = await begin(superA);
  assert.equal(again.ok, true, 'the lock lifts by itself after 15 minutes');
  await end(superA, again.attempt, true);
});

test('a right password ends the count', async () => {
  for (let i = 0; i < 4; i++) await tryOnce(coach, false);
  assert.equal((await tryOnce(coach, true)).ok, true);
  for (let i = 0; i < 4; i++) assert.equal((await tryOnce(coach, false)).ok, true, 'four more wrong ones: not locked');
  assert.equal(await lockouts(coach), 0);
  await tryOnce(coach, false);
  assert.equal((await begin(coach)).ok, false, 'five since the last right one: locked');
  await age(coach, 16);
});

test('attempts sent at once count before they are checked: never more than 5 guesses', async () => {
  const booked = await Promise.all(Array.from({ length: 8 }, () => begin(admin)));
  assert.equal(booked.filter((b) => b.ok).length, 5, JSON.stringify(booked.map((b) => b.ok)));
  // an answer for someone else's attempt, or a second answer, changes nothing
  const mine = booked.find((b) => b.ok)!.attempt;
  assert.equal((await end(superA, mine, true)).counted, false);
  assert.equal((await end(admin, mine, false)).counted, true);
  assert.equal((await end(admin, mine, true)).counted, false, 'already answered');
  await age(admin, 16);
});

test('browsers can neither read the attempts nor call the functions; an unknown account is refused', async () => {
  for (const run of [(sql: string) => t.as(coach, sql), (sql: string) => t.as(superA, sql), (sql: string) => t.anon(sql)]) {
    await assert.rejects(run(`select * from public.password_check_attempts`), /permission denied/);
    await assert.rejects(run(`select public.password_check_begin('${coach}', 'x')`), /permission denied/);
    await assert.rejects(run(`select public.password_check_end('${coach}', 1, true)`), /permission denied/);
  }
  await assert.rejects(begin('00000000-0000-4000-8000-000000000009'), /Unknown account/);
});
