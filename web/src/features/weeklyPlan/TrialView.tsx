/**
 * Absolute Schedule → "Try as a month" (step L3e; docs/features/17_absolute_weekly_schedule.md, section 16): the proposal written on the
 * dates of one month, beside the month that is saved. Only to look at: nothing is saved, no class changes. Every decision and every word
 * that can be tested is in trialLogic.ts. Each student first, totals above; zeros are shown, they say that it was looked at.
 */
import React, { useMemo, useState } from 'react';
import { CalendarSearch, ChevronDown, ChevronRight } from 'lucide-react';
import { Alert, Button, Card, cx, EmptyState, Select, Skeleton } from '../../components/ui';
import { academyMonth } from '../../../shared/zone';
import { addMonths, monthLabelOf } from '../../../shared/coachAttendance';
import { displayCoachName, displayStudentName } from '../../../shared/names';
import type { Comparison, RuleLine, ShortReason, StudentCompared, TrialResult, UsualTime } from '../../../shared/weeklyPlan';
import { typeColours, type PlanAnswer, type PlanStudent } from './logic';
import type { TrialState } from './useTrial';
import { Figure, plural, Tile } from './parts';
import {
  builtText, comparisonIn, differencesText, goesOn, groupsOf, headline, namesIn, noDifference, notComparedTexts, numbersText, oldBecause, openPoints, ruleKindText, rulePairs,
  timeLine, timesApart, warningTexts, whyText, type Headline,
} from './trialLogic';

const ROW = 'flex flex-wrap items-center gap-x-3 gap-y-1';
const TONE: Record<Headline['tone'], string> = { danger: 'text-danger-700', warning: 'text-warning-800', success: 'text-success-700', neutral: 'text-fg-muted' };

interface Props {
  data: PlanAnswer;
  trial: TrialState;
  /** Shows this student in the fixed week. */
  onStudent: (id: string) => void;
  /** Searches a new proposal. */
  onSearch: () => void;
}

export const TrialView: React.FC<Props> = ({ data, trial, onStudent, onSearch }) => {
  const { report, run } = trial;
  const now = academyMonth(), months = [addMonths(now, 1), now];
  const [wanted, setWanted] = useState(run.month || report?.month || months[0]);
  const month = months.includes(wanted) ? wanted : months[0]; // the month can end while the page is open
  const busy = goesOn(run.state);
  const old = report && oldBecause(report, data.proposal?.id, data.out_of_date, trial.moved);
  const again = (label: string, m: string) => <Button size="sm" disabled={busy} onClick={() => trial.start(m)}>{label}</Button>;

  return (
    <div className="wk-trial">
      <div className="flex flex-wrap items-center gap-2 my-5">
        <Select aria-label="Month to try" className="w-44 max-md:flex-1 max-md:h-11" value={month} disabled={busy} onChange={(e) => setWanted(e.target.value)}>
          {months.map((m) => <option key={m} value={m}>{monthLabelOf(m)}</option>)}
        </Select>
        <Button variant="primary" className="max-md:h-11" loading={busy} onClick={() => trial.start(month)}>Try as a month</Button>
        <p className="text-sm text-fg-muted max-md:w-full">The fixed week on the dates of this month, beside the saved month. Nothing is saved.</p>
      </div>

      {run.state !== 'rest' && <RunLine trial={trial} again={again} onSearch={onSearch} />}
      {report
        ? (
          <>
            {old && (
              <Alert tone="warning" className={cx(ROW, 'mb-4')}>
                <span>{old === 'newer' ? 'There is a newer proposal for the fixed week. This result was made from the one before.' : 'Students, coaches, settings or the schedule have changed since this result.'}</span>
                {again('Run again', report.month)}
              </Alert>
            )}
            <Report key={`${report.month} ${report.plan}`} report={report} data={data} thisMonth={report.month === now} onStudent={onStudent} again={again} />
          </>
        )
        : busy ? <Card><Skeleton lines={6} /></Card>
        : (
          <Card>
            <EmptyState icon={<CalendarSearch className="w-5 h-5" aria-hidden />} title="Nothing tried yet"
              message="Choose a month and try it. You see who would lose a class, who is still short, and whose time or coach would change." />
          </Card>
        )}
    </div>
  );
};

