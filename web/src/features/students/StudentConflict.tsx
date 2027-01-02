/** Somebody else changed the same fields of this student while the form was open (F01): the shared box with the student's words. */
import React from 'react';
import { FormConflict } from '../../components/FormConflict';
import { levelLabel } from '../../../shared/levels';
import { useBatchTypes } from '../academy/batchTypes';
import { FIELD_LABEL } from './studentChanges';

const PERSON = { preferred_coach_id: 'coach', assigned_coach_id: 'coach', linked_student_id: 'student' } as const;

export const StudentConflict: React.FC<{ theirs: Record<string, unknown>; mine: Record<string, unknown>; onTake: () => void; onKeep: () => void }> = (p) => {
  const types = useBatchTypes();
  const show = (k: string, v: unknown): string | undefined => {
    if (v === null || v === undefined || v === '') return k === 'monthly_classes' ? 'the usual number' : undefined;
    if (k === 'level') return levelLabel(Number(v));
    if (k === 'batch_type') return types.name(String(v)) || String(v);
    return undefined;
  };
  return <FormConflict {...p} labels={FIELD_LABEL} people={PERSON} show={show} button="Save changes" />;
};
