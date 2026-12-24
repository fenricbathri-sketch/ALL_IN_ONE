/**
 * SEC-01 / SEC-03 (full fix 2026-12-23): whose offline copy of classes may be kept on this device. AuthContext names the signed-in
 * account at every auth change; a different account or none removes the copy of the one before (sign-out, expiry, a sign-out in
 * another tab, another person signing in), and storage.ts writes a copy only for the account signed in now, so a request that
 * answers late never refills it. The copy is a cache of what the server has (no unsent work): removing it loses nothing.
 */
let owner: string | null = null;

export const cacheOwner = (): string | null => owner;

export function switchCacheOwner(next: string | null, forget: (userId: string) => void): void {
  const before = owner;
  owner = next;
  if (before && before !== next) forget(before);
}

export const mayWriteCache = (userId: string): boolean => owner !== null && userId === owner;
