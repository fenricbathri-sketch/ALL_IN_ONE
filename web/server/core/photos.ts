/**
 * The production PhotoStore (server/lib/photoCleanup.ts): Supabase storage + the students / profiles / contact tables,
 * read with the server key. Browsers never reach the photo bucket (no storage policies), only 5-minute signed URLs.
 */
import { getAdmin } from './supabase';
import { PHOTO_BUCKET, PhotoKind, PhotoStore, StoredItem, sweepGonePeople, tidyPerson } from '../lib/photoCleanup';

export const supabasePhotoStore: PhotoStore = {
  async list(prefix, offset, limit) {
    const { data, error } = await getAdmin().storage.from(PHOTO_BUCKET).list(prefix, { limit, offset, sortBy: { column: 'name', order: 'asc' } });
    if (error) throw new Error(error.message);
    return (data || []).map((f: any) => ({ name: String(f.name), id: f.id ?? null, created_at: f.created_at ?? null }) as StoredItem);
  },
  async remove(paths) {
    if (!paths.length) return;
    const { error } = await getAdmin().storage.from(PHOTO_BUCKET).remove(paths);
    if (error) throw new Error(error.message);
  },
  async existing(kind, ids) {
    const table = kind === 'students' ? 'students' : 'profiles';
    const { data, error } = await getAdmin().from(table).select('id').in('id', ids);
    if (error) throw new Error(error.message);
    return new Set((data || []).map((r: any) => String(r.id)));
  },
  async currentPhoto(kind, id) {
    const q = kind === 'students'
      ? getAdmin().from('student_contacts').select('photo_path').eq('student_id', id)
      : getAdmin().from('staff_contacts').select('photo_path').eq('profile_id', id);
    const { data, error } = await q.maybeSingle();
    if (error) throw new Error(error.message);
    return (data as any)?.photo_path ?? null;
  },
};

export const photoDeps = { store: supabasePhotoStore };

/** After Clear all / a Force delete: never waits longer than the delete itself needs (runs after the answer is ready). */
export const removePhotosOfGonePeople = (opts: { tidyAlive?: boolean } = {}) => sweepGonePeople(photoDeps.store, opts);

/** Waits for the photo clean-up at most waitMs; a long one finishes in the background (it never throws). */
export async function removePhotosSoon(opts: { tidyAlive?: boolean; waitMs?: number } = {}): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    removePhotosOfGonePeople(opts),
    new Promise<void>((resolve) => { timer = setTimeout(resolve, opts.waitMs ?? 4_000); }),
  ]);
  if (timer) clearTimeout(timer);
}
export const tidyPersonPhotos = (kind: PhotoKind, id: string) => tidyPerson(photoDeps.store, kind, id);
