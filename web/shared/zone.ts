/**
 * The academy's time zone (basics.timezone, docs/features/14 §2.1). Every "today", month and printed time of the app is academy time,
 * whatever the device or the server has. The server sets it from the configuration (server/core/config.ts), the browser when somebody
 * signs in (src/features/academy/zone.ts); until then it is the Clevermate standard's.
 * One zone for the whole process is right while there is one academy; build step 9 (many academies) has to pass it along instead.
 */
export const STANDARD_ZONE = 'Asia/Kolkata';
let zone = STANDARD_ZONE;

/** An unknown name keeps the zone of before (the database checks the name when it is saved). */
export function setAcademyZone(name: string | null | undefined): void {
  if (!name) return;
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: name });
    zone = name;
  } catch {
    console.warn(`[zone] unknown time zone: ${name}`);
  }
}
export const academyZone = (): string => zone;

/** The academy's date, as 'YYYY-MM-DD'. Never `new Date().toISOString().slice(…)`: that is the date in UTC. */
export function academyToday(now: Date = new Date(), timeZone: string = zone): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
/** 'YYYY-MM' */
export const academyMonth = (now: Date = new Date()): string => academyToday(now).slice(0, 7);

/** Minutes since midnight at the academy. */
export function academyMinutes(now: Date = new Date(), timeZone: string = zone): number {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const of = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return of('hour') * 60 + of('minute');
}

/** The instant an academy day begins (also right in zones with summer time). */
export function dayStart(day: string, timeZone: string = zone): Date {
  const wanted = Date.parse(`${day}T00:00:00Z`);
  let at = wanted;
  // Twice: the first guess may be on the other side of a change of the clock
  for (let i = 0; i < 2; i++) {
    const there = Date.parse(`${academyToday(new Date(at), timeZone)}T00:00:00Z`) + academyMinutes(new Date(at), timeZone) * 60_000;
    at += wanted - there;
  }
  return new Date(at);
}

/** "IST", "GMT+4": the short name of the academy's zone, for labels. */
export function zoneLabel(now: Date = new Date(), timeZone: string = zone): string {
  return new Intl.DateTimeFormat('en-IN', { timeZone, timeZoneName: 'short' }).formatToParts(now).find((p) => p.type === 'timeZoneName')?.value ?? timeZone;
}

/** An instant in academy time, e.g. zoned(x, { dateStyle: 'medium', timeStyle: 'short' }). */
export const zoned = (at: string | number | Date, options: Intl.DateTimeFormatOptions = {}): string => new Date(at).toLocaleString('en-IN', { timeZone: zone, ...options });

/** Every zone this browser knows, and always the one in use (browsers still call India's zone by its old name). */
export function zonesToChoose(current: string): string[] {
  const known = (Intl as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.('timeZone') ?? [];
  return [...new Set([...known.map((z) => (z === 'Asia/Calcutta' ? STANDARD_ZONE : z)), STANDARD_ZONE, 'UTC', current])].sort();
}
