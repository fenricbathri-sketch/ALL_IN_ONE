import React, { useEffect, useRef, useState } from 'react';
import { GraduationCap } from 'lucide-react';
import { displayStudentName } from '../../../shared/names';
import { Alert, Badge, Card, EmptyState, FilterBar, PageHeader, ProgressBar, SearchInput, Skeleton, Table } from '../../components/ui';
import type { Column } from '../../components/ui';
import { attendanceApi, QuotaRow } from '../../features/attendance/api';
import { MonthPicker, monthOf, todayISO } from '../../features/schedule/shared';
import { StudentName } from '../../features/students/StudentPanel';
import { BarChart, C, ChartCard, SegmentedBar, slot } from '../../components/charts';
import { useLiveVersion } from '../../lib/useLiveVersion';
import { didNotArrive } from '../../lib/reads';
import { levelCode, levelLabel, removedMark, shownLevels } from '../../../shared/levels';

/** Coach: my students — level, quota remaining this month, last class. No contacts, fees or records. */
export const MyStudentsPage: React.FC = () => {
  const [month, setMonth] = useState(monthOf(todayISO()));
  const [rows, setRows] = useState<QuotaRow[] | null>(null);
  const [q, setQ] = useState('');
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  // APP-03: a new month never shows the month before while it loads, and an answer that comes after a newer request is dropped
  const shownMonth = useRef('');
  useEffect(() => {
    let live = true;
    if (tick === 0 || shownMonth.current !== month) setRows(null);
    attendanceApi
      .myQuota(month)
      .then((r) => {
        if (!live) return;
        shownMonth.current = month;
        setRows(r.rows);
        setError('');
      })
      .catch((e) => {
        if (!live) return;
        setError(e.message);
        setRows((x) => (didNotArrive(e) && shownMonth.current === month && x) || []);
      });
    return () => { live = false; };
  }, [month, tick]);
  useEffect(() => setTick(0), [month]);
  // Approvals and schedule changes move the quota: follow them without a skeleton flash
  useLiveVersion(() => setTick((t) => t + 1), ['attendance', 'schedule']);

  const filtered = (rows || []).filter((r) => !q.trim() || r.full_name.toLowerCase().includes(q.trim().toLowerCase()));
  const columns: Column<QuotaRow>[] = [
    { key: 'name', header: 'Student', render: (r) => <span className="font-medium"><StudentName id={r.student_id}>{displayStudentName(r.full_name)}</StudentName>{r.student_code && <span className="ml-1.5 text-xs font-mono text-fg-muted">{r.student_code}</span>}</span>, sortValue: (r) => r.full_name },
    { key: 'level', header: 'Level', render: (r) => <Badge tone="primary">{levelLabel(r.level)}</Badge>, sortValue: (r) => r.level },
    {
      key: 'quota',
      header: 'This month',
      sortValue: (r) => r.remaining ?? 999,
      render: (r) =>
        r.quota === null ? (
          <span className="text-fg-muted text-xs">No quota set · {r.completed} done</span>
        ) : (
          <div className="min-w-40">
            <div className="flex justify-between text-xs mb-1">
              <span>{r.completed}/{r.quota} done</span>
              <span className={r.over_quota ? 'text-warning-700 font-semibold' : 'text-fg-muted'}>{r.over_quota ? 'extra classes' : `${r.remaining} left`}</span>
            </div>
            <ProgressBar value={r.completed} max={r.quota} tone={r.over_quota || (r.remaining ?? 0) <= 2 ? 'warning' : 'primary'} />
          </div>
        ),
    },
    { key: 'pending', header: 'Waiting approval', align: 'right', sortValue: (r) => r.pending, render: (r) => (r.pending ? <Badge tone="warning">{r.pending}</Badge> : <span className="text-fg-subtle">—</span>) },
    { key: 'last', header: 'Last class', sortValue: (r) => r.last_class, render: (r) => (r.last_class ? new Date(`${r.last_class}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '—') },
  ];

  return (
    <>
      <PageHeader title="My Students" icon={<GraduationCap className="w-5 h-5" />} description="Students assigned to you or in your classes this month." />
      <FilterBar>
        <MonthPicker value={month} onChange={setMonth} />
        <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search students" />
      </FilterBar>
      {error && <Alert tone="danger" className="mb-3">{error}</Alert>}
      {rows && rows.length > 0 && <MyStudentCharts rows={rows} />}
      {rows === null ? (
        <Card>
          <Skeleton lines={6} />
        </Card>
      ) : (
        <Table columns={columns} rows={filtered} rowKey={(r) => r.student_id} initialSort={{ key: 'name', dir: 'asc' }} empty={<Card><EmptyState title="No students yet" message="Students assigned to you, or in your published classes, appear here." /></Card>} />
      )}
    </>
  );
};

/** My students by level, and where their month's quota stands. */
const MyStudentCharts: React.FC<{ rows: QuotaRow[] }> = ({ rows }) => {
  // every level in use, in the Settings order (also with 0 students), and a removed one only while a student here has it
  const levels: number[] = shownLevels(rows.map((r) => r.level));
  const withQuota = rows.filter((r) => r.quota !== null);
  const over = withQuota.filter((r) => r.over_quota).length;
  const low = withQuota.filter((r) => !r.over_quota && (r.remaining ?? 0) <= 2).length;
  return (
    <div className="grid md:grid-cols-5 gap-4 mb-4">
      <ChartCard className="md:col-span-3" title="Students by level" subtitle={`${rows.length} students`} live={['attendance', 'schedule']}
        table={{ columns: ['Level', 'Students'], rows: levels.map((l) => [`${levelLabel(l)}${removedMark(l)}`, rows.filter((r) => r.level === l).length]) }}>
        <BarChart height={160} ariaLabel="My students by level" data={levels.map((l) => ({ label: `${levelCode(l)}${removedMark(l)}`, hint: `${levelLabel(l)}${removedMark(l)}`, values: [rows.filter((r) => r.level === l).length] }))}
          series={[{ key: 'n', label: 'Students', color: C.accent }]} />
      </ChartCard>
      <ChartCard className="md:col-span-2" title="Quota this month" subtitle={`${withQuota.length} with a quota`} live={['attendance']}
        table={{ columns: ['Group', 'Students'], rows: [['Classes left', withQuota.length - low - over], ['2 or fewer left', low], ['Extra classes', over]] }}>
        <SegmentedBar tall ariaLabel="Quota status of my students" parts={[
          { key: 'ok', label: 'Classes left', value: withQuota.length - low - over, color: slot(0) },
          { key: 'low', label: '2 or fewer left', value: low, color: C.warning },
          { key: 'over', label: 'Extra classes', value: over, color: C.muted },
        ]} />
      </ChartCard>
    </div>
  );
};
