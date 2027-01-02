/**
 * Action Center → Absolute Schedule (docs/features/17_absolute_weekly_schedule.md, sections 2 to 4, 10 "The look"): one fixed week for
 * every student as a heatmap, start times × seven days. Step L4b (section 18): a proposal is taken over and is then the saved week, which is
 * changed in the details below. Until step L6 it is a plan: no month follows it, and no other tab of the Action Center knows about it.
 * Views: the fixed week; (step L3e) the newest proposal tried as one month beside the saved month (TrialView.tsx), nothing is saved; the last
 * changes with Undo. A newer proposal beside a saved week is a look of its own, without buttons.
 * Address: /schedule/attention?section=weekly, &student=<id> marks a student, &w_view=month or =changes another view, &w_plan=new the newer
 * proposal. The filters are in the address too.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { RotateCw, SlidersHorizontal } from 'lucide-react';
import { Alert, Button, Card, ConfirmDialog, cx, EmptyState, Select } from '../../components/ui';
import { PersonPicker } from '../../components/people/PersonPicker';
import { toMinutes, WEEKDAYS } from '../../../shared/academyConfig';
import { displayCoachName, displayStudentName } from '../../../shared/names';
import { levelLabel } from '../../../shared/levels';
import {
  cellsOf, COACH_NEEDED, coachNeeded, coverageOf, freeSeats, monthOf, ROW_SIZES, rowsOf, shownClasses, summaryOf, totalsOf, weekdaysInOrder, weekNeed, weekNeedText,
  type PlanUnit, type WeeklyClass, type WeeklyPlan,
} from '../../../shared/weeklyPlan';
import { boxKey, failText, playersOf, typeColours, usualQuota, type PageState, type PlanAnswer } from './logic';
import { useWeeklyPlan, type WeeklyPlanState } from './useWeeklyPlan';
import { HeatWaiting, Legend, WeekHeat, type Choice } from './WeekHeat';
import { AddTime, ClassList, LooseBox, MissingList, studentMeta, type Lookup } from './WeekDetails';
import { NEW, NEW_TOURNAMENT, asPlan, newerThan, startIn, startsOn, type Newer } from './changeLogic';
import { LastChanges } from './LastChanges';
import { useWeekChange, type WeekChange } from './useWeekChange';
import type { SavedClass } from '../../../shared/weeklyChange';
import { Figure, hue, plural, Tile, timeText } from './parts';
import { TrialView } from './TrialView';
import { useTrial } from './useTrial';
import './weeklyPlan.css';

type Shown = 'saved' | 'proposal';
const ROW_LABEL: Record<number, string> = { 30: '30 minutes', 60: '1 hour', 90: '1 hour 30', 120: '2 hours', 180: '3 hours' };
const madeAt = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export const WeeklySection: React.FC = () => {
  const plan = useWeeklyPlan();
  const trial = useTrial(); // above the views: its report stays when the view changes
  const change = useWeekChange(plan); // above the views too: a note above the week must not take a form away
  const [params, setParams] = useSearchParams();
  const { data, state } = plan;
  if (!data || state.body !== 'plan') return <Waiting plan={plan} body={state.body} message={data?.last_search?.message ?? null} />;
  const saved = data.week.length > 0;
  const asked = params.get('w_view');
  const view = asked === 'month' || asked === 'changes' ? asked : 'week';
  const shown: Shown = saved && !(params.get('w_plan') === 'new' && data.proposal) ? 'saved' : 'proposal';
  /** student: shown in the fixed week, and Back leads to the report again. */
  const go = (to: typeof view, student?: string) => setParams((prev) => {
    const p = new URLSearchParams(prev);
    if (to !== 'week') p.set('w_view', to); else p.delete('w_view');
    if (student) p.set('student', student);
    return p;
  }, { replace: !student });
  const look = (to: Shown) => {
    change.close();
    setParams((prev) => {
      const p = new URLSearchParams(prev);
      if (to === 'proposal') p.set('w_plan', 'new'); else p.delete('w_plan');
      return p;
    }, { replace: true });
  };
  return (
    <div>
      <Notes plan={plan} data={data} shown={shown} change={change} onShow={look} />
      <div role="group" aria-label="View" className="wk-seg">
        <button type="button" aria-pressed={view === 'week'} onClick={() => go('week')}>Fixed week</button>
        <button type="button" aria-pressed={view === 'month'} onClick={() => { change.close(); go('month'); }}>Try as a month</button>
        <button type="button" aria-pressed={view === 'changes'} onClick={() => { change.close(); go('changes'); }}>Last changes</button>
      </div>
      {view === 'month' && saved && <p className="text-sm text-fg-muted mt-4">This tries the newest proposal of the search, not your own changes of the fixed week.</p>}
      {view === 'month' ? <TrialView data={data} trial={trial} onStudent={(id) => go('week', id)} onSearch={plan.searchAgain} />
        : view === 'changes' ? <LastChanges data={data} change={change} />
        : <Week key={shown} data={data} plan={plan} change={shown === 'saved' ? change : null} />}
    </div>
  );
};

