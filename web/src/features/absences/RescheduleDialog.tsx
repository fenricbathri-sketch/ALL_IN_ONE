/**
 * Reschedule one owed class (features/05 A / B): the engine's make-up options (the missed class's coach first, free
 * seats before new classes, every hard rule), tournaments the student could play (owner N10), or the admin's own choice:
 * an own class, or a seat in any class of a day, of any level (owner 2026-12-24, Q133). The engine names the rules that
 * choice breaks; the admin may still save it with a reason. Nothing changes until Confirm; the toast offers Undo.
 */
import React, { useEffect, useState } from 'react';
import { useAcademyConfig } from '../academy/api';
import { firstStart } from '../../../shared/academyConfig';
import { CalendarClock, Trophy } from 'lucide-react';
import { Alert, Badge, Button, Field, Input, Modal, Select, Spinner, Textarea, Toggle, cx } from '../../components/ui';
import { PersonPicker } from '../../components/people/PersonPicker';
import { displayCoachName } from '../../../shared/names';
import { levelText } from '../../../shared/levels';
import { batchTypeName } from '../../../shared/academyConfig';
import { EngineClass, engine } from '../schedule/engineApi';
import { Violation, isBlocking, isHard, monthOf, violationText, violationTitle } from '../schedule/shared';
import { AbsenceCase, MakeupOption, absences, changeSets, clock12, shortDate } from './api';

type Step = 'pick' | 'preview';
const NO_CHOICE = { join: false, date: '', time: null as string | null, coachId: null as string | null, classId: '' };
const startOf = (c: EngineClass) => c.time_slot.split('-')[0].trim();
/** Minutes of "06:00 PM", to list a day's classes in order. */
const minutes = (t: string) => { const m = /^(\d+):(\d+)\s*([AP])/i.exec(t); return m ? (Number(m[1]) % 12 + (m[3].toUpperCase() === 'P' ? 12 : 0)) * 60 + Number(m[2]) : 0; };

