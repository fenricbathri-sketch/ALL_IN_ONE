/**
 * People photos that nobody uses any more (security sweep 2026-12-05, privacy: "user data deletion").
 *
 * Photos live in the private "people-photos" bucket at students/<student id>/<file> and staff/<account id>/<file>.
 * Before this, a Force delete or Clear all removed the student or account and its contact card, but the photo files stayed
 * in storage for good, and every replaced photo stayed too. Now:
 *   • sweepGonePeople()  after Clear all and every Force delete: the folders of students / accounts that no longer exist
 *                        are emptied.
 *   • tidyPerson()       after a contact card is saved: that person's other photos (not the one the card now uses) go —
 *                        only files older than KEEP_RECENT_MS, so a photo uploaded a moment ago and about to be saved
 *                        (or uploaded in another tab) is never removed.
 * Both are best effort: they never throw and never change the answer of the request that called them.
 */
export const PHOTO_BUCKET = 'people-photos';
export const KEEP_RECENT_MS = 15 * 60_000;
const PAGE = 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PhotoKind = 'students' | 'staff';

export interface StoredItem {
  name: string;
  /** null for a folder (Supabase storage lists folders as items without an id) */
  id: string | null;
  created_at?: string | null;
}

export interface PhotoStore {
  list(prefix: string, offset: number, limit: number): Promise<StoredItem[]>;
  remove(paths: string[]): Promise<void>;
  /** Of these ids, the ones that still exist (students for 'students', accounts for 'staff'). */
  existing(kind: PhotoKind, ids: string[]): Promise<Set<string>>;
  /** The photo the person's contact card uses now, or null. */
  currentPhoto(kind: PhotoKind, id: string): Promise<string | null>;
}

async function listAll(store: PhotoStore, prefix: string): Promise<StoredItem[]> {
  const out: StoredItem[] = [];
  for (let offset = 0; offset < 100 * PAGE; offset += PAGE) {
    const page = await store.list(prefix, offset, PAGE);
    out.push(...page);
    if (page.length < PAGE) break;
  }
  return out;
}

async function emptyFolder(store: PhotoStore, folder: string, keep: (f: StoredItem) => boolean = () => false): Promise<number> {
  const files = (await listAll(store, folder)).filter((f) => f.id !== null && !keep(f));
  const paths = files.map((f) => `${folder}/${f.name}`);
  for (let i = 0; i < paths.length; i += 100) await store.remove(paths.slice(i, i + 100));
  return paths.length;
}

/**
 * Empties the photo folders of students and accounts that no longer exist. tidyAlive (the Contacts page delete: the cards
 * went, the people stayed): also each living person's photos their card no longer uses.
 */
export async function sweepGonePeople(store: PhotoStore, opts: { tidyAlive?: boolean; now?: number } = {}): Promise<{ removed: number; error?: string }> {
  let removed = 0;
  try {
    for (const kind of ['students', 'staff'] as PhotoKind[]) {
      const folders = (await listAll(store, kind)).filter((f) => f.id === null && UUID.test(f.name)).map((f) => f.name);
      for (let i = 0; i < folders.length; i += 200) {
        const chunk = folders.slice(i, i + 200);
        const alive = await store.existing(kind, chunk);
        for (const id of chunk) {
          if (!alive.has(id)) removed += await emptyFolder(store, `${kind}/${id}`);
          else if (opts.tidyAlive) removed += (await tidyPerson(store, kind, id, opts.now)).removed;
        }
      }
    }
    return { removed };
  } catch (e: any) {
    console.error('[photos] could not remove the photos of deleted people:', e?.message || e);
    return { removed, error: String(e?.message || e) };
  }
}

/** After a contact card was saved: the person's photos other than the current one (and other than very recent uploads). */
export async function tidyPerson(store: PhotoStore, kind: PhotoKind, id: string, now = Date.now()): Promise<{ removed: number }> {
  try {
    if (!UUID.test(id)) return { removed: 0 };
    const current = await store.currentPhoto(kind, id);
    const folder = `${kind}/${id}`;
    const removed = await emptyFolder(store, folder, (f) => {
      if (current && `${folder}/${f.name}` === current) return true;
      const at = f.created_at ? Date.parse(f.created_at) : NaN;
      return !Number.isFinite(at) || now - at < KEEP_RECENT_MS;
    });
    return { removed };
  } catch (e: any) {
    console.error('[photos] could not remove an old photo:', e?.message || e);
    return { removed: 0 };
  }
}
