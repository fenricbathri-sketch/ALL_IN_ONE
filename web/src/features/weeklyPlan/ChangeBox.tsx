/**
 * The form of one change, in the class card it is about or above the cards (step L4b; 17 file, section 18). It shows what the server's check
 * says while the person chooses: what the class and the student have afterwards, what does not fit, and a field for the reason where a
 * rule of the academy lets an Admin pass.
 */
import React, { useEffect, useRef } from 'react';
import { Ban, Info, TriangleAlert } from 'lucide-react';
import { Alert, Button, cx, Field, Input, Select, Spinner } from '../../components/ui';
import { PersonPicker } from '../../components/people/PersonPicker';
import { toMinutes, usableBatchTypes, WEEKDAYS } from '../../../shared/academyConfig';
import { displayStudentName } from '../../../shared/names';
import { fullestWeek, weekdaysInOrder, weeksText } from '../../../shared/weeklyPlan';
import type { ChangeResult, SavedClass } from '../../../shared/weeklyChange';
import {
  classesAt, coachNotes, countsOf, isFull, NEW, NEW_TOURNAMENT, newTime, placeOf, problemLines, savedText, settle, startsOn, type Draft, type Target,
} from './changeLogic';
import { coachName, levels, type Lookup } from './WeekDetails';
import type { WeekChange } from './useWeekChange';
import { plural, timeText } from './parts';

const MARK = { never: <Ban className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />, with_reason: <TriangleAlert className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />, note: <Info className="w-4 h-4 mt-0.5 shrink-0" aria-hidden /> };
const TONE = { never: 'text-danger-700', with_reason: 'text-warning-900', note: 'text-fg-muted' };

export const studentName = (id: string, look: Lookup): string => displayStudentName(look.students.get(id)?.name) || 'A student';
const at = (weekday: number, start: string, look: Lookup) => `${WEEKDAYS[weekday]} ${timeText(toMinutes(start), look.h24)}`;
const classText = (c: SavedClass, look: Lookup): string => {
  const seats = look.config.batch_types.find((b) => b.code === c.batch_type)?.max_size;
  return [look.typeName(c.kind === 'tournament' ? null : c.batch_type), c.coach_id && coachName(c.coach_id, look), levels(c, look.config),
    c.kind === 'tournament' ? plural(c.students.length, 'player') : seats ? `${fullestWeek(c)} of ${plural(seats, 'seat')}` : ''].filter(Boolean).join(', ');
};

export const ChangeBox: React.FC<{ change: WeekChange; week: SavedClass[]; look: Lookup }> = ({ change, week, look }) => {
  const d = change.draft!;
  const box = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const first = (kind: string) => box.current?.querySelector<HTMLElement>(`${kind}:not(:disabled)`);
    // A student who is chosen already stands first as a "Remove" button: not that one. Nothing to fill in: Cancel, so that Escape works
    ((d.kind === 'add' && !d.student_id ? first('input') : first('select') ?? first('input')) ?? first('button'))?.focus({ preventScroll: true });
    box.current?.scrollIntoView({ block: 'nearest' });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // The check makes the form taller: its end, with Save, stays in sight
  const state = change.look.state;
  useEffect(() => {
    const el = box.current;
    if (el && state !== 'rest' && state !== 'checking' && el.offsetHeight < window.innerHeight * 0.85) el.scrollIntoView({ block: 'nearest' });
  }, [state]);
  const title = titleOf(d, week, look);
  const said = () => savedText(d, week, { student: (id) => studentName(id, look), when: (w, s) => at(w, s, look), weeks: weeksText });
  const destroys = d.kind === 'delete' || d.kind === 'delete_class';
  const { look: seen } = change;
  return (
    <form ref={box} className="wk-box" aria-label={title} onSubmit={(e) => { e.preventDefault(); if (change.canSave) change.save(said()); }}
      onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented && !change.saving) { e.stopPropagation(); change.close(); } }}>
      <p className="font-semibold">{title}</p>
      <fieldset disabled={change.saving} className="contents">
        {(d.kind === 'add' || d.kind === 'move') && <PlaceFields d={d} change={change} week={week} look={look} />}
        {d.kind === 'class' && <ClassFields d={d} change={change} week={week} look={look} />}
        {'weeks' in d && d.kind !== 'on' && <WeekBoxes mask={d.weeks} weekday={'weekday' in d ? d.weekday : week.find((c) => c.key === d.class_id)?.weekday ?? 0} onChange={(weeks) => change.set({ ...d, weeks })} />}
      </fieldset>
      <div aria-live="polite" className="space-y-2">
        {seen.state === 'checking' && <Spinner label="Checking…" />}
        {seen.state === 'waking' && <Spinner label="The scheduling engine is waking up. The check starts by itself." />}
        {seen.state === 'failed' && <Alert tone="danger" className="flex flex-wrap items-center gap-3"><span>{seen.text}</span><Button size="sm" onClick={change.lookAgain}>Check again</Button></Alert>}
        {seen.state === 'stale' && (
          <Alert tone="warning" className="flex flex-wrap items-center gap-3">
            <span>The week has changed while this was open. What you have chosen is still here.</span><Button size="sm" onClick={change.lookAgain}>Look again</Button>
          </Alert>
        )}
        {seen.state === 'gone' && <Alert tone="warning">Somebody else has deleted this or switched it on or off meanwhile, so there is nothing left to save here. Close the form and look at the week.</Alert>}
        {seen.state === 'ready' && <Checked result={seen.result} d={d} change={change} week={week} look={look} />}
        {change.error && <Alert tone="danger">{change.error}</Alert>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant={destroys ? 'danger' : 'primary'} className="max-md:h-11" loading={change.saving} disabled={!change.canSave}>{destroys ? 'Delete' : d.kind === 'on' ? 'Switch on' : 'Save'}</Button>
        <Button className="max-md:h-11" disabled={change.saving} onClick={change.close}>Cancel</Button>
      </div>
    </form>
  );
};

