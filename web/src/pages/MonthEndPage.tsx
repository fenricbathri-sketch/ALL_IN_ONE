import React, { useCallback, useEffect, useState } from 'react';
import { ForcePageButton } from '../features/forceDelete/ForcePageButton';
import { Link } from 'react-router-dom';
import { CalendarCheck, CheckCircle2, Circle } from 'lucide-react';
import { Alert, Badge, Button, Card, FilterBar, PageHeader, Skeleton, cx } from '../components/ui';
import { apiFetch } from '../lib/api';
import { useAuth } from '../app/AuthContext';
import { addMonths, MonthPicker, monthLabel, monthOf, todayISO } from '../features/schedule/shared';
import { C, ChartCard, Gauge, SegmentedBar, StatTile } from '../components/charts';
import { useLiveVersion } from '../lib/useLiveVersion';

interface Data { month: string; steps: Record<string, { done: boolean; at: string }>; counts: { pending: number; not_submitted: number; sessions: number; under_quota: number; over_quota: number; no_quota: number; on_hold?: number; open_absences?: number } }

/** Month-end close (NAVIGATION.md): guided checklist; each step links to the page that does it; progress saved. */
export const MonthEndPage: React.FC = () => {
  const { settings } = useAuth();
  const [month, setMonth] = useState(addMonths(monthOf(todayISO()), -1));
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const load = useCallback((quiet?: boolean) => {
    if (quiet !== true) setD(null);
    apiFetch<Data>(`/api/month-end?month=${month}`).then(setD).catch((e) => setError(e.message));
  }, [month]);
  useEffect(() => load(), [load]);
  // Live: counts follow attendance and schedule changes; ticks made by others show within one check
  useLiveVersion(() => load(true), ['attendance', 'schedule', 'fees']);

  const next = addMonths(month, 1);
  const steps = d
    ? [
        { key: 'approvals', title: 'Clear pending approvals', detail: `${d.counts.pending} request(s) of ${monthLabel(month)} still pending`, ok: d.counts.pending === 0, to: '/approvals' },
        { key: 'not_submitted', title: 'Review classes nobody submitted', detail: `${d.counts.not_submitted} of ${d.counts.sessions} scheduled classes have no attendance`, ok: d.counts.not_submitted === 0, to: '/approvals?tab=direct' },
        { key: 'absences', title: 'Decide owed classes (absences and holds)', detail: `${d.counts.open_absences ?? 0} open absence(s) and ${d.counts.on_hold ?? 0} on hold in ${monthLabel(month)} — reschedule, keep holding into next month, or cancel`, ok: !(d.counts.open_absences || d.counts.on_hold), to: '/schedule/attention?section=on_hold' },
        { key: 'quotas', title: 'Quota reconciliation', detail: `${d.counts.under_quota} under quota · ${d.counts.over_quota} over quota · ${d.counts.no_quota} without a quota`, ok: false, to: `/attendance` },
        ...(settings?.fees_module_enabled === false ? [] : [{ key: 'fees', title: 'Fees summary', detail: `Check collected and pending for ${monthLabel(month)}`, ok: false, to: '/fees' }]),
        { key: 'schedule', title: `Finalize ${monthLabel(next)}'s schedule`, detail: 'Activate / protect next month in Month Plans', ok: false, to: `/schedule/months?month=${next}` },
        { key: 'publish', title: `Publish ${monthLabel(next)}'s sessions and quotas`, detail: 'Month Plans → Publish sessions & quotas', ok: false, to: `/schedule/months?month=${next}` },
      ]
    : [];

  const toggle = async (key: string, done: boolean) => {
    try {
      await apiFetch('/api/month-end', { method: 'PUT', body: { month, step: key, done } });
      load(true);
    } catch (e: any) {
      setError(e.message);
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
      {d && (() => {
        const doneN = steps.filter((s) => d.steps[s.key]?.done).length;
        const c = d.counts;
        const submitted = Math.max(0, c.sessions - c.not_submitted);
        return (
          <div className="grid lg:grid-cols-3 gap-4 mb-4">
            <ChartCard title="Progress" subtitle={`${doneN} of ${steps.length} steps ticked`} live={['attendance', 'schedule']}
              table={{ columns: ['Step', 'Done'], rows: steps.map((s) => [s.title, d.steps[s.key]?.done ? 'Yes' : 'No']) }}>
              <div className="flex justify-center py-1">
                <Gauge value={steps.length ? Math.round((100 * doneN) / steps.length) : 0} size={152} label="% closed" tone={doneN === steps.length ? 'good' : doneN >= steps.length / 2 ? 'warning' : 'critical'} />
              </div>
            </ChartCard>
            <ChartCard className="lg:col-span-2" title={`Attendance of ${monthLabel(month)}`} subtitle={`${c.sessions} scheduled classes`} live={['attendance']}
              table={{ columns: ['Group', 'Classes'], rows: [['Submitted', submitted], ['Not submitted', c.not_submitted], ['Requests pending', c.pending]] }}>
              <SegmentedBar tall ariaLabel="Classes submitted and not submitted" parts={[
                { key: 'sub', label: 'Submitted', value: submitted, color: C.good },
                { key: 'ns', label: 'Not submitted', value: c.not_submitted, color: C.critical },
              ]} />
              <div className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-3">
                <StatTile label="Pending requests" value={c.pending} tone={c.pending ? 'warning' : 'good'} to="/approvals" />
                <StatTile label="Under quota" value={c.under_quota} to="/attendance" />
                <StatTile label="Over quota" value={c.over_quota} tone={c.over_quota ? 'warning' : 'neutral'} to="/attendance" />
                <StatTile label="Owed classes" value={(c.open_absences ?? 0) + (c.on_hold ?? 0)} to="/schedule/attention?section=on_hold" />
              </div>
            </ChartCard>
          </div>
        );
      })()}
      {!d ? <Card><Skeleton lines={6} /></Card> : (
        <ol className="space-y-2">
          {steps.map((s, i) => {
            const done = Boolean(d.steps[s.key]?.done);
            return (
              <li key={s.key}>
                <Card className={cx('flex flex-wrap items-center gap-3', done && 'opacity-75')}>
                  <button onClick={() => toggle(s.key, !done)} aria-label={done ? 'Mark not done' : 'Mark done'} className="cursor-pointer">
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