/** What the run on its way is doing, or why it ended. The report of an earlier run stays below. */
const RunLine: React.FC<{ trial: TrialState; again: (label: string, month: string) => React.ReactNode; onSearch: () => void }> = ({ trial: { run }, again, onSearch }) => {
  const name = monthLabelOf(run.month);
  const line = (tone: 'neutral' | 'warning' | 'danger', text: string, action?: React.ReactNode) => <Alert tone={tone} className={cx(ROW, 'mb-4')}><span>{text}</span>{action}</Alert>;
  switch (run.state) {
    case 'starting': return line('neutral', `Starting the trial run for ${name}.`);
    case 'queued': return line('neutral', 'The engine finishes another task first, for example a search. The trial run starts by itself.');
    case 'running': return line('neutral', `Writing the fixed week on the dates of ${name}. This takes a few seconds.`);
    case 'waking': return line('warning', 'The scheduling engine is waking up. The trial run goes on by itself.');
    case 'lost': return line('warning', `${run.text || 'The request did not get through.'} The app tries again by itself.`);
    case 'forgotten': return line('warning', 'The engine was restarted and no longer knows this trial run. Nothing was changed.', again('Run again', run.month));
    case 'no_proposal':
    case 'old_proposal': return line('warning', run.text || 'The proposal no longer fits the data.', <Button size="sm" onClick={onSearch}>Search again</Button>);
    case 'forbidden': return line('danger', run.text || 'Only Admins can try a month.');
    default: return line('danger', `${run.text || 'The trial run did not finish.'} Nothing was changed.`, again('Run again', run.month));
  }
};

const Section: React.FC<{ title: string; note?: React.ReactNode; children?: React.ReactNode }> = ({ title, note, children }) => (
  <section className="mt-7">
    <div className={ROW}>
      <h3 className="text-base font-semibold">{title}</h3>
      {note && <span className="text-sm text-fg-muted">{note}</span>}
    </div>
    {children}
  </section>
);
const Points: React.FC<{ items: string[] }> = ({ items }) => <ul className="mt-2 pl-5 list-disc text-sm space-y-1 max-w-[80ch]">{items.map((t) => <li key={t}>{t}</li>)}</ul>;

const Report: React.FC<{ report: TrialResult; data: PlanAnswer; thisMonth: boolean; onStudent: (id: string) => void; again: (label: string, month: string) => React.ReactNode }> = ({ report, data, thisMonth, onStudent, again }) => {
  const c = comparisonIn(report), name = monthLabelOf(report.month), open = openPoints(report);
  return (
    <div>
      <h2 className="text-lg font-semibold">{name}</h2>
      {report.refused
        ? (
          <Alert tone="danger" className={cx(ROW, 'mt-3')}>
            <span>The checks found {plural(report.faults, 'fault')} in the trial month, so it is not shown. Nothing was saved, and the saved month stays as it is.</span>{again('Run again', report.month)}
          </Alert>
        )
        : (
          <>
            {thisMonth && <p className="text-sm text-fg-muted mt-1 max-w-[80ch]">This month is made as if none of its classes had been held yet, so days that are over are in it too.</p>}
            {warningTexts(report).map((t) => <Alert key={t} tone="warning" className="mt-3">{t}</Alert>)}
            {c ? <Compared c={c} report={report} data={data} open={open} onStudent={onStudent} /> : (
              <>
                <Alert tone="neutral" className="mt-3">{name} was never built the old way, so there is nothing to compare it with. This is the trial month alone.</Alert>
                <dl className="flex flex-wrap gap-x-8 gap-y-3 mt-4">
                  <Figure value={report.classes?.written ?? 0} label="classes" />
                  <Figure value={`${report.dates?.given ?? 0} of ${report.dates?.of ?? 0}`} label="classes of all students" />
                  <Figure value={report.students?.complete ?? 0} label="students complete" />
                  <Figure value={report.students?.short ?? 0} label="students still short" />
                </dl>
                <Rules now={report.rules ?? []} before={null} />
                {open.length > 0 && <Section title="What the trial month could not do"><Points items={open} /></Section>}
              </>
            )}
          </>
        )}
    </div>
  );
};

