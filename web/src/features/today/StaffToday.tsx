import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavCounts } from '../../app/useNavCounts';
import { Link, useNavigate } from 'react-router-dom';
import { displayCoachName, displayStudentName } from '../../../shared/names';
import {
  AlertTriangle, BadgeIndianRupee, CakeSlice, CalendarClock, CalendarDays, CheckCheck, CheckCircle2, CheckSquare, ClipboardCheck, Gauge as GaugeIcon,
  Lock, Trophy, UserPlus, Users, BarChart3, Activity,
} from 'lucide-react';
import { Alert, Badge, Button, Card, CardHeader, PageHeader, RefreshButton, Skeleton, cx } from '../../components/ui';
import type { BadgeTone } from '../../components/ui';
import { BarChart, C, ChartCard, Donut, KpiRow, LineChart, SegmentedBar, StatTile, full, slot } from '../../components/charts';
import { apiFetch, ApiError } from '../../lib/api';
import { useAuth } from '../../app/AuthContext';
import { attendanceApi } from '../attendance/api';
import type { QuotaRow, StatusSummary } from '../attendance/api';
import { clock } from '../sessions/api';
import { inr } from '../../pages/FeesPage';
import { academyToday } from '../../../shared/zone';
import { ScheduleCard } from './ScheduleCard';
import { MonthHealthCards } from './MonthHealth';
import { useLiveVersion } from '../../lib/useLiveVersion';
import { StudentName, StudentNames } from '../students/StudentPanel';
import { CoachName } from '../coaches/CoachPanel';
import { CoachNeeded } from '../schedule/ClassMarkers';

interface TodayData {
  today: string;
  classes: { id: string; start_time: string; coach_name: string | null; coach_needed?: boolean; batch_label: string | null; students: number; status: string }[];
  /** APP-04: a part the server could not read is null and named in `unavailable` (never 0 / "all clear"). */
  approvals: { count: number | null; top: { id: string; class_date: string; start_time: string; batch_label: string | null; coach: { full_name: string } | null }[] };
  not_submitted: { id: string; class_date: string; start_time: string; coach_name: string | null; batch_label: string | null; students: number }[] | null;
  quota: { low: { student_id: string; full_name: string; remaining: number }[]; low_count: number; zero: { student_id: string; full_name: string; remaining: number }[]; zero_count: number } | null;
  /** Open Action Center → Student changes tickets (features/06 E). */
  student_changes?: number | null;
  unavailable?: string[];
}
/** APP-04: what the "could not be read" notice names, per part of /api/today/staff. */
const PART_NAMES: Record<string, string> = {
  approvals: 'requests waiting', attendance: 'which classes are submitted', quota: 'quota alerts',
  student_changes: 'student changes', coach_needed: 'whether every coach is still active',
};
type Locked<T> = { state: 'loading' } | { state: 'locked' } | { state: 'off' } | { state: 'error' } | { state: 'ok'; data: T };
type FeeSummary = { summary: { paid_students: number; pending_students: number; collected: number; pending_amount: number } };

const STATUS: Record<string, { tone: BadgeTone; label: string; color: string }> = {
  upcoming: { tone: 'neutral', label: 'Upcoming', color: C.muted },
  in_progress: { tone: 'primary', label: 'In progress', color: slot(0) },
  submitted: { tone: 'warning', label: 'Submitted', color: C.warning },
  approved: { tone: 'success', label: 'Approved', color: C.good },
  partially_approved: { tone: 'primary', label: 'Partly approved', color: 'var(--cm-chart-3)' },
  rejected: { tone: 'danger', label: 'Rejected', color: C.serious },
  not_submitted: { tone: 'danger', label: 'Not submitted', color: C.critical },
  unknown: { tone: 'neutral', label: 'Not known yet', color: C.muted },
};

/**
 * Day-by-day statuses of student classes (student_class_statuses) → the main chart and its table. "Scheduled" = every
 * student class of the day except cancelled / holiday (future days come back as "scheduled"); "attended" = approved.
 */
