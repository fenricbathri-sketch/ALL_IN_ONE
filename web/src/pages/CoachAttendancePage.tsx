/**
 * Coaches → Coach attendance (Group K, docs/features/10 §4 item 1.6). Admin / Super Admin, no PIN (CQ2): schedule and
 * attendance only, no contact or money data.
 *  - no coach picked: every coach's numbers for a month;
 *  - a coach picked: weekly / monthly periods, KPI cards (the percentage opens the breakdown drawer), the monthly
 *    performance summary, the class list with verify, and the complete history month by month.
 * The coach, mode, month and week live in the URL, so Back and reload keep them.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarCheck, ChevronLeft, ChevronRight } from 'lucide-react';
import { Alert, Badge, Button, Card, CardHeader, Column, EmptyState, FilterBar, PageHeader, PercentBadge, PercentFigure, RefreshButton, Select, Skeleton, Table, Tabs } from '../components/ui';
import {
  academyToday, addDaysYmd, addMonths, classDistribution, formatPct, heldCount, inRange, isMonth, isYmd, monthLabelOf,
  monthOfWeek, rangeLabelOf, summarize, weekBreakdown, weekRange,
} from '../../shared/coachAttendance';
import { displayCoachName } from '../../shared/names';
import { levelCode, sortLevels } from '../../shared/levels';
import { ratioPercent } from '../../shared/percentScale';
import { listCoachProfiles } from '../lib/coaches';
import { refreshLiveVersion, useLiveVersion } from '../lib/useLiveVersion';
import type { CoachProfile } from '../types';
import { useCoaches, CoachOption } from '../features/schedule/lookups';
import { MonthPicker } from '../features/schedule/shared';
import { useBatchTypes } from '../features/academy/batchTypes';
import { coachAtt, CoachAttRow, CoachOverview, CoachPeriod } from '../features/coachAttendance/api';
import { ClassRows } from '../features/coachAttendance/ClassRows';
import { BreakdownDrawer } from '../features/coachAttendance/BreakdownDrawer';
import { KpiCards, PerformancePanel } from '../features/coachAttendance/panels';
import { MetricsInline, MetricsPanel, TotalInline } from '../features/coachAttendance/Metrics';
import { BarChart, C, ChartCard, KpiRow, StatTile, slot } from '../components/charts';

type Mode = 'weekly' | 'monthly';

/**
 * One answer per key. A new key clears the old answer (skeleton); a reload keeps it on screen. An answer that is no
 * longer the newest request (or older than a local change) is ignored.
 */
function useLoad<T>(key: string | null, fetcher: () => Promise<T>) {
  const [state, setState] = useState<{ key: string | null; data: T | null; error: string }>({ key: null, data: null, error: '' });
  const seq = useRef(0);
  const latest = useRef(fetcher);
  latest.current = fetcher;
  const reload = useCallback(() => {
    if (key === null) return;
    const mine = ++seq.current;
    return latest.current()
      .then((data) => mine === seq.current && setState({ key, data, error: '' }))
      .catch((e) => mine === seq.current && setState((s) => ({ key, data: s.key === key ? s.data : null, error: e.message })));
  }, [key]);
  useEffect(() => {
    void reload();
  }, [reload]);
  const mine = state.key === key;
  // Only an answer already on screen can be patched; a period still loading must not be thrown away.
  const holding = useRef(false);
  holding.current = mine && state.data !== null;
  const patch = useCallback((fn: (data: T) => T) => {
    if (!holding.current) return;
    seq.current++;
    setState((s) => (s.data === null ? s : { ...s, data: fn(s.data) }));
  }, []);
  return { data: mine ? state.data : null, error: mine ? state.error : '', reload, patch };
}

/** The period with one class replaced, and its numbers worked out again (the same shared formulas as the server). */
function withRecord(p: CoachPeriod, record: CoachAttRow, typeOrder: string[]): CoachPeriod {
  if (!p.rows.some((r) => r.id === record.id)) return p;
  const rows = p.rows.map((r) => (r.id === record.id ? { ...r, ...record } : r));
  return {
    ...p,
    rows,
    summary: summarize(rows),
    weeks: p.period.month ? weekBreakdown(rows, p.period.month) : null,
    distribution: classDistribution(rows, typeOrder),
  };
}

