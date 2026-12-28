/**
 * What the family app's database tests share (scripts/db/family*.test.ts): one test database with a Super Admin, two Admins, a
 * coach and the app switched on, and the calls the server makes. Codes and tokens are made-up strings, hashed here as the
 * server does (the database keeps only the hashes). Made-up names only.
 */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { createTestDb } from './harness';

/** The letters in front of every family code (public.family_code_prefix()). */
export const PREFIX = 'CLEV';
export const H = (s: string) => createHash('sha256').update(`test:${s}`).digest('hex');
const holes = (args: unknown[]) => args.map((_, i) => `$${i + 1}`).join(', ');

export async function familyDb() {
  const t = await createTestDb();
  /** As the database's owner: to look at, or prepare, what no function shows. */
  const q = async <T = any>(sql: string, params?: unknown[]) => (await t.db.query<T>(sql, params as any[])).rows;
  /** One function, through the server's secret key. */
  const call = async (fn: string, ...args: unknown[]) => (await t.service<any>(`select public.${fn}(${holes(args)}) r`, args))[0].r;
  /** A call of the app: the server passes the hash of its access token. */
  const app = (fn: string, access: string, ...args: unknown[]) => call(fn, H(access), ...args);
  /** The refusal's text, or 'no error'. */
  const refusal = async (fn: string, ...args: unknown[]) => {
    try { await call(fn, ...args); } catch (e: any) { return String(e.message); }
    return 'no error';
  };
  /** A sign-in with a code (no e-mail on the family, so no second step). */
  const signIn = async (code: string, ip = 'ip-1', prefix = PREFIX) => {
    const access = `access-${randomUUID()}`;
    const refresh = `refresh-${randomUUID()}`;
    const r = await call('family_sign_in_start', prefix, H(code), randomUUID(), H('otp'), H(access), H(refresh), 900, 60, 'android', '1.0.0', H(ip), false);
    return { r, access, refresh };
  };
  /** Signed in, the consent given and, with a token, a phone that takes pushes. */
  const ready = async (code: string, token?: string) => {
    const s = await signIn(code);
    assert.equal(s.r.ok, true, JSON.stringify(s.r));
    const me = await app('family_me', s.access);
    assert.equal((await app('family_consent_accept', s.access, me.consent.version)).ok, true);
    if (token) assert.equal((await app('family_device_set', s.access, 'android', token, true)).ok, true);
    return { ...s, kids: me.children as { child_id: string; display_name: string }[] };
  };
  let n = 0;
  const student = async (name: string, joinedDaysAgo = 100) => (await q(`insert into public.students (full_name, level, batch_type, student_code, joining_date)
    values ($1, 1, 'G', $2, public.att_today() - $3::int) returning id`, [name, `ZZF${String(++n).padStart(5, '0')}`, joinedDaysAgo]))[0].id as string;
  const link = async (family: string, studentId: string) =>
    (await q(`select id from app_private.family_children where family_id = $1 and student_id = $2`, [family, studentId]))[0].id as string;

  const owner = await t.createAccount({ role: 'super_admin', username: 'fam_owner' });
  const admin = await t.createAccount({ role: 'admin', username: 'fam_admin' });
  const admin2 = await t.createAccount({ role: 'admin', username: 'fam_admin2' });
  const coach = await t.createAccount({ role: 'coach', username: 'fam_coach' });
  assert.equal((await call('family_staff_settings_set', owner, JSON.stringify({ enabled: true, theme: { primary: '#112233', accent: '#445566' } }))).ok, true);
  /** A family with its first code. */
  const family = async (name: string, students: string[], code: string, guardians: unknown[] | null = null) => {
    const id = (await call('family_staff_create', owner, name, null, students, guardians && JSON.stringify(guardians))).id as string;
    assert.equal((await call('family_staff_code', owner, id, H(code), 'AAAA')).ok, true);
    return id;
  };
  const day = async (d = 0) => (await q(`select (public.att_today() + $1::int)::text d`, [d]))[0].d as string;
  return { t, q, call, app, refusal, signIn, ready, student, link, family, day, owner, admin, admin2, coach };
}
export type FamilyDb = Awaited<ReturnType<typeof familyDb>>;
