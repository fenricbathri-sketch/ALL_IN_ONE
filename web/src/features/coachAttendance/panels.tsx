/** The KPI cards, the Monthly Performance Summary (brief 1.6 A and C) and the clickable percentage they share. */
import React from 'react';
import { CalendarCheck, CalendarDays, CircleSlash, Clock, ListChecks, UserCheck, UserX } from 'lucide-react';
import { Card, CardHeader, Column, EmptyState, ProgressBar, StatCard, Table, cx } from '../../components/ui';
import { BarChart, C, ChartCard, slot } from '../../components/charts';
import { percentColor } from '../../../shared/percentScale';
import {
  CoachAttendanceSummary, DistributionBucket, WeekSummary, formatPct, heldCount, monthLabelOf, rangeLabelOf,
} from '../../../shared/coachAttendance';

/** The attendance percentage as a button: "90%" + "View breakdown". */
export const PctButton: React.FC<{ summary: CoachAttendanceSummary; onClick: () => void; large?: boolean }> = ({ summary, onClick, large }) => (
  <button
    type="button"
    onClick={onClick}
    data-testid="attendance-pct"
    title="View breakdown"
    aria-label={`Attendance ${formatPct(summary.attendance_pct)}. View breakdown`}
    className="group inline-flex flex-col items-start rounded-md cursor-pointer text-left"
  >
    <span className={cx('font-semibold tabular-nums underline decoration-dotted decoration-2 underline-offset-4 group-hover:opacity-80', large ? 'text-3xl' : 'text-2xl')}
      style={{ color: percentColor(summary.attendance_pct).ink }}>
      {formatPct(summary.attendance_pct)}
    </span>
    <span className="mt-0.5 text-xs text-primary-700 group-hover:underline">View breakdown</span>
  </button>
);

export const KpiCards: React.FC<{
  summary: CoachAttendanceSummary;
  week: { value: number | string; hint: string };
  month: { value: number; hint: string };
  onBreakdown: () => void;
}> = ({ summary: s, week, month, onBreakdown }) => (
  <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
    <Card className="col-span-2 md:col-span-1" data-testid="kpi-attendance">
      <div className="text-xs font-medium text-fg-muted">Attendance</div>
      <div className="mt-1"><PctButton summary={s} onClick={onBreakdown} large /></div>
    </Card>
    <StatCard label="Scheduled (regular)" value={s.S_reg} icon={<ListChecks className="w-3.5 h-3.5" />} />
    <StatCard label="Conducted (regular)" value={s.P_reg} hint={s.E_conducted ? `+${s.E_conducted} Extra` : undefined} icon={<CalendarCheck className="w-3.5 h-3.5" />} />
    <StatCard label="Total attended" value={s.total_conducted} hint={`${s.P_reg} regular + ${s.E_conducted} extra`} icon={<UserCheck className="w-3.5 h-3.5" />} tone="success" />
    <StatCard label="Absent / Leave" value={s.A_reg} hint={`${s.leave_days} leave day${s.leave_days === 1 ? '' : 's'}`} icon={<UserX className="w-3.5 h-3.5" />} tone="danger" />
    <StatCard label="Pending / unconfirmed" value={s.U_reg} icon={<Clock className="w-3.5 h-3.5" />} tone="warning" />
    <StatCard label="Cancelled" value={s.C_reg} hint={s.E_cancelled ? `+${s.E_cancelled} extra cancelled` : undefined} icon={<CircleSlash className="w-3.5 h-3.5" />} />
    <StatCard label="Weekly class count" value={week.value} hint={week.hint} icon={<CalendarDays className="w-3.5 h-3.5" />} />
    <StatCard label="Monthly class count" value={month.value} hint={month.hint} icon={<CalendarDays className="w-3.5 h-3.5" />} />
  </div>
);

const Distribution: React.FC<{ title: string; items: DistributionBucket[]; total: number }> = ({ title, items, total }) => (
  <div>
    <h4 className="text-xs font-medium text-fg-muted mb-2">{title}</h4>
    {items.length === 0 ? <p className="text-sm text-fg-muted">No classes.</p> : (
      <ul className="space-y-2">
        {items.map((b) => (
          <li key={b.key}>
            <div className="flex flex-wrap justify-between gap-x-3 text-sm">
              <span className="text-fg">{b.label}</span>
              <span className="text-xs text-fg-muted tabular-nums">
                {b.scheduled} class{b.scheduled === 1 ? '' : 'es'}{b.extra ? ` (${b.extra} extra)` : ''} · {b.conducted} conducted
              </span>
            </div>
            <ProgressBar value={b.scheduled} max={total || 1} label={`${b.label}: ${b.scheduled} of ${total} classes`} />
          </li>
        ))}
      </ul>
    )}
  </div>
);

