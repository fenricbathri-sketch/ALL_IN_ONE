/**
 * Coaches → Coach work (Part C4): the engine's coach workload, moved here from the Schedule tabs. The month is kept in the
 * URL (?month=YYYY-MM); the old address /schedule/workload redirects here with its query string.
 */
import React from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Gauge } from 'lucide-react';
import { PageHeader, RefreshButton } from '../components/ui';
import { CoachWorkload } from '../features/schedule/CoachWorkload';
import { MonthBar } from '../features/schedule/MonthBar';
import { monthOf, todayISO } from '../features/schedule/shared';
import { rememberedMonth } from '../lib/scheduleMonth';

export const CoachWorkPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const month = params.get('month') || rememberedMonth() || monthOf(todayISO());
  const setMonth = (m: string) =>
    setParams((p) => {
      p.set('month', m);
      return p;
    });
  return (
    <>
      <PageHeader
        title="Coach work"
        icon={<Gauge className="w-5 h-5" />}
        description="Each coach's classes this month against their monthly number and hours."
        actions={
          <>
            <RefreshButton size="md" />
            <Link to="/coaches" className="text-xs text-primary-700 hover:underline inline-flex items-center gap-1">
              <ArrowLeft className="w-3.5 h-3.5" /> Coaches
            </Link>
          </>
        }
      />
      <MonthBar month={month} onMonth={setMonth} />
      <CoachWorkload month={month} onMonth={setMonth} />
    </>
  );
};

/** /schedule/workload → /coaches/work, keeping ?month= and the rest of the query string. */
export const ScheduleWorkloadRedirect: React.FC = () => {
  const [params] = useSearchParams();
  const qs = params.toString();
  return <Navigate to={`/coaches/work${qs ? `?${qs}` : ''}`} replace />;
};
