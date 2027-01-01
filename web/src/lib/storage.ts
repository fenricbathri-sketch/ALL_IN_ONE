import { pageAll } from './pageAll';
import { Batch, TrackingPeriod, TrackingStats } from '../types';
import { getSupabase, isValidUuid, generateUuid } from './supabase';
import { parseISODate } from './dateUtils';
import { apiFetch, unwrapRpcResult } from './api';
import { ClassTopic, saveClassTopics } from './curriculum';
import { ClassChange, ClassSaveDeps, saveClassChange, saveClassCore } from './classSave';
import { BATCH_COLUMNS } from '../../shared/readColumns';
import { mayWriteCache } from './cacheOwner';

export const TRACKING_PREFERENCE_KEY = 'clevermate_tracking_view_pref';

// Offline cache is kept PER ACCOUNT so two coaches sharing a device never see each other's data.
const cacheKey = (userId: string) => `clevermate_batches_cache_${userId}`;

// Remove the single-user app's shared cache key if it is still around on this device.
try {
  localStorage.removeItem('clevermate_local_batches');
} catch {
  /* storage unavailable */
}


/**
 * Get stored tracking period preference (defaults to 'MONTHLY')
 */
export function getSavedTrackingPeriod(): TrackingPeriod {
  const saved = localStorage.getItem(TRACKING_PREFERENCE_KEY);
  if (saved === 'MONTHLY' || saved === 'YEARLY' || saved === 'SO_FAR') {
    return saved as TrackingPeriod;
  }
  return 'MONTHLY';
}

/**
 * Save tracking period preference
 */
export function saveTrackingPeriod(period: TrackingPeriod): void {
  localStorage.setItem(TRACKING_PREFERENCE_KEY, period);
}

