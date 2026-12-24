/**
 * CUST-10 (full fix 2026-12-23): Settings → Save, then the levels and batch types marked Delete, one by one. An expected refusal
 * (something used it) goes on with the same version; a stale version or an answer that never came stops the rest, the settings are
 * read again, and each item says what really happened (a lost reply after a committed delete counts as deleted, never twice).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
/** The browser's ApiError as far as this needs it (status, message, code). */
class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}
import { deleteMarked, type MarkedItem } from '../../src/features/settings/deleteMarked';

type Cfg = { version: number; levels: { number: number }[]; batch_types: { code: string }[] };
const cfg = (version: number, levels: number[], types: string[]): Cfg => ({ version, levels: levels.map((number) => ({ number })), batch_types: types.map((code) => ({ code })) });
const items: MarkedItem[] = [{ kind: 'level', level: 7 }, { kind: 'level', level: 8 }, { kind: 'type', code: 'POD' }];

/** A server: `script[i]` decides call i ('ok' | 'in_use' | 'conflict' | 'lost' = committed, reply lost | 'network' = not sent). */
function server(script: string[], start: Cfg) {
  let live = start;
  const calls: { item: MarkedItem; version: number }[] = [];
  const remove = (item: MarkedItem) => {
    live = item.kind === 'level'
      ? { ...live, version: live.version + 1, levels: live.levels.filter((l) => l.number !== item.level) }
      : { ...live, version: live.version + 1, batch_types: live.batch_types.filter((b) => b.code !== item.code) };
  };
  return {
    calls,
    live: () => live,
    del: async (item: MarkedItem, version: number) => {
      calls.push({ item, version });
      const step = script[calls.length - 1] || 'ok';
      if (version !== live.version) throw new ApiError(409, 'The settings were changed in the meantime.', 'conflict');
      if (step === 'in_use') throw new ApiError(409, `${item.kind === 'level' ? `Level ${item.level}` : item.code} is used by 3 students.`, 'in_use');
      if (step === 'conflict') throw new ApiError(409, 'The settings were changed in the meantime.', 'conflict');
      if (step === 'network') throw new ApiError(0, 'The connection was lost before the server answered.', 'network');
      remove(item);
      if (step === 'lost') throw new ApiError(0, 'The connection was lost before the server answered.', 'network');
      return live as any;
    },
    reload: async () => live as any,
  };
}

test('all deleted: one after the other on the newest version', async () => {
  const s = server(['ok', 'ok', 'ok'], cfg(5, [7, 8, 9], ['POD', 'G']));
  const r = await deleteMarked(items, 5, s.del, s.reload);
  assert.deepEqual(r.outcomes.map((o) => o.result), ['deleted', 'deleted', 'deleted']);
  assert.deepEqual(s.calls.map((c) => c.version), [5, 6, 7]);
  assert.equal((r.config as any).version, 8);
  assert.equal(r.reloaded, false);
});

test('a level something used is refused and the rest goes on with the same version', async () => {
  const s = server(['ok', 'in_use', 'ok'], cfg(5, [7, 8], ['POD']));
  const r = await deleteMarked(items, 5, s.del, s.reload);
  assert.deepEqual(r.outcomes.map((o) => o.result), ['deleted', 'in_use', 'deleted']);
  assert.match(r.outcomes[1].message || '', /used by 3 students/);
  assert.deepEqual(s.calls.map((c) => c.version), [5, 6, 6]);
});

test('another admin saved in between: the rest stops, the settings are read again, nothing is retried', async () => {
  const s = server(['ok', 'conflict'], cfg(5, [7, 8], ['POD']));
  const r = await deleteMarked(items, 5, s.del, s.reload);
  assert.deepEqual(r.outcomes.map((o) => o.result), ['deleted', 'stale', 'not_tried']);
  assert.equal(s.calls.length, 2, 'no request after the stale answer');
  assert.equal(r.reloaded, true);
});

test('a reply lost after the delete committed counts as deleted (read back), and the rest waits', async () => {
  const s = server(['lost'], cfg(5, [7, 8], ['POD']));
  const r = await deleteMarked(items, 5, s.del, s.reload);
  assert.deepEqual(r.outcomes.map((o) => o.result), ['deleted', 'not_tried', 'not_tried']);
  assert.equal(s.calls.length, 1, 'never a blind retry');
  assert.deepEqual(s.live().levels.map((l) => l.number), [8]);
});

test('a request that never reached the server: not deleted, said so; re-open shows the real state', async () => {
  const s = server(['ok', 'network'], cfg(5, [7, 8], ['POD']));
  const r = await deleteMarked(items, 5, s.del, s.reload);
  assert.deepEqual(r.outcomes.map((o) => o.result), ['deleted', 'not_deleted', 'not_tried']);
  assert.deepEqual((r.config as any).levels.map((l: any) => l.number), [8]);
  // pressing it again later (re-open): only what is still there, on the version read back
  const again = await deleteMarked(items.slice(1), (r.config as any).version, s.del, s.reload);
  assert.deepEqual(again.outcomes.map((o) => o.result), ['deleted', 'deleted']);
});

test('the reload itself failing: the unknown item stays unknown (never guessed)', async () => {
  const s = server(['network'], cfg(5, [7, 8], ['POD']));
  const r = await deleteMarked(items, 5, s.del, async () => { throw new ApiError(0, 'down', 'network'); });
  assert.deepEqual(r.outcomes.map((o) => o.result), ['unknown', 'not_tried', 'not_tried']);
  assert.equal(r.config, null);
});
