/**
 * Below the heatmap: the classes of the chosen box, day, time or student, or the students who are not covered. The saved week has its
 * buttons here (step L4b, `look.edit`): each opens one form in the card (ChangeBox.tsx). A proposal is only to look at and has none.
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { Button, cx, Toggle } from '../../components/ui';
import { toMinutes, WEEKDAYS } from '../../../shared/academyConfig';
import { displayCoachName, displayStudentName } from '../../../shared/names';
import { levelLabel, levelSpan } from '../../../shared/levels';
import { coachNeeded, fullestWeek, weeksText, type SecondCoachPlace, type ShownClass, type StudentWeek, type WeeklyClass, type WeeklyPlan } from '../../../shared/weeklyPlan';
import type { AcademyConfig } from '../../../shared/academyConfig';
import type { OffPlace, SavedClass } from '../../../shared/weeklyChange';
import { countText, reasonText, type PlanStudent } from './logic';
import { ChangeBox, studentName } from './ChangeBox';
import { fromProposal, hostOf, newTime, placeKey, type Target } from './changeLogic';
import type { WeekChange } from './useWeekChange';
import { plural, Tile, timeText, Weeks } from './parts';

export interface Lookup {
  config: AcademyConfig;
  students: Map<string, PlanStudent>;
  weeks: Map<string, StudentWeek>;
  coaches: Map<string, string>;
  batches: Map<string, string>;
  colours: Map<string, string>;
  typeName: (code: string | null) => string;
  h24: boolean;
  onStudent: (id: string) => void;
  /** Only for the saved week: what the buttons need. */
  edit?: { change: WeekChange; week: SavedClass[]; coaches: { id: string; name: string; active: boolean }[] };
}

const when = (t: { weekday: number; start: string; minutes: number }, h24: boolean) =>
  `${WEEKDAYS[t.weekday]} ${timeText(toMinutes(t.start), h24)} to ${timeText(toMinutes(t.start) + t.minutes, h24)}`;
/** A coach the academy no longer has keeps a neutral word, never an id. */
export const coachName = (id: string, look: Lookup) => (look.coaches.has(id) ? displayCoachName(look.coaches.get(id)) : 'Unknown coach');
export const levels = (c: WeeklyClass, config: AcademyConfig): string => {
  if (c.level_from === null) return 'No level';
  if (c.level_to === null || c.level_to === c.level_from) return levelLabel(c.level_from);
  return `Levels ${levelSpan([c.level_from, c.level_to], [...config.levels].sort((a, b) => a.sort_order - b.sort_order).map((l) => l.number))}`;
};

const Name: React.FC<{ id: string; look: Lookup }> = ({ id, look }) => {
  const s = look.students.get(id);
  // An older proposal can still have a student who has left since
  if (!s) return <span className="text-fg-muted">Student no longer active</span>;
  return (
    <>
      <button type="button" className="max-md:min-h-11 max-md:min-w-11 font-medium text-left underline decoration-border-strong underline-offset-[3px] hover:decoration-current cursor-pointer" onClick={() => look.onStudent(id)}>
        {displayStudentName(s.name)}
      </button>
      {s.code && <span className="ml-1.5 text-xs font-mono text-fg-muted">{s.code}</span>}
    </>
  );
};

/** The letter of a student's batch type, and its name for a screen reader (a tile alone is silent). */
const StudentType: React.FC<{ type: string | null; look: Lookup }> = ({ type, look }) => (
  <><Tile code={type ?? '?'} colour={look.colours.get(type ?? '')} /><span className="sr-only">{type ? look.typeName(type) : 'No batch type'}</span></>
);

const Count: React.FC<{ week: StudentWeek | undefined }> = ({ week }) =>
  week ? <span className={cx('font-mono tabular-nums whitespace-nowrap', !['covered', 'on_break', 'no_number'].includes(week.state) && 'text-danger-700 font-medium')}>{week.state === 'no_number' ? week.given : `${week.given} of ${week.student.monthly}`}</span> : null;

