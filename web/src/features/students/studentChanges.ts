/**
 * Two people, one student (F01, 2026-12-31): the form sends the fields that were changed here, and what each of them was when the
 * form got the student. The database compares (student_save_checked). Without React, so it can be tested. Shared with the other forms:
 * lib/formChanges.ts.
 */
import type { StudentFields } from '../people/api';
import { changedFields as changed, isChanged, startFrom, type Opened as OpenedForm } from '../../lib/formChanges';

export type FieldKey = keyof StudentFields;
export type Opened = OpenedForm<StudentFields>;
const empty = (v: unknown) => v === null || v === undefined;

/** The changed fields and what they were. A value the form filled in for an empty one (today as the joining date) counts as a change. */
export const changedFields = (opened: Opened, now: StudentFields): { fields: StudentFields; seen: Record<string, unknown> } =>
  // a level "to confirm" (filled in by an import) is confirmed by saving the form, also when it was right
  changed(opened, now, { also: (k, v, before) => (k === 'level' && opened.seen.level_unresolved === true) || (empty(before) && !empty(v)) });

export { isChanged, startFrom };

export const FIELD_LABEL: Record<FieldKey, string> = {
  full_name: 'Student name', name_keep_exact: 'Keep exact spelling', level: 'Level', batch_type: 'Batch type', availability: 'Weekly availability',
  time_preference: 'Time preference', preferred_coach_id: 'Preferred coach', assigned_coach_id: 'Assigned coach', batch_id: 'Master batch',
  chesscom_username: 'chess.com ID', lichess_username: 'lichess ID', joining_date: 'Joining date', start_date: 'Classes start from',
  fide_classical_id: 'FIDE ID (Classical)', fide_classical: 'Rating (Classical)', fide_rapid_id: 'FIDE ID (Rapid)', fide_rapid: 'Rating (Rapid)',
  fide_blitz_id: 'FIDE ID (Blitz)', fide_blitz: 'Rating (Blitz)', region_timezone: 'Time zone', clevermate_credit: 'Academy Credit',
  standing_exceptions: 'Standing exceptions', linked_student_id: 'Linked student', notes: 'Notes', monthly_classes: 'Monthly quota',
};
