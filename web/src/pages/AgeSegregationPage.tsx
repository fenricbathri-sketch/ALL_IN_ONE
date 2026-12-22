/**
 * Tournament Age Segregation (Group K, docs/features/10 §4 item 2.4). For outside tournaments: the Admin picks the
 * cutoff date from the brochure and sees which current students can play in each Under 7 … Under 30 group.
 *  - "All age groups": one block per group in order, each student once (at the youngest group they can play), with the
 *    group's full count and a button that lists everyone eligible;
 *  - one group picked: everyone eligible for it, the younger students included.
 * Shows dates of birth, so it opens behind the Contacts PIN (CQ1). Nothing is saved: the settings live in the page
 * address. Ages are worked out on every view, and the page follows student changes and the midnight date change.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Cake } from 'lucide-react';
import { Alert, Badge, Button, Card, CardHeader, EmptyState, FilterBar, PageHeader, SearchInput, Select, Skeleton, StatCard } from '../components/ui';
import { cx } from '../components/ui/cx';
import { LockGate, useLockGate } from '../features/locks/LockGate';
import { useLiveVersion } from '../lib/useLiveVersion';
import { academyToday, isYmd } from '../../shared/coachAttendance';
import { AGE_CATEGORIES, categoryLabel, clustersOf, EligibilityRule, inCategory, RULE_LABEL, Segregation, segregate, shortDateOf } from '../../shared/ageSegregation';
import { displayCoachName } from '../../shared/names';
import { ageApi, AgeRoster, AgeRosterRow } from '../features/ageSegregation/api';
import { CheckSettings, ConfigPanel } from '../features/ageSegregation/ConfigPanel';
import { eligibleText, Student, studentName, StudentRows } from '../features/ageSegregation/StudentRows';
import { DobDrawer } from '../features/ageSegregation/DobDrawer';
import { BarChart, C, ChartCard, SegmentedBar } from '../components/charts';
import { levelLabel, removedMark, sortLevels } from '../../shared/levels';

export const AgeSegregationPage: React.FC = () => (
  <>
    <PageHeader
      title="Tournament Age Segregation"
      icon={<Cake className="w-5 h-5" />}
      description="Which current students can play in each age group of an outside tournament. Nothing here is saved."
    />
    <LockGate page="contacts">
      <Body />
    </LockGate>
  </>
);

/** Calls back when the academy's date changes while the page is open (ages and groups move at midnight). */
function useNewDay(onNewDay: () => void) {
  const latest = useRef(onNewDay);
  latest.current = onNewDay;
  useEffect(() => {
    let day = academyToday();
    const check = () => {
      const now = academyToday();
      if (now === day) return;
      day = now;
      latest.current();
    };
    const timer = window.setInterval(check, 30_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
}

const Body: React.FC = () => {
  const { handleLockError } = useLockGate();
  const [data, setData] = useState<AgeRoster | null>(null);
  const [error, setError] = useState('');
  const seq = useRef(0);
  const load = useCallback(() => {
    const mine = ++seq.current;
    ageApi
      .roster()
      .then((r) => {
        if (mine !== seq.current) return;
        setData(r);
        setError('');
      })
      .catch((e) => {
        if (mine === seq.current && !handleLockError(e)) setError(e.message);
      });
  }, [handleLockError]);
  useEffect(() => load(), [load]);
  // A date of birth, level, batch or coach change and a new student all write an audit row
  // students: a date of birth typed or corrected anywhere moves a student between groups (UI_REDESIGN_PROMPT.md section 6)
  useLiveVersion(load, ['audit', 'schedule', 'config', 'accounts', 'students']);
  useNewDay(load);

  if (error && !data) {
    return (
      <Alert tone="danger">
        {error} <Button size="sm" className="ml-2" onClick={load}>Try again</Button>
      </Alert>
    );
  }
  if (!data) return <Card><Skeleton lines={8} /></Card>;
  return (
    <>
      {error && <Alert tone="danger" className="mb-3">{error}</Alert>}
      <Results data={data} />
    </>
  );
};

const Results: React.FC<{ data: AgeRoster }> = ({ data }) => {
  const [params, setParams] = useSearchParams();
  const get = (k: string) => params.get(k) || '';
  /** All URL changes of one action in one step. Only picking a group adds a Back step. */
  const go = (patch: Record<string, string>, push = false) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(patch)) {
          if (v) next.set(k, v);
          else next.delete(k);
        }
        return next;
      },
      { replace: !push }
    );

  const today = data.today;
  const date = isYmd(get('date')) ? get('date') : today;
  const cutoff = isYmd(get('cutoff')) ? get('cutoff') : date;
  const rule: EligibilityRule = get('rule') === 'calendar_year' ? 'calendar_year' : 'exact';
  const settings: CheckSettings = { name: get('name'), date, cutoff, rule };
  const group = AGE_CATEGORIES.includes(Number(get('group'))) ? Number(get('group')) : null;
  const pickGroup = (n: number | null) => go({ group: n === null ? '' : String(n) }, true);

  const result: Segregation<AgeRosterRow> = useMemo(() => segregate<AgeRosterRow>([...data.students, ...data.invalid], { today, cutoff, rule }), [data, today, cutoff, rule]);
  const [fixing, setFixing] = useState(false);

  const q = get('q').trim().toLowerCase();
  const level = get('level');
  const type = get('type');
  const coach = get('coach');
  const filtering = Boolean(q || level || type || coach);
  const match = (s: Student) =>
    (!q || `${studentName(s)} ${s.student_code || ''}`.toLowerCase().includes(q)) &&
    (!level || String(s.level) === level) &&
    (!type || s.batch_type === type) &&
    (!coach || (coach === 'none' ? !s.coach_id : s.coach_id === coach));

  const levels = sortLevels(new Set(result.valid.map((s) => s.level).filter((x): x is number => x !== null)));
  const types = [...new Map(result.valid.filter((s) => s.batch_type).map((s) => [s.batch_type!, s.batch_type_name || s.batch_type!]))];
  const coaches = [...new Map(result.valid.filter((s) => s.coach_id).map((s) => [s.coach_id!, displayCoachName(s.coach_name)]))].sort((a, b) => a[1].localeCompare(b[1]));
  const countOf = (n: number) => result.categories.find((c) => c.n === n)!.count;
  const showCutoffAge = cutoff !== today;

  return (
    <>
      <ConfigPanel
        value={settings}
        today={today}
        changed={Boolean(get('name') || get('date') || get('cutoff') || get('rule'))}
        onChange={(patch) => go(patch.rule === 'exact' ? { ...patch, rule: '' } : (patch as Record<string, string>))}
        onReset={() => go({ name: '', date: '', cutoff: '', rule: '' })}
      />

      <div className="grid gap-3 sm:grid-cols-3 mb-4">
        <StatCard label="Current students" value={result.total} />
        <StatCard label="With a valid date of birth" value={result.valid.length} />
        <StatCard
          label="Missing or invalid date of birth"
          value={result.invalid.length}
          tone="warning"
          hint={result.invalid.length ? <Button size="sm" onClick={() => setFixing(true)}>Show and fix</Button> : 'Nothing to fix'}
        />
      </div>

      {result.valid.length > 0 && (
        <ChartCard className="mb-4" title="Students per age group" subtitle="Each student at the youngest group they can play; the tooltip and table also give everyone eligible. Click a bar to list the group" live={['students', 'config']}
          table={{ columns: ['Group', 'Youngest group here', 'Everyone eligible'], rows: AGE_CATEGORIES.map((n) => [categoryLabel(n), result.valid.filter((s) => s.eligible_from === n).length, countOf(n)]) }}>
          <BarChart height={190} ariaLabel="Students per age group"
            data={AGE_CATEGORIES.map((n) => ({ label: `U${n}`, hint: `${categoryLabel(n)} · ${countOf(n)} eligible in all`, values: [result.valid.filter((s) => s.eligible_from === n).length] }))}
            series={[{ key: 'n', label: 'Students', color: C.accent }]} highlight={group === null ? undefined : AGE_CATEGORIES.indexOf(group)}
            onSelect={(i) => pickGroup(group === AGE_CATEGORIES[i] ? null : AGE_CATEGORIES[i])} />
          <div className="mt-4">
            <SegmentedBar ariaLabel="Dates of birth on file" parts={[
              { key: 'ok', label: 'Valid date of birth', value: result.valid.length, color: C.good },
              { key: 'bad', label: 'Missing or invalid', value: result.invalid.length, color: C.warning },
            ]} />
          </div>
        </ChartCard>
      )}

      <p className="text-sm text-fg mb-2" data-testid="check-summary">
        {settings.name && <strong className="font-semibold">{settings.name} · </strong>}
        {date !== today && `Played ${shortDateOf(date)} · `}
        Ages as on <strong className="font-semibold">{shortDateOf(cutoff)}</strong> · {RULE_LABEL[rule]}
      </p>

      {/* Phone: one list; computer: every group with its count */}
      <Select aria-label="Age group" className="sm:hidden! mb-3" value={group ?? ''} onChange={(e) => pickGroup(e.target.value ? Number(e.target.value) : null)}>
        <option value="">All age groups</option>
        {AGE_CATEGORIES.map((n) => <option key={n} value={n}>{categoryLabel(n)} ({countOf(n)})</option>)}
      </Select>
      <div role="group" aria-label="Age group" className="hidden sm:flex flex-wrap gap-1.5 mb-4">
        <GroupPill active={group === null} onClick={() => pickGroup(null)} label="All age groups" />
        {AGE_CATEGORIES.map((n) => <GroupPill key={n} active={group === n} onClick={() => pickGroup(n)} label={categoryLabel(n)} count={countOf(n)} />)}
      </div>

      <FilterBar>
        <SearchInput value={get('q')} onChange={(e) => go({ q: e.target.value })} placeholder="Search name or student ID" />
        <Select aria-label="Level" className="w-32" value={level} onChange={(e) => go({ level: e.target.value })}>
          <option value="">All levels</option>
          {levels.map((l) => <option key={l} value={l}>{levelLabel(l)}{removedMark(l)}</option>)}
        </Select>
        <Select aria-label="Class type" className="w-40" value={type} onChange={(e) => go({ type: e.target.value })}>
          <option value="">All class types</option>
          {types.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
        </Select>
        <Select aria-label="Coach" className="w-48" value={coach} onChange={(e) => go({ coach: e.target.value })}>
          <option value="">All coaches</option>
          <option value="none">No coach</option>
          {coaches.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </Select>
        {filtering && <Button size="sm" variant="ghost" onClick={() => go({ q: '', level: '', type: '', coach: '' })}>Clear filters</Button>}
      </FilterBar>

      {result.valid.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Cake className="w-5 h-5" />}
            title={result.total ? 'No student has a usable date of birth yet' : 'No current students'}
            message={result.total ? 'Add dates of birth in Contacts and the age groups appear here.' : undefined}
          />
        </Card>
      ) : group !== null ? (
        <OneGroup n={group} rows={result.valid.filter((s) => inCategory(s, group) && match(s))} total={countOf(group)} filtering={filtering} showCutoffAge={showCutoffAge} />
      ) : (
        <AllGroups valid={result.valid} match={match} filtering={filtering} showCutoffAge={showCutoffAge} onSeeAll={pickGroup} />
      )}

      <DobDrawer open={fixing} onClose={() => setFixing(false)} students={result.invalid} />
    </>
  );
};