/** The switched-off times of a class; a class of a proposal has none. */
const offOf = (c: WeeklyClass): { student_id: string; weeks: number }[] => (c as Partial<SavedClass>).off ?? [];

const errorText = (e: WeeklyPlanState['error']): string => (e ? `${e.text}${e.repeats ? ' The app tries again by itself.' : ''}` : '');

/** Everything before there is a week to show. */
const Waiting: React.FC<{ plan: WeeklyPlanState; body: PageState['body']; message: string | null }> = ({ plan, body, message }) => {
  const again = (label: string) => <Button variant="primary" onClick={plan.searchAgain}>{label}</Button>;
  if (body === 'loading' || body === 'searching' || body === 'waking') {
    const text = { loading: 'Loading the fixed week.', searching: 'Searching one fixed week for all students. This takes a few seconds.', waking: 'The scheduling engine is waking up. The search starts by itself.' }[body];
    return <div className="space-y-4"><Alert tone="neutral">{text}</Alert><HeatWaiting /></div>;
  }
  if (body === 'error') {
    return (
      <Card>
        <EmptyState title={plan.error?.forbidden ? 'Only Admins can see the Absolute Schedule' : 'The fixed week could not be loaded'} message={errorText(plan.error)}
          action={plan.error?.forbidden ? undefined : <Button onClick={() => void plan.reload()}>Try again</Button>} />
      </Card>
    );
  }
  if (body === 'empty') {
    return (
      <Card>
        <EmptyState title="No active students" message="The fixed week starts with the first student who has a batch type, a level and class times."
          action={<Link className="text-sm font-medium text-primary-700 hover:underline" to="/students">Open students</Link>} />
      </Card>
    );
  }
  return (
    <Card>
      <EmptyState title={body === 'failed' ? 'The search did not finish' : 'No fixed week yet'}
        message={<>{body === 'failed' ? `${failText(message)} Nothing was changed.` : 'The app searches one weekly time for each student: their own times, a free seat, a coach of their level.'}{plan.error && <span className="block mt-1 text-danger-700">{errorText(plan.error)}</span>}</>}
        action={again(body === 'failed' ? 'Search again' : 'Search now')} />
    </Card>
  );
};

