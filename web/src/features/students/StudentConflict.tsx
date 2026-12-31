/** Somebody else changed the same fields of this student while the form was open (F01): both values, and the choice. Nothing is saved here. */
import React, { useEffect, useState } from 'react';
import { Alert, Button } from '../../components/ui';
import { levelLabel } from '../../../shared/levels';
import { valueText } from '../../lib/auditText';
import { useBatchTypes } from '../academy/batchTypes';
import { lookupPeople } from '../people/api';
import { FIELD_LABEL, type FieldKey } from './studentChanges';

const PERSON: Record<string, 'coach' | 'student'> = { preferred_coach_id: 'coach', assigned_coach_id: 'coach', linked_student_id: 'student' };

export const StudentConflict: React.FC<{ theirs: Record<string, unknown>; mine: Record<string, unknown>; onTake: () => void; onKeep: () => void }> = ({ theirs, mine, onTake, onKeep }) => {
  const types = useBatchTypes();
  const [names, setNames] = useState<Record<string, string>>({});
  const keys = Object.keys(theirs);
  useEffect(() => {
    let live = true;
    for (const kind of ['coach', 'student'] as const) {
      const ids = keys.filter((k) => PERSON[k] === kind).flatMap((k) => [theirs[k], mine[k]]).filter((x): x is string => typeof x === 'string' && !!x);
      if (ids.length) lookupPeople(kind, ids).then((p) => live && setNames((n) => ({ ...n, ...Object.fromEntries(p.map((x) => [x.id, x.full_name])) }))).catch(() => undefined);
    }
    return () => { live = false; };
  }, [theirs]);
  const text = (k: string, v: unknown): string => {
    if (v === null || v === undefined || v === '') return k === 'monthly_classes' ? 'the usual number' : 'empty';
    if (PERSON[k]) return names[String(v)] || 'another person';
    if (k === 'level') return levelLabel(Number(v));
    if (k === 'batch_type') return types.name(String(v)) || String(v);
    if (typeof v === 'boolean') return v ? 'on' : 'off';
    return valueText(v) ?? 'changed';
  };
  return (
    <Alert tone="warning">
      <p className="font-medium">Someone else changed {keys.length === 1 ? 'this detail' : 'these details'} while the form was open. Nothing was saved yet.</p>
      <ul className="mt-1 space-y-1 text-sm">
        {keys.map((k) => (
          <li key={k} className="break-words"><span className="font-medium">{FIELD_LABEL[k as FieldKey] ?? k}</span>: theirs {text(k, theirs[k])}; yours {text(k, mine[k])}</li>
        ))}
      </ul>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" onClick={onTake}>Use theirs</Button>
        <Button size="sm" variant="secondary" onClick={onKeep}>Keep mine</Button>
        <span className="text-xs">Then press Save changes again. Your other changes stay in the form.</span>
      </div>
    </Alert>
  );
};
