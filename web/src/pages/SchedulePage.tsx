import React from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CalendarDays } from 'lucide-react';
import { PageHeader, RefreshButton, Tabs } from '../components/ui';
import { DayPlanner } from '../features/schedule/DayPlanner';
import { WeekView } from '../features/schedule/WeekView';
import { MonthPlans } from '../features/schedule/MonthPlans';
import { ActionCenter } from '../features/schedule/ActionCenter';
import { WaitingLists } from '../features/schedule/WaitingLists';
import { EngineChanges } from '../features/schedule/EngineChanges';
import { CapacityPanel } from '../features/schedule/CapacityPanel';
import { FullSchedule } from '../features/schedule/FullSchedule';
import { CoachSchedule, StudentSchedule } from '../features/schedule/PersonSchedule';
import { monthOf, todayISO } from '../features/schedule/shared';
import { MonthBar } from '../features/schedule/MonthBar';
import { HolidaysPanel } from '../features/absences/HolidaysPanel';
import { TournamentsPanel } from '../features/absences/TournamentsPanel';
import { rememberedMonth } from '../lib/scheduleMonth';
import { SCHEDULE_TAB_LIST } from '../lib/navigation';
import { NotFoundPage } from '../app/guards';
import { hasTournaments } from '../../shared/basics';

type Tab = 'day' | 'week' | 'full' | 'students' | 'coaches' | 'months' | 'attention' | 'waiting' | 'changes' | 'capacity' | 'tournaments' | 'holidays';

/**
 * Schedule (NAVIGATION.md #3): Day Planner · Week · Full schedule · Student / Coach schedule · Month Plans · Action Center ·
 * Waiting lists · Changes (the event log with repairs, H5) ·
 * Tournaments · Holidays (Coach workload moved to Coaches → Coach work, Part C4). One month for every tab (M0.02): the month bar on top, kept in the URL and
 * when switching tabs; the Day Planner and Week follow it with their date.
 */
export const SchedulePage: React.FC = () => {
  const { tab = 'day' } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const remembered = rememberedMonth();
  const today = todayISO();
  const date = params.get('date') || (remembered && remembered !== monthOf(today) && !params.get('month') ? `${remembered}-01` : today);
  const month = params.get('month') || monthOf(date);
  const dated = tab === 'day' || tab === 'week';
  const setDate = (d: string) => setParams((p) => {
    p.set('date', d);
    p.delete('month');
    return p;
  });
  const setMonth = (m: string) => setParams((p) => {
    p.set('month', m);
    return p;
  });
  /** The month bar on the Day Planner / Week moves the date into that month (today when it is this month). */
  const pickMonth = (m: string) => (dated ? setDate(m === monthOf(today) ? today : `${m}-01`) : setMonth(m));
  const go = (t: Tab, extra?: Record<string, string>) =>
    navigate({ pathname: `/schedule/${t}`, search: new URLSearchParams({ date, ...(params.get('month') ? { month } : {}), ...(extra || {}) }).toString() });
  if (!SCHEDULE_TAB_LIST.some(([id]) => id === tab)) return <NotFoundPage />;

  return (
    <>
      <PageHeader title="Schedule" icon={<CalendarDays className="w-5 h-5" />} description="Plan classes with the scheduling engine. Every change is checked against the academy's rules."
        actions={<RefreshButton size="md" />} />
      <Tabs<Tab>
        value={tab as Tab}
        onChange={(t) => go(t)}
        tabs={SCHEDULE_TAB_LIST.filter(([id]) => id !== 'tournaments' || id === tab || hasTournaments()).map(([id, label]) => ({ id, label }))}
      />
      {/* The fixed week belongs to no month */}
      {tab !== 'holidays' && !(tab === 'attention' && params.get('section') === 'weekly') && <MonthBar month={month} onMonth={pickMonth} />}
      {tab === 'day' && <DayPlanner date={date} onDate={setDate} />}
      {tab === 'week' && <WeekView date={date} onDate={setDate} onOpenDay={(d) => go('day', { date: d })} />}
      {tab === 'full' && <FullSchedule month={month} onMonth={setMonth} />}
      {tab === 'students' && <StudentSchedule month={month} onMonth={setMonth} />}
      {tab === 'coaches' && <CoachSchedule month={month} onMonth={setMonth} />}
      {tab === 'months' && <MonthPlans month={month} />}
      {tab === 'attention' && <ActionCenter month={month} onMonth={setMonth} />}
      {tab === 'waiting' && <WaitingLists month={month} />}
      {tab === 'changes' && <EngineChanges month={month} />}
      {tab === 'capacity' && <CapacityPanel month={month} />}
      {tab === 'tournaments' && <TournamentsPanel month={month} onMonth={setMonth} />}
      {tab === 'holidays' && <HolidaysPanel />}
    </>
  );
};