const Notes: React.FC<{ plan: WeeklyPlanState; data: PlanAnswer; shown: Shown; change: WeekChange; onShow: (s: Shown) => void }> = ({ plan, data, shown, change, onShow }) => {
  const saved = data.week.length > 0;
  const newer = useMemo(() => newerThan(data.week, data.proposal, data.students), [data]);
  const again = <Button size="sm" onClick={plan.searchAgain}>Search again</Button>;
  const note = plan.state.note;
  const row = 'flex flex-wrap items-center gap-x-3 gap-y-1';
  return (
    <div className="space-y-2 mb-4">
      {shown === 'saved' ? (
        <Alert tone="neutral" className={row}>
          <b className="font-semibold text-fg">Your fixed week</b><span>{data.mode === 'on' ? 'The months follow it.' : 'A plan so far: classes are still made the old way.'}</span>
        </Alert>
      ) : (
        <Alert tone="neutral" className={row}>
          <b className="font-semibold text-fg">{saved ? 'The newest proposal, only to look at' : 'A proposal, only to look at'}</b><span>Classes are still made the old way.</span><span className="tabular-nums">Made {madeAt(data.proposal!.made_at)}</span>
          {saved && <Button size="sm" onClick={() => onShow('saved')}>Back to your fixed week</Button>}
          <TakeOver data={data} change={change} newer={newer} busy={note === 'searching' || note === 'waking'} onDone={() => onShow('saved')} />
        </Alert>
      )}
      {shown === 'saved' && newer && !data.out_of_date && note !== 'searching' && (
        <Alert tone="info" className={row}>
          <span>There is a newer proposal: {newer.covered[1]} of {newer.of} students covered, your fixed week has {newer.covered[0]}. It changes the times of {plural(newer.changed, 'student')}.</span>
          <Button size="sm" onClick={() => onShow('proposal')}>Look at it</Button>
        </Alert>
      )}
      {shown === 'saved' && (note === 'searching' || note === 'waking') && <p className="text-sm text-fg-muted" role="status">{note === 'waking' ? 'The scheduling engine is waking up, then a new proposal is searched.' : 'A new proposal is being searched.'} Your fixed week stays as it is.</p>}
      {shown === 'saved' && note === 'failed' && <Alert tone="warning" className={row}><span>{failText(data.last_search?.message)} Your fixed week stays as it is.</span>{again}</Alert>}
      {shown === 'proposal' && note === 'searching' && <Alert tone="warning">Something has changed since this proposal. A new one is being searched, this one stays until then.</Alert>}
      {shown === 'proposal' && note === 'waking' && <Alert tone="warning">The scheduling engine is waking up. The search for a new proposal starts by itself.</Alert>}
      {shown === 'proposal' && note === 'old' && <Alert tone="warning" className={row}><span>Students, coaches or settings have changed since this proposal.</span>{again}</Alert>}
      {shown === 'proposal' && note === 'failed' && <Alert tone="warning" className={row}><span>{failText(data.last_search?.message)}{data.out_of_date ? '' : ' The week below still fits the data.'}</span>{again}</Alert>}
      {plan.error && <Alert tone="danger" className={row}><span>{errorText(plan.error)}</span><Button size="sm" onClick={() => void plan.reload()}>Try again</Button></Alert>}
    </div>
  );
};

/** A proposal becomes the fixed week. The question keeps what the person saw: another change meanwhile is noticed by the server. */
const TakeOver: React.FC<{ data: PlanAnswer; change: WeekChange; newer: Newer | null; busy: boolean; onDone: () => void }> = ({ data, change, newer, busy, onDone }) => {
  const [ask, setAsk] = useState<{ proposal: string; replace: number | null } | null>(null);
  const [saving, setSaving] = useState(false);
  const saved = data.week.length > 0;
  const save = async () => {
    setSaving(true);
    const done = await change.takeOver(ask!.proposal, ask!.replace);
    setSaving(false);
    setAsk(null);
    if (done) onDone();
  };
  return (
    <>
      <Button size="sm" variant="primary" disabled={busy || data.out_of_date} onClick={() => setAsk({ proposal: data.proposal!.id, replace: saved ? data.revision : null })}>{saved ? 'Replace the fixed week' : 'Use as the fixed week'}</Button>
      {data.out_of_date && !busy && <span>It is older than the data, so it cannot be used.</span>}
      <ConfirmDialog open={!!ask} danger={saved} busy={saving} title={saved ? 'Replace the whole fixed week?' : 'Use this proposal as the fixed week?'} confirmLabel={saved ? 'Replace' : 'Use it'}
        message={saved ? `Your own changes go, and ${newer ? `the times of ${plural(newer.changed, 'student')} change` : 'every class is the one of the proposal'}. Undo in "Last changes" brings them back.` : 'You can then change each class and each student below the heatmap. No class of a month changes.'}
        onConfirm={() => void save()} onClose={() => { if (!saving) setAsk(null); }} />
    </>
  );
};