const DAY_GROUPS = [
  { key: 'attended', label: 'Attended', from: ['attended'] },
  { key: 'waiting', label: 'Waiting for approval', from: ['pending', 'absent_pending'] },
  { key: 'absent', label: 'Absent', from: ['absent', 'absent_compensated'] },
  { key: 'not_submitted', label: 'Not submitted', from: ['not_submitted'] },
] as const;
const NOT_SCHEDULED = new Set(['cancelled', 'holiday']);
/** Last day of the month of an ISO date (YYYY-MM-DD). */
const monthEndOf = (iso: string) => {
  const [y, m] = iso.split('-').map(Number);
  return `${iso.slice(0, 7)}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
};

/** APP-04: a chart whose data could not be read (nothing shown before) — says so, with a retry; never an empty chart. */
const Unavailable: React.FC<{ onRetry: () => void }> = ({ onRetry }) => (
  <div className="flex flex-col items-start gap-2 py-6 text-sm text-fg-muted">
    <span>Could not be read just now.</span>
    <Button size="sm" onClick={onRetry}>Try again</Button>
  </div>
);

/** Locked cards ask the locked endpoints; a 423 shows "Locked" and nothing else. `bump` re-reads (live charts). */
function useLocked<T>(url: string | null, bump = 0): Locked<T> {
  const [s, setS] = useState<Locked<T>>({ state: 'loading' });
  useEffect(() => {
    if (!url) return setS({ state: 'off' });
    apiFetch<T>(url)
      .then((data) => setS({ state: 'ok', data }))
      .catch((e) => setS(e instanceof ApiError && e.status === 423 ? { state: 'locked' } : e instanceof ApiError && e.status === 403 ? { state: 'off' } : (x) => (x.state === 'ok' ? x : { state: 'error' })));
  }, [url, bump]);
  return s;
}

const dayLabel = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

/** Admin landing: the Command Center (NAVIGATION.md → Today), now with live charts (UI_REDESIGN_PROMPT.md section 6). */
export const StaffToday: React.FC<{ headerRight?: React.ReactNode }> = ({ headerRight }) => {
  const { settings, profile, canApprove, isCoach } = useAuth();
  const navigate = useNavigate();
  const [d, setD] = useState<TodayData | null>(null);
  const attention = useNavCounts(true).attention;
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [days, setDays] = useState<StatusSummary | null>(null);
  const [quota, setQuota] = useState<QuotaRow[] | null>(null);
  // APP-04: a chart read that failed with nothing shown yet says "unavailable", never an empty (all-zero) chart
  const [chartFail, setChartFail] = useState({ days: false, quota: false });
  const [feeBump, setFeeBump] = useState(0);
  const [recBump, setRecBump] = useState(0);
  // The academy's date, not the device's: a laptop abroad or a wrong time zone must not shift "today"
  const now = new Date();
  const todayStr = academyToday(now);
  const month = todayStr.slice(0, 7);
  const monthEnd = monthEndOf(todayStr);
  const ym = { y: Number(todayStr.slice(0, 4)), m: Number(todayStr.slice(5, 7)) };

  const load = useCallback(() => {
    return apiFetch<TodayData>('/api/today/staff').then((r) => { setD(r); setError(''); }).catch((e) => setError(e.message));
  }, []);
  const loadCharts = useCallback(() => {
    // the whole month: past days carry their official status, the rest come back as "scheduled" (the plan line; coach load "to come")
    attendanceApi.statusSummary(`${month}-01`, monthEnd)
      .then((r) => { setDays(r); setChartFail((f) => ({ ...f, days: false })); })
      .catch(() => setChartFail((f) => ({ ...f, days: true })));
    attendanceApi.quota(month)
      .then((r) => { setQuota(r.rows); setChartFail((f) => ({ ...f, quota: false })); })
      .catch(() => setChartFail((f) => ({ ...f, quota: true })));
  }, [month, monthEnd]);
  useEffect(() => {
    load();
    loadCharts();
  }, [load, loadCharts]);
  // M1.06: refresh when anyone changes the schedule, the configuration or attendance (no timer of its own)
  useLiveVersion(() => {
    load();
    loadCharts();
  }, ['schedule', 'config', 'attendance', 'sessions']);
  useLiveVersion(() => setFeeBump((n) => n + 1), ['fees']);
  useLiveVersion(() => setRecBump((n) => n + 1), ['records', 'students']);

  const fees = useLocked<FeeSummary>(settings?.fees_module_enabled === false ? null : `/api/fees/summary?year=${ym.y}&month=${ym.m}`, feeBump);
  const records = useLocked<{ rows: { id: string; student_id: string | null; student_name: string | null; tournament_name: string | null; tournament_date: string | null; position: number | null }[] }>('/api/records', recBump);
  const birthdays = useLocked<{ birthdays: { kind: string; id: string; full_name: string; age: number | null }[] }>(`/api/contacts/birthdays?date=${todayStr}`, recBump);

  // ── chart data, derived from what the page loaded ──
  const daily = useMemo(() => {
    const last = Number(monthEnd.slice(8));
    const rows = Array.from({ length: last }, (_, i) => {
      const dt = `${month}-${String(i + 1).padStart(2, '0')}`;
      const row: Record<string, number> = days?.by_date?.[dt] || {};
      const scheduled = Object.entries(row).reduce((a, [k, n]) => (NOT_SCHEDULED.has(k) ? a : a + (n || 0)), 0);
      const [attended, waiting, absent, notSubmitted] = DAY_GROUPS.map((g) => g.from.reduce((a, k) => a + (row[k] || 0), 0));
      return { dt, scheduled, attended, waiting, absent, notSubmitted };
    });
    const past = rows.filter((r) => r.dt <= todayStr);
    const total = (k: 'scheduled' | 'attended' | 'waiting' | 'absent' | 'notSubmitted', of = past) => of.reduce((a, r) => a + r[k], 0);
    const hint = (r: (typeof rows)[number]) =>
      r.dt > todayStr
        ? `${dayLabel(r.dt)} · planned`
        : `${dayLabel(r.dt)}${[r.waiting && `${r.waiting} waiting`, r.absent && `${r.absent} absent`, r.notSubmitted && `${r.notSubmitted} not submitted`].filter(Boolean).map((x) => ` · ${x}`).join('')}`;
    return {
      rows,
      today: past.length - 1,
      labels: rows.map((r) => String(Number(r.dt.slice(8)))),
      hints: rows.map(hint),
      attendedTrend: past.map((r) => r.attended),
      attended: total('attended'),
      waiting: total('waiting'),
      absent: total('absent'),
      notSubmitted: total('notSubmitted'),
      scheduledSoFar: total('scheduled'),
      scheduledMonth: total('scheduled', rows),
    };
  }, [days, todayStr, month, monthEnd]);

  const coachLoad = useMemo(
    () =>
      Object.entries((days?.by_coach || {}) as StatusSummary['by_coach'])
        .filter(([, c]) => c.classes > 0)
        .sort((a, b) => b[1].classes_held - a[1].classes_held || b[1].classes - a[1].classes)
        .slice(0, 8)
        .map(([name, c]) => ({ label: displayCoachName(name), values: [c.classes_held, Math.max(0, c.classes - c.classes_held)], hint: `${displayCoachName(name)} · ${c.students_attended} students attended` })),
    [days]
  );

  const quotaSplit = useMemo(() => {
    const rows = (quota || []).filter((r) => r.quota !== null && r.remaining !== null);
    const zero = rows.filter((r) => (r.remaining ?? 0) <= 0).length;
    const low = rows.filter((r) => (r.remaining ?? 0) > 0 && (r.remaining ?? 0) <= 2).length;
    return { zero, low, ok: rows.length - zero - low, total: rows.length };
  }, [quota]);

  const todaySplit = useMemo(() => {
    const by = new Map<string, number>();
    (d?.classes || []).forEach((c) => by.set(c.status, (by.get(c.status) || 0) + 1));
    return Object.entries(STATUS)
      .filter(([k]) => by.get(k))
      .map(([k, s]) => ({ key: k, label: s.label, value: by.get(k) || 0, color: s.color }));
  }, [d]);

  const approveMatching = async () => {
    setBusy(true);
    setNotice('');
    try {
      const all = await attendanceApi.requests({ status: 'pending' });
      const ids = all.requests.filter((r) => r.matches_schedule).map((r) => r.id);
      if (!ids.length) {
        setNotice('No request matches the schedule exactly — open Approvals to review them.');
      } else {
        const r = await attendanceApi.approveMatching(ids);
        setNotice(`Approved ${r.approved.length} request(s) that match the schedule.`);
      }
      load();
      loadCharts();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const doneToday = (d?.classes || []).filter((c) => ['approved', 'submitted', 'partially_approved'].includes(c.status)).length;
  const monthName = new Date(`${todayStr}T12:00:00`).toLocaleDateString(undefined, { month: 'long' });

  return (
    <>
      <PageHeader title="Today" description={`${new Date(`${todayStr}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })} · good ${now.getHours() < 12 ? 'morning' : now.getHours() < 17 ? 'afternoon' : 'evening'}, ${profile?.full_name.split(' ')[0]}`} actions={headerRight} actionsBeside />
      <div className="flex flex-wrap gap-2 mb-4">
        {isCoach && <Link to="/my-classes"><Button size="sm" variant="primary" icon={<CheckSquare className="w-4 h-4" />}>My classes</Button></Link>}
        <Link to="/students?new=1"><Button size="sm" icon={<UserPlus className="w-4 h-4" />}>Student</Button></Link>
        {canApprove && <Link to="/approvals?tab=direct"><Button size="sm" icon={<ClipboardCheck className="w-4 h-4" />}>Record attendance</Button></Link>}
        <Link to="/achievements?new=1"><Button size="sm" icon={<Trophy className="w-4 h-4" />}>New tournament record</Button></Link>
        {settings?.fees_module_enabled !== false && <Link to="/fees"><Button size="sm" icon={<BadgeIndianRupee className="w-4 h-4" />}>Record payment</Button></Link>}
        <Link to="/month-end"><Button size="sm" variant="ghost" icon={<CalendarDays className="w-4 h-4" />}>Month-end close</Button></Link>
        <RefreshButton variant="ghost" className="ml-auto" />
      </div>
      {error && <Alert tone="danger" className="mb-3">{error}</Alert>}
      {notice && <Alert tone="success" className="mb-3">{notice}</Alert>}
      {d && (d.unavailable?.length ?? 0) > 0 && (
        <Alert tone="warning" className="mb-3">
          <span className="mr-2">Could not read {d.unavailable!.map((k) => PART_NAMES[k] || k).join(', ')} just now; those parts show “—”.</span>
          <Button size="sm" onClick={() => load()}>Try again</Button>
        </Alert>
      )}
      {!d ? (
        <Card><Skeleton lines={8} /></Card>
      ) : (
        <div className="flex flex-col gap-4">
          {/* ── KPI row ── */}
          <KpiRow className={canApprove || isCoach ? undefined : 'xl:grid-cols-4'}>
            <StatTile label="Classes today" value={d.classes.length} icon={<CalendarClock className="w-3.5 h-3.5" />} hint={`${doneToday} done · ${d.classes.length - doneToday} to go`} to="/schedule/day" />
            {/* a plain Admin (not an approver, not a coach) has no requests of their own and approves none */}
            {(canApprove || isCoach) && <StatTile label={canApprove ? 'Approvals waiting' : 'My requests waiting'} value={d.approvals.count} icon={<CheckSquare className="w-3.5 h-3.5" />} tone={d.approvals.count ? 'warning' : 'neutral'} hint={d.approvals.count === null ? 'Could not be read' : d.approvals.count ? (canApprove ? 'Matching ones approve in one click' : 'An approver reviews them') : 'All clear'} to={canApprove ? '/approvals' : '/more/requests'} />}
            <StatTile label="Not submitted" value={d.not_submitted ? d.not_submitted.length : null} icon={<AlertTriangle className="w-3.5 h-3.5" />} tone={d.not_submitted?.length ? 'critical' : 'neutral'} hint={d.not_submitted ? 'Ended over 2 hours ago' : 'Could not be read'} to={canApprove ? '/approvals?tab=direct' : undefined} />
            <StatTile label="Quota alerts" value={d.quota ? d.quota.low_count + d.quota.zero_count : null} icon={<GaugeIcon className="w-3.5 h-3.5" />} tone={d.quota?.zero_count ? 'critical' : d.quota?.low_count ? 'warning' : 'neutral'} hint={d.quota ? `${d.quota.zero_count} at 0 · ${d.quota.low_count} with 2 or fewer` : 'Could not be read'} to="/attendance" />
            {fees.state !== 'off' ? (
              <StatTile
                label={`Fees collected in ${monthName}`}
                value={fees.state === 'ok' ? fees.data.summary.collected : null}
                format={inr}
                icon={<BadgeIndianRupee className="w-3.5 h-3.5" />}
                hint={fees.state === 'ok' ? `${inr(fees.data.summary.pending_amount)} pending` : undefined}
                locked={fees.state === 'locked' ? <span className="inline-flex items-center gap-1.5"><Lock className="w-3.5 h-3.5" /> Locked</span> : undefined}
                to="/fees"
              />
            ) : (
              <StatTile label={`Attended in ${monthName}`} value={days ? daily.attended : null} icon={<Activity className="w-3.5 h-3.5" />} trend={daily.attendedTrend.slice(-12)} to="/attendance" />
            )}
          </KpiRow>

          {/* ── Main chart + today's split ── */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <ChartCard
              className="lg:col-span-2"
              icon={<BarChart3 className="w-4 h-4" />}
              title={`${monthName}: attended and scheduled`}
              subtitle="Student classes per day. The dashed line is the plan for the whole month; click a day to open it."
              live={['attendance', 'schedule']}
              busy={!days}
              table={{
                columns: ['Day', 'Scheduled', ...DAY_GROUPS.map((g) => g.label)],
                rows: daily.rows.map((r) => [dayLabel(r.dt), r.scheduled, r.attended, r.waiting, r.absent, r.notSubmitted]),
              }}
            >
              {!days ? (chartFail.days ? <Unavailable onRetry={loadCharts} /> : <Skeleton lines={6} />) : (
                <>
                  <LineChart
                    labels={daily.labels}
                    hints={daily.hints}
                    height={240}
                    marker={{ index: daily.today, label: 'Today' }}
                    ariaLabel={`${monthName}: student classes attended per day against the plan`}
                    onSelect={(i) => navigate(`/schedule/day?date=${daily.rows[i].dt}`)}
                    series={[
                      { key: 'scheduled', label: 'Scheduled', color: C.context, values: daily.rows.map((r) => r.scheduled), quiet: true, dashed: true },
                      { key: 'attended', label: 'Attended', color: C.accent, values: daily.rows.map((r) => (r.dt <= todayStr ? r.attended : null)), area: true },
                    ]}
                  />
                  <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2 text-sm">
                    {[
                      ['attended so far', daily.attended, `of ${full(daily.scheduledSoFar)} scheduled`],
                      ['waiting for approval', daily.waiting, ''],
                      ['absent', daily.absent, ''],
                      ['not submitted', daily.notSubmitted, ''],
                    ].map(([label, n, sub]) => (
                      <div key={label as string} className="min-w-0">
                        <div className="font-semibold text-fg font-mono tabular-nums">{full(n as number)}</div>
                        <div className="text-xs text-fg-muted truncate">{label}{sub ? ` ${sub}` : ''}</div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </ChartCard>

            <ChartCard
              icon={<CalendarClock className="w-4 h-4" />}
              title="Today's classes"
              subtitle={`${d.classes.length} scheduled`}
              live={['attendance', 'schedule']}
              action={<Link className="text-xs text-primary-700 hover:underline" to="/schedule/day">Day Planner</Link>}
              table={{ columns: ['Time', 'Class', 'Students', 'Status'], rows: d.classes.map((c) => [clock(c.start_time), `${c.coach_needed ? 'Coach needed' : displayCoachName(c.coach_name)} · ${c.batch_label || ''}`, c.students, (STATUS[c.status] || { label: c.status }).label]) }}
            >
              {d.classes.length === 0 ? <Done text="No classes scheduled today" /> : (
                <>
                  <Donut parts={todaySplit} center={{ value: `${doneToday}/${d.classes.length}`, label: 'done' }} size={136} legend="below" ariaLabel="Today's classes by status" />
                  <ul className="divide-y divide-border max-h-56 overflow-y-auto mt-3 -mx-1 px-1" tabIndex={0} aria-label="Today's classes">
                    {d.classes.map((c) => (
                      <li key={c.id} className="py-1.5 flex items-center gap-2 text-sm">
                        <span className="w-16 shrink-0 font-mono text-xs text-fg-muted">{clock(c.start_time)}</span>
                        <span className="flex-1 min-w-0 truncate text-fg">{c.coach_needed ? <CoachNeeded was={c.coach_name} /> : <CoachName name={c.coach_name} />} · {c.batch_label}</span>
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ background: (STATUS[c.status] || STATUS.upcoming).color }} title={(STATUS[c.status] || { label: c.status }).label} />
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </ChartCard>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <MonthHealthCards />
          </div>

          {/* ── Coach load · quota · fees ── */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <ChartCard
              icon={<Users className="w-4 h-4" />}
              title="Coach load this month"
              subtitle="Classes held so far, and still to come"
              live={['attendance', 'schedule']}
              table={{ columns: ['Coach', 'Held', 'To come'], rows: coachLoad.map((c) => [c.label, c.values[0], c.values[1]]) }}
              action={<Link className="text-xs text-primary-700 hover:underline" to="/coaches/work">Coach work</Link>}
            >
              {!days ? (chartFail.days ? <Unavailable onRetry={loadCharts} /> : <Skeleton lines={5} />) : (
                <BarChart
                  horizontal
                  stacked
                  data={coachLoad}
                  series={[{ key: 'held', label: 'Held', color: C.accent }, { key: 'left', label: 'To come', color: C.muted }]}
                  endLabels
                  ariaLabel="Classes per coach this month"
                />
              )}
            </ChartCard>

            <ChartCard
              icon={<GaugeIcon className="w-4 h-4" />}
              title="Class quota"
              subtitle={`Classes left in ${monthName}, ${quotaSplit.total} students`}
              live={['attendance', 'schedule']}
              table={{ columns: ['Group', 'Students'], rows: [['Renewal due (0 left)', quotaSplit.zero], ['2 or fewer left', quotaSplit.low], ['On track', quotaSplit.ok]] }}
              footer={<Link to="/attendance"><Button size="sm">Attendance & quota</Button></Link>}
            >
              {!quota ? (chartFail.quota ? <Unavailable onRetry={loadCharts} /> : <Skeleton lines={3} />) : (
                <>
                  <SegmentedBar
                    tall
                    ariaLabel="Students by classes left"
                    parts={[
                      { key: 'zero', label: 'Renewal due', value: quotaSplit.zero, color: C.critical },
                      { key: 'low', label: '2 or fewer left', value: quotaSplit.low, color: C.warning },
                      { key: 'ok', label: 'On track', value: quotaSplit.ok, color: C.good },
                    ]}
                  />
                  <div className="mt-3 space-y-2 text-sm">
                    {!d.quota && <div className="text-fg-muted">The names could not be read just now.</div>}
                    {d.quota && d.quota.zero_count > 0 && <div><Badge tone="danger">{d.quota.zero_count} at 0</Badge><div className="text-fg-muted mt-1 truncate"><StudentNames people={d.quota.zero.map((q) => ({ id: q.student_id, label: displayStudentName(q.full_name) }))} /></div></div>}
                    {d.quota && d.quota.low_count > 0 && <div><Badge tone="warning">{d.quota.low_count} with ≤ 2 left</Badge><div className="text-fg-muted mt-1 truncate"><StudentNames people={d.quota.low.map((q) => ({ id: q.student_id, label: displayStudentName(q.full_name), after: ` (${q.remaining})` }))} /></div></div>}
                    {d.quota && d.quota.low_count + d.quota.zero_count === 0 && <Done text="No quota alerts" />}
                  </div>
                </>
              )}
            </ChartCard>

            {fees.state !== 'off' ? (
              <ChartCard icon={<BadgeIndianRupee className="w-4 h-4" />} title={`Fees in ${monthName}`} subtitle="Students paid and pending" live={['fees']}
                table={fees.state === 'ok' ? { columns: ['', 'Students', 'Amount'], rows: [['Paid', fees.data.summary.paid_students, inr(fees.data.summary.collected)], ['Pending', fees.data.summary.pending_students, inr(fees.data.summary.pending_amount)]] } : undefined}>
                <LockedBody s={fees} to="/fees">
                  {(f) => (
                    <Donut
                      size={136}
                      ariaLabel="Fees this month"
                      center={{ value: `${Math.round((100 * f.summary.paid_students) / Math.max(1, f.summary.paid_students + f.summary.pending_students))}%`, label: 'paid' }}
                      parts={[
                        { key: 'paid', label: `Paid · ${inr(f.summary.collected)}`, value: f.summary.paid_students, color: C.good, icon: <CheckCircle2 className="w-3.5 h-3.5 text-success-700" /> },
                        { key: 'pending', label: `Pending · ${inr(f.summary.pending_amount)}`, value: f.summary.pending_students, color: C.critical, hatch: true },
                      ]}
                    />
                  )}
                </LockedBody>
              </ChartCard>
            ) : (
              <ScheduleCard />
            )}
          </div>

          {/* ── Lists that need a person ── */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {fees.state !== 'off' && <ScheduleCard />}

            {(canApprove || isCoach) && <Card>
              <CardHeader icon={<CheckSquare className="w-4 h-4" />} title={canApprove ? 'Approvals waiting' : 'My requests waiting'} subtitle={canApprove ? undefined : 'An approver reviews them'} action={<Badge tone={d.approvals.count === null ? 'neutral' : d.approvals.count ? 'warning' : 'success'}>{d.approvals.count ?? '—'}</Badge>} />
              {d.approvals.count === null ? <p className="text-sm text-fg-muted">Could not be read just now.</p> : d.approvals.count === 0 ? <Done text={canApprove ? 'Nothing to approve' : 'Nothing waiting'} /> : !canApprove ? (
                <>
                  <ul className="text-sm space-y-1 mb-3">
                    {d.approvals.top.map((r) => <li key={r.id} className="truncate text-fg">{new Date(`${r.class_date}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} {clock(r.start_time)} · {r.batch_label}</li>)}
                  </ul>
                  <Link to="/more/requests"><Button size="sm">My Requests</Button></Link>
                </>
              ) : (
                <>
                  <ul className="text-sm space-y-1 mb-3">
                    {d.approvals.top.map((r) => <li key={r.id} className="truncate text-fg">{displayCoachName(r.coach?.full_name)} · {new Date(`${r.class_date}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} {clock(r.start_time)}</li>)}
                  </ul>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="primary" icon={<CheckCheck className="w-4 h-4" />} loading={busy} onClick={approveMatching}>Approve all that match</Button>
                    <Link to="/approvals"><Button size="sm">Review</Button></Link>
                  </div>
                </>
              )}
            </Card>}

            <Card>
              <CardHeader icon={<AlertTriangle className="w-4 h-4" />} title="Not submitted" subtitle="Ended over 2 hours ago, no request" action={<Badge tone={!d.not_submitted ? 'neutral' : d.not_submitted.length ? 'danger' : 'success'}>{d.not_submitted ? d.not_submitted.length : '—'}</Badge>} />
              {!d.not_submitted ? <p className="text-sm text-fg-muted">Could not be read just now.</p> : d.not_submitted.length === 0 ? <Done text="Every class is submitted" /> : (
                <>
                  <ul className="text-sm space-y-1 mb-3">
                    {d.not_submitted.slice(0, 6).map((s) => <li key={s.id} className="truncate text-fg">{displayCoachName(s.coach_name)} · {new Date(`${s.class_date}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} {clock(s.start_time)} · {s.batch_label}</li>)}
                  </ul>
                  {canApprove && <Link to="/approvals?tab=direct"><Button size="sm">Enter directly</Button></Link>}
                </>
              )}
            </Card>

            <Card>
              <CardHeader icon={<GaugeIcon className="w-4 h-4" />} title="Schedule attention" action={<Badge tone={attention ? 'warning' : 'success'}>{attention ?? '—'}</Badge>} />
              {attention === 0 ? <Done text="No schedule issues" /> : (
                <Link to="/schedule/attention"><Button size="sm">Open Action Center</Button></Link>
              )}
              {d.student_changes === null && <p className="mt-2 text-sm text-fg-muted">Student changes could not be counted just now.</p>}
              {(d.student_changes ?? 0) > 0 && (
                <div className="mt-2 flex items-center justify-between gap-2 text-sm">
                  <span><Badge tone="warning">{d.student_changes}</Badge> student change{d.student_changes === 1 ? '' : 's'} to decide (breaks ending, preferences, returns)</span>
                  <Link to="/schedule/attention?section=students"><Button size="sm">Student changes</Button></Link>
                </div>
              )}
            </Card>

            <Card>
              <CardHeader icon={<Trophy className="w-4 h-4" />} title="Tournaments & achievements" />
              <LockedBody s={records} to="/achievements">
                {(r) => {
                  const upcoming = r.rows.filter((x) => x.tournament_date && x.tournament_date >= todayStr).slice(0, 3);
                  const recent = r.rows.filter((x) => x.tournament_date && x.tournament_date < todayStr).slice(0, 3);
                  if (!upcoming.length && !recent.length) return <Done text="Nothing recent" />;
                  return (
                    <ul className="text-sm space-y-1">
                      {upcoming.map((x) => <li key={x.id} className="truncate"><Badge tone="primary">upcoming</Badge> {x.tournament_name} · <StudentName id={x.student_id}>{displayStudentName(x.student_name)}</StudentName></li>)}
                      {recent.map((x) => <li key={x.id} className="truncate text-fg"><StudentName id={x.student_id}>{displayStudentName(x.student_name)}</StudentName> · {x.tournament_name}{x.position ? ` · ${x.position}${['th', 'st', 'nd', 'rd'][(x.position % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][x.position % 100] || 'th'}` : ''}</li>)}
                    </ul>
                  );
                }}
              </LockedBody>
            </Card>

            <Card>
              <CardHeader icon={<CakeSlice className="w-4 h-4" />} title="Birthdays today" />
              <LockedBody s={birthdays} to="/contacts">
                {(b) => (b.birthdays.length === 0 ? <Done text="No birthdays today" /> : (
                  <ul className="text-sm space-y-1">{b.birthdays.map((x) => <li key={x.id} className="text-fg">{x.kind === 'staff' ? displayCoachName(x.full_name) : <StudentName id={x.id}>{displayStudentName(x.full_name)}</StudentName>}{x.age ? ` turns ${x.age}` : ''} <span className="text-fg-muted text-xs">{x.kind === 'staff' ? 'coach' : ''}</span></li>)}</ul>
                ))}
              </LockedBody>
            </Card>
          </div>
        </div>
      )}
    </>
  );
};

const Done: React.FC<{ text: string }> = ({ text }) => (
  <p className="text-sm text-success-700 flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" /> {text}</p>
);

function LockedBody<T>({ s, to, children }: { s: Locked<T>; to: string; children: (d: T) => React.ReactNode }) {
  if (s.state === 'loading') return <Skeleton lines={2} />;
  if (s.state === 'locked')
    return (
      <Link to={to} className={cx('text-sm text-fg-muted inline-flex items-center gap-1.5 hover:text-fg')}>
        <Lock className="w-4 h-4" /> Locked — open the page and enter its PIN
      </Link>
    );
  if (s.state !== 'ok') return <p className="text-sm text-fg-muted">Not available.</p>;
  return <>{children(s.data)}</>;
}