export const CoachAttendancePage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const today = academyToday();
  const coachId = params.get('coach') || '';
  const mode: Mode = params.get('mode') === 'weekly' ? 'weekly' : 'monthly';
  const monthParam = params.get('month');
  const month = isMonth(monthParam) ? monthParam : today.slice(0, 7);
  const weekParam = params.get('week');
  const week = weekRange(isYmd(weekParam) ? weekParam : today);
  const shownMonth = mode === 'weekly' ? monthOfWeek(week.from) : month;

  /** All URL changes of one click in one step (separate setters would overwrite each other). */
  const go = (patch: { coach?: string; mode?: Mode; month?: string; week?: string }) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [k, v] of Object.entries(patch)) {
        if (!v || (k === 'mode' && v === 'monthly')) next.delete(k);
        else next.set(k, v);
      }
      return next;
    });

  const coaches = useCoaches();
  const sortedCoaches = [...coaches].sort((a, b) => Number(b.active) - Number(a.active) || (a.full_name || '').localeCompare(b.full_name || ''));

  return (
    <>
      <PageHeader
        title="Coach attendance"
        icon={<CalendarCheck className="w-5 h-5" />}
        description="Every coach's classes, month by month. A student's absence never marks a coach absent — you confirm it."
        actions={
          <div className="flex flex-wrap items-center gap-2">
          <RefreshButton size="md" />
          <Select id="coach-select" aria-label="Coach" className="w-64" value={coachId} onChange={(e) => go({ coach: e.target.value })}>
            <option value="">All coaches</option>
            {coachId && !coaches.some((c) => c.profile_id === coachId) && <option value={coachId}>Selected coach</option>}
            {sortedCoaches.map((c) => (
              <option key={c.profile_id} value={c.profile_id}>{displayCoachName(c.full_name, c.name_keep_exact)}{c.active ? '' : ' (inactive)'}</option>
            ))}
          </Select>
          </div>
        }
      />
      {coachId ? (
        <CoachView key={coachId} coachId={coachId} info={coaches.find((c) => c.profile_id === coachId)} today={today} mode={mode} month={shownMonth} week={week} go={go} />
      ) : (
        <AllCoaches month={shownMonth} onMonth={(m) => go({ month: m, mode: 'monthly' })} onPick={(id) => go({ coach: id, month: shownMonth, mode: 'monthly' })} />
      )}
    </>
  );
};

const ErrorBox: React.FC<{ message: string; retry: () => void }> = ({ message, retry }) => (
  <Alert tone="danger" className="mb-3">
    {message} <Button size="sm" className="ml-2" onClick={retry}>Try again</Button>
  </Alert>
);

const AllCoaches: React.FC<{ month: string; onMonth: (m: string) => void; onPick: (id: string) => void }> = ({ month, onMonth, onPick }) => {
  const { data, error, reload } = useLoad<CoachOverview>(month, () => coachAtt.overview(month));
  useLiveVersion(reload, ['coach_attendance', 'schedule', 'sessions', 'attendance']);
  const columns: Column<CoachOverview['coaches'][number]>[] = [
    { key: 'name', header: 'Coach', sortValue: (c) => c.name, render: (c) => <button type="button" className="font-medium text-primary-700 hover:underline cursor-pointer" onClick={() => onPick(c.coach_id)}>{displayCoachName(c.name)}</button> },
    // BREAK_HANDOVER Part 6.2: absolute (own classes only, scale colour) + additional, and the total against the baseline
    { key: 'pct', header: 'Attendance', align: 'right', sortValue: (c) => c.summary.attendance_pct, render: (c) => (c.metrics ? <MetricsInline metrics={c.metrics} /> : <PercentBadge pct={c.summary.attendance_pct} />) },
    { key: 'total', header: 'Total', align: 'right', sortValue: (c) => c.metrics?.total_pct ?? -1, render: (c) => <TotalInline metrics={c.metrics} /> },
    { key: 'reg', header: 'Scheduled (regular)', align: 'right', sortValue: (c) => c.summary.S_reg, render: (c) => c.summary.S_reg },
    { key: 'done', header: 'Conducted', align: 'right', sortValue: (c) => c.summary.total_conducted, render: (c) => c.summary.total_conducted },
    { key: 'extra', header: 'Extra', align: 'right', sortValue: (c) => c.summary.E_total, render: (c) => (c.summary.E_total ? `+${c.summary.E_total}` : '—') },
    { key: 'absent', header: 'Absent', align: 'right', sortValue: (c) => c.summary.A_reg, render: (c) => c.summary.A_reg },
    { key: 'pending', header: 'Pending', align: 'right', sortValue: (c) => c.summary.U_reg, render: (c) => c.summary.U_reg },
    { key: 'cancelled', header: 'Cancelled', align: 'right', sortValue: (c) => c.summary.C_reg, render: (c) => c.summary.C_reg },
  ];
  return (
    <>
      <FilterBar>
        <MonthPicker value={month} onChange={onMonth} />
      </FilterBar>
      {error && <ErrorBox message={error} retry={reload} />}
      {data && data.coaches.length > 0 && <OverviewCharts data={data} month={month} onPick={onPick} />}
      {!data ? (!error && <Card><Skeleton lines={6} /></Card>) : (
        <Table
          columns={columns}
          rows={data.coaches}
          rowKey={(c) => c.coach_id}
          empty={<Card><EmptyState icon={<CalendarCheck className="w-5 h-5" />} title={`No classes in ${monthLabelOf(month)}`} message="Classes appear here once the month's schedule is published." /></Card>}
        />
      )}
    </>
  );
};