export function getLocalCachedBatches(userId: string): Batch[] {
  try {
    const raw = localStorage.getItem(cacheKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.error('Failed to parse cached batches:', err);
    return [];
  }
}

export function setLocalCachedBatches(userId: string, batches: Batch[]): void {
  if (!mayWriteCache(userId)) return;   // SEC-03: a late answer after sign-out or an account switch never refills the copy
  try {
    localStorage.setItem(cacheKey(userId), JSON.stringify(batches));
  } catch (err) {
    console.error('Failed to write cached batches:', err);
  }
}

export function clearLocalCachedBatches(userId: string): void {
  try {
    localStorage.removeItem(cacheKey(userId));
    localStorage.removeItem(`clevermate_batches_sync_${userId}`);
  } catch {
    /* ignore */
  }
}

function formatBatch(item: any): Batch {
  return {
    id: item.id,
    user_id: item.user_id,
    syllabus_id: item.syllabus_id ?? null,
    work_date: item.work_date,
    start_time: item.start_time,
    end_time: item.end_time,
    class_name: item.class_name,
    topic: item.topic,
    homework: item.homework || '',
    class_type: item.class_type as 'general' | 'demo',
    class_status: item.class_status || 'scheduled',
    notes: item.notes || '',
    created_at: item.created_at,
    updated_at: item.updated_at,
    deleted_at: item.deleted_at ?? null,
    deleted_by: item.deleted_by ?? null,
  };
}

/**
 * Changed-rows-only sync of a coach's class logs (Group H, H1b). The list grows with every class ever logged (~45 KB a
 * month per coach); downloading all of it on every open of the Workspace was one of the largest repeated reads. Now the
 * device keeps the list (it already did, for offline use) and asks only for the rows changed since the last sync
 * (the database stamps every edit and archive with its own clock), plus the number of live rows. If the numbers do not
 * add up — a class moved to another coach, a class added with a device's clock behind — everything is read again, as
 * it also is once a week and whenever this device has no sync mark yet.
 */
const syncKey = (userId: string) => `clevermate_batches_sync_${userId}`;
const SYNC_OVERLAP_MS = 2 * 60_000;
const FULL_READ_EVERY_MS = 7 * 24 * 3600_000;

interface SyncMark {
  v: 1;
  /** newest updated_at the server sent (server clock) */
  since: string;
  /** when the list was last read in full (this device's clock) */
  fullAt: number;
}

function readSyncMark(userId: string): SyncMark | null {
  try {
    const m = JSON.parse(localStorage.getItem(syncKey(userId)) || 'null');
    return m && m.v === 1 && typeof m.since === 'string' && Number.isFinite(m.fullAt) ? m : null;
  } catch {
    return null;
  }
}

function writeSyncMark(userId: string, mark: SyncMark | null): void {
  try {
    if (mark && !mayWriteCache(userId)) return;   // SEC-03: as above
    if (mark) localStorage.setItem(syncKey(userId), JSON.stringify(mark));
    else localStorage.removeItem(syncKey(userId));
  } catch {
    /* storage unavailable: the next open reads everything */
  }
}

const newest = (rows: { updated_at?: string | null }[], start = ''): string =>
  rows.reduce((max, r) => (r.updated_at && Date.parse(r.updated_at) > (Date.parse(max) || 0) ? r.updated_at : max), start);

const byDateDesc = (a: Batch, b: Batch) => (a.work_date < b.work_date ? 1 : a.work_date > b.work_date ? -1 : 0);

/** The changed rows merged into the device's list, or null when only a full read can be trusted. */
async function syncChangedBatches(supabase: NonNullable<ReturnType<typeof getSupabase>>, userId: string, cached: Batch[], mark: SyncMark) {
  const since = new Date((Date.parse(mark.since) || 0) - SYNC_OVERLAP_MS).toISOString();
  const [changed, live] = await Promise.all([
    // APP-06: every changed row (paged, stable order); the mark moves only after all pages and the count check succeed
    pageAll<any>((a, z, first) => supabase.from('batches').select(`${BATCH_COLUMNS}, deleted_at`, first ? { count: 'exact' } : undefined)
      .eq('user_id', userId).gt('updated_at', since).order('updated_at').order('id').range(a, z)),
    supabase.from('batches').select('id', { count: 'exact', head: true }).eq('user_id', userId).is('deleted_at', null),
  ]);
  if (changed.error || live.error || live.count == null) return null;
  const byId = new Map(cached.map((b) => [b.id, b]));
  for (const row of changed.data || []) {
    if ((row as any).deleted_at) byId.delete((row as any).id);
    else byId.set((row as any).id, formatBatch({ ...(row as any), deleted_at: null }));
  }
  if (byId.size !== live.count) return null;
  const list = [...byId.values()].sort(byDateDesc);
  setLocalCachedBatches(userId, list);
  writeSyncMark(userId, { ...mark, since: newest((changed.data || []) as any[], mark.since) });
  return list;
}

/**
 * Fetch the signed-in user's own (non-deleted) classes. Falls back to the
 * per-user offline cache when the network is unavailable.
 */
export async function fetchAllBatches(userId: string): Promise<Batch[]> {
  const supabase = getSupabase();
  const cached = getLocalCachedBatches(userId);
  if (!supabase || !isValidUuid(userId)) return cached;

  try {
    const mark = readSyncMark(userId);
    if (mark && cached.length && Date.now() - mark.fullAt < FULL_READ_EVERY_MS) {
      const synced = await syncChangedBatches(supabase, userId, cached, mark);
      if (synced) return synced;
    }
    // APP-06: a long history is read page by page (one select was cut at the API's ~1,000 rows)
    const { data, error } = await pageAll<any>((a, z, first) => supabase
      .from('batches')
      .select(BATCH_COLUMNS, first ? { count: 'exact' } : undefined)
      .eq('user_id', userId)
      .is('deleted_at', null)
      .order('work_date', { ascending: false })
      .order('id')
      .range(a, z));

    if (error) {
      console.warn('Supabase fetch error, using cached data:', error.message);
      return cached;
    }
    const formatted = (data || []).map(formatBatch);
    setLocalCachedBatches(userId, formatted);
    writeSyncMark(userId, { v: 1, since: newest(formatted), fullAt: Date.now() });
    return formatted;
  } catch (err) {
    console.warn('Network error while fetching classes, using cached data:', err);
    return cached;
  }
}

/** The saved class goes into the device's list (only in the person's own workspace). */
function cacheSaved(userId: string | undefined, saved: Batch): void {
  if (!userId) return;
  const local = getLocalCachedBatches(userId);
  const index = local.findIndex((b) => b.id === saved.id);
  if (index >= 0) local[index] = saved;
  else local.push(saved);
  setLocalCachedBatches(userId, local);
}

/**
 * Saves what was changed on a class that exists (2027-01-02): never the whole row, so what somebody else changed meanwhile stays; the same
 * field asks first (ApiError "stale", lib/classSave.ts). Returns the class as the database has it now: show that one, not what the form had.
 */
export async function updateClass(id: string, change: ClassChange, cacheForUserId?: string): Promise<Batch> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Not connected to the database.');
  const saved = formatBatch(await saveClassChange((p_id, c) => supabase.rpc('class_log_save_checked', { p_id, p_fields: c.fields, p_seen: c.seen }), id, change));
  cacheSaved(cacheForUserId, saved);
  window.dispatchEvent(new Event('cm-own-write')); // the other open views look at once, as after a write through the server (lib/api.ts)
  return saved;
}

/**
 * Saves a new class (a changed one: updateClass). `ownerId` is the coach the class belongs to (the signed-in
 * user for their own workspace; admins may pass another coach's id — RLS enforces who may).
 * Rejections from the database (e.g. permission denied) are surfaced as errors.
 * `topics` (optional): the class's "Syllabus Covered" topics, saved right after the class.
 *
 * APP-01 (2026-12-23): it resolves only when the database confirmed the class, its students and its topics. Without a
 * connection it throws SaveNotConfirmedError (lib/classSave.ts) and keeps nothing as if saved: the form keeps what was
 * typed and Save can be pressed again. Give a new class its id once (BatchModal does), so a retry never makes a second one.
 */