const Compared: React.FC<{ c: Comparison; report: TrialResult; data: PlanAnswer; open: string[]; onStudent: (id: string) => void }> = ({ c, report, data, open, onStudent }) => {
  const groups = useMemo(() => groupsOf(c.students), [c]);
  const [all, setAll] = useState(false);
  const look: Look = useMemo(() => ({
    people: new Map(data.students.map((s) => [s.id, s])), colours: typeColours(data.config), rules: namesIn(report), onStudent,
    coach: (() => { const names = new Map(data.coaches.map((x) => [x.id, x.name])); return (id: string) => (names.has(id) ? displayCoachName(names.get(id)) : 'unknown coach'); })(),
    // What the proposal says about a student explains this report only when the report was made from it
    reasons: new Map(data.proposal && data.proposal.id === report.plan ? data.proposal.plan.short.map((s) => [s.student_id, s.reason]) : []),
  }), [data, report, onStudent]);
  const { old, new: now } = c.totals, apart = notComparedTexts(c, report), built = builtText(c.saved.built_at);

  return (
    <>
      <dl className="grid grid-cols-2 md:flex md:flex-wrap gap-x-8 gap-y-3 mt-4">
        <Figure value={groups.loses.length} label={groups.loses.length === 1 ? 'student loses a class' : 'students lose a class'} />
        <Figure value={groups.short.length} label="still short" />
        <Figure value={groups.changed.length} label="another time, coach or number" />
        <Figure value={groups.same.length} label="unchanged" />
      </dl>
      {noDifference(c.pairs) && <Alert tone="success" className="mt-4">No difference: every student has the same dates, times and coaches in both months.</Alert>}

      <div className="wk-scroll mt-5">
        <table className="wk-sides">
          <caption className="sr-only">Both months in numbers</caption>
          <thead><tr><th scope="col"><span className="sr-only">What</span></th><th scope="col">Saved month</th><th scope="col">Trial month</th><th scope="col">Difference</th></tr></thead>
          <tbody>
            <Side label="Classes" old={old.classes} now={now.classes} />
            <Side label="Classes of all students" note={`monthly quotas together ${c.totals.number}`} old={old.seats} now={now.seats} />
            <Side label="Students complete" old={old.complete} now={now.complete} />
            <Side label="Students short" old={old.short} now={now.short} />
          </tbody>
        </table>
      </div>

      <Rules now={report.rules ?? []} before={c.old_rules} />
      {open.length > 0 && <Section title="What the trial month could not do"><Points items={open} /></Section>}

      <Group title="Loses a class" empty="Nobody loses a class." students={groups.loses} look={look} />
      <Group title="Still short" note="no class lost, but not complete in the trial month either" empty="Nobody else is short." students={groups.short} look={look} />
      <Group title="Something else changes" note="another time, another coach or more classes" empty="Nobody gets another time or coach." students={groups.changed} look={look} />

      {groups.same.length > 0 && (
        <div className="mt-7">
          <Button aria-expanded={all} className="max-md:h-11" icon={all ? <ChevronDown className="w-4 h-4" aria-hidden /> : <ChevronRight className="w-4 h-4" aria-hidden />} onClick={() => setAll(!all)}>
            {all ? 'Hide' : 'Show'} {groups.same.length} unchanged
          </Button>
          {all && <ul className="wk-same">{groups.same.map((s) => <li key={s.student_id}><Who id={s.student_id} look={look} /><span className="text-fg-muted tabular-nums whitespace-nowrap">{s.new} of {s.number}</span></li>)}</ul>}
        </div>
      )}

      {apart.length > 0 && <Section title="Not compared"><Points items={apart} /></Section>}
      <p className="mt-7 text-sm text-fg-muted">Saved month{built ? ` built ${built},` : ''} {c.saved.published ? 'published' : 'not published'}. It is shown as everybody sees it today, with its single changes.</p>
    </>
  );
};

const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
const Side: React.FC<{ label: string; note?: string; old: number; now: number }> = ({ label, note, old, now }) => (
  <tr><th scope="row">{label}{note && <small>{note}</small>}</th><td>{old}</td><td>{now}</td><td className="text-fg-muted">{signed(now - old)}</td></tr>
);

