/**
 * Today → Schedule card (the earlier scheduler's Home, M1): this month and next at a glance — built / published, classes,
 * students with all their classes, students still missing classes — each opens on Month plans — with the Action Center and the
 * coach messages. The numbers are the month as it is now (the engine's month stats, the same shared read as Month
 * health), so a delete, move or restore shows at once; the build record is only the fallback (Part A4, 2026-12-13).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck, CalendarDays, Grid3x3, MessageSquare } from 'lucide-react';
import { Badge, Button, Card, CardHeader } from '../../components/ui';
import { engine, MonthState, scheduling } from '../schedule/engineApi';
import { addMonths, monthLabel, monthOf, todayISO } from '../schedule/shared';
import { useLiveVersion } from '../../lib/useLiveVersion';
import { weeklyLink } from '../weeklyPlan/logic';

export const ScheduleCard: React.FC = () => {
  const now = monthOf(todayISO());
  const next = addMonths(now, 1);
  const [rows, setRows] = useState<MonthState[] | null>(null);
  // APP-04: a failed read keeps what was shown; with nothing shown yet it says so (never "Not built" for both months)
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    return scheduling.months(now, next).then((r) => { setRows(r); setFailed(false); }).catch(() => setFailed(true));
  }, [now, next]);
  useEffect(() => {
    load();
  }, [load]);
  // A build, publish, Clear all or Force delete anywhere: the two months' lines follow (owner 2026-12-05: January's 200
  // students stayed on Today after Clear all until the page was opened again)
  useLiveVersion(load, ['schedule']);
  // Live month stats for built months (one shared engine read per month; refreshed with the schedule counter)
  const [live, setLive] = useState<Record<string, any>>({});
  const builtKey = (rows || []).filter((r) => r.built_at || r.state === 'locked').map((r) => r.month).join(',');
  const loadLive = useCallback(() => {
    const months = builtKey ? builtKey.split(',') : [];
    // a month that does not answer keeps the figures it had
    return Promise.all(months.map((m) => engine.activeSchedule(m).then((x: any) => [m, x] as const).catch(() => [m, undefined] as const)))
      .then((pairs) => setLive((old) => Object.fromEntries(pairs.map(([m, x]) => [m, x === undefined ? old[m] : x] as const).filter(([, x]) => x && typeof x.total_classes === 'number'))));
  }, [builtKey]);
  useEffect(() => {
    loadLive();
  }, [loadLive]);
  useLiveVersion(loadLive, ['schedule']);
  const by = new Map<string, MonthState>((rows || []).map((r) => [r.month, r] as [string, MonthState]));
  const line = (m: string) => {
    const r = by.get(m);
    const s = r?.build_summary;
    return (
      <li key={m} className="py-2 text-sm">
        <div className="flex items-center justify-between gap-2">
          <Link className="font-medium hover:underline" to={`/schedule/months?month=${m}`}>{monthLabel(m)}</Link>
          <Badge tone={r?.state === 'locked' ? 'success' : r?.built_at ? 'warning' : 'neutral'}>{r?.state === 'locked' ? 'Published' : r?.built_at ? 'Built (draft)' : 'Not built'}</Badge>
        </div>
        {live[m] ? (
          <div className="text-xs text-fg-muted mt-0.5">
            {live[m].total_classes} classes · {live[m].successfully_scheduled_students} of {live[m].total_students_considered} students have all their classes
            {live[m].unscheduled_students_count ? ` · ${live[m].unscheduled_students_count} still missing classes` : ''}
          </div>
        ) : s && !s.protected ? (
          <div className="text-xs text-fg-muted mt-0.5">
            {s.classes} classes · {s.students_full} of {s.students} students have all their classes
            {s.classes_missing ? ` · ${s.classes_missing} classes still missing` : ''}
          </div>
        ) : null}
      </li>
    );
  };
  return (
    <Card>
      <CardHeader icon={<CalendarCheck className="w-4 h-4" />} title="Schedule" action={<Link className="text-xs text-primary-700 hover:underline" to="/schedule/attention">Action Center</Link>} />
      {!rows ? (failed
        ? <div className="flex items-center gap-2 text-sm text-fg-muted mb-3"><span>The month plans could not be read just now.</span><Button size="sm" onClick={() => load()}>Try again</Button></div>
        : <p className="text-sm text-fg-muted">Loading…</p>) : <ul className="divide-y divide-border mb-3">{[now, next].map(line)}</ul>}
      <div className="flex flex-wrap gap-2">
        <Link to={`/schedule/months?month=${next}`}><Button size="sm" icon={<CalendarDays className="w-4 h-4" />}>Month plans</Button></Link>
        <Link to={weeklyLink()}><Button size="sm" icon={<Grid3x3 className="w-4 h-4" />}>Absolute Schedule</Button></Link>
        <Link to="/messages"><Button size="sm" icon={<MessageSquare className="w-4 h-4" />}>Coach messages</Button></Link>
      </div>
    </Card>
  );
};
