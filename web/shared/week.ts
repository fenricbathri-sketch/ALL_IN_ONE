/**
 * The first day of the academy's week (basics.week_starts_on: 0 = Monday … 6 = Sunday), for week views. The engine has the same in
 * scheduler/app/engine/weeks.py. Weekly class reports and Coach attendance always run Sunday to Saturday (owner's answer CQ3).
 */
let startsOn = 0;
export function setWeekStart(day: number | null | undefined): void {
  startsOn = Number.isInteger(day) && day! >= 0 && day! <= 6 ? day! : 0;
}
export const weekStartsOn = (): number => startsOn;

/** How many days a date is into its week; weekday 0 = Monday … 6 = Sunday. */
export const daysIntoWeek = (weekday: number): number => (weekday - startsOn + 7) % 7;

/** The first day of the week that has this date (both 'YYYY-MM-DD'). */
export function weekStart(ymd: string): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - daysIntoWeek((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/** "Monday–Sunday": the academy's week in words. */
export function weekWords(): string {
  const names = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  return `${names[startsOn]}–${names[(startsOn + 6) % 7]}`;
}

/** 'last_saturday' in '2027-03' → '2027-03-27'; null for "by_hand" (docs/features/14 §2.6, the grand tournament's date). */
export function dateOfRule(rule: string | null | undefined, month: string): string | null {
  const m = /^(first|second|third|fourth|last)_(monday|tuesday|wednesday|thursday|friday|saturday|sunday)$/.exec(rule ?? '');
  if (!m) return null;
  const weekday = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].indexOf(m[2]);
  const [y, mo] = month.split('-').map(Number);
  const days: string[] = [];
  for (const d = new Date(Date.UTC(y, mo - 1, 1)); d.getUTCMonth() === mo - 1; d.setUTCDate(d.getUTCDate() + 1)) {
    if (d.getUTCDay() === weekday) days.push(d.toISOString().slice(0, 10));
  }
  return m[1] === 'last' ? days[days.length - 1] : days[['first', 'second', 'third', 'fourth'].indexOf(m[1])];
}
