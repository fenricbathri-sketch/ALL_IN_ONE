/**
 * Re-checking your own password (security sweep 2026-12-06) — npm run test:unit
 *   • every check is booked in the database first and answered after; while locked the password is not even tried (429)
 *   • a sign-in that fails half-way stays counted as wrong
 *   • until the migration is run, the check works as before instead of refusing everyone
 * The database rules themselves: scripts/db/passwordLockout.test.ts.
 */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { HttpError } from '../core/http';
import { checkOwnPassword, passwordDeps } from '../core/passwordCheck';

const ACTOR = { id: '00000000-0000-4000-8000-000000000001', email: 'someone@example.invalid' };
const saved = { ...passwordDeps };
afterEach(() => Object.assign(passwordDeps, saved));

function stub(opts: { begin?: () => any; signIn?: () => Promise<boolean> }) {
  const calls: string[] = [];
  passwordDeps.rpc = (async (fn: string, args: any) => {
    if (fn === 'password_check_begin') {
      calls.push(`begin:${args.p_purpose}`);
      return opts.begin ? opts.begin() : { ok: true, attempt: 7 };
    }
    calls.push(`end:${args.p_attempt}:${args.p_success}`);
    return { ok: true };
  }) as any;
  passwordDeps.signIn = async () => {
    calls.push('signIn');
    return opts.signIn ? opts.signIn() : true;
  };
  return calls;
}

test('a right and a wrong password are each booked first and answered after', async () => {
  let calls = stub({});
  assert.equal(await checkOwnPassword(ACTOR, 'Rook-house-47', 'password_change'), true);
  assert.deepEqual(calls, ['begin:password_change', 'signIn', 'end:7:true']);
  calls = stub({ signIn: async () => false });
  assert.equal(await checkOwnPassword(ACTOR, 'wrong-guess-1', 'page_pin'), false);
  assert.deepEqual(calls, ['begin:page_pin', 'signIn', 'end:7:false']);
});

test('while locked: 429 and the password is never tried', async () => {
  const calls = stub({ begin: () => { throw new HttpError(429, 'Too many wrong passwords. Try again in 15 minutes.', 'locked'); } });
  await assert.rejects(checkOwnPassword(ACTOR, 'Rook-house-47', 'login_id_change'), (e: any) => e instanceof HttpError && e.status === 429);
  assert.deepEqual(calls, ['begin:login_id_change']);
});

test('a sign-in that fails half-way stays counted as wrong', async () => {
  const calls = stub({ signIn: async () => { throw new Error('network down'); } });
  await assert.rejects(checkOwnPassword(ACTOR, 'Rook-house-47', 'password_change'), /network down/);
  assert.deepEqual(calls, ['begin:password_change', 'signIn', 'end:7:false']);
});

test('empty or over-long: wrong, without a check and without counting', async () => {
  const calls = stub({});
  for (const pw of ['', null, 42, 'x'.repeat(129)]) assert.equal(await checkOwnPassword(ACTOR, pw, 'password_change'), false);
  assert.deepEqual(calls, []);
});

test('before the migration is run the check still works (no lockout yet); other database errors are not hidden', async () => {
  const original = console.error;
  console.error = () => undefined;
  try {
    let calls = stub({ begin: () => { throw new HttpError(500, 'x', 'db_error', { db_code: 'PGRST202' }); } });
    assert.equal(await checkOwnPassword(ACTOR, 'Rook-house-47', 'password_change'), true);
    assert.deepEqual(calls, ['begin:password_change', 'signIn']);
    calls = stub({ begin: () => { throw new HttpError(503, 'down', 'db_error', { db_code: '08006' }); } });
    await assert.rejects(checkOwnPassword(ACTOR, 'Rook-house-47', 'password_change'), (e: any) => e.status === 503);
    assert.deepEqual(calls, ['begin:password_change']);
  } finally {
    console.error = original;
  }
});
