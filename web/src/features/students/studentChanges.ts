/**
 * Two people, one student (F01, 2026-12-31): the form sends the fields that were changed here, and what each of them was when the
 * form got the student. The database compares (student_save_checked). Without React, so it can be tested.
 */
import type { StudentFields } from '../people/api';

export type FieldKey = keyof StudentFields;
/** What the form started from: `fields` as the form writes them, `seen` as the database had them. */
export interface Opened { fields: StudentFields; seen: Record<string, unknown> }

/** Objects with their keys in one order: the database may answer them in another. */
const inOrder = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(inOrder)
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, inOrder(x)]))
      : v ?? null;
const same = (a: unknown, b: unknown) => JSON.stringify(inOrder(a)) === JSON.stringify(inOrder(b));
const empty = (v: unknown) => v === null || v === undefined;

/** The changed fields and what they were. A value the form filled in for an empty one (today as the joining date) counts as a change. */
export function changedFields(opened: Opened, now: StudentFields): { fields: StudentFields; seen: Record<string, unknown> } {
  const fields: Record<string, unknown> = {}, seen: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(now)) {
    const before = opened.seen[k];
    // a level "to confirm" (filled in by an import) is confirmed by saving the form, also when it was right
    const confirms = k === 'level' && opened.seen.level_unresolved === true;
    if (!confirms && same(opened.fields[k as FieldKey], v) && !(empty(before) && !empty(v))) continue;
    fields[k] = v;
    seen[k] = before ?? null;
  }
  return { fields: fields as StudentFields, seen };
}

/** Something was typed or picked since the form opened: closing it would lose that. */
export const isChanged = (opened: Opened, now: StudentFields): boolean => Object.entries(now).some(([k, v]) => !same(opened.fields[k as FieldKey], v));

/** After a save, or once the other person's values are known: the form starts from these now, so its own save is never a conflict.
    `stored` = exactly as the database has them, when the form writes them another way (all seven days of a week). */
export const startFrom = (opened: Opened, values: Record<string, unknown>, stored = values): Opened =>
  ({ fields: { ...opened.fields, ...values } as StudentFields, seen: { ...opened.seen, ...stored } });

export const FIELD_LABEL: Record<FieldKey, string> = {
  full_name: 'Student name', name_keep_exact: 'Keep exact spelling', level: 'Level', batch_type: 'Batch type', availability: 'Weekly availability',
  time_preference: 'Time preference', preferred_coach_id: 'Preferred coach', assigned_coach_id: 'Assigned coach', batch_id: 'Master batch',
  chesscom_username: 'chess.com ID', lichess_username: 'lichess ID', joining_date: 'Joining date', start_date: 'Classes start from',
  fide_classical_id: 'FIDE ID (Classical)', fide_classical: 'Rating (Classical)', fide_rapid_id: 'FIDE ID (Rapid)', fide_rapid: 'Rating (Rapid)',
  fide_blitz_id: 'FIDE ID (Blitz)', fide_blitz: 'Rating (Blitz)', region_timezone: 'Time zone', clevermate_credit: 'Academy Credit',
  standing_exceptions: 'Standing exceptions', linked_student_id: 'Linked student', notes: 'Notes', monthly_classes: 'Monthly quota',
};
