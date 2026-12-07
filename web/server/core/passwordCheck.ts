/**
 * Re-checking the signed-in person's own login password (security sweep 2026-12-06).
 *
 * Used before: changing your own password, the owner changing their login ID, setting a page PIN with your password.
 * Each check is booked in the database first (public.password_check_begin): 5 wrong passwords within 15 minutes refuse
 * every further check for that person for 15 minutes (429), the same rule as the PINs; the attempt that locks is audited.
 * Before, only the web server's 30-a-minute per-address limit applied.
 *
 * The password itself is checked by signing in with a throwaway client that uses the server key (Supabase skips the
 * CAPTCHA for server-key requests); the session it creates is never stored or returned.
 */
import { HttpError } from './http';
import { env, getAdmin, rpc, serverClient, supabaseUrl } from './supabase';

export type PasswordPurpose = 'password_change' | 'login_id_change' | 'page_pin';

export const passwordDeps = {
  /** true when the password is right (stubbed in tests) */
  async signIn(email: string, password: string): Promise<boolean> {
    getAdmin(); // ensures the server key is configured
    const verifier = serverClient(supabaseUrl(), env('SUPABASE_SERVICE_ROLE_KEY'));
    const { error } = await verifier.auth.signInWithPassword({ email, password });
    return !error;
  },
  rpc,
};

/** The database does not have the lockout functions yet (migration 20261231010000 not run): PostgREST PGRST202 / 42883. */
const missingFunction = (e: any) => e instanceof HttpError && e.code === 'db_error' &&
  ['PGRST202', '42883'].includes(String((e.details as any)?.db_code || ''));

/**
 * true / false for right / wrong; throws 429 while the person is locked out (the password is then not even checked).
 * An empty or over-long password is wrong without a check and without counting.
 */
export async function checkOwnPassword(actor: { id: string; email: string }, password: unknown, purpose: PasswordPurpose): Promise<boolean> {
  if (typeof password !== 'string' || !password || password.length > 128) return false;
  let attempt: number | null = null;
  try {
    const r = await passwordDeps.rpc<{ ok: boolean; attempt: number }>('password_check_begin', { p_actor: actor.id, p_purpose: purpose });
    attempt = Number(r.attempt);
  } catch (e) {
    // Until `npm run db:migrate` adds the functions the check works as before (no lockout) rather than refusing everyone.
    if (!missingFunction(e)) throw e;
    console.error('[password-check] the lockout is not installed: run `npm run db:migrate` (migration 20261231010000_password_check_lockout).');
  }
  let right = false;
  try {
    right = await passwordDeps.signIn(actor.email, password);
  } finally {
    // an attempt whose check failed half-way stays counted as wrong
    if (attempt !== null) {
      await passwordDeps.rpc('password_check_end', { p_actor: actor.id, p_attempt: attempt, p_success: right })
        .catch((e: any) => console.error('[password-check] could not record the answer:', e?.message || e));
    }
  }
  return right;
}