/** The buttons of one student in one class. Switched off: the seat is free, the time stays in the list. */
const PlaceButtons: React.FC<{ cls: SavedClass; place: { time_id: string; student_id: string; weeks: number }; on: boolean; look: Lookup }> = ({ cls, place, on, look }) => {
  const { change } = look.edit!;
  const who = `${studentName(place.student_id, look)}, ${when(cls, look.h24)}`;
  const d = { class_id: cls.key, time_id: place.time_id, student_id: place.student_id, weeks: place.weeks };
  const button = (label: string, onClick: () => void, more = '') => (
    <Button size="sm" variant="ghost" className={cx('max-md:h-11', more)} aria-label={`${label}: ${who}`} onClick={onClick}>{label}</Button>
  );
  /** Its own switch is being saved: not disabled, or the keyboard would lose it; a second click does nothing (useWeekChange). */
  const mine = change.switching === placeKey(d);
  const at = `${studentName(place.student_id, look)}: ${WEEKDAYS[cls.weekday]} ${timeText(toMinutes(cls.start), look.h24)}`;
  return (
    <div className={cx('wk-acts', mine && 'opacity-60')} aria-busy={mine || undefined}>
      {on && button('Weeks', () => change.open({ kind: 'weeks', ...d }))}
      {on && button('Move', () => change.open({ kind: 'move', ...d, weekday: cls.weekday, start: '', into: '', batch_type: cls.batch_type ?? look.students.get(place.student_id)?.batch_type ?? '', coach_id: cls.coach_id ?? '', minutes: cls.minutes }))}
      {button('Delete', () => change.open({ kind: 'delete', class_id: cls.key, time_id: place.time_id, student_id: place.student_id }), 'text-danger-700!')}
      <Toggle checked={on} disabled={(!!change.switching && !mine) || change.saving} label={<><span aria-hidden>{on ? 'ON' : 'OFF'}</span><span className="sr-only">Fixed time of {who}</span></>}
        onChange={(next) => (next ? change.on({ kind: 'on', ...d }, `${at} is on again.`) : change.off(d, `${at} is off. The seat is free.`))} />
    </div>
  );
};

/** A saved class has what its buttons need; the class of a proposal has not. */
const savedOf = (cls: WeeklyClass, look: Lookup): SavedClass | undefined => (look.edit ? look.edit.week.find((c) => c.key === cls.key) : undefined);

