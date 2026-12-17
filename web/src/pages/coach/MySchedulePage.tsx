import React, { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Download } from 'lucide-react';
import { displayStudentName } from '../../../shared/names';
import { Alert, Badge, Button, Card, EmptyState, FilterBar, PageHeader, Skeleton } from '../../components/ui';
import { ClassSession, clock, sessionsApi } from '../../features/sessions/api';
import { MonthPicker, monthOf, todayISO } from '../../features/schedule/shared';
import { downloadApiFile } from '../../lib/download';
import { StudentName } from '../../features/students/StudentPanel';
import { BarChart, C, ChartCard } from '../../components/charts';
import { useLiveVersion } from '../../lib/useLiveVersion';
import { didNotArrive } from '../../lib/reads';
import { levelText } from '../../../shared/levels';

/** Coach: my published classes for a month, grouped by day, with a calendar (.ics) download. */
export const MySchedulePage: React.FC = () => {
  const [month, setMonth] = useState(monthOf(todayISO()));
  const [rows, setRows] = useState<ClassSession[] | null>(null);
  const [error, setError] = useState('');

  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (tick === 0) setRows(null);
    setError('');
    sessionsApi
      .mine({ month })
      .then((r) => setRows(r.sessions))
      .catch((e) => {
        setError(e.message);
        setRows((x) => (didNotArrive(e) && x) || []);
      });
  }, [month, tick]);
  useEffect(() => setTick(0), [month]);
  // A re-published month shows here within one live check
  useLiveVersion(() => setTick((t) => t + 1), ['schedule', 'sessions']);

  const byDay = useMemo(() => {
    const m = new Map<string, ClassSession[]>();
    (rows || []).forEach((s) => m.set(s.class_date, [...(m.get(s.class_date) || []), s]));
    return [...m.entries()];
  }, [rows]);
  const today = todayISO();
  const perDay = new Map(byDay.map(([d, list]) => [d, list.length]));
  const days = (() => {
    const [y, m] = month.split('-').map(Number);
    return Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
  })();

  return (
    <>
      <PageHeader
        title="My Schedule"
        icon={<CalendarDays className="w-5 h-5" />}
        description="Your classes as published by the academy."
        actions={
          <Button icon={<Download className="w-4 h-4" />} onClick={() => downloadApiFile(`/api/my/sessions.ics?month=${month}`, `my-classes-${month}.ics`).catch((e) => setError(e.message))}>
            Add to calendar (.ics)
          </Button>
        }
      />
      <FilterBar>
        <MonthPicker value={month} onChange={setMonth} />
        {rows && <span className="text-sm text-fg-muted">{rows.length} classes</span>}
      </FilterBar>
      {error && <Alert tone="danger" className="mb-3">{error}</Alert>}
      {rows === null ? (
        <Card>
          <Skeleton lines={6} />
        </Card>
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState icon={<CalendarDays className="w-5 h-5" />} title="No classes published for this month" message="When the academy publishes the month's schedule, your classes appear here." />
        </Card>
      ) : (
        <div className="space-y-3">
          <ChartCard title="My classes, day by day" subtitle="Click a day to jump to it; today is highlighted" live={['schedule']}
            table={{ columns: ['Date', 'Classes'], rows: days.map((d) => [d, perDay.get(d) || 0]) }}>
            <BarChart height={150} ariaLabel="My classes per day" data={days.map((d) => ({ label: String(Number(d.slice(8))), hint: d, values: [perDay.get(d) || 0] }))}
              series={[{ key: 'n', label: 'Classes', color: C.accent }]} highlight={days.indexOf(today) >= 0 ? days.indexOf(today) : undefined}
              onSelect={(i) => document.getElementById(`day-${days[i]}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })} />
          </ChartCard>
          {byDay.map(([day, list]) => (
            <Card key={day} id={`day-${day}`} className={day === today ? 'border-primary-300 scroll-mt-20' : 'scroll-mt-20'}>
              <h3 className="text-sm font-semibold text-fg mb-2">
                {new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
                {day === today && <Badge tone="primary" className="ml-2">Today</Badge>}
              </h3>
              <ul className="divide-y divide-border">
                {list.map((s) => (
                  <li key={s.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="font-medium text-fg w-20">{clock(s.start_time)}</span>
                    <span className="flex-1 min-w-0 text-fg">
                      {s.batch_label || levelText(s.level_name)}
                      <span className="block text-xs text-fg-muted truncate">{s.students.length ? s.students.map((x, i) => <React.Fragment key={x.id}>{i ? ', ' : ''}<StudentName id={x.id}>{displayStudentName(x.full_name)}</StudentName>{x.compensation ? ' (C)' : ''}</React.Fragment>) : 'No students listed'}</span>
                    </span>
                    {s.kind === 'tournament' && <Badge tone="warning">Tournament</Badge>}
                    {s.level_name && <Badge>{levelText(s.level_name)}</Badge>}
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}
    </>
  );
};
