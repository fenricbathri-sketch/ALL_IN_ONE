// Shared between the browser and the server.
// Coaches and Admins sign in with a Coach ID / username. Supabase Auth needs an email,
// so each username maps to a deterministic internal address on the reserved ".invalid"
// TLD (RFC 2606) — it can never receive mail and is never shown to users.
export const AUTH_EMAIL_DOMAIN = 'accounts.clevermate.invalid';

export const USERNAME_PATTERN = /^[A-Za-z0-9._-]{3,32}$/;
export const MIN_PASSWORD_LENGTH = 8;

/** The details of an account that several people can edit, with the names of the database: compared before a save (account_save_checked). */
export const ACCOUNT_DETAILS = ['full_name', 'contact_email', 'phone', 'availability', 'specialization', 'experience'] as const;
export type AccountDetail = (typeof ACCOUNT_DETAILS)[number];

export function normalizeUsername(username: string): string {
  return (username || '').trim().toLowerCase();
}

export function usernameToAuthEmail(username: string): string {
  return `${normalizeUsername(username)}@${AUTH_EMAIL_DOMAIN}`;
}

/**
 * Passwords that meet the letter + number rule but are among the first ones an attacker tries (security sweep
 * 2026-12-05, OWASP ASVS 2.1.7). Compared in lower case, with the separators and a trailing "!" removed.
 */
const COMMON_PASSWORDS = new Set([
  'password1', 'password12', 'password123', 'password1234', 'passw0rd', 'p4ssw0rd', 'pass1234', 'pass12345', 'pa55word',
  'abc12345', 'abc123456', 'abcd1234', 'abcde123', 'aa123456', 'a1234567', 'a12345678', '12345678a', '123456789a', '1234567a',
  'qwerty12', 'qwerty123', 'qwerty1234', 'qwe12345', 'qwer1234', '1q2w3e4r', '1q2w3e4r5t', '1qaz2wsx', 'zaq12wsx', 'asdf1234',
  'zxcv1234', 'iloveyou1', 'iloveyou2', 'welcome1', 'welcome12', 'welcome123', 'admin123', 'admin1234', 'administrator1',
  'letmein1', 'letmein123', 'test1234', 'test12345', 'testing123', 'changeme1', 'changeme123', 'trustno1', 'sunshine1',
  'princess1', 'superman1', 'batman123', 'dragon123', 'master123', 'monkey123', 'football1', 'baseball1', 'cricket123',
  'computer1', 'internet1', 'india123', 'india1234', 'chess123', 'chess1234', 'chess12345', 'checkmate1', 'clevermate1',
  'student1', 'student123', 'teacher1', 'teacher123', 'coach123', 'coach1234', 'academy1', 'academy123', 'school123',
  'summer2024', 'summer2025', 'summer2026', 'winter2025', 'winter2026', 'january2026', 'december2026', 'mumbai123',
  'hello123', 'hello1234', 'secret123', 'login123', 'user1234', 'default1', 'temp1234', 'guest123', 'love1234',
]);

/** null when the password is acceptable, else the reason. `username`: the account's login ID (never inside the password). */
export function validatePassword(password: unknown, username?: string | null): string | null {
  if (typeof password !== 'string') return 'Password is required.';
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (password.length > 72) return 'Password must be at most 72 characters.';
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must contain at least one letter and one number.';
  }
  const plain = password.toLowerCase().replace(/[\s._@#-]/g, '').replace(/!+$/, '');
  // A list word, or one letter plus numbers ("a1234567", "11111111x")
  if (COMMON_PASSWORDS.has(plain) || plain.replace(/[0-9]/g, '').length <= 1) {
    return 'That password is too common and easy to guess. Choose another one.';
  }
  const login = normalizeUsername(username || '');
  if (login.length >= 3 && plain.includes(login.replace(/[._-]/g, ''))) {
    return 'The password must not contain your login ID.';
  }
  return null;
}
