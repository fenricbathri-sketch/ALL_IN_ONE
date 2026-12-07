/**
 * Password rules (security sweep 2026-12-05) — npm run test:unit
 *   • 8–72 characters, a letter and a number (as before)
 *   • refused: the most-tried passwords, "one letter + numbers", and any password that contains the login ID
 *   • a generated temporary password always passes its own rules, never contains the login ID, and is not repeated
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validatePassword } from '../../shared/accounts';
import { generateTempPassword } from '../routes/accounts';

test('length and the letter + number rule stay as they were', () => {
  assert.match(validatePassword('ab1') || '', /at least 8/);
  assert.match(validatePassword('a1'.repeat(40)) || '', /at most 72/);
  assert.match(validatePassword('abcdefgh') || '', /letter and one number/);
  assert.match(validatePassword('12345678') || '', /letter and one number/);
  assert.equal(validatePassword('Rook-house-47'), null);
});

test('the most-tried passwords are refused, whatever the case or separators', () => {
  for (const pw of ['password1', 'Password123', 'P@ssw0rd'.replace('@', 'a'), 'qwerty123', 'Abc12345', 'chess123', 'Admin@123', 'welcome1!', 'a1234567', '1111111x']) {
    assert.match(validatePassword(pw) || '', /too common/, pw);
  }
});

test('a password that contains the login ID is refused', () => {
  assert.match(validatePassword('ravi.k2026', 'ravi.k') || '', /login ID/);
  assert.match(validatePassword('XRavik-99', 'ravi_k') || '', /login ID/);
  assert.equal(validatePassword('Bishop-73-river', 'ravi.k'), null);
  assert.equal(validatePassword('Bishop-73-river', 'ab'), null, 'a 2-letter ID is too short to judge');
});

test('generated temporary passwords pass the rules, avoid the login ID and differ each time', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 300; i++) {
    const pw = generateTempPassword('rook');
    assert.equal(validatePassword(pw, 'rook'), null, pw);
    assert.ok(!pw.toLowerCase().includes('rook'), pw);
    seen.add(pw);
  }
  assert.ok(seen.size >= 299, 'practically never the same twice');
});