const GroupPill: React.FC<{ active: boolean; onClick: () => void; label: string; count?: number }> = ({ active, onClick, label, count }) => (
  <button
    type="button"
    aria-pressed={active}
    onClick={onClick}
    className={cx(
      'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium cursor-pointer',
      active ? 'bg-primary border-primary text-on-primary' : 'bg-surface border-border text-fg hover:bg-surface-muted'
    )}
  >
    {label}
    {count !== undefined && <span className={cx('tabular-nums', active ? '' : 'text-fg-muted')}>{count}</span>}
  </button>
);

const OneGroup: React.FC<{ n: number; rows: Student[]; total: number; filtering: boolean; showCutoffAge: boolean }> = ({ n, rows, total, filtering, showCutoffAge }) => (
  <section aria-label={categoryLabel(n)}>
    <CardHeader
      title={categoryLabel(n)}
      subtitle={filtering ? `${rows.length} of ${total} eligible students match the filters` : `${total} eligible, younger students included`}
    />
    {rows.length ? (
      <StudentRows rows={rows} showCutoffAge={showCutoffAge} status={() => eligibleText(n)} />
    ) : (
      <Card><EmptyState compact title={total ? 'Nobody matches the filters' : `Nobody can play ${categoryLabel(n)} on this cutoff date`} /></Card>
    )}
  </section>
);

