import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { displayStudentName } from '../../../shared/names';
import { AlertTriangle, BarChart3, CalendarPlus, CheckCircle2, CheckSquare, Clock, ListChecks, Trophy } from 'lucide-react';
import { Alert, Badge, Button, Card, CardHeader, EmptyState, PageHeader, RefreshButton, Skeleton } from '../../components/ui';
import { useAuth, useProfile } from '../../app/AuthContext';
import { ClassSession, clock, rosterName, sessionsApi } from '../sessions/api';
import { AttendanceRequest, attendanceApi, STATUS_LABEL, STATUS_TONE } from '../attendance/api';
import { FinishClassForm } from '../attendance/FinishClassForm';
import { addDays, todayISO, weekStart } from '../schedule/shared';
import { useLiveVersion } from '../../lib/useLiveVersion';
import { BarChart, C, ChartCard, Donut, KpiRow, StatTile } from '../../components/charts';
import { StudentName, StudentNames } from '../students/StudentPanel';
import { academyMinutes, academyToday } from '../../../shared/zone';
import { fromMinutes } from '../../../shared/academyConfig';

/** Coach landing page, and "My classes" of an Admin / Super Admin who also teaches: today's classes in time order, each with Finish class; what still needs submitting. */
export const CoachToday: React.FC<{ headerRight?: React.ReactNode }> = ({ headerRight }) => {
  const profile = useProfile();
  // An Admin or Super Admin who also teaches opens this as "My classes"; a coach has it as Today
  const { isStaff } = useAuth();
  const today = todayISO();
  const [sessions, setSessions] = useState<ClassSession[] | null>(null);
  const [requests, setRequests] = useState<AttendanceRequest[]>([]);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<{ session: ClassSession | null } | null>(null);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      // The whole month (charts) and the last 7 days (not submitted), one read each
      const monthStart = `${today.slice(0, 7)}-01`;
      const from = addDays(today, -7) < monthStart ? addDays(today, -7) : monthStart;
      const [y, m] = today.split('-').map(Number);
      const monthEnd = `${today.slice(0, 7)}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
      const [s, r] = await Promise.all([
        sessionsApi.mine({ from, to: monthEnd }),
        attendanceApi.requests({ status: 'all', coach: profile.id, from: addDays(today, -21) < monthStart ? addDays(today, -21) : monthStart }),
      ]);
      setSessions(s.sessions);
      setRequests(r.requests);
      setError('');
    } catch (e: any) {
      setError(e.message);
      setSessions((x) => x || []); // a failed reload never says "no classes"
    }
  }, [today, profile.id]);
  useEffect(() => {
    load();
    if (new URLSearchParams(window.location.search).get('log') === '1') setOpen({ session: null });
  }, [load]);
  // Live: an approval, a schedule change or a new class shows without reloading the page
  useLiveVersion(load, ['attendance', 'schedule', 'sessions']);

  const reqBySession = useMemo(() => {
    const m = new Map<string, AttendanceRequest>();
    requests.filter((r) => r.status !== 'withdrawn').forEach((r) => m.set(r.session_key, r));
    return m;
  }, [requests]);

  const todays = (sessions || []).filter((s) => s.class_date === today);
  const nowText = `${academyToday()}T${fromMinutes(academyMinutes())}`;
  const ended = (s: ClassSession) => `${s.class_date}T${(s.end_time || s.start_time || '').slice(0, 5)}` < nowText;
  const notSubmitted = (sessions || []).filter((s) => s.class_date < today && s.class_date >= addDays(today, -7) && !reqBySession.has(s.session_key));
  const month = today.slice(0, 7);

  // ── charts: my month week by week, and my requests by status ──
  const weeks = useMemo(() => {
    const by = new Map<string, number[]>();
    (sessions || []).filter((s) => s.class_date.startsWith(month)).forEach((s) => {
      const w = weekStart(s.class_date);
      const v = by.get(w) || [0, 0, 0];
      const req = reqBySession.get(s.session_key);
      if (req) v[0] += 1;
      else if (s.class_date < today || (s.class_date === today && ended(s))) v[2] += 1;
      else v[1] += 1;
      by.set(w, v);
    });
    return [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([w, v]) => ({
      label: new Date(`${w}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }),
      hint: `Week of ${new Date(`${w}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}`,
      values: v,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessions, reqBySession, month, today]);
  const monthTotals = weeks.reduce((a, w) => a.map((x, i) => x + w.values[i]), [0, 0, 0]);
  const reqSplit = useMemo(() => {
    const mine = requests.filter((r) => r.class_date.startsWith(month) && r.status !== 'withdrawn');
    const n = (st: string) => mine.filter((r) => r.status === st).length;
    return [
      { key: 'approved', label: 'Approved', value: n('approved'), color: C.good },
      { key: 'pending', label: 'Waiting', value: n('pending'), color: C.warning },
      { key: 'partially_approved', label: 'Partly approved', value: n('partially_approved'), color: 'var(--cm-chart-3)' },
      { key: 'rejected', label: 'Rejected', value: n('rejected'), color: C.critical },
    ].filter((p) => p.value > 0);
  }, [requests, month]);
  const monthName = new Date(`${today}T12:00:00`).toLocaleDateString(undefined, { month: 'long' });
  const attention = requests.filter((r) => r.status === 'pending' || r.status === 'rejected' || r.status === 'partially_approved').slice(0, 8);

  const row = (s: ClassSession) => {
    const req = reqBySession.get(s.session_key);
    return (
      <li key={s.id} className="py-3 flex flex-wrap items-center gap-3">
        <span className="w-20 font-semibold text-fg">{clock(s.start_time)}</span>
        <span className="flex-1 min-w-0">
          <span className="block text-sm text-fg">{s.kind === 'tournament' ? <Trophy className="w-3.5 h-3.5 inline-block mr-1 align-[-2px] text-fg-muted" aria-label="Tournament" /> : null}{s.tournament?.label || s.batch_label || s.level_name}</span>
          <span className="block text-xs text-fg-muted truncate"><StudentNames people={s.students.map((x) => ({ id: x.id, label: rosterName(x) }))} empty="No students listed" /></span>
        </span>
        {req ? <Badge tone={STATUS_TONE[req.status]}>{STATUS_LABEL[req.status]}</Badge> : ended(s) ? <Badge tone="warning">Not submitted</Badge> : <Badge>Upcoming</Badge>}
        {(!req || req.status === 'pending') && (
          <Button size="sm" variant={req ? 'secondary' : 'primary'} icon={<CheckCircle2 className="w-4 h-4" />} onClick={() => setOpen({ session: s })}>
            {req ? 'Edit' : 'Finish class'}
          </Button>
        )}
      </li>
    );
  };

  return (
    <>
      <PageHeader
        title={isStaff ? 'My classes' : `Hello, ${profile.full_name.split(' ')[0]}`}
        description={new Date(`${academyToday()}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
        actionsBeside
        actions={
          <>
            {headerRight}
            <RefreshButton size="md" />
            <Button icon={<CalendarPlus className="w-4 h-4" />} onClick={() => setOpen({ session: null })}>
              Log a class
            </Button>
          </>
        }
      />
      {notice && <Alert tone="success" className="mb-3">{notice}</Alert>}
      {error && <Alert tone="danger" className="mb-3">{error}</Alert>}

      <KpiRow className="mb-4 xl:grid-cols-4">
        <StatTile label="Classes today" value={sessions ? todays.length : null} icon={<Clock className="w-3.5 h-3.5" />} hint={`${todays.filter((t) => reqBySession.has(t.session_key)).length} finished`} />
        <StatTile label={`Classes in ${monthName}`} value={sessions ? monthTotals[0] + monthTotals[1] + monthTotals[2] : null} icon={<ListChecks className="w-3.5 h-3.5" />} hint={`${monthTotals[0]} finished · ${monthTotals[1]} to come`} to="/more/schedule" />
        <StatTile label="Waiting for approval" value={requests.filter((r) => r.status === 'pending').length} icon={<CheckSquare className="w-3.5 h-3.5" />} tone={requests.some((r) => r.status === 'pending') ? 'warning' : 'neutral'} to="/more/requests" />
        <StatTile label="Not submitted" value={sessions ? notSubmitted.length : null} icon={<AlertTriangle className="w-3.5 h-3.5" />} tone={notSubmitted.length ? 'critical' : 'neutral'} hint="Last 7 days" />
      </KpiRow>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">
        <ChartCard className="lg:col-span-2" icon={<BarChart3 className="w-4 h-4" />} title={`My ${monthName}, week by week`} subtitle="Finished, still to come, and ended without a request" live={['attendance', 'schedule']}
          table={{ columns: ['Week', 'Finished', 'To come', 'Not submitted'], rows: weeks.map((w) => [w.hint, ...w.values]) }} busy={sessions === null}>
          {sessions === null ? <Skeleton lines={5} /> : (
            <BarChart data={weeks} stacked height={210} ariaLabel={`My classes in ${monthName} by week`}
              series={[{ key: 'done', label: 'Finished', color: C.good }, { key: 'left', label: 'To come', color: C.muted }, { key: 'missed', label: 'Not submitted', color: C.critical }]} />
          )}
        </ChartCard>
        <ChartCard icon={<CheckSquare className="w-4 h-4" />} title="My requests" subtitle={`${monthName}, by status`} live={['attendance']}
          action={<Link className="text-xs text-primary-700 hover:underline" to="/more/requests">All</Link>}
          table={{ columns: ['Status', 'Requests'], rows: reqSplit.map((p) => [p.label, p.value]) }}>
          <Donut size={136} legend="below" parts={reqSplit} ariaLabel="My requests this month by status"
            center={{ value: String(reqSplit.reduce((a, p) => a + p.value, 0)), label: 'requests' }} />
        </ChartCard>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2">
          <CardHeader icon={<Clock className="w-4 h-4" />} title="My classes today" />
          {sessions === null ? (
            <Skeleton lines={4} />
          ) : todays.length === 0 ? (
            <EmptyState compact title="No classes today" message="Taught an extra or demo class? Use Log a class." />
          ) : (
            <ul className="divide-y divide-border">{todays.map(row)}</ul>
          )}
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader icon={<AlertTriangle className="w-4 h-4" />} title="Not submitted yet" subtitle="Classes of the last 7 days without an attendance request." />
            {notSubmitted.length === 0 ? (
              <p className="text-sm text-success-700 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" /> All caught up
              </p>
            ) : (
              <ul className="divide-y divide-border">{notSubmitted.slice(0, 10).map(row)}</ul>
            )}
          </Card>
          <Card>
            <CardHeader title="My requests" action={<Link className="text-xs text-primary-700 hover:underline" to="/more/requests">All</Link>} />
            {attention.length === 0 ? (
              <p className="text-sm text-fg-muted">Nothing waiting.</p>
            ) : (
              <ul className="space-y-2">
                {attention.map((r) => (
                  <li key={r.id} className="text-sm flex justify-between gap-2">
                    <span className="min-w-0">
                      <span className="block truncate text-fg">{r.batch_label || 'Class'} · {new Date(`${r.class_date}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>
                      {r.students.some((s) => s.decision === 'rejected') && (
                        <span className="block text-xs text-danger-700 truncate">{r.students.filter((s) => s.decision === 'rejected').map((s, i) => <React.Fragment key={s.id}>{i ? '; ' : ''}<StudentName id={s.id}>{displayStudentName(s.full_name)}</StudentName>: {s.reject_reason}</React.Fragment>)}</span>
                      )}
                    </span>
                    <Badge tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      {open && (
        <FinishClassForm
          session={open.session}
          editing={open.session ? reqBySession.get(open.session.session_key) || null : null}
          onClose={() => setOpen(null)}
          onDone={(msg) => {
            setOpen(null);
            setNotice(msg);
            load();
          }}
        />
      )}
    </>
  );
};