const ClassCard: React.FC<{ shown: ShownClass; look: Lookup }> = ({ shown: { cls, places }, look }) => {
  const saved = savedOf(cls, look), change = look.edit?.change, draft = change?.draft ?? null;
  const mine = draft && saved && hostOf(draft) === cls.key ? draft : null;
  const box = mine && <ChangeBox key={change!.form} change={change!} week={look.edit!.week} look={look} />;
  const under = (timeId: string | undefined) => (mine && 'time_id' in mine && mine.time_id === timeId ? box : null);
  const tournament = cls.kind === 'tournament';
  const seats = look.config.batch_types.find((b) => b.code === cls.batch_type)?.max_size;
  // One list for ON and OFF: a student who is switched off keeps the row, or the next click would hit somebody else
  const rows: { student_id: string; weeks: number; on: boolean }[] = saved
    ? [...places.map((p) => ({ ...p, on: true })), ...saved.off.map((p) => ({ ...p, on: false }))].sort((a, b) => (a.student_id < b.student_id ? -1 : 1)) : places.map((p) => ({ ...p, on: true }));
  const timeOf = ({ on, ...p }: typeof rows[number]) => (on ? saved?.students.find((x) => x.student_id === p.student_id) : p as OffPlace);
  // The row can be hidden by a filter: the form then stands above the rows
  const inRow = !!mine && 'time_id' in mine && rows.some((r) => timeOf(r)?.time_id === mine.time_id);
  const batch = cls.batch_id ? look.batches.get(cls.batch_id) : undefined;
  return (
    <article className="bg-surface border border-border rounded-lg px-4 pt-3 pb-1.5 mt-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 min-h-8 pb-1.5 text-sm">
        <h3 className="font-semibold inline-flex items-center gap-2">
          <Tile code={tournament ? null : cls.batch_type ?? '?'} colour={cls.batch_type ? look.colours.get(cls.batch_type) : undefined} />
          {look.typeName(tournament ? null : cls.batch_type)}
        </h3>
        <span>{when(cls, look.h24)}</span>
        {coachNeeded(cls) ? <span className="text-danger-700 font-medium">Coach needed</span>
          : cls.coach_id ? <span>{coachName(cls.coach_id, look)}</span>
          : <span className="text-fg-muted">Coach is chosen for each Sunday</span>}
        <span className="text-fg-muted">
          {tournament ? plural(places.length, 'player') : `${levels(cls, look.config)}${seats ? ` · ${fullestWeek(cls)} of ${plural(seats, 'seat')}` : ''}${batch ? ` · ${batch}` : ''}`}
        </span>
        {saved && (
          <span className="flex flex-wrap gap-1 ml-auto max-md:ml-0">
            <Button size="sm" className="max-md:h-11" aria-label={`Add a student: ${when(cls, look.h24)}`} onClick={() => change!.open(newTime(look.config, look.edit!.week, undefined, { weekday: cls.weekday, start: cls.start, into: cls.key }))}>Add student</Button>
            <Button size="sm" className="max-md:h-11" aria-label={`Change the class: ${when(cls, look.h24)}`} onClick={() => change!.open({ kind: 'class', class_id: cls.key, tournament, weekday: cls.weekday, start: cls.start, minutes: cls.minutes, coach_id: cls.coach_id ?? '' })}>{tournament ? 'Change time' : 'Change time or coach'}</Button>
            <Button size="sm" variant="ghost" className="max-md:h-11 text-danger-700!" aria-label={`Delete the class: ${when(cls, look.h24)}`} onClick={() => change!.open({ kind: 'delete_class', class_id: cls.key })}>Delete class</Button>
          </span>
        )}
      </div>
      {mine && !inRow && box}
      {rows.map(({ on, ...p }) => {
        const s = look.students.get(p.student_id);
        const time = timeOf({ ...p, on });
        return (
          <React.Fragment key={p.student_id}>
            <div className={cx('wk-row', saved && 'wk-edit')}>
              <div className="min-w-0">{tournament && s && <span className="mr-1.5"><StudentType type={s.batch_type} look={look} /></span>}<Name id={p.student_id} look={look} /></div>
              <Weeks mask={p.weeks} />
              {on ? <Count week={look.weeks.get(p.student_id)} /> : <span className="text-fg-muted">off</span>}
              {saved && time && <PlaceButtons cls={saved} place={time} on={on} look={look} />}
            </div>
            {under(time?.time_id)}
          </React.Fragment>
        );
      })}
    </article>
  );
};

export const AddTime: React.FC<{ look: Lookup; label: string; about?: string; student?: PlanStudent; at?: Partial<Target> & { weeks?: number }; primary?: boolean }> = ({ look, label, about, student, at, primary }) => (
  <Button size="sm" variant={primary ? 'primary' : 'secondary'} className="max-md:h-11" icon={primary ? <Plus className="w-4 h-4" aria-hidden /> : undefined} aria-label={about ? `${label}: ${about}` : undefined}
    onClick={() => look.edit!.change.open(newTime(look.config, look.edit!.week, student, at))}>{label}</Button>
);

/** A new time has no card yet; and a form whose class is gone meanwhile (somebody else deleted it) must not be gone with it. */
export const LooseBox: React.FC<{ classes: ShownClass[]; look: Lookup }> = ({ classes, look }) => {
  const draft = look.edit?.change.draft;
  if (!draft || classes.some((c) => c.cls.key === hostOf(draft))) return null;
  return <div className="bg-surface border border-border rounded-lg px-4 py-3 mt-3"><ChangeBox key={look.edit!.change.form} change={look.edit!.change} week={look.edit!.week} look={look} /></div>;
};

