import React, { useCallback, useEffect, useState } from 'react';
import { CheckSquare } from 'lucide-react';
import { useAuth, useProfile } from '../../app/AuthContext';
import { Alert, Badge, Button, Card, ConfirmDialog, EmptyState, FilterBar, PageHeader, Select, Skeleton } from '../../components/ui';
import { AttendanceRequest, attendanceApi, STATUS_LABEL, STATUS_TONE } from '../../features/attendance/api';
import { clock } from '../../features/sessions/api';
import { StudentName } from '../../features/students/StudentPanel';
import { BarChart, C, ChartCard, Donut, slot } from '../../components/charts';
import { useLiveVersion } from '../../lib/useLiveVersion';
import { didNotArrive } from '../../lib/reads';
import { todayISO } from '../../features/schedule/shared';
import { academyZone } from '../../../shared/zone';
import { daysIntoWeek } from '../../../shared/week';

const STATUS_COLOR: Record<string, string> = { pending: C.warning, approved: C.good, partially_approved: slot(0), rejected: C.critical, withdrawn: C.muted };

/** Coach: status history of my attendance requests (Pending amber, Approved green, Rejected red with reason). */
export const MyRequestsPage: React.FC = () => {
  const profile = useProfile();
  const { isStaff } = useAuth();
  const [status, setStatus] = useState('all');
  const [rows, setRows] = useState<AttendanceRequest[] | null>(null);
  const [error, setError] = useState('');
  const [withdraw, setWithdraw] = useState<AttendanceRequest | null>(null);

  const load = useCallback((quiet?: boolean) => {
    if (quiet !== true) setRows(null);
    attendanceApi
      .requests({ status, coach: profile.id })   // an approver would get everyone's
      .then((r) => {
        setRows(r.requests);
        setError('');
      })
      .catch((e) => {
        setError(e.message);
        setRows((x) => (didNotArrive(e) && x) || []);
      });
  }, [status, profile.id]);
  useEffect(() => load(), [load]);
  // An approver's decision shows here within one live check
  useLiveVersion(() => load(true), ['attendance']);

  return (
    <>
      <PageHeader title="My Requests" icon={<CheckSquare className="w-5 h-5" />} description="Every class you submitted, and what the admin decided." />
      <FilterBar>
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-auto" aria-label="Status">
          <option value="all">All</option>
          <option value="pending">Pending approval</option>
          <option value="approved">Approved</option>
          <option value="partially_approved">Partially approved</option>
          <option value="rejected">Rejected</option>
          <option value="withdrawn">Withdrawn</option>
        </Select>
      </FilterBar>
      {error && <Alert tone="danger" className="mb-3">{error}</Alert>}
      {status === 'all' && rows && rows.length > 0 && <RequestCharts rows={rows} onStatus={setStatus} />}
      {rows === null ? (
        <Card>
          <Skeleton lines={5} />
        </Card>
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState title="No requests" message={`Use Finish class on the ${isStaff ? 'My classes' : 'Today'} page after each class.`} />
        </Card>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.id}>
              <Card>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-fg">
                      {r.batch_label || 'Class'} · {new Date(`${r.class_date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} · {clock(r.start_time)}
                    </div>
                    <div className="text-xs text-fg-muted">Submitted {new Date(r.submitted_at).toLocaleString(undefined, { timeZone: academyZone() })}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Badge>
                    {r.status === 'pending' && (
                      <Button size="sm" variant="ghost" onClick={() => setWithdraw(r)}>
                        Withdraw
                      </Button>
                    )}
                  </div>
                </div>
                <ul className="mt-2 flex flex-wrap gap-1">
                  {r.students.map((s) => (
                    <li key={s.id}>
                      <Badge tone={s.decision === 'approved' ? 'success' : s.decision === 'rejected' ? 'danger' : 'neutral'} title={s.reject_reason || undefined}>
                        <StudentName id={s.id}>{s.full_name}</StudentName>
                        {s.decision === 'rejected' && s.reject_reason ? ` — ${s.reject_reason}` : ''}
                      </Badge>
                    </li>
                  ))}
                </ul>
                {r.coach_note && <p className="text-xs text-fg-muted mt-2">Your note: {r.coach_note}</p>}
                {r.review_note && <p className="text-xs text-fg mt-1"><span className="font-medium">Admin's reply:</span> {r.review_note}</p>}
              </Card>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={Boolean(withdraw)}
        title="Withdraw this request?"
        message={`The admin will no longer see it. You can submit the class again from ${isStaff ? 'My classes' : 'Today'}.`}
        confirmLabel="Withdraw"
        onClose={() => setWithdraw(null)}
        onConfirm={async () => {
          try {
            await attendanceApi.withdraw(withdraw!.id);
            setWithdraw(null);
            load(true);
          } catch (e: any) {
            setError(e.message);
            setWithdraw(null);
          }
        }}
      />
    </>
  );
};

/** My requests at a glance: how they were decided, and how many I sent per week (last 8 weeks). */
const RequestCharts: React.FC<{ rows: AttendanceRequest[]; onStatus: (s: string) => void }> = ({ rows, onStatus }) => {
  const keys = ['pending', 'approved', 'partially_approved', 'rejected', 'withdrawn'];
  const parts = keys.map((k) => ({ key: k, label: STATUS_LABEL[k as keyof typeof STATUS_LABEL] || k, value: rows.filter((r) => r.status === k).length, color: STATUS_COLOR[k] })).filter((p) => p.value > 0);
  const today = new Date(`${todayISO()}T00:00:00`);
  const firstDay = new Date(today);
  firstDay.setDate(today.getDate() - daysIntoWeek((today.getDay() + 6) % 7));
  const weeks = Array.from({ length: 8 }, (_, i) => {
    const d = new Date(firstDay);
    d.setDate(firstDay.getDate() - 7 * (7 - i));
    return d;
  });
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const perWeek = weeks.map((w, i) => {
    const from = iso(w);
    const to = i < 7 ? iso(weeks[i + 1]) : '9999-12-31';
    return rows.filter((r) => r.class_date >= from && r.class_date < to).length;
  });
  const label = (d: Date) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  return (
    <div className="grid md:grid-cols-5 gap-4 mb-4">
      <ChartCard className="md:col-span-3" title="Classes submitted per week" subtitle="Last 8 weeks, by class date" live={['attendance']}
        table={{ columns: ['Week of', 'Requests'], rows: weeks.map((w, i) => [label(w), perWeek[i]]) }}>
        <BarChart height={160} ariaLabel="Requests per week" data={weeks.map((w, i) => ({ label: label(w), values: [perWeek[i]] }))}
          series={[{ key: 'n', label: 'Requests', color: C.accent }]} highlight={7} />
      </ChartCard>
      <ChartCard className="md:col-span-2" title="What was decided" subtitle="Click a part to filter" live={['attendance']}
        table={{ columns: ['Status', 'Requests'], rows: parts.map((p) => [p.label, p.value]) }}>
        <Donut size={130} ariaLabel="My requests by status" parts={parts} center={{ value: rows.length, label: 'requests' }} onSelect={onStatus} />
      </ChartCard>
    </div>
  );
};