/** The rules a make-up breaks, as the engine named them. */
const BrokenRules: React.FC<{ rules: Violation[] }> = ({ rules }) => (
  <ul className="space-y-1">
    {rules.map((v, i) => (
      <li key={i} className="text-sm">
        <span className="font-medium">{violationTitle(v)}</span>
        {isHard(v) && isBlocking(v) && <Badge tone="danger" className="ml-1">A reason can't change this</Badge>}
        <div className="text-xs">{violationText(v)}</div>
      </li>
    ))}
  </ul>
);

export const caseWhen = (c: Pick<AbsenceCase, 'class_date' | 'start_time'>) => `${shortDate(c.class_date)} ${clock12(c.start_time)}`;

export const RescheduleDialog: React.FC<{
  item: AbsenceCase | null;
  onClose: () => void;
  onDone: (text: string, changeSetId: string) => void;
}> = ({ item, onClose, onDone }) => {
  const [nextMonth, setNextMonth] = useState(false);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [data, setData] = useState<{ options: MakeupOption[]; tournaments: MakeupOption[]; reasons: string[] } | null>(null);
  const [pick, setPick] = useState<number | 'manual' | null>(null);
  const [manual, setManual] = useState(NO_CHOICE);
  const [dayClasses, setDayClasses] = useState<{ date: string; classes: EngineClass[] } | null>(null);
  const [dayErr, setDayErr] = useState<string | null>(null);
  const [rules, setRules] = useState<{ blocked: boolean; list: Violation[] } | null>(null);
  const [reason, setReason] = useState('');
  const { config } = useAcademyConfig();
  const manualTime = manual.time ?? firstStart(config, '18:00');
  const [step, setStep] = useState<Step>('pick');
  const [preview, setPreview] = useState<{ change_set_id: string; title: string; changes: any[]; violations: Violation[]; reason: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!item) return;
    setStep('pick');
    setPreview(null);
    setPick(null);
    setErr(null);
    setRules(null);
    setReason('');
    setManual(NO_CHOICE);
    setLoading(true);
    absences.options(item.id, nextMonth)
      .then((d) => {
        setData(d);
        setPick(d.options.length ? 0 : null);
      })
      .catch((e) => setErr(e.message))
      .finally(() => setLoading(false));
  }, [item, nextMonth]);

  // The classes of the chosen day, whatever their level (only when the admin wants to put the student in one of them)
  useEffect(() => {
    if (!item || !manual.join || !/^\d{4}-\d{2}-\d{2}$/.test(manual.date)) return;
    let live = true;
    const date = manual.date;
    setDayErr(null);
    setDayClasses(null);
    engine.effective(monthOf(date))
      .then((s) => live && setDayClasses({ date, classes: (s.scheduled_classes || [])
        .filter((c) => c.date === date && !(item.student_code && c.student_ids.includes(item.student_code)))
        .sort((a, b) => minutes(startOf(a)) - minutes(startOf(b)) || a.coach_name.localeCompare(b.coach_name)) }))
      .catch((e) => live && setDayErr(e.message));
    return () => { live = false; };
  }, [item, manual.join, manual.date]);

  if (!item) return null;
  const all: MakeupOption[] = [...(data?.options || []), ...(data?.tournaments || [])];
  const chosen = (): MakeupOption | null => {
    if (pick === 'manual' && manual.join) {
      const c = dayClasses?.classes.find((x) => x.class_id === manual.classId);
      return c ? { kind: 'join', month: monthOf(c.date), date: c.date, start_time: startOf(c), coach: c.coach_name, class_id: c.class_id } : null;
    }
    if (pick === 'manual') {
      if (!manual.date || !manualTime || !manual.coachId) return null;
      return { kind: 'manual', date: manual.date, start_time: manualTime, coach: '', coach_id: manual.coachId } as any;
    }
    return typeof pick === 'number' ? all[pick] || null : null;
  };

  /** Another choice: the rules and the reason belong to the one before it. */
  const choose = (p: number | 'manual', m?: Partial<typeof NO_CHOICE>) => {
    setPick(p);
    if (m) setManual({ ...manual, ...m });
    setRules(null);
    setReason('');
    setErr(null);
  };
  const askReason = !!rules && !rules.blocked;
  const why = reason.trim();

  const doPreview = async () => {
    const option = chosen();
    if (!option) return setErr(manual.join && pick === 'manual' ? 'Choose the day and the class.' : 'Choose a make-up class, or fill in date, time and coach.');
    setBusy(true);
    setErr(null);
    try {
      const p = await absences.previewReschedule([{ case_id: item.id, option, ...(askReason ? { reason: why } : {}) }]);
      if (!p.change_set_id) return setRules({ blocked: !!p.blocked, list: p.violations || [] });
      setPreview({ ...p, change_set_id: p.change_set_id, violations: (p.violations || []).filter(isHard), reason: why });
      setStep('preview');
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  const confirm = async () => {
    if (!preview) return;
    setBusy(true);
    setErr(null);
    try {
      await changeSets.apply(preview.change_set_id);
      const o = chosen();
      onDone(`C class booked for ${item.student_name}${o ? ` on ${shortDate(o.date)} ${clock12(o.start_time)}` : ''}.`, preview.change_set_id);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  const back = () => {
    if (preview) changeSets.discard(preview.change_set_id).catch(() => undefined);
    setPreview(null);
    setStep('pick');
  };
  const close = () => {
    if (preview && step === 'preview') changeSets.discard(preview.change_set_id).catch(() => undefined);
    onClose();
  };

  return (
    <Modal
      open
      onClose={close}
      size="lg"
      title={`Reschedule — ${item.student_name}`}
      description={`${item.kind === 'holiday' ? `Holiday${item.holiday_name ? ` (${item.holiday_name})` : ''}` : 'Absent'}: ${item.batch_label || 'class'}, ${caseWhen(item)}${item.coach_name ? ` · ${displayCoachName(item.coach_name)}` : ''}`}
      footer={step === 'pick' ? (
        <>
          <Button variant="secondary" onClick={close}>Close</Button>
          <Button onClick={doPreview} loading={busy} disabled={pick === null || !!rules?.blocked || (askReason && why.length < 5)}>{askReason ? 'Preview with this reason' : 'Preview'}</Button>
        </>
      ) : (
        <>
          <Button variant="secondary" onClick={back} disabled={busy}>Back</Button>
          <Button variant="success" onClick={confirm} loading={busy}>Confirm make-up class</Button>
        </>
      )}
    >
      {err && <Alert tone="danger" className="mb-3">{err}</Alert>}
      {step === 'pick' && (
        <div className="space-y-4">
          <Toggle checked={nextMonth} onChange={setNextMonth} label="Also look in next month" description="The C class then counts in the month it happens (one class moves with it)." />
          {loading ? <Spinner label="Finding make-up classes…" /> : (
            <>
              {data && !all.length && (
                <Alert tone="warning">
                  No class fits the rules{data.reasons?.length ? `: ${data.reasons.join('; ').replace(/\.$/, '')}.` : '.'} Choose one yourself below, or put the case on hold.
                </Alert>
              )}
              {all.length > 0 && (
                <fieldset className="space-y-2">
                  <legend className="text-sm font-semibold mb-1">Make-up options</legend>
                  {all.map((o, i) => (
                    <label key={`${o.date}-${o.start_time}-${o.coach}-${i}`} className={cx('flex items-start gap-3 rounded-md border px-3 py-2 cursor-pointer', pick === i ? 'border-primary bg-primary-50' : 'border-border')}>
                      <input type="radio" name="makeup" className="mt-1" checked={pick === i} onChange={() => choose(i)} />
                      <span className="flex-1 text-sm">
                        <span className="flex items-center gap-2 flex-wrap">
                          {o.kind === 'tournament' ? <Trophy className="w-4 h-4 text-warning-700" /> : <CalendarClock className="w-4 h-4 text-fg-muted" />}
                          <span className="font-medium">{shortDate(o.date)} {clock12(o.start_time)}</span>
                          <span className="text-fg-muted">{displayCoachName(o.coach)}</span>
                          {i === 0 && o.kind !== 'tournament' && <Badge tone="success">Best</Badge>}
                          {item.coach_name && o.coach === item.coach_name.toUpperCase() && <Badge>Same coach</Badge>}
                          {o.kind === 'join' && <Badge tone="primary">Free seat {o.occupancy_before}→{o.occupancy_after}</Badge>}
                          {o.kind === 'new' && <Badge>New class</Badge>}
                          {o.needs_ok && <Badge tone="warning">{o.confirmation_prompt || 'Your decision'}</Badge>}
                          {o.month && o.month !== item.class_date.slice(0, 7) && <Badge tone="warning">Next month</Badge>}
                        </span>
                        {o.text && <span className="block text-xs text-fg-muted mt-0.5">{o.text}</span>}
                      </span>
                    </label>
                  ))}
                </fieldset>
              )}
              <div className={cx('rounded-md border px-3 py-3 space-y-2', pick === 'manual' ? 'border-primary bg-primary-50' : 'border-border')}>
                <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
                  <input type="radio" name="makeup" checked={pick === 'manual'} onChange={() => choose('manual')} /> Choose it yourself
                </label>
                <div role="radiogroup" aria-label="Kind of make-up" className="flex flex-wrap gap-1.5">
                  {[{ join: false, label: 'New class' }, { join: true, label: 'Join a class (any level)' }].map((k) => (
                    <button key={k.label} type="button" role="radio" aria-checked={manual.join === k.join} onClick={() => choose('manual', { join: k.join })}
                      className={cx('h-8 px-3 rounded-md border text-xs font-medium cursor-pointer', manual.join === k.join ? 'bg-primary text-on-primary border-primary' : 'bg-surface border-border')}>
                      {k.label}
                    </button>
                  ))}
                </div>
                <div className="grid sm:grid-cols-3 gap-2">
                  <Field label="Date" htmlFor="mk-date"><Input id="mk-date" type="date" value={manual.date} onChange={(e) => choose('manual', { date: e.target.value, classId: '' })} /></Field>
                  {manual.join ? (
                    <Field label="Class" htmlFor="mk-class" className="sm:col-span-2">
                      <Select id="mk-class" value={manual.classId} disabled={!dayClasses?.classes.length} onChange={(e) => choose('manual', { classId: e.target.value })}>
                        <option value="">{!manual.date ? 'Pick the date first' : dayErr ? 'Could not load the classes' : !dayClasses ? 'Loading…' : dayClasses.classes.length ? 'Pick a class' : 'No class on this day'}</option>
                        {(dayClasses?.classes || []).map((c) => (
                          <option key={c.class_id} value={c.class_id}>
                            {[clock12(startOf(c)), displayCoachName(c.coach_name), c.tournament?.label || `${levelText(c.student_level)} ${batchTypeName(config, c.batch_type)}`,
                              `${c.student_ids.length} student${c.student_ids.length === 1 ? '' : 's'}`].join(' · ')}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  ) : (
                    <>
                      <Field label="Start" htmlFor="mk-time"><Input id="mk-time" type="time" step={1800} value={manualTime} onChange={(e) => choose('manual', { time: e.target.value })} /></Field>
                      <Field label="Coach" htmlFor="mk-coach">
                        <PersonPicker id="mk-coach" kind="coach" value={manual.coachId} onChange={(id) => choose('manual', { coachId: id })} placeholder="Pick a coach" />
                      </Field>
                    </>
                  )}
                </div>
                {manual.join && dayErr && <p className="text-xs text-danger-800">{dayErr}</p>}
                <p className="text-xs text-fg-muted">The engine checks your choice on Preview. If it breaks a rule, you can still save it with a reason.</p>
              </div>
              {rules && (
                <Alert tone={rules.blocked ? 'danger' : 'warning'}>
                  <p className="font-medium mb-1">{rules.blocked ? 'This make-up class can\'t be saved. Choose another time, class or coach.' : 'This make-up class breaks a rule. You can still save it with a reason.'}</p>
                  <BrokenRules rules={rules.list} />
                </Alert>
              )}
              {askReason && (
                <Field label="Reason (at least 5 characters)" htmlFor="mk-reason" required>
                  <Textarea id="mk-reason" rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why this make-up is allowed" />
                </Field>
              )}
            </>
          )}
        </div>
      )}
      {step === 'preview' && preview && (
        <div className="space-y-3 text-sm">
          {preview.violations.length ? (
            <Alert tone="warning">
              <p className="font-medium mb-1">Against a rule, with your reason: {preview.reason}</p>
              <BrokenRules rules={preview.violations} />
              <p className="text-xs mt-1">Nothing is saved until you confirm.</p>
            </Alert>
          ) : <Alert tone="success">Checked by the engine — every rule passes. Nothing is saved until you confirm.</Alert>}
          <p className="font-medium">{preview.title}</p>
          <ul className="list-disc pl-5 space-y-1">
            {preview.changes.map((x) => ({ ...x, start_time: x.start_time || chosen()?.start_time, coach: x.coach || chosen()?.coach })).map((c, i) => (
              <li key={i}>{c.op === 'add_student' ? 'Joins an existing class' : 'New class'}{c.date ? ` on ${shortDate(c.date)}` : ''}{c.start_time ? ` at ${clock12(c.start_time)}` : ''}{c.coach ? ` with ${displayCoachName(c.coach)}` : ''} — marked <Badge tone="success">C</Badge></li>
            ))}
          </ul>
          <p className="text-xs text-fg-muted">The missed class didn't use a class of the quota; the C class uses one when it is attended and approved — never twice.</p>
        </div>
      )}
    </Modal>
  );
};
