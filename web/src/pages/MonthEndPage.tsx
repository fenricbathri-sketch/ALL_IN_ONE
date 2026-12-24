import React, { useCallback, useEffect, useState } from 'react';
import { useLatest } from '../lib/useLatest';
import { ForcePageButton } from '../features/forceDelete/ForcePageButton';
import { Link } from 'react-router-dom';
import { CalendarCheck, CheckCircle2, Circle } from 'lucide-react';
import { Alert, Badge, Button, Card, FilterBar, PageHeader, Skeleton, cx } from '../components/ui';
import { apiFetch } from '../lib/api';
import { useAuth } from '../app/AuthContext';
import { addMonths, MonthPicker, monthLabel, monthOf, todayISO } from '../features/schedule/shared';
import { C, ChartCard, Gauge, SegmentedBar, StatTile } from '../components/charts';
import { useLiveVersion } from '../lib/useLiveVersion';

/** APP-04: a count the server could not read is null (and its part is named in `unavailable`), never 0. */
type N = number | null;
interface Data { month: string; steps: Record<string, { done: boolean; at: string }> | null; counts: { pending: N; not_submitted: N; sessions: N; under_quota: N; over_quota: N; no_quota: N; on_hold?: N; open_absences?: N }; unavailable?: string[] }
const shown = (n: N | undefined) => (n === null || n === undefined ? '—' : n);

