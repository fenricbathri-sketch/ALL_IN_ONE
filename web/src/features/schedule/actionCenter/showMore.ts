/** APP-08 (full fix 2026-12-23): long Action Center lists show a page at a time with a visible "Show more"; nothing is cut silently. */
export const LIST_PAGE = 200;

/** The first n rows and how many are not shown yet. */
export function firstRows<T>(list: T[], n: number): { rows: T[]; rest: number } {
  const k = Math.max(0, n);
  return { rows: list.slice(0, k), rest: Math.max(0, list.length - k) };
}