/** before: null = there is no saved month to ask about. */
const Rules: React.FC<{ now: RuleLine[]; before: RuleLine[] | null }> = ({ now, before }) => {
  const lines = rulePairs(now, before ?? []);
  return (
    <Section title={before ? 'Rules, asked about both months' : 'Rules'} note={lines.length ? 'in how many classes each one speaks' : undefined}>
      {!lines.length ? <p className="text-sm text-fg-muted mt-1">{before ? 'No rule speaks against either month.' : 'No rule speaks against it.'}</p> : (
        <div className="wk-scroll mt-2">
          <table className="wk-sides">
            <thead><tr><th scope="col">Rule</th>{before && <th scope="col">Saved month</th>}<th scope="col">Trial month</th></tr></thead>
            <tbody>{lines.map((r) => <tr key={`${r.rule} ${r.kind}`}><th scope="row">{r.name}<small>{ruleKindText(r.kind)}</small></th>{before && <td>{r.old}</td>}<td>{r.new}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </Section>
  );
};

interface Look {
  people: Map<string, PlanStudent>;
  colours: Map<string, string>;
  coach: (id: string) => string;
  rules: RuleLine[];
  reasons: Map<string, ShortReason>;
  onStudent: (id: string) => void;
}

/** Name, letter of the batch type and code. Somebody the page does not know (left, or starts later) keeps a neutral word. */
const Who: React.FC<{ id: string; look: Look }> = ({ id, look }) => {
  const s = look.people.get(id);
  if (!s) return <span className="text-fg-muted">Student not in the fixed week</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 min-w-0">
      <Tile code={s.batch_type ?? '?'} colour={look.colours.get(s.batch_type ?? '')} />
      <button type="button" title="Show in the fixed week" className="max-md:min-h-11 max-md:min-w-11 font-medium text-left underline decoration-border-strong underline-offset-[3px] hover:decoration-current cursor-pointer" onClick={() => look.onStudent(id)}>
        {displayStudentName(s.name)}
      </button>
      {s.code && <span className="text-xs font-mono text-fg-muted">{s.code}</span>}
    </span>
  );
};

const Group: React.FC<{ title: string; note?: string; empty: string; students: StudentCompared[]; look: Look }> = ({ title, note, empty, students, look }) => (
  <Section title={`${title}: ${students.length}`} note={students.length ? note : undefined}>
    {!students.length ? <p className="text-sm text-fg-muted mt-1">{empty}</p> : (
      <div className="wk-pairs">
        <div className="wk-pair wk-pair-head" aria-hidden><span>Student</span><span>Saved month</span><span>Trial month</span></div>
        {students.map((s) => <Pair key={s.student_id} s={s} look={look} />)}
      </div>
    )}
  </Section>
);

/** Wide: name, saved, trial. Narrow: the name is the heading of a card, the two months stand below it with their names. */
const Pair: React.FC<{ s: StudentCompared; look: Look }> = ({ s, look }) => {
  const head = headline(s), times = timesApart(s), why = whyText(s, look.reasons.get(s.student_id), look.rules), differs = differencesText(s);
  const only = head.tone === 'neutral' && !!differs; // nothing lost or won: what is different is the headline
  const side = (label: string, list: UsualTime[], none: string) => (
    <div className="wk-side-of">
      <span className="wk-side-name">{label}</span>
      {list.length ? <ul>{list.map((t, i) => <li key={i}>{timeLine(t, look.coach)}</li>)}</ul> : <span className="text-fg-muted">{none}</span>}
    </div>
  );
  return (
    <article className="wk-pair">
      <div className="wk-pair-who">
        <h4><Who id={s.student_id} look={look} /></h4>
        <p className={cx('font-medium', only ? '' : TONE[head.tone])}>{head.sign && <span aria-hidden>{head.sign} </span>}{only ? differs : head.text}</p>
        <p className="text-fg-muted tabular-nums">{numbersText(s)}</p>
      </div>
      {side('Saved month', times.old, times.both.length ? 'nothing else' : 'no class')}
      {side('Trial month', times.new, times.both.length ? 'nothing else' : 'no class')}
      {((differs && !only) || why || times.both.length > 0) && (
        <div className="wk-pair-more text-fg-muted">
          {differs && !only && <p>Different: {differs}.</p>}
          {times.both.length > 0 && <p>The same in both: {times.both.map((t) => timeLine(t, look.coach)).join(' · ')}</p>}
          {why && <p>{why}</p>}
        </div>
      )}
    </article>
  );
};
