/** The academy's calendar for server code (shared/zone.ts); the zone is loaded before a request runs (core/config.ts). */
export { academyMonth, academyToday } from '../../shared/zone';

/**
 * APP-10 (2026-12-23): a real calendar day YYYY-MM-DD, years 2000-2200 (no 2030-02-31, no month 00 or 13, 29 February only in a
 * leap year). The shape-only checks let such a day reach the database, which answered with a server error instead of a 400.
 */
export function isRealDate(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number);
  return y >= 2000 && y <= 2200 && m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** A real month YYYY-MM, years 2000-2200. */
export function isRealMonth(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) return false;
  const y = Number(v.slice(0, 4));
  return y >= 2000 && y <= 2200;
}

/** For the routes' `DATE.test(x)` / `MONTH.test(x)` checks. */
export const REAL_DATE = { test: (v: string) => isRealDate(v) };
export const REAL_MONTH = { test: (v: string) => isRealMonth(v) };
