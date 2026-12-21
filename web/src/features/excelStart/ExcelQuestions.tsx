import React, { useCallback, useEffect, useState } from 'react';
import { FileQuestion } from 'lucide-react';
import { Alert, Badge, Button, Card, ConfirmDialog, toast } from '../../components/ui';
import type { PlaceResult, QuestionBoard, QuestionCard } from '../../../shared/excelStart';
import { useLatest } from '../../lib/useLatest';
import { useLiveVersion } from '../../lib/useLiveVersion';
import { monthLabel } from '../schedule/shared';
import { excelStartApi } from './api';
import { Choice, plural, WhoIsWho } from './WhoIsWho';

const said = (p: PlaceResult) => (p.message ? { text: p.message, tone: 'danger' as const }
  : { text: p.placed && p.month ? `Saved. ${plural(p.placed, 'place')} added to the classes of ${monthLabel(p.month)}.` : 'Saved.', tone: 'success' as const });

const Question: React.FC<{ q: QuestionCard; onDone: () => Promise<unknown> }> = ({ q, onDone }) => {
  const [choice, setChoice] = useState<Choice>(null);
  const [busy, setBusy] = useState(false);
  const answer = async () => {
    if (!choice) return;
    setBusy(true);
    try {
      const r = await excelStartApi.answer(q.id, choice.answer, choice.id, q.kind === 'coach' && choice.answer === 'new');
      const s = said(r.place);
      toast.show([s.text, ...(r.notes || [])].join(' '), { tone: s.tone });
    } catch (e: any) {
      toast.show(e.status === 423 ? 'A new coach account needs the Settings PIN. Open Settings, enter the PIN, then answer this card.' : e.message, { tone: 'danger' });
    } finally {
      await onDone();
      setBusy(false);
    }
  };
  return (
    <Card className="space-y-2">
      <p className="text-sm break-words"><span className="font-semibold">Who is {q.name}?</span> <span className="text-fg-muted">{q.why}</span></p>
      <WhoIsWho kind={q.kind} name={q.name} person={q.person} candidates={q.candidates} choice={choice} onChoice={setChoice} group={q.id} disabled={busy} />
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="primary" disabled={!choice} loading={busy} onClick={answer}>Save answer</Button>
        <span className="text-xs text-fg-muted">{q.seats && q.month ? `${plural(q.seats, 'class', 'classes')} of ${monthLabel(q.month)} wait for this answer. ` : ''}From {q.file_name || 'the Excel upload'}.</span>
      </div>
    </Card>
  );
};

/** Action Center: "is this the same person?" of an uploaded Excel, and its classes that did not reach the schedule yet. */
export const ExcelQuestions: React.FC<{ onChanged: () => void; onCount: (n: number) => void }> = ({ onChanged, onCount }) => {
  const [board, setBoard] = useState<QuestionBoard>({ questions: [], waiting: [] });
  const [busy, setBusy] = useState<string | null>(null);
  const [giveUp, setGiveUp] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const latest = useLatest();
  const load = useCallback(() => {
    const mine = latest();
    return excelStartApi.questions().then((r) => {
      if (!mine()) return;
      const next = { questions: r.questions || [], waiting: r.waiting || [] };
      setBoard(next);
      setFailed(false);
      onCount(next.questions.length + next.waiting.length);
    }).catch(() => { if (mine()) setFailed(true); });       // what was on screen stays; the page never says "All clear" for it
  }, [latest, onCount]);
  useEffect(() => { void load(); }, [load]);
  useLiveVersion(load);
  const done = async () => { await load(); onChanged(); };
  const run = async (id: string, work: () => Promise<{ text: string; tone: 'success' | 'danger' }>) => {
    setBusy(id);
    try {
      const s = await work();
      toast.show(s.text, { tone: s.tone });
    } catch (e: any) {
      toast.show(e.message, { tone: 'danger' });
    } finally {
      await done();
      setBusy(null);
      setGiveUp(null);
    }
  };
  const n = board.questions.length + board.waiting.length;
  if (failed && !n) return <Alert tone="warning">The questions of the Excel upload could not be read just now. Press Refresh.</Alert>;
  if (!n) return null;
  return (
    <section aria-label="Questions from the Excel upload">
      <h3 className="text-sm font-semibold mb-0.5 flex items-center gap-2"><FileQuestion className="w-4 h-4" /> Questions from the Excel upload <Badge>{n}</Badge></h3>
      <p className="text-xs text-fg-muted mb-2">The app never guesses who someone is. Pick one answer; their classes then go into the schedule.</p>
      <ul className="space-y-2">
        {board.waiting.map((w) => (
          <li key={w.import_id}>
            <Card className="space-y-2">
              <p className="text-sm break-words"><span className="font-semibold">{plural(w.seats, 'place')} of {monthLabel(w.month)} not in the schedule yet.</span> <span className="text-fg-muted">The people of {w.file_name || 'the Excel upload'} are saved; their classes did not get through.</span></p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="primary" loading={busy === w.import_id && !giveUp} disabled={busy !== null} onClick={() => run(w.import_id, async () => said((await excelStartApi.retry(w.import_id)).place))}>Try again</Button>
                <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => setGiveUp(w.import_id)}>Give these up…</Button>
              </div>
            </Card>
          </li>
        ))}
        {board.questions.map((q) => <li key={q.id}><Question q={q} onDone={done} /></li>)}
      </ul>
      <ConfirmDialog open={giveUp !== null} title="Give up the rest of this upload?" confirmLabel="Give up" busy={busy !== null}
        message="Its open questions and the classes that are not in the schedule yet are dropped. People and classes already saved stay."
        onClose={() => setGiveUp(null)} onConfirm={() => giveUp && run(giveUp, async () => { await excelStartApi.close(giveUp); return { text: 'Given up.', tone: 'success' }; })} />
    </section>
  );
};
