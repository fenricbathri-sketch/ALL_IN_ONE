/**
 * Opening hours: any number of named windows per weekday. The windows are the one place for opening times; the database works the
 * day's hours and the morning out of them. A weekday without a window in use is a day off.
 */
import React, { useState } from 'react';
import { Copy, Plus, X } from 'lucide-react';
import { Alert, Badge, Button, Card, CardHeader, cx, Field, Input, Select, Toggle } from '../../../components/ui';
import { openingText, SlotWindow, WEEKDAYS, WEEKDAYS_SHORT } from '../../../../shared/academyConfig';
import { zonesToChoose } from '../../../../shared/zone';
import { Chips, ErrorLine, num, numOrEmpty, SetupCard, TimeInput } from './parts';
import { levelCode } from '../../../../shared/levels';

const NAMES = ['Morning', 'Afternoon', 'Evening', 'Day', 'Late', 'Extra'];
const MONDAY_TO_SATURDAY = [0, 1, 2, 3, 4, 5];

export const HoursCard: React.FC<SetupCard> = ({ draft, up, err }) => {
  const [day, setDay] = useState(0);
  const here = (draft.windows || []).map((w, i) => ({ w, i })).filter(({ w }) => w.weekday === day);
  const edit = (i: number, change: Partial<SlotWindow>) => up((d) => void Object.assign(d.windows![i], change));
  /** The new window starts where the day ends, so it never overlaps one that is there. */
  const add = () => up((d) => {
    const used = new Set(here.map(({ w }) => w.name.toLowerCase()));
    const ends = here.filter(({ w }) => w.active).map(({ w }) => w.closes).sort().pop();
    const after = ends && ends <= '22:00' ? ends : null;
    d.windows = [...(d.windows || []), {
      weekday: day, name: NAMES.find((n) => !used.has(n.toLowerCase())) ?? `Window ${here.length + 1}`,
      opens: after ?? (ends ? '06:00' : '09:00'), closes: after ? '23:00' : ends ? '07:00' : '12:00',
      kind: 'standard', class_minutes: null, slot_step_minutes: null, batch_types: [], levels: [], active: true,
    }];
  });
  const copyTo = (days: number[]) => up((d) => {
    d.windows = [...(d.windows || []).filter((w) => !days.includes(w.weekday)), ...days.flatMap((to) => here.map(({ w }) => ({ ...w, weekday: to })))];
  });
  return (
    <Card>
      <CardHeader title="Opening hours" subtitle="Every weekday has its own opening windows. No class runs in the gap between two windows; a weekday without a window in use is a day off." />
      {draft.basics && (<div className="mb-3 grid gap-3 sm:grid-cols-2">
        <Field label="Time zone" htmlFor="ac-zone" error={err('basics.timezone')}
          hint="What “today” and every printed time follow. Class times stay as they are written: a class at 17:00 stays at 17:00.">
          <Select id="ac-zone" value={draft.basics.timezone} onChange={(e) => up((d) => void (d.basics!.timezone = e.target.value))}>
            {zonesToChoose(draft.basics.timezone).map((z) => <option key={z} value={z}>{z.replaceAll('_', ' ')}</option>)}
          </Select>
        </Field>
        <Field label="First day of the week" htmlFor="ac-week" error={err('basics.week_starts_on')}
          hint="For week views, the spread of classes over a month and a coach’s most classes a week. Class reports and Coach attendance always run Sunday to Saturday.">
          <Select id="ac-week" value={draft.basics.week_starts_on} onChange={(e) => up((d) => void (d.basics!.week_starts_on = Number(e.target.value)))}>
            {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
          </Select>
        </Field>
      </div>)}
      {(err('hours') || err('windows')) && <Alert tone="danger">{err('hours') || err('windows')}</Alert>}
      <div className="grid gap-1.5 grid-cols-2 sm:grid-cols-4 lg:grid-cols-7" role="group" aria-label="Weekday">
        {WEEKDAYS.map((name, d) => {
          const bad = err(`windows.${d}`) || err(`hours.${d}`);
          return (
            <button key={name} type="button" aria-pressed={d === day} onClick={() => setDay(d)}
              className={cx('rounded-md border px-2 py-1.5 text-left cursor-pointer', d === day ? 'border-primary bg-primary-50' : 'bg-surface', d !== day && (bad ? 'border-danger-600' : 'border-border'))}>
              <span className="block text-sm font-medium">{name}</span>
              <span className="block text-xs text-fg-muted">{openingText(draft, d) || 'Day off'}</span>
              {bad && <span className="block text-xs text-danger-700">Needs fixing</span>}
            </button>
          );
        })}
      </div>
      <div className="mt-3 space-y-3">
        <ErrorLine>{err(`windows.${day}`) || err(`hours.${day}`)}</ErrorLine>
        {!here.length && <p className="text-sm text-fg-muted">{WEEKDAYS[day]} is a day off.</p>}
        {here.map(({ w, i }) => (
          <fieldset key={i} className="rounded-md border border-border p-3 space-y-3">
            <legend className="px-1 text-xs font-medium">{w.name || 'Window'} {!w.active && <Badge>Not in use</Badge>}</legend>
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Name" className="w-40"><Input value={w.name} maxLength={40} onChange={(e) => edit(i, { name: e.target.value })} /></Field>
              <div className="flex items-center gap-2">
                <TimeInput label={`${w.name} opens`} value={w.opens} onChange={(v) => edit(i, { opens: v })} />
                <span className="text-sm text-fg-muted">to</span>
                <TimeInput label={`${w.name} closes`} value={w.closes} onChange={(v) => edit(i, { closes: v })} />
              </div>
              <Field label="For" className="w-64">
                <Select value={w.kind} onChange={(e) => edit(i, { kind: e.target.value as SlotWindow['kind'] })}>
                  <option value="standard">Everybody</option>
                  <option value="permission_only">Only students who prefer Morning or have permission</option>
                </Select>
              </Field>
              <Field label="Start times every (minutes)" className="w-44">
                <Input type="number" min={15} max={120} placeholder={String(draft.slot_step_minutes)} value={w.slot_step_minutes ?? ''} onChange={(e) => edit(i, { slot_step_minutes: numOrEmpty(e.target.value) })} />
              </Field>
              <Toggle checked={w.active} onChange={(v) => edit(i, { active: v })} label={<span className="text-xs font-normal">In use</span>} />
              <Button size="sm" variant="ghost" icon={<X className="w-4 h-4" />} onClick={() => up((d) => void d.windows!.splice(i, 1))}>Remove</Button>
            </div>
            <details>
              <summary className="py-1 text-xs text-fg-muted cursor-pointer">{w.batch_types.length || w.levels.length ? 'Only for some batch types or levels' : 'Open for every batch type and level'}</summary>
              <div className="mt-2 space-y-2">
                <p className="text-xs text-fg-muted">Choose who may use this window. Nothing chosen = all.</p>
                <Chips<string> label={`${w.name}: batch types`} value={w.batch_types} onChange={(v) => edit(i, { batch_types: v })}
                  options={draft.batch_types.filter((b) => b.active !== false).map((b) => ({ id: b.code, name: b.name || b.code }))} />
                <Chips<number> label={`${w.name}: levels`} value={w.levels} onChange={(v) => edit(i, { levels: v })}
                  options={draft.levels.filter((l) => l.active).map((l) => ({ id: l.number, name: levelCode(l.number) }))} />
              </div>
            </details>
          </fieldset>
        ))}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" icon={<Plus className="w-4 h-4" />} onClick={add}>Add a window on {WEEKDAYS[day]}</Button>
          <Button size="sm" variant="ghost" icon={<Copy className="w-4 h-4" />} onClick={() => copyTo(MONDAY_TO_SATURDAY.filter((d) => d !== day))}>Use these on {WEEKDAYS_SHORT[0]}–{WEEKDAYS_SHORT[5]}</Button>
        </div>
      </div>
      <ErrorLine>{err('morning') || err('morning.days')}</ErrorLine>
      <div className="flex flex-wrap gap-4 mt-3">
        <Field label="Class length (minutes)" htmlFor="ac-mins" error={err('class_minutes')}>
          <Input id="ac-mins" type="number" min={30} max={180} className="w-28" value={draft.class_minutes} onChange={(e) => up((d) => void (d.class_minutes = num(e.target.value)))} />
        </Field>
        <Field label="Start times every (minutes)" htmlFor="ac-step" error={err('slot_step_minutes')}>
          <Input id="ac-step" type="number" min={15} max={120} className="w-28" value={draft.slot_step_minutes} onChange={(e) => up((d) => void (d.slot_step_minutes = num(e.target.value)))} />
        </Field>
      </div>
    </Card>
  );
};