export async function upsertBatch(
  batch: Batch,
  ownerId: string,
  cacheForUserId?: string,
  topics?: ClassTopic[]
): Promise<Batch> {
  const supabase = getSupabase();
  const nowIso = new Date().toISOString();

  const finalBatch: Batch = {
    ...batch,
    id: isValidUuid(batch.id) ? batch.id : generateUuid(),
    user_id: ownerId,
    updated_at: nowIso,
    created_at: batch.created_at || nowIso,
  };

  if (!supabase) throw new Error('Not connected to the database.');

  const fields = {
    user_id: finalBatch.user_id,
    syllabus_id: finalBatch.syllabus_id || null,
    work_date: finalBatch.work_date,
    start_time: finalBatch.start_time,
    end_time: finalBatch.end_time,
    class_name: finalBatch.class_name,
    topic: finalBatch.topic,
    homework: finalBatch.homework || '',
    class_type: finalBatch.class_type,
    class_status: finalBatch.class_status || 'scheduled',
    notes: finalBatch.notes || '',
    updated_at: finalBatch.updated_at,
  };
  // Update first, insert if the class doesn't exist yet. (A single upsert would also try to
  // write the `id` column, which the database deliberately doesn't let browsers update.)
  const deps: ClassSaveDeps = {
    update: async (id, f) => {
      const { data, error } = await supabase.from('batches').update(f).eq('id', id).select('id');
      if (error) console.error('[Supabase] Update error:', error.message, error.code);
      return { rows: (data || []).length, error };
    },
    insert: async (id, createdAt, f) => {
      const { error } = await supabase.from('batches').insert({ id, created_at: createdAt, ...f });
      if (error && error.code !== '23505') console.error('[Supabase] Insert error:', error.message, error.code);
      return { error };
    },
    // Requirement 3: the students by ID (the class name text stays as the readable history)
    putStudents: async (id, studentIds) => {
      await apiFetch(`/api/class-logs/${id}/students`, { method: 'PUT', body: { student_ids: studentIds } });
    },
    saveTopics: (id, list) => saveClassTopics(id, list),
  };
  const done = await saveClassCore(deps, finalBatch.id, finalBatch.created_at, fields,
    Array.isArray(batch.student_ids) ? batch.student_ids : undefined, topics);
  if (done.topic) finalBatch.topic = done.topic;

  cacheSaved(cacheForUserId, finalBatch);
  return finalBatch;
}

/**
 * Deletes (archives) a single class after the server verifies permission and the PIN.
 * The PIN is checked inside the database against a bcrypt hash — never in the browser.
 */
export async function deleteBatchWithPin(batchId: string, pin: string, cacheForUserId?: string): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Not connected to the database.');
  const { data, error } = await supabase.rpc('delete_batch_with_pin', {
    p_batch_id: batchId,
    p_pin: (pin || '').trim(),
  });
  unwrapRpcResult(data, error);

  if (cacheForUserId) {
    setLocalCachedBatches(
      cacheForUserId,
      getLocalCachedBatches(cacheForUserId).filter((b) => b.id !== batchId)
    );
  }
}

/** Number of live classes in a month. coachId null = all coaches (admins only). */
export async function countMonthClasses(coachId: string | null, year: number, month: number): Promise<number> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Not connected to the database.');
  const { data, error } = await supabase.rpc('count_month_classes', {
    p_coach_id: coachId,
    p_year: year,
    p_month: month,
  });
  if (error) throw new Error(error.message);
  return Number(data) || 0;
}

export async function deleteMonthWithPin(
  coachId: string | null,
  year: number,
  month: number,
  pin: string,
  confirmText: string
): Promise<number> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Not connected to the database.');
  const { data, error } = await supabase.rpc('delete_month_with_pin', {
    p_coach_id: coachId,
    p_year: year,
    p_month: month,
    p_pin: (pin || '').trim(),
    p_confirm: confirmText,
  });
  const result = unwrapRpcResult<{ ok: boolean; deleted_count: number }>(data, error);
  return result.deleted_count;
}

/**
 * Calculates Grand, General, and Demo class counts for the selected period
 */
export function calculateTrackingStats(
  batches: Batch[],
  period: TrackingPeriod,
  referenceDateStr: string
): TrackingStats {
  const refDate = parseISODate(referenceDateStr);
  const targetYear = refDate.getFullYear();
  const targetMonth = refDate.getMonth(); // 0-indexed

  let filteredBatches = batches;

  if (period === 'MONTHLY') {
    filteredBatches = batches.filter((b) => {
      const bDate = parseISODate(b.work_date);
      return bDate.getFullYear() === targetYear && bDate.getMonth() === targetMonth;
    });
  } else if (period === 'YEARLY') {
    filteredBatches = batches.filter((b) => {
      const bDate = parseISODate(b.work_date);
      return bDate.getFullYear() === targetYear;
    });
  }
  // For 'SO_FAR', we include all batches

  let general = 0;
  let demo = 0;

  for (const b of filteredBatches) {
    if (b.class_type === 'demo') {
      demo += 1;
    } else {
      general += 1;
    }
  }

  // Grand = G + (D / 2)
  const grand = general + demo * 0.5;

  return {
    grand,
    general,
    demo,
  };
}

export { formatBatch, BATCH_COLUMNS };
