/**
 * Two people, one record: a form sends the fields that were changed here, and what each of them was when the form got the record. The
 * database compares (409 "stale"), FormConflict shows both values. Without React, so it can be tested (server/lib/formChanges.test.ts).
 */

/** What the form started from: `fields` as the form writes them, `seen` as the database had them. */
export interface Opened<F extends object = Record<string, unknown>> { fields: F; seen: Record<string, unknown> }

/** Objects with their keys in one order: the database may answer them in another. */
const inOrder = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(inOrder)
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, inOrder(x)]))
      : v ?? null;
export const same = (a: unknown, b: unknown) => JSON.stringify(inOrder(a)) === JSON.stringify(inOrder(b));
const at = (o: object, k: string): unknown => (o as Record<string, unknown>)[k];

/**
 * The changed fields and what they were.
 * `also` = a field that is sent although it looks the same. `groups` = fields that belong together: one of them changed, all are sent and
 * compared, so two saves never make a mixture nobody entered.
 */
export function changedFields<F extends object>(opened: Opened<F>, now: F, { also, groups = [] }: {
  also?: (key: string, value: unknown, before: unknown) => boolean; groups?: string[][];
} = {}): { fields: Partial<F>; seen: Record<string, unknown> } {
  const keys = new Set(Object.entries(now).filter(([k, v]) => !same(at(opened.fields, k), v) || also?.(k, v, opened.seen[k])).map(([k]) => k));
  for (const g of groups) if (g.some((k) => keys.has(k))) g.forEach((k) => keys.add(k));
  const sent = [...keys];
  return {
    fields: Object.fromEntries(sent.map((k) => [k, at(now, k)])) as Partial<F>,
    seen: Object.fromEntries(sent.map((k) => [k, opened.seen[k] ?? null])),
  };
}

/** For the question: of fields that are answered together, one may be the same on both sides (1600 is "1600", nothing is ''). It needs no line. */
export const differing = (theirs: Record<string, unknown>, mine: Record<string, unknown>): Record<string, unknown> => {
  const plain = (v: unknown) => (v === null || v === undefined ? '' : typeof v === 'number' ? String(v) : v);
  return Object.fromEntries(Object.entries(theirs).filter(([k, v]) => !same(plain(v), plain(mine[k]))));
};

/** Something was typed or picked since the form opened: closing it would lose that. */
export const isChanged = <F extends object>(opened: Opened<F>, now: F): boolean => Object.entries(now).some(([k, v]) => !same(at(opened.fields, k), v));

/** After a save, or once the other person's values are known: the form starts from these now, so its own save is never a conflict.
    `stored` = exactly as the database has them, when the form writes them another way. */
export const startFrom = <F extends object>(opened: Opened<F>, values: Record<string, unknown>, stored = values): Opened<F> =>
  ({ fields: { ...opened.fields, ...values } as F, seen: { ...opened.seen, ...stored } });