function titleOf(d: Draft, week: SavedClass[], look: Lookup): string {
  const cls = d.kind === 'add' ? undefined : week.find((c) => c.key === d.class_id);
  const when = cls ? at(cls.weekday, cls.start, look) : 'this time';
  switch (d.kind) {
    case 'add': return 'Add a fixed time';
    case 'move': return `Move ${studentName(d.student_id, look)} from ${when} to another fixed time`;
    case 'weeks': return `In which weeks of the month does ${studentName(d.student_id, look)} come on ${when}?`;
    case 'on': return `Switch on ${when} for ${studentName(d.student_id, look)}`;
    case 'delete': return `Delete ${when} for ${studentName(d.student_id, look)}?`;
    case 'class': return `Change the class of ${when}`;
    case 'delete_class': return `Delete the class of ${when} for ${plural(new Set([...(cls?.students ?? []), ...(cls?.off ?? [])].map((s) => s.student_id)).size, 'student')}?`;
  }
}

const WeekBoxes: React.FC<{ mask: number; weekday: number; onChange: (mask: number) => void }> = ({ mask, weekday, onChange }) => (
  <fieldset>
    <legend className="text-xs font-medium mb-1">Weeks of the month</legend>
    <div className="flex flex-wrap gap-x-5 gap-y-1">
      {['1st', '2nd', '3rd', '4th'].map((name, i) => (
        <label key={name} className="inline-flex items-center gap-2 min-h-8 max-md:min-h-11 cursor-pointer">
          <input type="checkbox" className="w-4 h-4 accent-primary" checked={!!(mask & (1 << i))} onChange={() => onChange(mask ^ (1 << i))} />{name} {WEEKDAYS[weekday]}
        </label>
      ))}
    </div>
  </fieldset>
);

const DayAndStart: React.FC<{ weekday: number; start: string; week: SavedClass[]; look: Lookup; fixedDay?: boolean; onChange: (x: { weekday: number; start: string }) => void }> = ({ weekday, start, week, look, fixedDay, onChange }) => {
  const starts = startsOn(look.config, weekday, week);
  const all = start && !starts.includes(start) ? [...starts, start].sort() : starts;
  return (
    <>
      {!fixedDay && (
        <Field label="Day">
          <Select className="max-md:h-11" value={weekday} onChange={(e) => { const day = Number(e.target.value); onChange({ weekday: day, start: startsOn(look.config, day, week).includes(start) ? start : '' }); }}>
            {weekdaysInOrder().map((w) => <option key={w} value={w}>{WEEKDAYS[w]}</option>)}
          </Select>
        </Field>
      )}
      <Field label="Start">
        <Select className="max-md:h-11" value={start} onChange={(e) => onChange({ weekday, start: e.target.value })}>
          <option value="">{all.length ? 'Choose a start' : 'Closed on this day'}</option>
          {all.map((s) => <option key={s} value={s}>{timeText(toMinutes(s), look.h24)}</option>)}
        </Select>
      </Field>
    </>
  );
};