/** Month-end close (NAVIGATION.md): guided checklist; each step links to the page that does it; progress saved. */
export const MonthEndPage: React.FC = () => {
  const { settings } = useAuth();
  const [month, setMonth] = useState(addMonths(monthOf(todayISO()), -1));
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState('');
  // APP-03: only the newest request (and only the month picked) may change the screen; a late answer or failure is dropped
  const latest = useLatest();
  const [saving, setSaving] = useState('');
  const load = useCallback((quiet?: boolean) => {
    const mine = latest();
    if (quiet !== true) setD(null);
    apiFetch<Data>(`/api/month-end?month=${month}`)
      .then((r) => { if (!mine() || r.month !== month) return; setD(r); setError(''); })
      .catch((e) => { if (mine()) setError(e.message); });
  }, [month, latest]);
  useEffect(() => load(), [load]);
  // Live: counts follow attendance and schedule changes; ticks made by others show within one check
  useLiveVersion(() => load(true), ['attendance', 'schedule', 'fees']);

  const next = addMonths(month, 1);
  const NOT_READ = 'Could not be counted just now. Try again.';
  const c0 = d?.counts;
  const steps = d && c0
    ? [
        { key: 'approvals', title: 'Clear pending approvals', detail: c0.pending === null ? NOT_READ : `${c0.pending} request(s) of ${monthLabel(month)} still pending`, ok: c0.pending === 0, to: '/approvals' },
        { key: 'not_submitted', title: 'Review classes nobody submitted', detail: c0.not_submitted === null || c0.sessions === null ? NOT_READ : `${c0.not_submitted} of ${c0.sessions} scheduled classes have no attendance`, ok: c0.not_submitted === 0, to: '/approvals?tab=direct' },
        { key: 'absences', title: 'Decide owed classes (absences and holds)', detail: c0.open_absences === null || c0.on_hold === null ? NOT_READ : `${c0.open_absences ?? 0} open absence(s) and ${c0.on_hold ?? 0} on hold in ${monthLabel(month)} — reschedule, keep holding into next month, or cancel`, ok: (c0.open_absences ?? 0) === 0 && (c0.on_hold ?? 0) === 0 && c0.open_absences !== null && c0.on_hold !== null, to: '/schedule/attention?section=on_hold' },
        { key: 'quotas', title: 'Quota reconciliation', detail: c0.under_quota === null ? NOT_READ : `${c0.under_quota} under quota · ${c0.over_quota} over quota · ${c0.no_quota} without a quota`, ok: false, to: `/attendance` },
        ...(settings?.fees_module_enabled === false ? [] : [{ key: 'fees', title: 'Fees summary', detail: `Check collected and pending for ${monthLabel(month)}`, ok: false, to: '/fees' }]),
        { key: 'schedule', title: `Finalize ${monthLabel(next)}'s schedule`, detail: 'Activate / protect next month in Month Plans', ok: false, to: `/schedule/months?month=${next}` },
        { key: 'publish', title: `Publish ${monthLabel(next)}'s sessions and quotas`, detail: 'Month Plans → Publish sessions & quotas', ok: false, to: `/schedule/months?month=${next}` },
      ]
    : [];

  /** A tick is for the month on screen (never one picked while it was loading), one at a time. */
  const toggle = async (key: string, done: boolean) => {
    if (!d || d.month !== month || saving) return;
    setSaving(key);
    try {
      await apiFetch('/api/month-end', { method: 'PUT', body: { month: d.month, step: key, done } });
      load(true);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving('');
    }
  };

  return (
    <>
      <PageHeader
        title="Month-end close"
        icon={<CalendarCheck className="w-5 h-5" />}
        description="Close a month in six steps. Ticks are saved, so several people can share the work."
        actions={<ForcePageButton page="month_end" onDone={() => load()} what="Every month's month-end checklist (the ticked steps) goes for good. The counts on this page come from attendance and the schedule, which stay." />}
      />
      <FilterBar><MonthPicker value={month} onChange={setMonth} /></FilterBar>
      {error && <Alert tone="danger" className="mb-3">{error}</Alert>}
      {d && (d.unavailable?.length ?? 0) > 0 && (
        <Alert tone="warning" className="mb-3">
          <span className="mr-2">Some numbers could not be read just now; they show “—”. Nothing was changed.</span>
          <Button size="sm" onClick={() => load(true)}>Try again</Button>
        </Alert>
      )}
      {d && (() => {
        const ticks = d.steps;
        const doneN = ticks ? steps.filter((s) => ticks[s.key]?.done).length : 0;
        const c = d.counts;
        const attendanceKnown = c.sessions !== null && c.not_submitted !== null;
        const submitted = attendanceKnown ? Math.max(0, (c.sessions as number) - (c.not_submitted as number)) : null;
        const owedKnown = c.open_absences !== null && c.on_hold !== null;
        return (
          <div className="grid lg:grid-cols-3 gap-4 mb-4">
            <ChartCard title="Progress" subtitle={ticks ? `${doneN} of ${steps.length} steps ticked` : 'The ticks could not be read just now'} live={['attendance', 'schedule']}
              table={{ columns: ['Step', 'Done'], rows: steps.map((s) => [s.title, !ticks ? '—' : ticks[s.key]?.done ? 'Yes' : 'No']) }}>
              <div className="flex justify-center py-1">
                {ticks
                  ? <Gauge value={steps.length ? Math.round((100 * doneN) / steps.length) : 0} size={152} label="% closed" tone={doneN === steps.length ? 'good' : doneN >= steps.length / 2 ? 'warning' : 'critical'} />
                  : <div className="text-sm text-fg-muted py-10">Unavailable</div>}
              </div>
            </ChartCard>
            <ChartCard className="lg:col-span-2" title={`Attendance of ${monthLabel(month)}`} subtitle={c.sessions === null ? 'The classes could not be read just now' : `${c.sessions} scheduled classes`} live={['attendance']}
              table={{ columns: ['Group', 'Classes'], rows: [['Submitted', shown(submitted)], ['Not submitted', shown(c.not_submitted)], ['Requests pending', shown(c.pending)]] }}>
              {attendanceKnown
                ? <SegmentedBar tall ariaLabel="Classes submitted and not submitted" parts={[
                    { key: 'sub', label: 'Submitted', value: submitted as number, color: C.good },
                    { key: 'ns', label: 'Not submitted', value: c.not_submitted as number, color: C.critical },
                  ]} />
                : <div className="text-sm text-fg-muted">Submitted and not submitted: unavailable</div>}
              <div className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-3">
                <StatTile label="Pending requests" value={c.pending} tone={c.pending === null ? 'neutral' : c.pending ? 'warning' : 'good'} to="/approvals" />
                <StatTile label="Under quota" value={c.under_quota} to="/attendance" />
                <StatTile label="Extra classes" value={c.over_quota} tone={c.over_quota ? 'warning' : 'neutral'} to="/attendance" />
                <StatTile label="Owed classes" value={owedKnown ? (c.open_absences ?? 0) + (c.on_hold ?? 0) : null} to="/schedule/attention?section=on_hold" />
              </div>
            </ChartCard>
          </div>
        );
      })()}
      {!d ? <Card><Skeleton lines={6} /></Card> : (
        <ol className="space-y-2">
          {steps.map((s, i) => {
            const done = Boolean(d.steps?.[s.key]?.done);
            // APP-04: ticks unknown → no tick button (a press would act on a guess)
            return (
              <li key={s.key}>
                <Card className={cx('flex flex-wrap items-center gap-3', done && 'opacity-75')}>
                  <button onClick={() => toggle(s.key, !done)} disabled={!d.steps || saving !== ''} aria-label={!d.steps ? 'Tick unavailable' : done ? 'Mark not done' : 'Mark done'} className={d.steps ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'}>
                    {done ? <CheckCircle2 className="w-6 h-6 text-success-600" /> : <Circle className="w-6 h-6 text-fg-subtle" />}
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold text-fg">{i + 1}. {s.title}</div>
                    <div className="text-xs text-fg-muted">{s.detail}</div>
                  </div>
                  {s.ok && <Badge tone="success">Nothing left</Badge>}
                  <Link to={s.to}><Button size="sm">Open</Button></Link>
                </Card>
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
};
