/** Coach rules, monthly classes and timetable style. */
import React from 'react';
import { Link } from 'react-router-dom';
import { Card, CardHeader, Field, Input, Select, Toggle } from '../../../components/ui';
import { AcademyConfig, setQuotaScope } from '../../../../shared/academyConfig';
import { Choice, ErrorLine, num, numOrEmpty, SetupCard } from './parts';

export const CoachRulesCard: React.FC<SetupCard> = ({ draft, up, err }) => {
  const r = draft.coach_rules;
  if (!r) return null;
  const set = (change: Partial<NonNullable<AcademyConfig['coach_rules']>>) => up((d) => void Object.assign(d.coach_rules!, change));
  const types = draft.batch_types.filter((b) => b.active !== false && b.can_run_parallel).map((b) => b.name);
  return (
    <Card>
      <CardHeader title="Coach rules" subtitle={<>How many classes a coach may have at the same minute. Hours, daily limits and levels of one coach are in <Link className="underline" to="/coaches">Coaches</Link>.</>} />
      <Toggle checked={r.one_class_at_a_time} onChange={(v) => set({ one_class_at_a_time: v })} label="A coach teaches one class at a time"
        description="Off: a coach may watch several classes at once, for example in one hall. A one-on-one class and a tournament always have the coach alone." />
      <ErrorLine>{err('coach_rules.one_class_at_a_time')}</ErrorLine>
      {!r.one_class_at_a_time && (
        <div className="mt-3 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Most classes at the same time" error={err('coach_rules.max_parallel_classes')}>
              <Input type="number" min={2} max={6} value={r.max_parallel_classes} onChange={(e) => set({ max_parallel_classes: num(e.target.value) })} />
            </Field>
            <Field label="Most students of those classes together" hint="Empty = no limit" error={err('coach_rules.max_students_at_once')}>
              <Input type="number" min={2} max={200} value={r.max_students_at_once ?? ''} onChange={(e) => set({ max_students_at_once: numOrEmpty(e.target.value) })} />
            </Field>
          </div>
          <Toggle checked={r.parallel_same_level_only} onChange={(v) => set({ parallel_same_level_only: v })} label="Only classes of the same level at the same time" />
          <p className="text-xs text-fg-muted">
            {types.length ? `These batch types may run beside another class: ${types.join(', ')}.`
              : 'No batch type may run beside another class yet. Switch it on for one in Batch types, otherwise nothing changes.'}
          </p>
        </div>
      )}
    </Card>
  );
};

