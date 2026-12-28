/**
 * The family app's server side (docs/features/16_family_app.md): tokens, family codes,
 * OTPs, the app's error words, CORS for the app, and the settings from the environment.
 *
 * Nothing secret reaches the database: the server keeps FAMILY_TOKEN_PEPPER and sends only HMACs of tokens, codes and
 * OTPs; the database compares them. A staff sign-in (a Supabase JWT) never opens a family route and a family token never
 * opens a staff route: the router gives each its own login level ('family' vs the staff levels).
 */
import { createHmac, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { HttpError, type ApiRequest } from '../core/http';
import { appUrl } from '../mailer';
import { calculateExactAge } from '../../shared/ageSegregation';
import { ACCESS_TOKEN, REFRESH_TOKEN, bearerToken } from './tokens';

const env = (k: string) => (process.env[k] || '').trim();
const isProduction = () => process.env.NODE_ENV === 'production';

/** The 32 characters of a family code's random part: no 0 / O / 1 / I (the app checks the same). */
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_RE = /^([A-Z][A-Z0-9]{1,7})-?([A-HJ-NP-Z2-9]{4})-?([A-HJ-NP-Z2-9]{4})$/;
export { ACCESS_TOKEN, REFRESH_TOKEN, isFamilyAuthorization } from './tokens';

export const familyConfig = () => ({
  accessTtlSeconds: clampInt(env('FAMILY_ACCESS_TTL_SECONDS'), 900, 60, 3600),
  refreshDays: clampInt(env('FAMILY_REFRESH_DAYS'), 60, 1, 180),
  minAppVersion: env('FAMILY_MIN_APP_VERSION') || '1.0.0',
  latestAppVersion: env('FAMILY_LATEST_APP_VERSION') || env('FAMILY_MIN_APP_VERSION') || '1.0.0',
  maintenance: env('FAMILY_MAINTENANCE') === '1',
  /** Development / the local demo only: every sign-in asks for FAMILY_TEST_OTP, nothing is e-mailed. Never in production. */
  testOtp: env('FAMILY_TEST_MODE') === '1' && !isProduction() ? env('FAMILY_TEST_OTP') || '246810' : null,
  publicUrl: (env('FAMILY_PUBLIC_URL') || appUrl()).replace(/\/+$/, ''),
});

function clampInt(v: string, dflt: number, min: number, max: number): number {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
}

function pepper(): string {
  const p = env('FAMILY_TOKEN_PEPPER');
  if (p.length < 32) throw new HttpError(503, 'The family app is not set up on this server yet. Please try again later.', 'maintenance');
  return p;
}

/** HMAC-SHA256 (hex) of a token / code / OTP, with its kind, under the server's pepper. */
export const familyHash = (kind: 'access' | 'refresh' | 'code' | 'otp' | 'picture', value: string) =>
  createHmac('sha256', pepper()).update(`${kind}:${value}`).digest('hex');

export const newAccessToken = () => `fa_${randomBytes(32).toString('base64url')}`;
export const newRefreshToken = () => `fr_${randomBytes(32).toString('base64url')}`;
export const newChallengeId = () => randomUUID();
export const newOtp = () => String(randomInt(0, 1_000_000)).padStart(6, '0');

/** A new family code for an academy: "<CODE>-XXXX-XXXX" (40 random bits) and its hint (the last 4 characters). */
export function newFamilyCode(academyCode: string): { code: string; hint: string } {
  const prefix = String(academyCode || '').toUpperCase();
  if (!/^[A-Z][A-Z0-9]{1,7}$/.test(prefix)) {
    throw new HttpError(400, 'The academy code cannot be used for family codes (2 to 8 letters or digits, a letter first).', 'validation');
  }
  let random = '';
  for (let i = 0; i < 8; i++) random += CODE_ALPHABET[randomInt(0, CODE_ALPHABET.length)];
  return { code: `${prefix}-${random.slice(0, 4)}-${random.slice(4)}`, hint: random.slice(4) };
}

/** The canonical form of a typed family code ("glxy abcd-efgh" → GLXY-ABCD-EFGH), or null. */
export function normalizeFamilyCode(raw: unknown): { prefix: string; code: string } | null {
  if (typeof raw !== 'string' || raw.length > 40) return null;
  const m = raw.toUpperCase().replace(/[\s_]+/g, '').match(CODE_RE);
  return m ? { prefix: m[1], code: `${m[1]}-${m[2]}-${m[3]}` } : null;
}

/** The access token's hash from "Authorization: Bearer fa_…", or a 401 the app answers by refreshing. */
export function accessHash(authorization: string | null | undefined): string {
  const token = bearerToken(authorization);
  if (!ACCESS_TOKEN.test(token)) throw new HttpError(401, 'Please sign in again.', 'session_expired');
  return familyHash('access', token);
}

/** "1.2.10" < "1.10.0": numeric parts compared one by one; anything unreadable counts as current. */
export function versionBelow(version: string | null | undefined, minimum: string): boolean {
  const parse = (v: string) => v.split(/[.+-]/).slice(0, 3).map((x) => Number.parseInt(x, 10));
  const a = parse(String(version || ''));
  const b = parse(minimum);
  if (a.some((x) => !Number.isFinite(x)) || b.some((x) => !Number.isFinite(x))) return false;
  for (let i = 0; i < 3; i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) < (b[i] ?? 0);
  }
  return false;
}