const Coach: React.FC<{ value: string; look: Lookup; onChange: (id: string) => void }> = ({ value, look, onChange }) => (
  <Field label="Coach">
    <Select className="max-md:h-11" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Choose a coach</option>
      {look.edit!.coaches.filter((c) => c.active || c.id === value).map((c) => <option key={c.id} value={c.id}>{coachName(c.id, look)}</option>)}
    </Select>
  </Field>
);

const Length: React.FC<{ value: number; onChange: (n: number) => void }> = ({ value, onChange }) => (
  <Field label="Minutes"><Input type="number" min={30} max={180} step={5} className="max-md:h-11" value={value || ''} onChange={(e) => onChange(Number(e.target.value))} /></Field>
);

const PlaceFields: React.FC<{ d: Extract<Draft, { kind: 'add' | 'move' }>; change: WeekChange; week: SavedClass[]; look: Lookup }> = ({ d, change, week, look }) => {
  const student = look.students.get(d.student_id);
  const here = d.start ? classesAt(week, d.weekday, d.start, student?.batch_type ?? null).filter((c) => d.kind === 'add' || c.key !== d.class_id) : [];
  const tournaments = d.weekday === 6 && look.config.tournaments.enabled !== false;
  const put = (next: Partial<Target>) => {
    const t = settle({ ...d, ...next }, week);
    // No class starts then: only a new one is possible, so it is chosen already
    change.set(t.start && !t.into && !classesAt(week, t.weekday, t.start, null).length ? { ...t, into: tournaments && t.weekday === 6 ? NEW_TOURNAMENT : NEW } : t);
  };
  const types = usableBatchTypes(look.config);
  const own = d.kind === 'add' && student ? week.flatMap((c) => c.students.filter((p) => p.student_id === student.id).map((p) => ({ ...p, cls: c }))) : [];
  const full = d.kind === 'add' && isFull(week, student);
  return (
    <>
      <div className="wk-fields">
        {d.kind === 'add' && (
          <div className="space-y-1 wk-wide">
            <span className="block text-xs font-medium">Student</span>
            <PersonPicker kind="student" aria-label="Student" placeholder="Name or Student ID" value={d.student_id || null}
              onChange={(id) => {
                const s = id ? look.students.get(id) : undefined;
                const fresh = newTime(look.config, week, s, { weekday: d.weekday, start: d.start, into: d.into, ...(s ? {} : { coach_id: d.coach_id, batch_type: d.batch_type }) });
                change.set({ ...fresh, student_id: id ?? '', coach_id: fresh.coach_id || d.coach_id });
              }} />
          </div>
        )}
        <DayAndStart weekday={d.weekday} start={d.start} week={week} look={look} onChange={put} />
        <Field label="Class" className="wk-wide">
          <Select className="max-md:h-11" value={d.into} disabled={!d.start} onChange={(e) => put({ into: e.target.value })}>
            <option value="">{d.start ? 'Choose a class' : 'Choose a start first'}</option>
            {here.map((c) => <option key={c.key} value={c.key}>{classText(c, look)}</option>)}
            <option value={NEW}>A new class</option>
            {tournaments && <option value={NEW_TOURNAMENT}>A new tournament</option>}
          </Select>
        </Field>
        {d.into === NEW && types.length > 1 && (
          <Field label="Batch type"><Select className="max-md:h-11" value={d.batch_type} onChange={(e) => put({ batch_type: e.target.value })}>{types.map((t) => <option key={t.code} value={t.code}>{t.name}</option>)}</Select></Field>
        )}
        {d.into === NEW && <Coach value={d.coach_id} look={look} onChange={(coach_id) => put({ coach_id })} />}
        {d.into === NEW_TOURNAMENT && <Length value={d.minutes} onChange={(minutes) => put({ minutes })} />}
      </div>
      {d.kind === 'add' && d.student_id && !student && <p className="text-warning-900">This student is not in the fixed week yet: they have left, or they start after the end of next month.</p>}
      {d.kind === 'add' && own.length > 0 && (
        <Field label={full ? 'The week of this student is full. Which time does the new one replace?' : 'Does it replace another time?'} required={full}>
          <Select className="max-w-sm max-md:h-11" value={d.replaces} onChange={(e) => {
            const old = e.target.value ? placeOf(week, e.target.value) : undefined;
            change.set({ ...d, replaces: e.target.value, weeks: old?.weeks ?? d.weeks });
          }}>
            <option value="">{full ? 'Choose a time' : 'No, one more time'}</option>
            {own.map((p) => <option key={p.time_id} value={p.time_id}>{at(p.cls.weekday, p.cls.start, look)}, {weeksText(p.weeks)}</option>)}
          </Select>
        </Field>
      )}
    </>
  );
};

