/**
 * Day Planner → Reschedule (Group H, H5; owner requirement 2026-11-23 §3; MASTER_ENGINEERING_PROMPT A1).
 * Two ways:
 *   * Move the whole class (every student in it) to another date, time or coach
 *       - the next days at a glance (which have a free slot with a qualified coach), then every coach's time on the
 *         chosen day: qualified coaches first (the current coach first of all), busy slots greyed with the rule book's reason
 *       - a coach who is not listed for the level may be picked only with a reason (kept in the audit row)
 *       - a coach clash saves nothing and names the other class; nothing is ever double-booked
 *   * Join an existing class: the students picked (all by default) join a class that already runs on the chosen day.
 *     That class keeps its id, coach, time and students; the class they leave keeps its other students, or is cancelled
 *     when nobody is left. No new class is made.
 *   Preview (the engine checks it again) → Apply (all-or-nothing, one transaction; published months are re-synced) → Undo.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { CalendarClock, Users } from 'lucide-react';
import { Alert, Badge, Button, Field, Input, Modal, Spinner, cx, toast } from '../../components/ui';
import { apiFetch } from '../../lib/api';
import { displayCoachName } from '../../../shared/names';
import { changeSets } from '../absences/api';
import type { EngineClass } from './engineApi';
import { levelsInText } from '../../../shared/levels';

interface Cell {
  coach: string; qualified: boolean; current: boolean; free: boolean; needs_reason: boolean; reasons: string[]; notes: string[];
  clash: { time_slot: string; batch_name: string | null; students: number } | null; knows_students: number;
}
interface Options {
  to_date: string; weekday: string; blocked: string[]; free: number; qualified_free: number;
  starts: { start: string; time_slot: string; coaches: Cell[] }[];
  dates?: { date: string; weekday: string; free: boolean; reason: string | null }[];
}
interface JoinClass {
  class_id: string; date: string; time_slot: string; coach: string; batch_name: string | null; batch_type: string | null;
  student_level: string | null; students: number; seats_free: number | null; ok: boolean; reasons: string[];
}
interface Preview { change_set_id: string; title: string; students: number; unqualified?: boolean }

const short = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

export const RescheduleDialog: React.FC<{ cls: EngineClass; onClose: () => void; onDone: () => void }> = ({ cls, onClose, onDone }) => {
  const month = cls.date.slice(0, 7);
  const names: string[] = (cls as any).student_names || [];
  const [mode, setMode] = useState<'move' | 'join'>('move');
  const [date, setDate] = useState(cls.date);
  const [opts, setOpts] = useState<Options | null>(null);
  const [dates, setDates] = useState<Options['dates']>([]);
  const [error, setError] = useState<string | null>(null);
  const [pick, setPick] = useState<{ start: string; time_slot: string; cell: Cell } | null>(null);
  const [moving, setMoving] = useState<string[]>(cls.student_ids);
  const [joins, setJoins] = useState<JoinClass[] | null>(null);
  const [target, setTarget] = useState<JoinClass | null>(null);
  const [reason, setReason] = useState('');
  const [why, setWhy] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (d: string, withDates: boolean) => {
    setOpts(null);
    setError(null);
    setPick(null);
    try {
      const r = await apiFetch<Options>('/api/schedule/reschedule/options', { method: 'POST',
        body: { month, class_id: cls.class_id, class_date: cls.date, to_date: d, days: withDates ? 14 : 0 } });
      setOpts(r);
      if (withDates) setDates(r.dates || []);
    } catch (e: any) {
      setError(e.message);
    }
  }, [cls.class_id, cls.date, month]);
  useEffect(() => { void load(cls.date, true); }, [load, cls.date]);

  const loadJoins = useCallback(async (d: string, ids: string[]) => {
    setJoins(null);
    setTarget(null);
    setError(null);
    if (!ids.length) { setJoins([]); return; }
    try {
      const r = await apiFetch<{ classes: JoinClass[] }>('/api/schedule/reschedule/join-options', { method: 'POST',
        body: { month, class_id: cls.class_id, class_date: cls.date, to_date: d, student_ids: ids } });
      setJoins(r.classes || []);
    } catch (e: any) {
      setError(e.message);
      setJoins([]);
    }
  }, [cls.class_id, cls.date, month]);
  useEffect(() => { if (mode === 'join') void loadJoins(date, moving); }, [mode, date, moving, loadJoins]);

  const changeDate = (d: string) => {
    setDate(d);
    if (d && mode === 'move') void load(d, false);
  };

  const doPreview = async () => {
    setBusy(true);
    setError(null);
    try {
      if (mode === 'join') {
        if (!target) return;
        setPreview(await apiFetch('/api/schedule/reschedule/join-preview', { method: 'POST', body: {
          month, class_id: cls.class_id, class_date: cls.date, to_date: date, to_class_id: target.class_id, student_ids: moving, reason } }));
      } else {
        if (!pick) return;
        setPreview(await apiFetch('/api/schedule/reschedule/preview', { method: 'POST', body: {
          month, class_id: cls.class_id, class_date: cls.date, to_date: date, to_start: pick.start, to_coach: pick.cell.coach, reason, unqualified_reason: why } }));
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const doApply = async () => {
    if (!preview) return;
    setBusy(true);
    try {
      const id = preview.change_set_id;
      await changeSets.apply(id);
      toast.show(mode === 'join' ? 'Moved into the existing class.' : 'Class rescheduled.', {
        tone: 'success',
        onUndo: async () => {
          try {
            await changeSets.undo(id, 'Undo of a reschedule');
            toast.show('Reschedule undone.', { tone: 'success' });
            onDone();
          } catch (e: any) {
            toast.show(e.message || 'Could not undo.', { tone: 'danger' });
          }
        },
      });
      onDone();
    } catch (e: any) {
      setError(e.message);
      setBusy(false);
    }
  };

  const toggle = (sid: string) => setMoving((m) => (m.includes(sid) ? m.filter((x) => x !== sid) : [...m, sid]));
  const canPreview = mode === 'join'
    ? Boolean(target && target.ok && moving.length)
    : Boolean(pick && !(pick.cell.needs_reason && why.trim().length < 3));
  const n = cls.student_ids.length;

  return (
    <Modal open onClose={onClose} size="lg" title="Reschedule"
      description={`${displayCoachName(cls.coach_name)} · ${cls.time_slot} · ${short(cls.date)} · ${n} student${n === 1 ? '' : 's'}.`}
      footer={preview
        ? <><Button variant="ghost" onClick={() => setPreview(null)} disabled={busy}>Back</Button><Button variant="primary" loading={busy} onClick={doApply}>Apply</Button></>
        : <><Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} disabled={!canPreview} onClick={doPreview}>Preview</Button></>}>
      <div className="space-y-3">
        {error && <Alert tone="danger">{error}</Alert>}
        {preview ? (
          <Alert tone={preview.unqualified ? 'warning' : 'info'}>
            <p className="font-medium">{preview.title}</p>
            <p className="text-sm">
              {mode === 'join'
                ? `The engine checked it: ${preview.students} student${preview.students === 1 ? '' : 's'} join the class, which stays exactly as it is. `
                  + (moving.length === n ? 'The class they leave is cancelled. ' : 'The class they leave keeps its other students. ')
                : `The engine checked it: ${preview.students} student${preview.students === 1 ? '' : 's'} move with the class. `}
              {preview.unqualified ? 'The coach is not listed for the level; your reason is kept in the audit row. ' : ''}Nothing is saved until you apply.
            </p>
          </Alert>
        ) : (
          <>
            <div className="inline-flex rounded-md border border-border overflow-hidden" role="tablist" aria-label="How to reschedule">
              {([['move', 'Move the whole class'], ['join', 'Join an existing class']] as const).map(([k, label]) => (
                <button key={k} role="tab" aria-selected={mode === k} onClick={() => { setMode(k); setPreview(null); setError(null); }}
                  className={cx('px-3 py-1.5 text-sm cursor-pointer', mode === k ? 'bg-primary text-on-primary' : 'bg-surface')}>{label}</button>
              ))}
            </div>
            {mode === 'move' && dates && dates.length > 0 && (
              <div>
                <p className="text-xs text-fg-muted mb-1">The next days (a dot = a free slot with a qualified coach)</p>
                <div className="flex gap-1 overflow-x-auto pb-1" role="list">
                  {dates.map((d) => (
                    <button key={d.date} role="listitem" title={d.reason || 'Free'} onClick={() => changeDate(d.date)}
                      className={cx('shrink-0 rounded-md border px-2 py-1 text-xs cursor-pointer', d.date === date ? 'border-primary bg-primary text-on-primary' : 'border-border bg-surface')}>
                      {short(d.date)} {d.free ? '•' : ''}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <Field label={mode === 'join' ? 'Date of the class to join' : 'New date'}>
              <Input type="date" value={date} onChange={(e) => changeDate(e.target.value)} />
            </Field>
            {mode === 'join' ? (
              <>
                <fieldset>
                  <legend className="text-sm font-medium mb-1">Students who move</legend>
                  <div className="flex flex-wrap gap-2">
                    {cls.student_ids.map((sid, i) => (
                      <label key={sid} className="inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-sm cursor-pointer">
                        <input type="checkbox" checked={moving.includes(sid)} onChange={() => toggle(sid)} />
                        {names[i] || sid}
                      </label>
                    ))}
                  </div>
                </fieldset>
                {joins === null ? <Spinner label="Looking for classes to join…" /> : joins.length === 0 ? (
                  <Alert tone="info">{moving.length ? `No other class runs on ${short(date)}. Pick another day, or move the whole class.` : 'Pick at least one student.'}</Alert>
                ) : (
                  <ul className="grid gap-1.5 max-h-[45vh] overflow-y-auto pr-1">
                    {joins.map((j) => {
                      const chosen = target?.class_id === j.class_id;
                      return (
                        <li key={j.class_id}>
                          <button disabled={!j.ok} onClick={() => setTarget(j)}
                            className={cx('w-full text-left rounded-md border px-2 py-1.5 text-sm', j.ok ? 'cursor-pointer bg-surface' : 'bg-surface-muted text-fg-subtle cursor-not-allowed',
                              chosen ? 'border-primary ring-2 ring-focus' : 'border-border')}>
                            <span className="flex flex-wrap items-center gap-1">
                              <CalendarClock className="w-4 h-4" aria-hidden />
                              <span className="font-medium">{j.time_slot}</span>
                              <span>{displayCoachName(j.coach)}</span>
                              {j.batch_name && <Badge tone="neutral">{levelsInText(j.batch_name)}</Badge>}
                              <span className="text-xs text-fg-muted inline-flex items-center gap-0.5"><Users className="w-3.5 h-3.5" aria-hidden />{j.students}{j.seats_free != null ? ` · ${j.seats_free} free` : ''}</span>
                              {j.ok ? <Badge tone="success">can join</Badge> : <Badge tone="warning">not possible</Badge>}
                            </span>
                            {!j.ok && j.reasons.length > 0 && <span className="block text-xs mt-0.5">{j.reasons.join(' ')}</span>}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </>
            ) : !opts ? <Spinner label="Looking at every coach's time…" /> : opts.blocked.length > 0 ? (
              <Alert tone="warning"><p className="font-medium">{short(opts.to_date)} is not possible</p><ul className="text-sm list-disc pl-5">{opts.blocked.map((b, i) => <li key={i}>{b}</li>)}</ul>
                {opts.blocked.every((b) => b.includes('one class a day')) && <p className="text-xs mt-1">To give a second class that day anyway, use Edit on the class: it shows the warning and asks for a reason.</p>}</Alert>
            ) : (
              <div className="space-y-3 max-h-[50vh] overflow-y-auto pr-1">
                {opts.starts.map((s) => (
                  <section key={s.start}>
                    <h4 className="text-sm font-semibold mb-1 flex items-center gap-1"><CalendarClock className="w-4 h-4" /> {s.time_slot}</h4>
                    <ul className="grid sm:grid-cols-2 gap-1.5">
                      {s.coaches.map((c) => {
                        const usable = c.free || c.needs_reason;
                        const chosen = pick?.start === s.start && pick.cell.coach === c.coach;
                        return (
                          <li key={c.coach}>
                            <button disabled={!usable} onClick={() => setPick({ start: s.start, time_slot: s.time_slot, cell: c })}
                              className={cx('w-full text-left rounded-md border px-2 py-1.5 text-sm', usable ? 'cursor-pointer bg-surface' : 'bg-surface-muted text-fg-subtle cursor-not-allowed',
                                chosen ? 'border-primary ring-2 ring-focus' : 'border-border')}>
                              <span className="flex flex-wrap items-center gap-1">
                                <span className="font-medium">{displayCoachName(c.coach)}</span>
                                {c.current && <Badge tone="neutral">now</Badge>}
                                {c.qualified ? <Badge tone="success">qualified</Badge> : <Badge tone="warning">not listed for the level</Badge>}
                                {c.knows_students > 0 && <span className="text-xs text-fg-muted">knows the students</span>}
                              </span>
                              {!c.free && c.reasons.length > 0 && <span className="block text-xs mt-0.5">{c.reasons.join(' ')}</span>}
                              {(cls.tournament || cls.is_tournament) && usable && c.notes.length > 0 && <span className="block text-xs mt-0.5 text-warning-800">{c.notes.join(' ')}</span>}
                              {c.clash && <span className="block text-xs mt-0.5">Busy with the {c.clash.time_slot} class{c.clash.batch_name ? ` (${levelsInText(c.clash.batch_name)})` : ''}, {c.clash.students} student{c.clash.students === 1 ? '' : 's'}. To add the students to that class, use “Join an existing class”.</span>}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))}
              </div>
            )}
            {(mode === 'join' ? target : pick) && (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Reason (optional)"><Input value={reason} maxLength={300} placeholder="Why the class moves" onChange={(e) => setReason(e.target.value)} /></Field>
                {mode === 'move' && pick?.cell.needs_reason && (
                  <Field label="Why this coach (required)"><Input value={why} maxLength={300} placeholder="Why a coach not listed for the level" onChange={(e) => setWhy(e.target.value)} /></Field>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
};
