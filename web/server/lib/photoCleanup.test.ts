/**
 * People photos nobody uses any more (security sweep 2026-12-05) — npm run test:unit
 *   • after a delete, the folders of students / accounts that no longer exist are emptied; living people keep theirs
 *   • after a card is saved, only that person's older, unused photos go: never the one the card uses, never a fresh upload
 *   • a storage failure never throws (the delete or save it follows has already happened)
 * Made-up ids only.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KEEP_RECENT_MS, PhotoKind, PhotoStore, StoredItem, sweepGonePeople, tidyPerson } from './photoCleanup';

const GONE = '00000000-0000-4000-8000-000000000001';
const ALIVE = '00000000-0000-4000-8000-000000000002';
const STAFF_GONE = '00000000-0000-4000-8000-000000000003';
const NOW = Date.parse('2026-12-05T10:00:00Z');
const OLD = new Date(NOW - 2 * KEEP_RECENT_MS).toISOString();
const FRESH = new Date(NOW - 60_000).toISOString();

function fakeStore(files: Record<string, { name: string; created_at: string }[]>, alive: Set<string>, current: Record<string, string | null>) {
  const removed: string[] = [];
  const store: PhotoStore = {
    async list(prefix, offset, limit) {
      let items: StoredItem[];
      if (prefix === 'students' || prefix === 'staff') {
        items = Object.keys(files).filter((k) => k.startsWith(`${prefix}/`)).map((k) => ({ name: k.split('/')[1], id: null }));
      } else {
        items = (files[prefix] || []).filter((f) => !removed.includes(`${prefix}/${f.name}`)).map((f) => ({ name: f.name, id: `id-${f.name}`, created_at: f.created_at }));
      }
      return items.slice(offset, offset + limit);
    },
    async remove(paths) {
      removed.push(...paths);
    },
    async existing(_kind: PhotoKind, ids: string[]) {
      return new Set(ids.filter((i) => alive.has(i)));
    },
    async currentPhoto(kind: PhotoKind, id: string) {
      return current[`${kind}/${id}`] ?? null;
    },
  };
  return { store, removed };
}

test('after a delete: the photos of people who are gone go; the living keep every photo', async () => {
  const { store, removed } = fakeStore({
    [`students/${GONE}`]: [{ name: 'a.jpg', created_at: OLD }, { name: 'b.png', created_at: FRESH }],
    [`students/${ALIVE}`]: [{ name: 'c.jpg', created_at: OLD }, { name: 'd.jpg', created_at: OLD }],
    [`staff/${STAFF_GONE}`]: [{ name: 'e.webp', created_at: OLD }],
  }, new Set([ALIVE]), { [`students/${ALIVE}`]: `students/${ALIVE}/d.jpg` });
  const r = await sweepGonePeople(store, { now: NOW });
  assert.equal(r.removed, 3);
  assert.deepEqual(removed.sort(), [`staff/${STAFF_GONE}/e.webp`, `students/${GONE}/a.jpg`, `students/${GONE}/b.png`]);
});

test('a Contacts page delete (tidyAlive): living people keep only the photo their card uses (and fresh uploads)', async () => {
  const { store, removed } = fakeStore({
    [`students/${ALIVE}`]: [{ name: 'c.jpg', created_at: OLD }, { name: 'd.jpg', created_at: OLD }, { name: 'f.jpg', created_at: FRESH }],
  }, new Set([ALIVE]), { [`students/${ALIVE}`]: `students/${ALIVE}/d.jpg` });
  await sweepGonePeople(store, { tidyAlive: true, now: NOW });
  assert.deepEqual(removed, [`students/${ALIVE}/c.jpg`]);
});

test('after a card is saved: the replaced photo goes; the current one and a fresh upload stay', async () => {
  const { store, removed } = fakeStore({
    [`staff/${ALIVE}`]: [{ name: 'old.jpg', created_at: OLD }, { name: 'now.jpg', created_at: OLD }, { name: 'tab2.jpg', created_at: FRESH }],
  }, new Set([ALIVE]), { [`staff/${ALIVE}`]: `staff/${ALIVE}/now.jpg` });
  const r = await tidyPerson(store, 'staff', ALIVE, NOW);
  assert.equal(r.removed, 1);
  assert.deepEqual(removed, [`staff/${ALIVE}/old.jpg`]);
});

test('a removed photo (card has none now): the old files go, except a fresh upload', async () => {
  const { store, removed } = fakeStore({
    [`students/${ALIVE}`]: [{ name: 'x.jpg', created_at: OLD }, { name: 'y.jpg', created_at: FRESH }],
  }, new Set([ALIVE]), {});
  await tidyPerson(store, 'students', ALIVE, NOW);
  assert.deepEqual(removed, [`students/${ALIVE}/x.jpg`]);
});

test('never throws: a storage failure is logged and the count says what went', async () => {
  const store: PhotoStore = {
    list: async () => { throw new Error('storage down'); },
    remove: async () => undefined,
    existing: async () => new Set(),
    currentPhoto: async () => null,
  };
  const original = console.error;
  console.error = () => undefined;
  try {
    assert.deepEqual(await sweepGonePeople(store), { removed: 0, error: 'storage down' });
    assert.deepEqual(await tidyPerson(store, 'students', ALIVE), { removed: 0 });
    assert.deepEqual(await tidyPerson(store, 'students', '../etc'), { removed: 0 }, 'not an id: nothing is touched');
  } finally {
    console.error = original;
  }
});
