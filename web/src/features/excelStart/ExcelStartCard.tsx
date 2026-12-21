import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Save, Upload } from 'lucide-react';
import { Alert, Badge, Button, Card, CardHeader, Spinner, Toggle } from '../../components/ui';
import type { Answers, CheckPerson, FileNote, StartCheck } from '../../../shared/excelStart';
import { monthLabel } from '../schedule/shared';
import { engineFiles } from '../schedule/engineApi';
import { refreshNavCounts } from '../../app/useNavCounts';
import { invalidateShared } from '../../lib/sharedCache';
import { excelStartApi, readStartFile, SaveResult, StartFileBody } from './api';
import { plural, WhoIsWho } from './WhoIsWho';

const FIRST = 20;
/** A long list shows its first lines; the rest on a click. */
function Lines<T>({ items, line, all }: { items: T[]; line: (x: T) => React.ReactNode; all: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <ul className="list-disc pl-5 space-y-0.5 break-words">{(open ? items : items.slice(0, FIRST)).map((x, i) => <li key={i}>{line(x)}</li>)}</ul>
      {items.length > FIRST && !open && <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>Show all {items.length} {all}</Button>}
    </>
  );
}
const noteLine = (n: FileNote) => <>{n.sheet || n.row ? <span className="text-fg-muted">{[n.sheet, n.row ? `row ${n.row}` : ''].filter(Boolean).join(', ')}: </span> : null}{n.text}</>;
const count = (c: StartCheck, kind: 'student' | 'coach', action: 'new' | 'same') => c.people.filter((p) => p.kind === kind && p.action === action).length;

const savedText = (r: SaveResult, month: string | null) => [
  `Saved: ${plural(r.students_new, 'new student')}, ${plural(r.students_same, 'known student')}, ${plural(r.coaches_new, 'new coach', 'new coaches')}, ${plural(r.coaches_same, 'known coach', 'known coaches')}.`,
  r.place.placed && month ? `${plural(r.place.placed, 'place')} in the classes of ${monthLabel(month)}${r.place.published ? ', published' : ''}.` : '',
  r.place.message || '',
].filter(Boolean).join(' ');

/**
 * Settings → Master data import: one Excel starts the academy (students, coaches, one month's schedule). Choose the file → see
 * exactly what Save would do → Save. What is not clear is asked here, or later as a card in the Action Center.
 */