export const PerformancePanel: React.FC<{
  month: string;
  summary: CoachAttendanceSummary;
  weeks: WeekSummary[];
  distribution: { byType: DistributionBucket[]; byLevel: DistributionBucket[] };
  onBreakdown: () => void;
}> = ({ month, summary: s, weeks, distribution, onBreakdown }) => {
  const columns: Column<WeekSummary>[] = [
    { key: 'week', header: 'Week', render: (w) => <span><span className="font-medium">Week {w.week}</span><span className="ml-2 text-xs text-fg-muted">{rangeLabelOf(w.from, w.to).replace(/, \d{4}$/, '')}</span></span> },
    { key: 'reg', header: 'Regular', align: 'right', render: (w) => w.summary.S_reg },
    { key: 'present', header: 'Present', align: 'right', render: (w) => w.summary.P_reg },
    { key: 'absent', header: 'Absent', align: 'right', render: (w) => w.summary.A_reg },
    { key: 'pending', header: 'Pending', align: 'right', render: (w) => w.summary.U_reg },
    { key: 'extra', header: 'Extra', align: 'right', render: (w) => (w.summary.E_total ? `+${w.summary.E_total}` : '—') },
    { key: 'pct', header: 'Attendance', align: 'right', render: (w) => <span className="font-semibold tabular-nums" style={{ color: percentColor(w.summary.attendance_pct).ink }}>{formatPct(w.summary.attendance_pct)}</span> },
  ];
  const held = heldCount(s);
  return (
    <Card data-testid="performance-panel">
      <CardHeader title={`Monthly performance · ${monthLabelOf(month)}`} subtitle="Regular and extra classes are counted separately; only regular ones make the percentage." />
      {s.classes === 0 ? <EmptyState compact title="No classes in this month" /> : (
        <div className="space-y-4">
          <dl className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
            <div><dt className="text-xs text-fg-muted">Classes assigned (regular)</dt><dd className="text-2xl font-semibold tabular-nums">{s.S_reg}</dd></div>
            <div>
              <dt className="text-xs text-fg-muted">Classes conducted</dt>
              <dd className="text-2xl font-semibold tabular-nums">{s.total_conducted}</dd>
              <dd className="text-xs text-fg-muted">{s.P_reg} regular + {s.E_conducted} extra</dd>
            </div>
            <div><dt className="text-xs text-fg-muted">Attendance</dt><dd><PctButton summary={s} onClick={onBreakdown} /></dd></div>
            <div>
              <dt className="text-xs text-fg-muted">Total absences</dt>
              <dd className="text-2xl font-semibold tabular-nums">{s.A_reg}</dd>
              <dd className="text-xs text-fg-muted">{s.leave_days} leave day{s.leave_days === 1 ? '' : 's'}</dd>
            </div>
          </dl>
          <ChartCard title="Week by week" subtitle="Regular classes present, absent and pending, plus extra classes" live={['coach_attendance']}
            table={{ columns: ['Week', 'Present', 'Absent', 'Pending', 'Extra'], rows: weeks.map((w) => [`Week ${w.week} · ${rangeLabelOf(w.from, w.to)}`, w.summary.P_reg, w.summary.A_reg, w.summary.U_reg, w.summary.E_conducted]) }}>
            <BarChart
              stacked
              height={190}
              data={weeks.map((w) => ({ label: `Week ${w.week}`, hint: rangeLabelOf(w.from, w.to), values: [w.summary.P_reg, w.summary.A_reg, w.summary.U_reg, w.summary.E_conducted] }))}
              series={[{ key: 'p', label: 'Present', color: C.good }, { key: 'a', label: 'Absent', color: C.critical }, { key: 'u', label: 'Pending', color: C.muted }, { key: 'e', label: 'Extra held', color: slot(0) }]}
              ariaLabel="Coach classes per week by status"
            />
          </ChartCard>
          <Table columns={columns} rows={weeks} rowKey={(w) => String(w.week)} />
          <div className="grid md:grid-cols-2 gap-4">
            <Distribution title="By class type" items={distribution.byType} total={held} />
            <Distribution title="By level" items={distribution.byLevel} total={held} />
          </div>
        </div>
      )}
    </Card>
  );
};