const ClassFields: React.FC<{ d: Extract<Draft, { kind: 'class' }>; change: WeekChange; week: SavedClass[]; look: Lookup }> = ({ d, change, week, look }) => (
  <div className="wk-fields">
    <DayAndStart weekday={d.weekday} start={d.start} week={week} look={look} fixedDay={d.tournament} onChange={(x) => change.set({ ...d, ...x })} />
    {d.tournament ? <Length value={d.minutes} onChange={(minutes) => change.set({ ...d, minutes })} /> : <Coach value={d.coach_id} look={look} onChange={(coach_id) => change.set({ ...d, coach_id })} />}
  </div>
);

/** What the check found: first what it does, then what speaks against it. */
const Checked: React.FC<{ result: ChangeResult; d: Draft; change: WeekChange; week: SavedClass[]; look: Lookup }> = ({ result, d, change, week, look }) => {
  const { students, covered, of } = countsOf(week, result, [...look.students.values()]);
  const classes = [...result.before, ...result.after];
  const lines = problemLines(result.problems, {
    config: look.config, coach: (id) => coachName(id, look), cls: (id) => result.after.find((c) => c.key === id) ?? classes.find((c) => c.key === id),
    student: (id) => { const s = look.students.get(id); return s && { name: displayStudentName(s.name), batch_type: s.batch_type }; },
  });
  const notes = coachNotes(week, result, look.students, look.config);
  const needsReason = lines.some((l) => l.override === 'with_reason');
  const blocked = lines.some((l) => l.override === 'never');
  const gone = d.kind === 'delete_class' ? [] : result.before.filter((c) => c.students.length && !result.after.some((a) => a.key === c.key && (a.students.length || a.off.length)));
  return (
    <>
      {!blocked && d.kind !== 'delete' && d.kind !== 'delete_class' && result.after.filter((c) => c.students.length).map((c) => <p key={c.key}><b className="font-medium">{at(c.weekday, c.start, look)}</b> {classText(c, look)}</p>)}
      {!blocked && gone.map((c) => <p key={c.key}><b className="font-medium">{at(c.weekday, c.start, look)}</b> ends: no student is left in this class.</p>)}
      {!blocked && students.length > 0 && (
        <p className="tabular-nums">
          {students.slice(0, 6).map((s) => `${studentName(s.student_id, look)}: ${s.before} → ${s.after}${s.monthly ? ` of ${s.monthly}` : ''} classes a month`).join(' · ')}{students.length > 6 && ` · and ${students.length - 6} more`}
          {covered[0] !== covered[1] && <span className="text-fg-muted"> · students covered {covered[0]} → {covered[1]} of {of}</span>}
        </p>
      )}
      {result.dropped.length > 0 && <p className="text-fg-muted">What was planned for later at this time ends too.</p>}
      {lines.length > 0 && (
        <ul className="space-y-1">
          {lines.map((l) => <li key={l.key} className={cx('flex items-start gap-2', TONE[l.override])}>{MARK[l.override]}<span>{l.text}</span></li>)}
        </ul>
      )}
      {notes.length > 0 && (
        <ul className="space-y-1">
          {notes.map((n) => (
            <li key={n.student_id} className={cx('flex items-start gap-2', TONE.note)}>{MARK.note}
              <span>{studentName(n.student_id, look)} would have {n.coaches > 2 ? `${n.coaches} coaches` : `${n.second} classes a month with a second coach`}{n.coaches > 2 ? '; the aim is one, and never more than two.' : `; usual are at most ${n.most}.`}</span>
            </li>
          ))}
        </ul>
      )}
      {blocked ? <p className="font-medium text-danger-700">This does not fit, so it cannot be saved. Choose something else.</p>
        : needsReason ? (
          <Field label="Reason" required hint="A rule of the academy speaks against it. Your reason is kept with the class and in the audit log.">
            <Input className="max-w-xl max-md:h-11" maxLength={500} value={change.reason} onChange={(e) => change.setReason(e.target.value)} />
          </Field>
        ) : lines.length === 0 && d.kind !== 'delete' && d.kind !== 'delete_class' && <p className="text-success-700">It fits.</p>}
    </>
  );
};