export const QuotaCard: React.FC<SetupCard> = ({ draft, up, err }) => {
  const s = draft.scheduling;
  const perType = s.quota_scope === 'batch_type';
  const types = draft.batch_types.filter((b) => b.active !== false).sort((a, b) => a.sort_order - b.sort_order);
  const set = (change: Partial<AcademyConfig['scheduling']>) => up((d) => void Object.assign(d.scheduling, change));
  const sunday = s.regular_classes_on_sunday;
  return (
    <Card>
      <CardHeader title="Monthly classes" subtitle="How many classes a student gets and where the engine may put them." />
      <div className="mb-3 space-y-2">
        <Toggle checked={!perType} onChange={(v) => up((d) => setQuotaScope(d, v ? 'academy' : 'batch_type'))} label="One monthly quota for the whole academy"
          description={perType ? 'Off: each batch type has its own monthly quota. A student’s own number still wins.' : 'On: every batch type and student follows the number below. A student’s own number still wins.'} />
        <ErrorLine>{err('scheduling.quota_scope')}</ErrorLine>
        {perType && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {types.map((b) => (
              <Field key={b.code} label={`${b.name || b.code}: monthly quota`} htmlFor={`ac-quota-${b.code}`} error={err(`batch_types.${b.code}.monthly_quota`)}>
                <Input id={`ac-quota-${b.code}`} type="number" min={1} max={31} value={b.monthly_quota ?? ''}
                  onChange={(e) => up((d) => void (d.batch_types.find((x) => x.code === b.code)!.monthly_quota = numOrEmpty(e.target.value)))} />
              </Field>
            ))}
          </div>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {(!perType || err('scheduling.monthly_quota')) && <Field label="Classes per student per month" htmlFor="ac-quota" hint="Approving beyond it is allowed and flagged “over quota”." error={err('scheduling.monthly_quota')}>
          <Input id="ac-quota" type="number" min={1} max={31} value={s.monthly_quota} onChange={(e) => set({ monthly_quota: num(e.target.value) })} />
        </Field>}
        <Field label="Monthly count" htmlFor="ac-qmode" error={err('scheduling.quota_mode')}>
          <Select id="ac-qmode" value={s.quota_mode} onChange={(e) => set({ quota_mode: e.target.value as AcademyConfig['scheduling']['quota_mode'] })}>
            <option value="fixed">Fixed number every month</option>
            <option value="usual_weekdays">Usual weekdays (as many as the month has)</option>
          </Select>
        </Field>
        <Field label="Levels in one class" htmlFor="ac-mix" hint="Both buttons are offered when you build a schedule." error={err('scheduling.level_mixing')}>
          <Select id="ac-mix" value={s.level_mixing} onChange={(e) => set({ level_mixing: e.target.value as AcademyConfig['scheduling']['level_mixing'] })}>
            <option value="straight">Straight: own level only</option>
            <option value="mixed">Mixed: one level apart when nothing else fits</option>
          </Select>
        </Field>
        <Field label="Regular classes on Sunday" htmlFor="ac-sunday" error={err('scheduling.regular_classes_on_sunday')}>
          <Select id="ac-sunday" value={sunday === true ? 'on' : sunday === false ? 'off' : ''} onChange={(e) => set({ regular_classes_on_sunday: e.target.value === '' ? null : e.target.value === 'on' })}>
            <option value="">Not chosen (as until now)</option>
            <option value="on">On: Sunday is a class day</option>
            <option value="off">Off: only tournaments</option>
          </Select>
        </Field>
      </div>
      <div className="mt-3 space-y-2">
        {s.quota_mode === 'usual_weekdays' && <p className="text-xs text-fg-muted">With usual weekdays, a student who already has classes gets as many as the month has of their weekdays. The monthly quota is for new students, and for students with their own number.</p>}
        {s.quota_mode === 'usual_weekdays' && (
          <Toggle checked={s.move_classes_of_closed_days !== false} onChange={(v) => set({ move_classes_of_closed_days: v })} label="Move classes to another day when a weekday closes"
            description="Off: the classes of that weekday fall away." />
        )}
      </div>
      {['tournaments_count_in_quota', 'move_classes_of_closed_days', 'max_classes_per_student_per_day'].map((k) => <ErrorLine key={k}>{err(`scheduling.${k}`)}</ErrorLine>)}
    </Card>
  );
};

export const TimetableCard: React.FC<SetupCard> = ({ draft, up, err }) => {
  const t = draft.timetable;
  if (!t) return null;
  return (
    <Card>
      <CardHeader title="Timetable style" subtitle={<>Follow and Mixed repeat your last published month. To start from your own timetable, upload the Excel in <Link className="underline" to="/schedule/months">Schedule → Month plans</Link> and publish that month.</>} />
      <Choice label="Timetable style" value={t.style} onChange={(v) => up((d) => void (d.timetable!.style = v))} options={[
        { id: 'build', name: 'Build', text: 'The engine builds each month: classes repeat, and it splits full ones and suggests better places.' },
        { id: 'follow', name: 'Follow my timetable', text: 'Every class repeats exactly as it is. The engine only places students who have none.' },
        { id: 'mixed', name: 'Mixed', text: 'Every class repeats as it is, and the engine adds what a student is short of the monthly number.' },
      ]} />
      <ErrorLine>{err('timetable.style')}</ErrorLine>
      <Field label="New students" htmlFor="ac-new-students" className="mt-3 max-w-md" error={err('timetable.new_students_policy')}>
        <Select id="ac-new-students" value={t.new_students_policy} onChange={(e) => up((d) => void (d.timetable!.new_students_policy = e.target.value as typeof t.new_students_policy))}>
          <option value="engine_places">The engine finds the best place</option>
          <option value="fill_free_seats_first">Fill free seats first, then open new classes</option>
        </Select>
      </Field>
    </Card>
  );
};
