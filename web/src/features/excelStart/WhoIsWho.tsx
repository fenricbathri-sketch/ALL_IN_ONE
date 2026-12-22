import React from 'react';
import { clock12 } from '../../../shared/academyConfig';
import { levelText, removedMark, sortLevels } from '../../../shared/levels';
import type { AnswerKind, Who } from '../../../shared/excelStart';
import { cx } from '../../components/ui';
import { useBatchTypes } from '../academy/batchTypes';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What tells two people with the same name apart: ID, level, batch, class time and coach; a date of birth only as "known / missing". */
const Details: React.FC<{ who: Who }> = ({ who }) => {
  const types = useBatchTypes();
  const rows: [string, string][] = [
    ['ID', who.code || who.id || 'none'],
    ['Level', who.levels.length ? sortLevels(who.levels).map((l) => `${levelText(`Level ${l}`)}${removedMark(l)}`).join(', ') : 'none'],
    ...(who.batch_type ? [['Batch type', types.name(who.batch_type)] as [string, string]] : []),
    ...(who.designation ? [['Designation', who.designation] as [string, string]] : []),
    ['Classes', who.classes.length ? who.classes.map((c) => `${DAYS[c.weekday]} ${clock12(c.start)}${c.coach ? ` · ${c.coach}` : ''}`).join('; ') : 'none'],
    ['Date of birth', who.has_dob ? 'filled in' : 'missing'],
  ];
  return (
    <dl className="text-xs text-fg-muted grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 mt-1">
      {rows.map(([k, v]) => <React.Fragment key={k}><dt>{k}</dt><dd className="min-w-0 break-words text-fg">{v}</dd></React.Fragment>)}
    </dl>
  );
};

export type Choice = { answer: AnswerKind; id?: string } | null;

/** One question: the row of the file beside everybody it could be. The admin picks; nothing is guessed. */
export const WhoIsWho: React.FC<{
  kind: 'student' | 'coach'; name: string; person: Who; candidates: Who[]; choice: Choice; onChoice: (c: Choice) => void; group: string;
  /** The words of the choice that decides nothing now; without it something must be picked. */
  later?: string; disabled?: boolean;
}> = ({ kind, name, person, candidates, choice, onChoice, group, later, disabled }) => {
  // the ID of somebody else is not the row's own: it is said in the question itself
  const options: { key: string; c: Choice; label: string; who?: Who }[] = [
    ...candidates.map((w) => ({ key: String(w.id), c: { answer: 'same' as const, id: String(w.id) }, label: `Yes, this is ${w.name}`, who: w })),
    { key: 'new', c: { answer: 'new' }, label: `No, a new ${kind}` },
    { key: 'left_out', c: { answer: 'left_out' }, label: 'Leave out, with their classes' },
    ...(later ? [{ key: 'later', c: null, label: later }] : []),
  ];
  const now = choice ? (choice.answer === 'same' ? choice.id : choice.answer) : later ? 'later' : '';
  return (
    <div className="grid md:grid-cols-2 gap-2">
      <div className="rounded-md border border-border bg-surface-muted p-2">
        <span className="text-xs text-fg-muted block">In the file</span>
        <span className="text-sm font-medium break-words">{name}</span>
        <Details who={person} />
      </div>
      <fieldset className="space-y-1.5 min-w-0" disabled={disabled}>
        <legend className="text-xs text-fg-muted">Is this the same {kind}?</legend>
        {options.map((o) => (
          <label key={o.key} className={cx('flex items-start gap-2 rounded-md border p-2 text-sm cursor-pointer', now === o.key ? 'border-primary bg-primary-50' : 'border-border bg-surface')}>
            <input type="radio" name={group} className="mt-1 accent-primary" checked={now === o.key} onChange={() => onChoice(o.c)} />
            <span className="min-w-0 break-words">{o.label}{o.who && <Details who={o.who} />}</span>
          </label>
        ))}
      </fieldset>
    </div>
  );
};