/** `change`: only for the saved week; without it there are no buttons. */
const Week: React.FC<{ data: PlanAnswer; plan: WeeklyPlanState; change: WeekChange | null }> = ({ data, plan, change: edit }) => {
  const week: WeeklyPlan = useMemo(() => (edit ? asPlan(data.week, data.proposal?.plan ?? null) : data.proposal!.plan), [!!edit, data]); // eslint-disable-line react-hooks/exhaustive-deps
  const { config } = data;

  // ── The address: filters and the marked student, changed together in one step ──
  const [params, setParams] = useSearchParams();
  const change = useCallback((next: Record<string, string>) => setParams((prev) => {
    const p = new URLSearchParams(prev);
    for (const [k, v] of Object.entries(next)) if (v) p.set(k, v); else p.delete(k);
    return p;
  }, { replace: true }), [setParams]);
  const typeKey = params.get('w_types') ?? '';
  const coach = params.get('w_coach') ?? '';
  const level = params.get('w_level') ?? '';
  const unit = (['students', 'seats'].includes(params.get('w_show') ?? '') ? params.get('w_show') : 'classes') as PlanUnit;
  const student = params.get('student');

  const [choice, setChoice] = useState<Choice | null>(student ? { kind: 'student', id: student } : null);
  const [size, setSize] = useState<number | null>(null);
  const [view, setView] = useState({ hideEmpty: false, h24: false, side: true, months: true });
  const [said, setSaid] = useState('');
  const below = useRef<HTMLElement>(null);

  // ── Who and what ──
  const people = useMemo(() => new Map(data.students.map((s) => [s.id, s])), [data.students]);
  const used = useMemo(() => new Set([...data.students.map((s) => s.batch_type), ...week.classes.map((c) => c.batch_type)]), [data.students, week]);
  const allTypes = useMemo(() => [...config.batch_types].sort((a, b) => a.sort_order - b.sort_order), [config]);
  const types = useMemo(() => allTypes.filter((b) => b.active || used.has(b.code)), [allTypes, used]);
  const chosen = useMemo(() => typeKey.split(',').filter((c) => types.some((t) => t.code === c)), [typeKey, types]);
  const colours = useMemo(() => typeColours(config), [config]);
  const filtered = chosen.length > 0 || !!coach || !!level;
  const typeName = useCallback((code: string | null) => (code === null ? 'Tournament' : config.batch_types.find((b) => b.code === code)?.name ?? code), [config]);
  const days = useMemo(() => weekdaysInOrder(), [config]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── The numbers, all from shared/weeklyPlan.ts ──
  const shown = useMemo(() => shownClasses(week.classes, people, config, { types: chosen, coach: coach || null, level: level ? Number(level) : null }), [week, people, config, chosen, coach, level]);
  const allOff = useMemo(() => {
    const there = week.classes.filter((c) => !c.students.length && offOf(c).length).map((c) => ({ ...c, students: offOf(c) }));
    return shownClasses(there, people, config, { types: chosen, coach: coach || null, level: level ? Number(level) : null }).map((x) => ({ cls: week.classes.find((c) => c.key === x.cls.key)!, places: [] }));
  }, [week, people, config, chosen, coach, level]);
  // A class in which everybody is switched off keeps its row, or nobody could switch it on again there
  const rows = useMemo(() => rowsOf(config, week.classes.map((c) => (c.students.length ? c : { ...c, students: offOf(c) })), size), [config, week, size]);
  const lines = useMemo(() => cellsOf(rows, shown, unit, config).filter((l) => !view.hideEmpty || l.cells.some((c) => c.classes.length > 0)), [rows, shown, unit, config, view.hideEmpty]);
  const totals = useMemo(() => totalsOf(shown, unit, config), [shown, unit, config]);
  const classTotals = useMemo(() => totalsOf(shown, 'classes', config), [shown, config]);
  const cover = useMemo(() => coverageOf(week.classes, data.students, chosen), [week, data.students, chosen]);
  const everyone = useMemo(() => new Map(coverageOf(week.classes, data.students).students.map((w) => [w.student.id, w])), [week, data.students]);
  const counted = useMemo(() => {
    const place = new Map(allTypes.map((b, i) => [b.code, i]));
    return cover.students.filter((w) => w.state !== 'on_break')
      .sort((a, b) => Number(b.state === 'covered') - Number(a.state === 'covered') || (place.get(a.student.batch_type ?? '') ?? 99) - (place.get(b.student.batch_type ?? '') ?? 99));
  }, [cover, allTypes]);
  const missing = useMemo(() => counted.filter((w) => w.state !== 'covered'), [counted]);
  const helped = useMemo(() => {
    const s = summaryOf(week, chosen.length ? data.students.filter((x) => chosen.includes(x.batch_type ?? '')) : data.students);
    return s.covered_with_second_coach - s.covered;
  }, [week, data.students, chosen]);
  const usual = useMemo(() => usualQuota(counted.map((w) => w.student)), [counted]);
  const players = useMemo(() => playersOf(week.classes), [week]);
  const playing = useMemo(() => counted.some((w) => players.has(w.student.id)), [counted, players]);

  // ── The marked student ──
  const marked = student ? people.get(student) : undefined;
  const boxOf = useCallback((c: WeeklyClass): string | null => {
    const t = toMinutes(c.start), row = rows.find((r) => r.from <= t && t < r.to);
    return row ? boxKey(c.weekday, row) : null;
  }, [rows]);
  const mark = useMemo(() => {
    if (!marked) return null;
    const boxes = week.classes.filter((c) => c.students.some((p) => p.student_id === marked.id)).map(boxOf);
    return { name: displayStudentName(marked.name), boxes: new Set(boxes.filter((b): b is string => !!b)) };
  }, [marked, week, boxOf]);

  const choose = (c: Choice) => {
    edit?.close();
    setChoice(c);
    if (c.kind === 'student') change({ student: c.id });
    else if (student) change({ student: '' });
  };
  // The address can bring another student (a link, Back): the details follow
  useEffect(() => {
    setChoice((c) => (!student ? (c?.kind === 'student' ? null : c) : c?.kind === 'student' && c.id === student ? c : { kind: 'student', id: student }));
  }, [student]);
  // The details are below: said aloud, and brought into view when they start under the edge of the screen
  const first = useRef(true);
  useEffect(() => {
    if (first.current) return void (first.current = false);
    if (!choice || !below.current) return;
    // The button that was pressed can be gone with the old list (a name under "Not covered"): the keyboard goes on from the details
    if (document.activeElement === document.body) below.current.focus({ preventScroll: true });
    setSaid(`Details below: ${below.current.querySelector('h2')?.textContent ?? ''}`);
    if (below.current.getBoundingClientRect().top > window.innerHeight * 0.75) {
      below.current.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
  }, [choice]); // eslint-disable-line react-hooks/exhaustive-deps

  const look: Lookup = useMemo(() => ({
    config, students: people, weeks: everyone, colours, typeName, h24: view.h24,
    coaches: new Map(data.coaches.map((c) => [c.id, c.name])), batches: new Map(data.batches.map((b) => [b.id, b.name])),
    onStudent: (id) => { edit?.close(); setChoice({ kind: 'student', id }); change({ student: id }); },
    edit: edit ? { change: edit, week: data.week, coaches: data.coaches } : undefined,
  }), [config, people, everyone, colours, typeName, view.h24, data, change, edit]);

  const toggle = (code: string) => {
    const next = chosen.includes(code) ? chosen.filter((c) => c !== code) : [...chosen, code];
    change({ w_types: next.length === types.length ? '' : next.join(',') });
  };

  return (
    <div>
      <div className="flex flex-wrap items-start gap-x-12 gap-y-4 my-5">
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-1 max-md:w-full">
          <p className="font-mono text-3xl font-semibold leading-none tabular-nums tracking-tight">{cover.covered}<small className="text-base font-normal tracking-normal text-fg-muted"> / {cover.of}</small></p>
          <div className={cx('wk-roll max-md:col-span-2 max-md:row-start-3', counted.length > 120 && 'wk-many')} aria-hidden>
            {counted.map((w) => <i key={w.student.id} className={w.state === 'covered' ? '' : 'wk-no'} style={hue(colours.get(w.student.batch_type ?? ''))} />)}
          </div>
          <p className="col-span-2 max-md:col-span-1 flex flex-wrap gap-x-3 text-sm">
            <span>students covered</span>
            {missing.length > 0
              ? <button type="button" className="max-md:min-h-11 max-md:-my-3 font-medium text-danger-700 underline underline-offset-[3px] decoration-border-strong hover:decoration-current cursor-pointer" onClick={() => choose({ kind: 'missing' })}>{missing.length} not covered</button>
              : <span className="text-success-700">everybody has a complete week</span>}
          </p>
        </div>
        <dl className="grid grid-cols-3 md:flex md:flex-wrap gap-x-8 gap-y-3 max-md:w-full">
          <Figure value={classTotals.week} label="classes a week" />
          <Figure value={classTotals.month} label="classes a month" />
          {usual.quota !== null && <Figure value={usual.quota} label={`monthly quota${usual.others ? `, ${usual.others} have another` : ''}`} />}
          {usual.quota !== null && (
            <Figure wide value={weekNeedText(weekNeed(usual.quota, false))}
              label={`Absolute schedule${playing ? `, tournament players ${weekNeedText(weekNeed(usual.quota, true))}` : ''}`} />
          )}
        </dl>
      </div>

      <div className="flex flex-wrap items-center gap-2 mb-3">
        <div role="group" aria-label="Batch type" className="flex gap-2 md:flex-wrap max-md:w-full max-md:overflow-x-auto max-md:p-0.5">
          <Chip on={!chosen.length} onClick={() => change({ w_types: '' })}>All</Chip>
          {types.map((t) => <Chip key={t.code} on={chosen.includes(t.code)} onClick={() => toggle(t.code)}><Tile code={t.code} colour={colours.get(t.code)} />{t.name}</Chip>)}
        </div>
        <Select aria-label="Coach" className="w-36 max-md:w-[calc(50%-4px)] max-md:h-11" value={coach} onChange={(e) => change({ w_coach: e.target.value })}>
          <option value="">All coaches</option>
          {data.coaches.filter((c) => c.active || c.id === coach).map((c) => <option key={c.id} value={c.id}>{displayCoachName(c.name)}</option>)}
          {week.classes.some(coachNeeded) && <option value={COACH_NEEDED}>Coach needed</option>}
        </Select>
        <Select aria-label="Level" className="w-32 max-md:w-[calc(50%-4px)] max-md:h-11" value={level} onChange={(e) => change({ w_level: e.target.value })}>
          <option value="">All levels</option>
          {[...config.levels].filter((l) => l.active || String(l.number) === level).sort((a, b) => a.sort_order - b.sort_order).map((l) => <option key={l.number} value={l.number}>{levelLabel(l.number)}</option>)}
        </Select>
        <Select aria-label="The numbers show" className="w-42 max-md:w-auto max-md:flex-1 max-md:h-11" value={unit} onChange={(e) => change({ w_show: e.target.value === 'classes' ? '' : e.target.value })}>
          <option value="classes">Show classes</option>
          <option value="students">Show students</option>
          <option value="seats">Show free seats</option>
        </Select>
        <div className="contents md:flex md:items-start md:gap-2 md:ml-auto">
          <div className="md:w-40 max-md:order-last max-md:w-full">
            <PersonPicker kind="student" value={student} placeholder="Find a student" aria-label="Find a student" onChange={(id) => (id ? choose({ kind: 'student', id }) : change({ student: '' }))} />
          </div>
          <ViewMenu size={size} onSize={(s) => { setSize(s); if (choice?.kind === 'cell' || choice?.kind === 'row') setChoice(null); }} view={view} onView={setView} onSearch={plan.state.note === 'searching' || plan.state.note === 'waking' ? null : plan.searchAgain} />
        </div>
      </div>

      <WeekHeat lines={lines} totals={totals} unit={unit} days={days} colours={colours} typeName={typeName} filtered={filtered} single={(chosen.length || types.length) === 1}
        gap={Math.max(config.slot_step_minutes, size ?? 0, 60)} h24={view.h24} side={view.side} months={view.months} mark={mark} choice={choice} onChoose={choose} />
      {!shown.length && <p className="text-sm text-fg-muted mt-2">{week.classes.length ? 'No class fits this filter.' : edit ? 'The fixed week has no class with a student.' : 'The proposal has no classes. The students who are not covered say why.'}</p>}
      <Legend colour={colours.get(chosen[0] ?? types[0]?.code ?? '')} unit={unit} filtered={filtered} tournaments={shown.some((s) => s.cls.kind === 'tournament')} coachNeeded={shown.some((s) => coachNeeded(s.cls))} mark={mark?.name ?? null} />

      <p className="sr-only" role="status">{said}</p>
      <section ref={below} tabIndex={-1} className="wk-details" aria-label="Details">
        {details()}
      </section>
    </div>
  );

  function details(): React.ReactNode {
    const order = (c: WeeklyClass) => days.indexOf(c.weekday) * 1440 + toMinutes(c.start);
    const row = choice?.kind === 'cell' || choice?.kind === 'row' ? rows.find((r) => r.from === choice.from) : undefined;
    const loose = <LooseBox classes={[]} look={look} />;
    if (student && !marked) return <>{loose}<p className="text-sm text-fg-muted">This student is not in the fixed week. They have left, or they start after the end of next month.</p></>;
    if (!choice || ((choice.kind === 'cell' || choice.kind === 'row') && !row)) return <>{loose}<p className="text-sm text-fg-muted">Choose a box, a day, a time or a student. The classes show here{edit ? ', and you can change them here' : ''}.</p></>;
    if (choice.kind === 'missing') return <MissingList missing={missing} plan={week} helped={helped} look={look} />;
    if (choice.kind === 'student') {
      const s = people.get(choice.id), w = everyone.get(choice.id);
      if (!s || !w) return loose;
      const own = week.classes.filter((c) => [...c.students, ...offOf(c)].some((p) => p.student_id === s.id)).sort((a, b) => order(a) - order(b));
      const need = s.monthly ? weekNeedText(weekNeed(s.monthly, players.has(s.id))) : '';
      return (
        <ClassList title={`${displayStudentName(s.name)}, ${typeName(s.batch_type ?? '')}${s.level === null ? '' : `, ${levelLabel(s.level)}`}`} meta={studentMeta(w, need, s)}
          classes={own.map((cls) => ({ cls, places: cls.students }))} look={look} empty={s.on_break ? 'No fixed times during a break.' : 'No fixed time yet.'}
          add={edit && !s.on_break && <AddTime primary look={look} label="Add a time" student={s} />} />
      );
    }
    const inRow = (c: WeeklyClass) => !row || (row.from <= toMinutes(c.start) && toMinutes(c.start) < row.to);
    // A class in which everybody is switched off has no number in the heatmap, but it must be found to be switched on again
    // … and it stays in its place: a list that moves under the finger makes the next click hit somebody else
    const place = new Map(week.classes.map((c, i) => [c.key, i]));
    const list = [...shown, ...allOff].filter((x) => (choice.kind === 'row' || x.cls.weekday === choice.day) && inRow(x.cls))
      .sort((a, b) => order(a.cls) - order(b.cls) || place.get(a.cls.key)! - place.get(b.cls.key)!);
    const title = choice.kind === 'row' ? `${timeText(choice.from, view.h24)}, all days` : choice.kind === 'day' ? WEEKDAYS[choice.day] : `${WEEKDAYS[choice.day]} ${timeText(choice.from, view.h24)}`;
    const students = new Set(list.flatMap((x) => x.places.map((p) => p.student_id))).size;
    const meta = `${plural(list.filter((x) => x.places.length).length, 'class', 'classes')}, ${plural(list.reduce((n, x) => n + monthOf(x.places), 0), 'class', 'classes')} a month, ${plural(students, 'student')}, ${plural(list.reduce((n, x) => n + freeSeats(x.cls, config), 0), 'free seat')}`;
    const day = choice.kind === 'row' ? null : choice.day;
    const add = edit && day !== null && (
      <AddTime primary look={look} label="Add a class" about={title} at={{ weekday: day, into: day === 6 && config.tournaments.enabled !== false ? NEW_TOURNAMENT : NEW, start: row ? startIn(startsOn(config, day, data.week), row) : '', ...(coach && coach !== COACH_NEEDED ? { coach_id: coach } : {}), ...(chosen.length === 1 ? { batch_type: chosen[0] } : {}) }} />
    );
    return <ClassList title={title} meta={list.length ? meta : ''} classes={list} look={look} empty="No class here." add={add} />;
  }
};

const Chip: React.FC<{ on: boolean; onClick: () => void; children: React.ReactNode }> = ({ on, onClick, children }) => (
  <button type="button" aria-pressed={on} onClick={onClick}
    className={cx('inline-flex shrink-0 items-center gap-2 h-[var(--cm-control-h)] max-md:h-11 px-3 rounded-md border bg-surface text-sm whitespace-nowrap cursor-pointer transition-colors hover:bg-surface-muted',
      on ? 'border-fg ring-1 ring-inset ring-fg text-fg font-medium' : 'border-border text-fg-muted')}>
    {children}
  </button>
);

type View = { hideEmpty: boolean; h24: boolean; side: boolean; months: boolean };
const ViewMenu: React.FC<{ size: number | null; onSize: (s: number | null) => void; view: View; onView: (v: View) => void; onSearch: (() => void) | null }> = ({ size, onSize, view, onView, onSearch }) => {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);
  const tick = (key: keyof View, label: string, where = '') => (
    <label className={cx('flex items-center gap-2 min-h-7 cursor-pointer', where)}><input type="checkbox" className="w-4 h-4 accent-primary" checked={view[key]} onChange={(e) => onView({ ...view, [key]: e.target.checked })} />{label}</label>
  );
  return (
    <div ref={box} className="relative" onKeyDown={(e) => { if (e.key === 'Escape' && open) { setOpen(false); button.current?.focus(); } }}>
      <Button ref={button} className="max-md:h-11" icon={<SlidersHorizontal className="w-4 h-4" aria-hidden />} aria-expanded={open} onClick={() => setOpen(!open)}>View</Button>
      {open && (
        <div className="absolute right-0 top-full mt-1 z-10 w-64 max-w-[calc(100vw-2rem)] grid gap-2 p-3.5 text-sm bg-surface-raised border border-border rounded-lg shadow-md">
          <label className="flex items-center justify-between gap-2">Rows
            <Select className="w-auto" value={size ?? ''} onChange={(e) => onSize(e.target.value ? Number(e.target.value) : null)}>
              <option value="">as the academy</option>
              {ROW_SIZES.map((s) => <option key={s} value={s}>{ROW_LABEL[s]}</option>)}
            </Select>
          </label>
          {tick('hideEmpty', 'Hide empty rows')}
          {tick('h24', '24 hours')}
          {tick('side', 'Week numbers at the side', 'max-md:hidden')}
          {tick('months', 'Month numbers below')}
          {onSearch && <Button size="sm" variant="ghost" className="justify-self-start -ml-3" icon={<RotateCw className="w-4 h-4" aria-hidden />} onClick={() => { setOpen(false); onSearch(); }}>Search again</Button>}
        </div>
      )}
    </div>
  );
};