/** The app's age category ("U-9") from the date of birth, by the portal's own rule (shared/ageSegregation.ts: exact
 *  age on the day; the youngest "Under N" the child is in). "—" when the academy has no date of birth. */
export function ageCategory(dob: string | null | undefined, todayYmd: string): string {
  if (!dob) return '—';
  const age = calculateExactAge(dob, todayYmd);
  if (age === null || age < 0) return '—';
  if (age >= 30) return 'Open';
  return `U-${Math.max(7, age + 1)}`;
}

export { familyError } from './errors';

/** A valid "YYYY-MM-DD"? (the app's notice dates) */
export const isYmd = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v);

// ── CORS: the app runs on its own origin (Capacitor: https://localhost on Android, capacitor://localhost on iOS) ──
const DEFAULT_ORIGINS = ['capacitor://localhost', 'https://localhost'];
export const FAMILY_PATH = /^\/api\/family\/v1(\/|$)/;

export function familyOrigins(): string[] {
  const extra = env('FAMILY_APP_ORIGINS').split(',').map((o) => o.trim().replace(/\/+$/, '')).filter(Boolean);
  return [...new Set([...DEFAULT_ORIGINS, ...extra])];
}

/**
 * The CORS answer for a family-app request: headers to add (only for an allowed origin), and whether it is a preflight
 * to answer at once (204). Only /api/family/v1/* and the logo picture; every other route stays same-origin.
 */
export function familyCors(path: string, method: string, origin: string | null | undefined): { headers: Record<string, string>; preflight: boolean } | null {
  const isLogo = path === '/api/branding/logo';
  if (!FAMILY_PATH.test(path) && !isLogo) return null;
  const o = String(origin || '').replace(/\/+$/, '');
  const allowed = !!o && familyOrigins().includes(o);
  const headers: Record<string, string> = { Vary: 'Origin' };
  if (allowed) {
    headers['Access-Control-Allow-Origin'] = o;
    headers['Access-Control-Allow-Methods'] = 'GET, POST, PUT, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Authorization, Content-Type, X-App-Version, X-Platform, Idempotency-Key';
    headers['Access-Control-Expose-Headers'] = 'Retry-After';
    headers['Access-Control-Max-Age'] = '600';
    // the web app's sign-in cookie (below); the phone apps send none
    if (!DEFAULT_ORIGINS.includes(o)) headers['Access-Control-Allow-Credentials'] = 'true';
  }
  return { headers, preflight: method.toUpperCase() === 'OPTIONS' && !isLogo };
}

// ── the web app's sign-in (docs/features/16_family_app.md §3) ─────────────────────────────────────────────────────────
// A browser has no secure store, so the refresh token goes into an HttpOnly cookie no script can read. Only when the web
// app and this server are the same site (app.example.com + portal.example.com): browsers block the cookie otherwise, and
// the app then keeps its token for the open tab only. The phone apps never use it.
export const WEB_COOKIE = '__Host-family_rt';

/** The family web app itself is asking: an origin from FAMILY_APP_ORIGINS, same site, with the app's own header. */
export function isFamilyWebApp(req: Pick<ApiRequest, 'platform' | 'origin' | 'fetchSite'>): boolean {
  const o = String(req.origin || '').replace(/\/+$/, '');
  return req.platform === 'web' && !!o && !DEFAULT_ORIGINS.includes(o) && familyOrigins().includes(o)
    && (req.fetchSite === 'same-origin' || req.fetchSite === 'same-site');
}

export const webCookie = (token: string, days: number) =>
  `${WEB_COOKIE}=${token}; Path=/; Max-Age=${token ? days * 86400 : 0}; Secure; HttpOnly; SameSite=Strict`;

/** The refresh token of the web app's cookie, or null (another origin's request never gets this far). */
export function webCookieToken(req: ApiRequest): string | null {
  if (!isFamilyWebApp(req)) return null;
  for (const part of String(req.cookie || '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === WEB_COOKIE && REFRESH_TOKEN.test(v.join('='))) return v.join('=');
  }
  return null;
}
