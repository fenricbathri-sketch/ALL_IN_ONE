/**
 * What the changed fields were when the form got the record: `seen` in the body of a save. The database compares them under the row's
 * lock (app_private.form_stale_fields, migration 20261231261000). Nothing sent (a window opened before the update) = nothing is compared.
 */
export function seenFields(body: any, keys: readonly string[]): Record<string, unknown> {
  const seen = body?.seen;
  if (!seen || typeof seen !== 'object' || Array.isArray(seen)) return {};
  return Object.fromEntries(keys.filter((k) => k in seen).map((k) => [k, seen[k]]));
}
