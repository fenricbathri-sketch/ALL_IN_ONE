/**
 * "Ravi has 17 of 12 classes" (owner 2026-12-21): the upcoming classes of a student who has more than the month's count.
 * Nothing is taken away by itself: the admin takes out the classes that are too many, or ticks the card when the extra is meant.
 */
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { Button, cx, toast } from '../../../components/ui';
import { displayCoachName, displayStudentName } from '../../../../shared/names';
import { ChangeDialog } from '../ChangeDialog';
import { Proposal, removeStudentProposal } from '../changes';
import { engine } from '../engineApi';

export interface OverClass { class_id: string; date: string; time: string; when: string; coach: string }

export const OverCountClasses: React.FC<{ month: string; studentCode: string; studentName: string; classes: OverClass[]; onChanged: () => void }> = ({ month, studentCode, studentName, classes, onChanged }) => {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, setPending] = useState<{ c: OverClass; steps: Proposal[] } | null>(null);
  const takeOut = async (c: OverClass) => {
    setBusy(c.class_id);
    try {
      const cls = (await engine.effective(month)).scheduled_classes.find((x) => x.class_id === c.class_id && x.student_ids.includes(studentCode));
      if (!cls) {
        toast.show('This class changed since the page was read.', { tone: 'danger' });
        onChanged();
        return;
      }
      setPending({ c, steps: [removeStudentProposal(cls, studentCode)] });
    } catch (e: any) {
      toast.show(e.message, { tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };
  return (
    <div>
      <button type="button" className="text-xs text-fg-muted inline-flex items-center gap-1 cursor-pointer" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <ChevronDown className={cx('w-3.5 h-3.5 transition-transform', open && 'rotate-180')} /> Upcoming classes ({classes.length})
      </button>
      {open && (
        <ul className="divide-y divide-border mt-1.5">
          {classes.map((c) => (
            <li key={`${c.class_id}-${c.date}`} className="py-1.5 flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="min-w-0 break-words">{c.when} · {displayCoachName(c.coach)}</span>
              <span className="flex gap-1">
                <Link to={`/schedule/day?date=${c.date}`} className="text-xs text-primary-700 hover:underline self-center px-2">Open the day</Link>
                <Button size="sm" variant="ghost" loading={busy === c.class_id} disabled={busy !== null} onClick={() => void takeOut(c)}>Take out</Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {pending && (
        <ChangeDialog title="Take the student out of this class" confirmLabel="Take out" reason="More classes than the month's count (Action Center)" steps={pending.steps}
          message={<>Take <strong>{displayStudentName(studentName)}</strong> out of the class on {pending.c.when} with {displayCoachName(pending.c.coach)}? The other students keep their class.</>}
          onClose={() => setPending(null)} onDone={() => { setPending(null); toast.show('Class taken out.', { tone: 'success' }); onChanged(); }} />
      )}
    </div>
  );
};
