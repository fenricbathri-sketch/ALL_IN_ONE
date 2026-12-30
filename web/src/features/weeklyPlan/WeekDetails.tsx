/**
 * Below the heatmap: the classes of the chosen box, day, time or student, or the students who are not covered. Step L2: only to look
 * at. The switch, Weeks, Move, Delete, Add and Change coach come with step L4 and are not here at all.
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { cx } from '../../components/ui';
import { toMinutes, WEEKDAYS } from '../../../shared/academyConfig';
import { displayCoachName, displayStudentName } from '../../../shared/names';
import { levelLabel, levelSpan } from '../../../shared/levels';
import { coachNeeded, fullestWeek, weeksText, type SecondCoachPlace, type ShownClass, type StudentWeek, type WeeklyClass, type WeeklyPlan } from '../../../shared/weeklyPlan';
import type { AcademyConfig } from '../../../shared/academyConfig';
import { countText, reasonText, type PlanStudent } from './logic';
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
}

const when = (t: { weekday: number; start: string; minutes: number }, h24: boolean) =>
  `${WEEKDAYS[t.weekday]} ${timeText(toMinutes(t.start), h24)} to ${timeText(toMinutes(t.start) + t.minutes, h24)}`;
/** A coach the academy no longer has keeps a neutral word, never an id. */
const coachName = (id: string, look: Lookup) => (look.coaches.has(id) ? displayCoachName(look.coaches.get(id)) : 'Unknown coach');
const levels = (c: WeeklyClass, config: AcademyConfig): string => {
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

const ClassCard: React.FC<{ shown: ShownClass; look: Lookup }> = ({ shown: { cls, places }, look }) => {
  const tournament = cls.kind === 'tournament';
  const seats = look.config.batch_types.find((b) => b.code === cls.batch_type)?.max_size;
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
      </div>
      {places.map((p) => {
        const s = look.students.get(p.student_id);
        return (
          <div key={p.student_id} className="wk-row">
            <div className="min-w-0">{tournament && s && <span className="mr-1.5"><StudentType type={s.batch_type} look={look} /></span>}<Name id={p.student_id} look={look} /></div>
            <Weeks mask={p.weeks} />
            <Count week={look.weeks.get(p.student_id)} />
          </div>
        );
      })}
    </article>
  );
};

/** The classes, under a heading that says what was chosen. */
export const ClassList: React.FC<{ title: string; meta: React.ReactNode; classes: ShownClass[]; look: Lookup; empty: string }> = ({ title, meta, classes, look, empty }) => (
  <>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-h-9">
      <h2 className="text-base font-semibold">{title}</h2>
      <span className="text-sm text-fg-muted">{meta}</span>
    </div>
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
              {w.waiting > 0 ? `${plural(w.waiting, 'class', 'classes')} a month ${w.waiting === 1 ? 'waits' : 'wait'} for a coach or a new time.` : reasonText(short?.reason, w.state, w.given > 0)}
            </p>
            {w.state === 'short' && !!short?.second_coach.length && (
              <p className="mt-1">Possible with a second coach: {short.second_coach.map((p) => secondCoach(p, look)).join(' · ')}</p>
            )}
          </article>
        );
      })}
    </>
  );
};
