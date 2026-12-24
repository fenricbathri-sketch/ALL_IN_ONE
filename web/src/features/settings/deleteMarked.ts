/**
 * CUST-10 (full fix 2026-12-23): Settings → Save, then the levels and batch types marked Delete, one by one, each on the newest
 * version. An expected refusal (something used it: `in_use`) changes nothing, so the rest goes on with the same version. A stale
 * version (`conflict`: another admin saved) or an answer that never came (lost connection, time-out, server error) stops the rest:
 * the settings are read again and every item says what really happened. A lost reply after a committed delete reads back as
 * deleted; nothing is ever retried blindly (a second press runs on the version read back).
 */
export type MarkedItem = { kind: 'level'; level: number } | { kind: 'type'; code: string };
export type DeleteResult = 'deleted' | 'in_use' | 'stale' | 'not_deleted' | 'unknown' | 'not_tried';
export interface DeleteOutcome { item: MarkedItem; result: DeleteResult; message?: string }
interface ConfigLike { version: number; levels: { number: number }[]; batch_types: { code: string }[] }

export const itemLabel = (i: MarkedItem) => (i.kind === 'level' ? `Level ${i.level}` : `batch type ${i.code}`);
const stillThere = (c: ConfigLike, i: MarkedItem) =>
  i.kind === 'level' ? c.levels.some((l) => l.number === i.level) : c.batch_types.some((b) => b.code === i.code);

export async function deleteMarked<C extends ConfigLike>(items: MarkedItem[], version: number,
  del: (item: MarkedItem, version: number) => Promise<C>, reload: () => Promise<C>):
  Promise<{ config: C | null; outcomes: DeleteOutcome[]; reloaded: boolean }> {
  const outcomes: DeleteOutcome[] = [];
  let config: C | null = null;
  let stopped = false;
  for (const item of items) {
    if (stopped) {
      outcomes.push({ item, result: 'not_tried' });
      continue;
    }
    try {
      config = await del(item, config ? config.version : version);
      outcomes.push({ item, result: 'deleted' });
    } catch (e: any) {
      if (e?.code === 'in_use') {
        outcomes.push({ item, result: 'in_use', message: e.message });
        continue;
      }
      stopped = true;
      outcomes.push({ item, result: e?.code === 'conflict' ? 'stale' : 'unknown', message: e?.message });
    }
  }
  if (!stopped) return { config, outcomes, reloaded: false };
  let fresh: C | null = null;
  try {
    fresh = await reload();
  } catch {
    return { config: null, outcomes, reloaded: false };
  }
  for (const o of outcomes) if (o.result === 'unknown') o.result = stillThere(fresh, o.item) ? 'not_deleted' : 'deleted';
  return { config: fresh, outcomes, reloaded: true };
}

/** One line per item that was not simply deleted (the page shows them with the save message). */
export function outcomeText(outcomes: DeleteOutcome[]): { deleted: string[]; notes: string[] } {
  const deleted = outcomes.filter((o) => o.result === 'deleted').map((o) => itemLabel(o.item));
  const notes = outcomes.filter((o) => o.result !== 'deleted').map((o) => {
    const what = itemLabel(o.item);
    if (o.result === 'in_use') return o.message || `${what} is in use, so it stays removed.`;
    if (o.result === 'stale') return `${what} was not deleted: the settings were changed in the meantime. They are shown as saved now; delete it again if you still want to.`;
    if (o.result === 'not_deleted') return `${what} was not deleted (the connection was lost before it reached the server). It stays removed; you can delete it again.`;
    if (o.result === 'unknown') return `Not sure whether ${what} was deleted (no answer, and the settings could not be read again). Load the settings again to check before trying again.`;
    return `${what} was not tried, because an earlier delete did not finish. It stays removed; you can delete it again.`;
  });
  return { deleted, notes };
}
