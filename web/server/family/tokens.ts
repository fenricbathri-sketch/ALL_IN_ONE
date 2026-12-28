/**
 * The family app's token shapes. No imports: the router uses this to tell a family access token
 * from a staff sign-in before anything else runs (core/router.ts, login level 'family').
 *   access  "fa_" + 32 random bytes (base64url)   — 15 minutes by default
 *   refresh "fr_" + 32 random bytes (base64url)   — 60 days, replaced at every use
 */
export const ACCESS_TOKEN = /^fa_[A-Za-z0-9_-]{43}$/;
export const REFRESH_TOKEN = /^fr_[A-Za-z0-9_-]{43}$/;

/** The token of "Authorization: Bearer <token>", or ''. */
export const bearerToken = (authorization: string | null | undefined): string =>
  /^Bearer\s+(\S+)$/i.exec(String(authorization || '').trim())?.[1] || '';

/** Does the request carry a family access token (and so not a staff sign-in)? */
export const isFamilyAuthorization = (authorization: string | null | undefined): boolean => ACCESS_TOKEN.test(bearerToken(authorization));