export const ExcelStartCard: React.FC = () => {
  const [file, setFile] = useState<StartFileBody | null>(null);
  const [check, setCheck] = useState<StartCheck | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const [publish, setPublish] = useState(true);
  const [busy, setBusy] = useState<'' | 'check' | 'save' | 'sample'>('');
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger' | 'warning'; text: string; cards?: boolean } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const reset = () => { setFile(null); setCheck(null); setAnswers({}); };
  const look = async (f: StartFileBody) => {
    setBusy('check');
    try {
      setCheck(await excelStartApi.check(f));
    } catch (e: any) {
      reset();
      setMsg({ tone: 'danger', text: e.message });
    } finally {
      setBusy('');
    }
  };
  const choose = async (f: File) => {
    reset();
    setMsg(null);
    try {
      const body = await readStartFile(f);
      setFile(body);
      await look(body);
    } catch (e: any) {
      setMsg({ tone: 'danger', text: e.message });
    }
  };
  const save = async () => {
    if (!file || !check) return;
    setBusy('save');
    setMsg(null);
    try {
      const r = await excelStartApi.save(file, check.fingerprint, answers, publish);
      reset();
      setMsg({ tone: r.place.message ? 'warning' : 'success', text: savedText(r, check.month), cards: r.questions > 0 || r.place.left > 0 });
      invalidateShared();
      refreshNavCounts();
    } catch (e: any) {
      setMsg({ tone: 'danger', text: e.message });
      if (e.code === 'recheck') { setAnswers({}); await look(file); }
    } finally {
      setBusy('');
    }
  };
  const sample = async () => {
    setBusy('sample');
    try { await engineFiles.startSample(); } catch (e: any) { setMsg({ tone: 'danger', text: e.message }); } finally { setBusy(''); }
  };

  const changed = (check?.people || []).filter((p) => p.changes.length);
  const fresh = (check?.people || []).filter((p) => p.action === 'new');
  const personLine = (p: CheckPerson) => `${p.name}${p.code ? ` (${p.code})` : ''}`;
  const open = check ? check.questions.filter((q) => !answers[q.key]).length : 0;
  return (
    <Card>
      <CardHeader title="Start from one Excel" subtitle="Students, coaches and one month's schedule in one file. You first see what the app found; nothing is saved until you press Save." />
      <div className="flex flex-wrap gap-2">
        <input ref={input} type="file" accept=".xlsx" className="hidden" aria-label="The Excel file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void choose(f); }} />
        <Button variant={check ? 'secondary' : 'primary'} icon={<Upload className="w-4 h-4" />} disabled={busy !== ''} onClick={() => input.current?.click()}>{check ? 'Choose another file' : 'Choose the Excel'}</Button>
        <Button icon={<Download className="w-4 h-4" />} loading={busy === 'sample'} disabled={busy !== ''} onClick={sample}>Download sample</Button>
      </div>
      {msg && <Alert tone={msg.tone} className="mt-3">{msg.text}{msg.cards && <> <Link className="underline font-medium" to="/schedule/attention">Open the Action Center</Link> for the rest.</>}</Alert>}
      {busy === 'check' && <div className="mt-3"><Spinner label="Reading the file. Nothing is saved." /></div>}
      {check && busy !== 'check' && (
        <div className="mt-4 space-y-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium break-all">{check.file_name}</span>
            <Badge>{plural(count(check, 'student', 'new'), 'new student')}</Badge>
            <Badge>{plural(count(check, 'student', 'same'), 'known student')}</Badge>
            <Badge>{plural(count(check, 'coach', 'new'), 'new coach', 'new coaches')}</Badge>
            <Badge>{plural(count(check, 'coach', 'same'), 'known coach', 'known coaches')}</Badge>
            {check.month && <Badge>{plural(check.classes, 'class', 'classes')} in {monthLabel(check.month)}</Badge>}
            {check.questions.length > 0 && <Badge tone="warning">{plural(check.questions.length, 'question')}</Badge>}
          </div>
          {check.stops.length > 0 && (
            <Alert tone="danger">
              <div className="font-medium mb-1">Correct {check.stops.length === 1 ? 'this' : `these ${check.stops.length}`} in the Excel first, then choose the file again. Nothing is saved.</div>
              <Lines items={check.stops} line={noteLine} all="problems" />
            </Alert>
          )}
          {check.notes.length > 0 && (
            <Alert tone="warning"><div className="font-medium mb-1">Good to know</div><Lines items={check.notes} line={noteLine} all="notes" /></Alert>
          )}
          {check.stops.length === 0 && check.questions.map((q) => (
            <section key={q.key} className="rounded-md border border-border p-3 space-y-2" aria-label={`Question about ${q.name}`}>
              <div><span className="font-medium">Who is {q.name}?</span> <span className="text-fg-muted">{q.why}{q.seats ? ` ${plural(q.seats, 'class', 'classes')} in the file.` : ''}</span></div>
              <WhoIsWho kind={q.kind} name={q.name} person={q.person} candidates={q.candidates} group={q.key} later="Ask me later, as a card in the Action Center" disabled={busy !== ''}
                choice={answers[q.key] || null} onChoice={(c) => setAnswers(({ [q.key]: _old, ...rest }) => (c ? { ...rest, [q.key]: c } : rest))} />
            </section>
          ))}
          {changed.length > 0 && <div><div className="font-medium">What changes</div><Lines<CheckPerson> items={changed} line={(p) => `${personLine(p)}: ${p.changes.join(', ')}`} all="people" /></div>}
          {fresh.length > 0 && <div><div className="font-medium">New</div><Lines<CheckPerson> items={fresh} line={(p) => `${personLine(p)}${p.kind === 'coach' ? ', coach. They cannot sign in until an Admin resets their password.' : ''}`} all="people" /></div>}
          {check.not_in_file > 0 && <p className="text-fg-muted">{plural(check.not_in_file, 'current student is', 'current students are')} not in this file. They stay as they are{check.month ? `, without classes in ${monthLabel(check.month)}` : ''}.</p>}
          {check.stops.length === 0 && (
            <>
              {check.month && check.seats > 0 && (
                <Toggle checked={publish} onChange={setPublish} disabled={busy !== ''} label={`Publish ${monthLabel(check.month)} after saving`}
                  description="Coaches see their classes, and the next month follows this schedule. Off: it stays a draft, and a Build of this month would replace it." />
              )}
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="primary" icon={<Save className="w-4 h-4" />} loading={busy === 'save'} onClick={save}>Save</Button>
                <Button variant="ghost" disabled={busy !== ''} onClick={reset}>Cancel</Button>
                {open > 0 && <span className="text-fg-muted">{plural(open, 'question')} will wait in the Action Center. Classes of these people are added when you answer.</span>}
              </div>
            </>
          )}
        </div>
      )}
    </Card>
  );
};
