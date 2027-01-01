/**
 * Two people, one batch (2027-01-02): the batch as the form on People → Batches writes it, in the engine's names, and which fields it
 * changed. The engine compares (scheduler/app/routers/master.py, BATCH_FORM_FIELDS). Without React: server/lib/batchChanges.test.ts.
 */
import { changedFields, same } from '../../lib/formChanges';

export interface Batch {
  batch_id: string;
  batch_name: string;
  batch_type: string;
  level: string;
  fixed_trainer?: string;
  capacity_min?: number | null;
  capacity_max?: number | null;
  weekly_slots?: string[];
  student_ids?: string[];
  students?: { student_id: string; student_name?: string }[];
  notes?: string;
}

/** What stands in the boxes of the form. */
export interface BatchBoxes { name: string; type: string; level: string; trainer: string; min: string; max: string; slots: string; notes: string }

export const boxesOf = (b: Partial<Batch> | null): BatchBoxes => ({
  name: b?.batch_name || '', type: b?.batch_type || '', level: b?.level || '', trainer: b?.fixed_trainer || 'Unassigned',
  min: String(b?.capacity_min ?? ''), max: String(b?.capacity_max ?? ''), slots: (b?.weekly_slots || []).join('\n'), notes: b?.notes || '',
});

/** An empty size is null: the batch type's own size. */
export const batchValues = (f: BatchBoxes, studentIds: string[]) => ({
  batch_name: f.name.trim(), batch_type: f.type, level: f.level,
  capacity_min: f.min === '' ? null : Number(f.min), capacity_max: f.max === '' ? null : Number(f.max), fixed_trainer: f.trainer || 'Unassigned',
  weekly_slots: f.slots.split('\n').map((x) => x.trim()).filter(Boolean), student_ids: studentIds, notes: f.notes,
});

/** Which box a field of the engine stands in (the students have a list of their own). */
export const BATCH_BOX: Record<string, keyof BatchBoxes> = {
  batch_name: 'name', batch_type: 'type', level: 'level', capacity_min: 'min', capacity_max: 'max', fixed_trainer: 'trainer', weekly_slots: 'slots', notes: 'notes',
};

/** Compared and answered together: a size means something only for its type, and a fixed trainer must teach the level. */
const GROUPS = [['batch_type', 'capacity_min', 'capacity_max'], ['level', 'fixed_trainer']];

/** The fields changed since `base`, and what each was there. A student taken out and put back is no change, so the order does not count. */
export function batchSeen(base: Batch, now: ReturnType<typeof batchValues>): Record<string, unknown> {
  const was = base.student_ids || [];
  const ids = same([...was].sort(), [...now.student_ids].sort()) ? was : now.student_ids;
  return changedFields({ fields: batchValues(boxesOf(base), was), seen: { ...base } }, { ...now, student_ids: ids }, { groups: GROUPS }).seen;
}