const CoachView: React.FC<{
  coachId: string;
  info: CoachOption | undefined;
  today: string;
  mode: Mode;
  /** The month the summary panel shows (in weekly mode: the month holding most of the week). */
  month: string;
  week: { from: string; to: string };
  go: (p: { mode?: Mode; month?: string; week?: string }) => void;
}> = ({ coachId, info, today, mode, month, week, go }) => {
  const types = useBatchTypes();
  const typeOrder = types.all.map((b) => b.code);
  const monthData = useLoad<CoachPeriod>(`${coachId}:${month}`, () => coachAtt.month(coachId, month));
  const weekData = useLoad<CoachPeriod>(mode === 'weekly' ? `${coachId}:${week.from}` : null, () => coachAtt.range(coachId, week.from, week.to));
  const months = useLoad<{ current: string; months: string[] }>(coachId, () => coachAtt.months(coachId));
  const [drawer, setDrawer] = useState<'period' | 'month' | null>(null);
  const [list, setList] = useState<'period' | 'history'>('period');
  const reloadAll = () => Promise.all([monthData.reload(), weekData.reload(), months.reload()]);
  useLiveVersion(reloadAll, ['coach_attendance', 'schedule', 'sessions', 'attendance']);

  const [profile, setProfile] = useState<CoachProfile | null>(null);
  useEffect(() => {
    listCoachProfiles().then((l) => setProfile(l.find((p) => p.user_id === coachId) || null)).catch(() => setProfile(null));
  }, [coachId]);

  const onVerified = (record: CoachAttRow) => {
    monthData.patch((d) => withRecord(d, record, typeOrder));
    weekData.patch((d) => withRecord(d, record, typeOrder));
    refreshLiveVersion();
  };

  const m = monthData.data;
  const period = mode === 'weekly' ? weekData.data : m;
  const periodLabel = mode === 'weekly' ? rangeLabelOf(week.from, week.to) : monthLabelOf(month);
  const name = displayCoachName(info?.full_name || period?.coach.name || m?.coach.name || '', info?.name_keep_exact);
  const error = monthData.error || weekData.error;

  const step = (n: number) => (mode === 'weekly' ? go({ week: addDaysYmd(week.from, 7 * n) }) : go({ month: addMonths(month, n) }));
  const thisWeek = weekRange(today).from;
  const lastWeek = addDaysYmd(thisWeek, -7);
  const thisMonth = today.slice(0, 7);
  const lastMonth = addMonths(thisMonth, -1);
  const quick: [string, boolean, () => void][] = [
    ['Current week', mode === 'weekly' && week.from === thisWeek, () => go({ mode: 'weekly', week: thisWeek })],
    ['Previous week', mode === 'weekly' && week.from === lastWeek, () => go({ mode: 'weekly', week: lastWeek })],
    ['Current month', mode === 'monthly' && month === thisMonth, () => go({ mode: 'monthly', month: thisMonth })],
    ['Previous month', mode === 'monthly' && month === lastMonth, () => go({ mode: 'monthly', month: lastMonth })],
  ];
  const pickable = [...new Set([month, ...(months.data?.months || [])])].sort().reverse();

  let weekCard: { value: number | string; hint: string } = { value: '—', hint: '' };
  if (mode === 'weekly' && period) weekCard = { value: heldCount(period.summary), hint: periodLabel };
  else if (m && month === thisMonth) {
    const w = weekRange(today);
    weekCard = { value: heldCount(summarize(m.rows.filter((r) => inRange(r.class_date, w.from, w.to)))), hint: 'This week, within this month' };
  } else if (m?.weeks?.length) {
    weekCard = { value: Math.round((heldCount(m.summary) / m.weeks.length) * 10) / 10, hint: 'Average per week' };
  }

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-fg">{name || 'Coach'}</h2>
          <p className="text-sm text-fg-muted">
            {[
              info?.levels.length ? `Teaches ${sortLevels(info.levels.map((l) => l.level)).map(levelCode).join(', ')}` : '',
              profile?.specialization || '',
              profile?.experience || '',
            ].filter(Boolean).join(' · ') || 'No coaching details yet'}
          </p>
        </div>
        {info && <Badge tone={info.active ? 'success' : 'neutral'}>{info.active ? 'Active coach' : 'Inactive coach'}</Badge>}
      </Card>

      <Card className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Period type" className="inline-flex gap-1">
            {(['weekly', 'monthly'] as Mode[]).map((x) => (
              <Button key={x} size="sm" variant={mode === x ? 'primary' : 'secondary'} aria-pressed={mode === x}
                onClick={() => go(x === 'weekly' ? { mode: x, week: month === thisMonth ? thisWeek : weekRange(`${month}-04`).from } : { mode: x, month })}>
                {x === 'weekly' ? 'Weekly' : 'Monthly'}
              </Button>
            ))}
          </div>
          {quick.map(([label, active, run]) => (
            <Button key={label} size="sm" variant="ghost" aria-pressed={active} className={active ? 'bg-surface-muted' : ''} onClick={run}>{label}</Button>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Button size="sm" icon={<ChevronLeft className="w-4 h-4" />} onClick={() => step(-1)}>Previous</Button>
            <span className="text-sm font-semibold text-fg" data-testid="period-label">{periodLabel}</span>
            <Button size="sm" onClick={() => step(1)}>Next <ChevronRight className="w-4 h-4" /></Button>
          </div>
          <label className="flex items-center gap-2 text-xs text-fg-muted">
            Month history
            <Select className="w-44" value={month} onChange={(e) => go({ mode: 'monthly', month: e.target.value })}>
              {pickable.map((x) => <option key={x} value={x}>{monthLabelOf(x)}</option>)}
            </Select>
          </label>
        </div>
      </Card>

      {error && <ErrorBox message={error} retry={reloadAll} />}
      {!period || !m ? (!error && <Card><Skeleton lines={8} /></Card>) : (
        <>
          {period.frozen && <Alert tone="info">A past month's records are kept as they were. Verifying a class still works.</Alert>}
          {m.metrics && (
            <section aria-label={`Attendance numbers · ${monthLabelOf(month)}`} className="space-y-1.5">
              {mode === 'weekly' && <h3 className="text-xs font-semibold text-fg-muted">{monthLabelOf(month)}</h3>}
              <MetricsPanel metrics={m.metrics} covers={m.covers} />
            </section>
          )}
          <KpiCards
            summary={period.summary}
            week={weekCard}
            month={{ value: heldCount(m.summary), hint: monthLabelOf(month) }}
            onBreakdown={() => setDrawer('period')}
          />
          <PerformancePanel month={month} summary={m.summary} weeks={m.weeks || []} distribution={m.distribution} onBreakdown={() => setDrawer('month')} />
          <Card>
            <Tabs<'period' | 'history'>
              value={list}
              onChange={setList}
              tabs={[{ id: 'period', label: `Classes · ${periodLabel}` }, { id: 'history', label: 'Complete history' }]}
            />
            {list === 'period' ? (
              <ClassRows rows={period.rows} today={today} onVerified={onVerified} empty="No classes in this period" />
            ) : (
              <History coachId={coachId} months={(months.data?.months || []).filter((x) => x <= thisMonth)} today={today} onVerified={onVerified} />
            )}
          </Card>
          <BreakdownDrawer
            open={drawer !== null}
            onClose={() => setDrawer(null)}
            coachName={name}
            periodLabel={drawer === 'month' ? monthLabelOf(month) : periodLabel}
            rows={drawer === 'month' ? m.rows : period.rows}
            today={today}
            onVerified={onVerified}
          />
        </>
      )}
    </div>
  );
};

/** Every month up to this one, newest first, one more at a time. */
const History: React.FC<{ coachId: string; months: string[]; today: string; onVerified: (r: CoachAttRow) => void }> = ({ coachId, months, today, onVerified }) => {
  const [shown, setShown] = useState(1);
  if (!months.length) return <EmptyState compact title="No history yet" />;
  return (
    <div className="space-y-5">
      {months.slice(0, shown).map((m) => (
        <HistoryMonth key={m} coachId={coachId} month={m} today={today} onVerified={onVerified} />
      ))}
      {shown < months.length && (
        <Button onClick={() => setShown(shown + 1)}>Show {monthLabelOf(months[shown])}</Button>
      )}
    </div>
  );
};

const HistoryMonth: React.FC<{ coachId: string; month: string; today: string; onVerified: (r: CoachAttRow) => void }> = ({ coachId, month, today, onVerified }) => {
  const types = useBatchTypes();
  const typeOrder = types.all.map((b) => b.code);
  const { data, error, reload, patch } = useLoad<CoachPeriod>(`${coachId}:${month}`, () => coachAtt.month(coachId, month));
  useLiveVersion(reload, ['coach_attendance']);
  const s = data?.summary;
  return (
    <section aria-label={monthLabelOf(month)}>
      <CardHeader
        title={monthLabelOf(month)}
        subtitle={s ? <><PercentBadge pct={s.attendance_pct}>{formatPct(s.attendance_pct)}</PercentBadge>{` attendance · ${s.S_reg} regular · ${s.P_reg} present · ${s.A_reg} absent · ${s.U_reg} pending${s.E_total ? ` · +${s.E_total} extra` : ''}`}</> : undefined}
      />
      {error && <ErrorBox message={error} retry={reload} />}
      {!data ? (!error && <Skeleton lines={3} />) : (
        <ClassRows rows={data.rows} today={today} empty="No classes" onVerified={(r) => { patch((d) => withRecord(d, r, typeOrder)); onVerified(r); }} />
      )}
    </section>
  );
};

/** All coaches, one month (UI_REDESIGN_PROMPT.md section 6): totals as tiles, and every coach's classes by status. */
const OverviewCharts: React.FC<{ data: CoachOverview; month: string; onPick: (id: string) => void }> = ({ data, month, onPick }) => {
  const t = data.coaches.reduce(
    (a, c) => ({ reg: a.reg + c.summary.S_reg, p: a.p + c.summary.P_reg, ab: a.ab + c.summary.A_reg, u: a.u + c.summary.U_reg, e: a.e + c.summary.E_conducted }),
    { reg: 0, p: 0, ab: 0, u: 0, e: 0 }
  );
  const decided = t.p + t.ab;
  const sorted = [...data.coaches].sort((a, b) => b.summary.S_reg + b.summary.E_total - (a.summary.S_reg + a.summary.E_total));
  return (
    <div className="space-y-4 mb-4">
      <KpiRow className="xl:grid-cols-4">
        <StatTile label="Regular classes" value={t.reg} hint={monthLabelOf(month)} />
        <Card padded={false}><PercentFigure className="p-4" size="md" label="Attendance" pct={ratioPercent(t.p, decided)} fraction={`${t.p} present of ${decided} decided`} /></Card>
        <StatTile label="Absent" value={t.ab} tone={t.ab ? 'critical' : 'neutral'} />
        <StatTile label="Pending" value={t.u} hint={`+${t.e} extra classes held`} />
      </KpiRow>
      <ChartCard title={`Every coach · ${monthLabelOf(month)}`} subtitle="Regular classes by status, plus extra classes held · click a coach to open them" live={['coach_attendance', 'schedule', 'attendance']}
        table={{ columns: ['Coach', 'Present', 'Absent', 'Pending', 'Extra held'], rows: sorted.map((c) => [displayCoachName(c.name), c.summary.P_reg, c.summary.A_reg, c.summary.U_reg, c.summary.E_conducted]) }}>
        <BarChart
          horizontal
          stacked
          endLabels
          data={sorted.map((c) => ({ label: displayCoachName(c.name), values: [c.summary.P_reg, c.summary.A_reg, c.summary.U_reg, c.summary.E_conducted] }))}
          series={[{ key: 'p', label: 'Present', color: C.good }, { key: 'a', label: 'Absent', color: C.critical }, { key: 'u', label: 'Pending', color: C.muted }, { key: 'e', label: 'Extra held', color: slot(0) }]}
          ariaLabel="Classes per coach by status"
          onSelect={(i) => onPick(sorted[i].coach_id)}
        />
      </ChartCard>
    </div>
  );
};
