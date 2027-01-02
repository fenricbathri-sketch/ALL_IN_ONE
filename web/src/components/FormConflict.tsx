/** Somebody else changed the same fields while the form was open: both values, and the choice. Nothing is saved here (lib/formChanges.ts). */
import React, { useEffect, useRef, useState } from 'react';
import { valueText } from '../lib/auditText';
import { lookupPeople } from '../features/people/api';
import { Alert, Button } from './ui';

const isEmpty = (v: unknown) => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length);

export const FormConflict: React.FC<{
  theirs: Record<string, unknown>;
  mine: Record<string, unknown>;
  labels: Partial<Record<string, string>>;
  /** Fields that hold a person's id: shown with the name. */
  people?: Partial<Record<string, 'coach' | 'student'>>;
  /** A value in the words of the form; nothing = the usual way. Empty values come here too. */
  show?: (key: string, value: unknown) => string | undefined;
  /** What the form's button says. */
  button?: string;
  onTake: () => void;
  onKeep: () => void;
}> = ({ theirs, mine, labels, people = {}, show, button = 'Save', onTake, onKeep }) => {
  const [names, setNames] = useState<Record<string, string>>({});
  // Save was pressed, perhaps far away from this box (a phone): without this it looks as if nothing happened. On a page the menu at the
  // bottom of a phone needs its room (scroll-mb); in a dialog the scrolling part has that room itself (scroll-pb), or the page behind moves
  const me = useRef<HTMLDivElement | null>(null);
  useEffect(() => { me.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, []);
  const keys = Object.keys(theirs);
  useEffect(() => {
    let live = true;
    for (const kind of ['coach', 'student'] as const) {
      const ids = keys.filter((k) => people[k] === kind).flatMap((k) => [theirs[k], mine[k]]).filter((x): x is string => typeof x === 'string' && !!x);
      if (ids.length) lookupPeople(kind, ids).then((p) => live && setNames((n) => ({ ...n, ...Object.fromEntries(p.map((x) => [x.id, x.full_name])) }))).catch(() => undefined);
    }
    return () => { live = false; };
  }, [theirs]); // eslint-disable-line react-hooks/exhaustive-deps
  const text = (k: string, v: unknown): string => {
    const own = show?.(k, v);
    if (own !== undefined) return own;
    if (isEmpty(v)) return 'empty';
    if (people[k]) return names[String(v)] || 'another person';
    if (typeof v === 'boolean') return v ? 'on' : 'off';
    return valueText(v) ?? 'changed';
  };
  return (
    <div ref={me} className="scroll-mb-24 in-[[role=dialog]]:scroll-mb-0"><Alert tone="warning">
      <p className="font-medium">Someone else changed {keys.length === 1 ? 'this detail' : 'these details'} while the form was open. Nothing was saved yet.</p>
      <ul className="mt-1 space-y-1 text-sm">
        {keys.map((k) => (
          <li key={k} className="break-words"><span className="font-medium">{labels[k] ?? k}</span>: theirs {text(k, theirs[k])}; yours {text(k, mine[k])}</li>
        ))}
      </ul>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" onClick={onTake}>Use theirs</Button>
        <Button size="sm" variant="secondary" onClick={onKeep}>Keep mine</Button>
        <span className="text-xs">Then press {button} again. Your other changes stay in the form.</span>
      </div>
    </Alert></div>
  );
};
