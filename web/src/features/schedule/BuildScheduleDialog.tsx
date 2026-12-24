/**
 * Build schedule (M0.05 + the owner's two engine modes): the confirmation behind the app's one Build schedule button (Month plans;
 * owner, 2026-12-20). It names the month, says what is there now and what a build does, lets the Admin choose "Straight" (own level
 * only) or "Mixed" (one level apart only when nothing else fits), and builds only after Confirm. Then it shows the progress (a build
 * can take up to a minute) and the summary: classes, students with all their classes, what still needs the Admin.
 * A published month is locked: nothing is changed and the reason is shown with how to unlock it.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Hammer, Loader2, Lock } from 'lucide-react';
import { Alert, Button, Modal, cx } from '../../components/ui';
import { BuildResponse, BuildSummary, MonthState, scheduling } from './engineApi';
import { monthLabel } from './shared';
import { useAcademyConfig } from '../academy/api';
import { displayCoachName } from '../../../shared/names';
import { zoned } from '../../../shared/zone';

type Mode = 'straight' | 'mixed';
const MODES: [Mode, string, string][] = [
  ['straight', 'Straight', 'Own level only. A class never mixes levels.'],
  ['mixed', 'Mixed', 'One level apart, only when nothing else fits. Levels marked “never mixes” stay alone.'],
];
const modeName = (m: string) => (m === 'mixed' ? 'Mixed' : 'Straight');

type Phase = { kind: 'idle' } | { kind: 'running'; started: number } | { kind: 'done'; summary: BuildSummary }
  | { kind: 'locked'; reason: string } | { kind: 'error'; message: string };

export const BuildScheduleDialog: React.FC<{
  open: boolean;
  month: string;
  /** The month as it is now (Month plans has it): not built, or the draft a new build replaces. */
  life?: MonthState | null;
  /** Students the month is planned for. */
  students?: number;
  onClose: () => void;
  onBuilt: () => void;
}> = ({ open, month, life, students, onClose, onBuilt }) => {
  const { config } = useAcademyConfig();
  const [picked, setPicked] = useState<Mode | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [elapsed, setElapsed] = useState(0);
  const alive = useRef(true);
  useEffect(() => {
    if (open) {
      setPicked(null);
      setPhase({ kind: 'idle' });
    }
  }, [open, month]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (phase.kind !== 'running') return;
    const t = window.setInterval(() => setElapsed(Math.round((Date.now() - phase.started) / 1000)), 1000);
    return () => window.clearInterval(t);
  }, [phase]);

  const label = monthLabel(month);
  const academyMode: Mode = config?.scheduling.level_mixing || 'straight';
  // A month that was built keeps its own mode until the Admin picks another one
  const mode: Mode = picked || (life?.built_at && life.level_mixing) || academyMode;

  const finish = (r: BuildResponse) => {
    if (r.protected) setPhase({ kind: 'locked', reason: r.reason || 'This month is protected.' });
    else {
      setPhase({ kind: 'done', summary: r.summary || {} });
      onBuilt();
    }
  };

  const run = async () => {
    setPicked(mode);
    setPhase({ kind: 'running', started: Date.now() });
    setElapsed(0);
    try {
      let r = await scheduling.build(month, mode);
      while (!r.done && alive.current) {
        await new Promise((res) => setTimeout(res, 2000));
        r = await scheduling.buildStatus(r.task_id!, month, mode);
      }
      if (alive.current) finish(r);
    } catch (e: any) {
      if (e?.code === 'locked') setPhase({ kind: 'locked', reason: e.message });
      else setPhase({ kind: 'error', message: e?.message || 'The build failed.' });
    }
  };

  const running = phase.kind === 'running';
  const asking = phase.kind === 'idle' || phase.kind === 'error';
  const draft = life?.built_at ? life : null;
  const last = draft?.build_summary;
  return (
    <Modal
      open={open}
      onClose={() => !running && onClose()}
      title={asking ? `Build ${label}?` : `Build schedule · ${label}`}
      footer={asking || running ? (
        <>
          <Button disabled={running} onClick={onClose}>Cancel</Button>
          <Button variant="primary" icon={<Hammer className="w-4 h-4" />} loading={running} onClick={run}>{running ? 'Building…' : 'Confirm'}</Button>
        </>
      ) : <Button onClick={onClose}>Close</Button>}
    >
      <div className="space-y-4">
        {asking && (
          <>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              {students != null && <><dt className="text-fg-muted">Students</dt><dd className="tabular-nums">{students}</dd></>}
              <dt className="text-fg-muted">Now</dt>
              <dd>
                {draft ? `Draft from ${zoned(draft.built_at!, { dateStyle: 'medium', timeStyle: 'short' })}${draft.level_mixing ? ` (${modeName(draft.level_mixing)})` : ''}` : 'Not built yet'}
                {last && !last.protected && (
                  <span className="block text-xs text-fg-muted tabular-nums">When built: {last.classes ?? 0} classes · {last.students_full ?? 0} of {last.students ?? 0} students with all their classes</span>
                )}
              </dd>
            </dl>
            <ul className="list-disc ml-5 space-y-1 text-sm">
              <li>Students from last month keep their days and times.</li>
              <li>New students get free seats first, then new classes. Coaches with few classes come first.</li>
              {draft && <li>The draft that is there now is replaced.</li>}
              <li>The result is a draft. Coaches see nothing until you publish it.</li>
            </ul>
            <fieldset>
              <legend className="text-sm font-medium mb-1.5">Levels in a class</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {MODES.map(([m, name, hint]) => (
                  <label key={m} className={cx('flex items-start gap-2 rounded-md border px-3 py-2.5 cursor-pointer', mode === m ? 'border-primary bg-primary-50' : 'border-border hover:bg-surface-muted')}>
                    <input type="radio" name="build-mode" value={m} checked={mode === m} onChange={() => setPicked(m)} className="mt-1" />
                    <span>
                      <span className="block text-sm font-semibold">{name}{m === academyMode ? <span className="font-normal text-fg-muted"> (default)</span> : null}</span>
                      <span className="block text-xs text-fg-muted">{hint}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          </>
        )}

        {running && (
          <div className="flex items-center gap-3 rounded-md border border-border bg-surface-muted px-3 py-3 text-sm" role="status" aria-live="polite">
            <Loader2 className="w-5 h-5 animate-spin text-primary" />
            <div>
              <div className="font-medium">Building {label} ({modeName(mode)})…</div>
              <div className="text-xs text-fg-muted">This can take up to a minute. {elapsed > 0 && `${elapsed} s`}</div>
            </div>
          </div>
        )}

        {phase.kind === 'error' && (
          <Alert tone="danger">
            <div className="flex items-start gap-2"><AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" /><span>{phase.message}</span></div>
          </Alert>
        )}

        {phase.kind === 'locked' && (
          <Alert tone="warning">
            <div className="flex items-start gap-2">
              <Lock className="w-4 h-4 mt-0.5 shrink-0" />
              <div>
                <div className="font-medium">Nothing was changed.</div>
                <div>{phase.reason}</div>
                <div className="text-xs mt-1">To rebuild it anyway: Schedule → Month plans → Unlock {label}. Changes to a published month normally go through the Day Planner or the Action Center instead.</div>
              </div>
            </div>
          </Alert>
        )}

        {phase.kind === 'done' && <BuildSummaryCard month={month} summary={phase.summary} mode={mode} />}
      </div>
    </Modal>
  );
};

/**
 * The month's build figures. With `eff` (the month's effective schedule) the numbers are today's, not the ones saved when
 * it was built: students deleted or restored and classes changed since then show at once (owner 2026-12-20).
 */
export function withLiveFigures(summary: BuildSummary, eff: { total_classes?: number; student_schedules?: any[]; attention_records?: any[] } | null | undefined): BuildSummary {
  if (!eff || !Array.isArray(eff.student_schedules)) return summary;
  const rows = eff.student_schedules;
  // Short students counted as the Action Center and Day Planner count them, so "N students need you" matches the page it opens
  const owed = new Map<string, number>();
  for (const r of eff.attention_records || []) {
    const n = Number(r?.remaining_classes) || 0;
    if (n > 0 && r?.student_id && !r?.pending_coach_reassignment) owed.set(String(r.student_id), Math.max(owed.get(String(r.student_id)) || 0, n));
  }
  return {
    ...summary,
    classes: eff.total_classes ?? summary.classes,
    students: rows.length,
    students_full: Math.max(0, rows.length - owed.size),
    students_short: owed.size,
    classes_missing: [...owed.values()].reduce((a, b) => a + b, 0),
  };
}

export const BuildSummaryCard: React.FC<{ month: string; summary: BuildSummary; mode?: string | null; live?: boolean; onRechecked?: () => void }> = ({ month, summary, mode, live, onRechecked }) => {
  // SCH-09: the clash check could not run after the build (the plan is saved): "not checked", never "0 set aside"
  const [recheck, setRecheck] = useState<{ busy: boolean; error: string; done: string }>({ busy: false, error: '', done: '' });
  const unchecked = summary.clash_check === 'failed' && !recheck.done;
  const checkAgain = async () => {
    setRecheck({ busy: true, error: '', done: '' });
    try {
      const r = await scheduling.recheckClashes(month);
      const n = r.changes_set_aside || 0;
      const l = r.changes_left || 0;
      setRecheck({ busy: false, error: '', done: r.already ? 'Already checked.' : `Checked: ${n ? `${n} earlier change${n === 1 ? ' was' : 's were'} set aside` : 'nothing to set aside'}${l ? `, ${l} left for you in the Action Center` : ''}.` });
      onRechecked?.();
    } catch (e: any) {
      setRecheck({ busy: false, error: e?.message || 'The check could not run. Try again.', done: '' });
    }
  };
  const short = summary.students_short || 0;
  const merged = summary.classes_merged || 0;
  const setAside = summary.changes_set_aside || 0;
  const left = summary.changes_left || 0;
  const notSetUp = summary.coaches_not_set_up || [];
  return (
    <div className="rounded-md border border-border p-3 space-y-2 text-sm">
      <div className="flex items-center gap-2 font-medium">
        <CheckCircle2 className="w-4 h-4 text-success-600" /> {monthLabel(month)} built{mode ? ` (${modeName(mode)})` : ''}
      </div>
      <dl className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <div><dt className="text-xs text-fg-muted">Classes</dt><dd className="text-lg font-semibold tabular-nums">{summary.classes ?? 0}</dd></div>
        <div><dt className="text-xs text-fg-muted">Students with all their classes</dt><dd className="text-lg font-semibold tabular-nums">{summary.students_full ?? 0} of {summary.students ?? 0}</dd></div>
        <div><dt className="text-xs text-fg-muted">Classes still missing</dt><dd className="text-lg font-semibold tabular-nums">{summary.classes_missing ?? 0}</dd></div>
      </dl>
      {short > 0 ? (
        <p className="text-fg">
          {short} student{short === 1 ? '' : 's'} need you.{' '}
          <Link className="underline font-medium" to={`/schedule/attention?month=${month}`}>Open the Action Center</Link>
        </p>
      ) : !summary.students ? (
        <p className="text-fg-muted">No current students, so the month is empty and every coach is free. Add or restore students, then build again (or use a saved version below).</p>
      ) : (
        <p className="text-success-800">Every student has all their classes.</p>
      )}
      {merged > 0 && (
        <p className="text-fg">
          {merged} half-empty class{merged === 1 ? ' was' : 'es were'} merged into another one at the same time, with the same level and batch type.
        </p>
      )}
      {setAside > 0 && (
        <p className="text-fg">
          {setAside} earlier change{setAside === 1 ? ' was' : 's were'} set aside because {setAside === 1 ? 'it does' : 'they do'} not fit the new plan
          (a second class for a student on one day, a suggested class above the month’s count, or a class that is no longer there). They stay in the change history.
        </p>
      )}
      {left > 0 && (
        <p className="text-fg">
          {left} earlier change{left === 1 ? ' does' : 's do'} not fit the new plan but {left === 1 ? 'was' : 'were'} left for you to decide
          (a tournament, a make-up class, a class shared with students who do not clash, or a class moved or edited later). The Action Center shows {left === 1 ? 'it' : 'them'}.
        </p>
      )}
      {unchecked && (
        <Alert tone="warning">
          <span className="mr-2">
            The plan is saved, but the check for earlier changes that clash with it could not run. Until it runs, an earlier change
            can still give a student a second class on a day.
          </span>
          <Button size="sm" loading={recheck.busy} onClick={checkAgain}>Check again</Button>
          {recheck.error && <span className="block mt-1 text-danger-700">{recheck.error}</span>}
        </Alert>
      )}
      {recheck.done && <p className="text-fg">{recheck.done}</p>}
      {notSetUp.length > 0 && (
        <Alert tone="warning">
          {notSetUp.map((name) => displayCoachName(name)).join(', ')} {notSetUp.length === 1 ? 'is' : 'are'} active but {notSetUp.length === 1 ? 'has' : 'have'} no levels or working hours yet, so the engine can’t give {notSetUp.length === 1 ? 'this coach' : 'these coaches'} new classes.{' '}
          <Link className="underline font-medium" to="/coaches">Set them in Coaches → Scheduling rules</Link>
        </Alert>
      )}
      <p className="text-xs text-fg-muted">
        {live ? 'Figures are as of now: they follow students deleted or restored and changes made since the build. ' : ''}
        Nothing is final yet: check the month, then publish it on Month plans (that locks it and creates the class sessions).
      </p>
    </div>
  );
};