/** The classes, under a heading that says what was chosen. */
export const ClassList: React.FC<{ title: string; meta: React.ReactNode; classes: ShownClass[]; look: Lookup; empty: string; add?: React.ReactNode }> = ({ title, meta, classes, look, empty, add }) => (
  <>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-h-9">
      <h2 className="text-base font-semibold">{title}</h2>
      <span className="text-sm text-fg-muted">{meta}</span>
      {add && <span className="ml-auto max-md:ml-0">{add}</span>}
    </div>
    <LooseBox classes={classes} look={look} />
    {classes.length ? classes.map((c) => <ClassCard key={c.cls.key} shown={c} look={look} />) : <p className="text-sm text-fg-muted">{empty}</p>}
  </>
);

export const studentMeta = (week: StudentWeek, need: string, seen: { id: string }): React.ReactNode => (
  <>
    {week.state === 'on_break' ? 'On a break' : week.student.monthly ? `Monthly quota ${week.student.monthly}${need ? ` · ${need}` : ''}` : 'No monthly quota'}
    {' · '}has {countText(week)}
    {week.waiting > 0 && ` · ${week.waiting} a month wait for a coach or a new time`}
    {' · '}<Link className="text-primary-700 hover:underline" to={`/students/${seen.id}`}>Profile</Link>
  </>
);

const secondCoach = (p: SecondCoachPlace, look: Lookup): string => `${when(p, look.h24)}, ${coachName(p.coach_id, look)}, ${weeksText(p.weeks)}${p.weeks === 15 ? '' : ' week'}`;

export const MissingList: React.FC<{ missing: StudentWeek[]; plan: WeeklyPlan; helped: number; look: Lookup }> = ({ missing, plan, helped, look }) => {
  const why = new Map(plan.short.map((s) => [s.student_id, s]));
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-h-9">
        <h2 className="text-base font-semibold">Not covered</h2>
        <span className="text-sm text-fg-muted">{plural(missing.length, 'student')}{helped > 0 && `, ${helped} of them would be complete with a second coach`}</span>
      </div>
      <LooseBox classes={[]} look={look} />
      {missing.length === 0 && <p className="text-sm text-fg-muted">Everybody has a complete week.</p>}
      {missing.map((w) => {
        const s = look.students.get(w.student.id)!;
        const short = why.get(s.id);
        return (
          <article key={s.id} className="bg-surface border border-border rounded-lg px-4 py-3 mt-3 text-sm">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <h3 className="inline-flex items-center gap-2"><StudentType type={s.batch_type} look={look} /><span><Name id={s.id} look={look} /></span></h3>
              <span className="text-fg-muted">{s.level === null ? 'No level' : levelLabel(s.level)}</span>
              <span className="text-danger-700 font-medium tabular-nums">{countText(w)}</span>
            </div>
            <p className="mt-1.5 text-fg-muted max-w-[72ch]">
              {w.waiting > 0 ? `${plural(w.waiting, 'class', 'classes')} a month ${w.waiting === 1 ? 'waits' : 'wait'} for a coach or a new time.` : look.edit && !short && w.state === 'short' ? 'This student needs more fixed times.' : reasonText(short?.reason, w.state, w.given > 0)}
            </p>
            {w.state === 'short' && !!short?.second_coach.length && (
              look.edit ? (
                <ul className="mt-1 space-y-1">
                  {short.second_coach.map((p) => (
                    <li key={`${p.weekday} ${p.start} ${p.coach_id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>Possible with a second coach: {secondCoach(p, look)}</span>
                      <AddTime look={look} label="Use this time" about={`${studentName(s.id, look)}, ${secondCoach(p, look)}`} student={s} at={fromProposal(p, look.edit!.week, s.batch_type)} />
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-1">Possible with a second coach: {short.second_coach.map((p) => secondCoach(p, look)).join(' · ')}</p>
            )}
            {look.edit && w.state === 'short' && w.given + w.waiting < (w.student.monthly ?? 0) && <p className="mt-2"><AddTime look={look} label="Add a time" about={studentName(s.id, look)} student={s} /></p>}
          </article>
        );
      })}
    </>
  );
};