const AllGroups: React.FC<{
  valid: Student[];
  match: (s: Student) => boolean;
  filtering: boolean;
  showCutoffAge: boolean;
  onSeeAll: (n: number) => void;
}> = ({ valid, match, filtering, showCutoffAge, onSeeAll }) => {
  const { clusters, same, none } = clustersOf(valid);
  const shown = clusters.map((c) => ({ ...c, rows: c.newcomers.filter(match) })).filter((c) => !filtering || c.rows.length);
  const outside = none.filter(match);
  const seeAll = (n: number, total: number) => (
    <Button size="sm" variant="ghost" onClick={() => onSeeAll(n)} aria-label={`See all ${total} eligible for ${categoryLabel(n)}`}>See all {total}</Button>
  );
  if (filtering && !shown.length && !outside.length) return <Card><EmptyState compact title="Nobody matches the filters" /></Card>;
  return (
    <div className="space-y-4">
      {shown.map((c) =>
        c.newcomers.length ? (
          <section key={c.n} aria-label={c.label}>
            <CardHeader
              title={<>{c.label} <Badge tone="primary">{c.eligible} eligible</Badge></>}
              subtitle={`${c.newcomers.length} first ${c.newcomers.length === 1 ? 'qualifies' : 'qualify'} here${c.eligible > c.newcomers.length ? `; ${c.eligible - c.newcomers.length} younger can also play` : ''}`}
              action={seeAll(c.n, c.eligible)}
            />
            <StudentRows rows={c.rows} showCutoffAge={showCutoffAge} status={(s) => eligibleText(s.eligible_from)} />
          </section>
        ) : (
          <section key={c.n} aria-label={c.label} className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
            <p className="text-sm text-fg-muted">
              <span className="font-semibold text-fg">{c.label}</span>
              {c.eligible ? ` · ${c.eligible} eligible, nobody new at this age` : ' · nobody eligible'}
            </p>
            {c.eligible > 0 && seeAll(c.n, c.eligible)}
          </section>
        )
      )}
      {!filtering && same && (
        <p className="text-sm text-fg-muted">
          {same.from < 30 ? `${categoryLabel(same.from)} to Under 30` : 'Under 30'}: nobody new, the same {same.eligible} can play.
        </p>
      )}
      {outside.length > 0 && (
        <section aria-label="No age group">
          <CardHeader title="No age group" subtitle="30 or older on the cutoff date, or not born yet on it." />
          <StudentRows rows={outside} showCutoffAge={showCutoffAge} status={() => eligibleText(null)} />
        </section>
      )}
    </div>
  );
};
