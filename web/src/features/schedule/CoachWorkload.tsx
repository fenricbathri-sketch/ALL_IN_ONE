/**
 * Coach workload (M6): classes, hours, student reach, target (monthly max), utilisation and status (Optimal ·
 * Under-utilised · Above target — information only), totals, search and status filter, a coach's timetable (with Edit /
 * Add class) and Excel / .ics / dispatch exports.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { attendanceApi, StatusSummary } from '../attendance/api';
import { todayISO } from './shared';
import { CalendarDays, Download, Plus, Share2 } from 'lucide-react';
import { Badge, Button, Card, FilterBar, Input, Select, Table } from '../../components/ui';
import { ChartCard, MeterList, StatTile } from '../../components/charts';
import type { Column } from '../../components/ui';
import { engine, engineFiles } from './engineApi';
import { EngineView, useEngine } from './useEngine';
import { ClassEditor, EditorState } from './ClassEditor';
import { DispatchDialog } from './DispatchDialog';
import { useLiveVersion } from '../../lib/useLiveVersion';
import { useUrlState } from '../../lib/navigation';
import { displayCoachName } from '../../../shared/names';
import { useNavigate } from 'react-router-dom';
import { CoachName } from '../coaches/CoachPanel';
import { useCoaches } from './lookups';
import { useAcademyConfig } from '../academy/api';
import { levelCode, levelNumber, levelTitle } from '../../../shared/levels';
import { useLatest } from '../../lib/useLatest';
import { MetricsInline, TotalInline, useMonthMetrics } from '../coachAttendance/Metrics';

interface CoachRow {
  coach_name: string;
  classes_scheduled: number;
  total_hours: number;
  unique_students: number;
  levels_taught: string[];
  monthly_capacity_max?: number;
  monthly_capacity_min?: number;
}

const status = (r: CoachRow) => {
  const max = r.monthly_capacity_max || 0;
  if (!max) return 'Optimal';
  if (r.classes_scheduled > max) return 'Above target';
  return r.classes_scheduled < (r.monthly_capacity_min || max * 0.5) ? 'Under-utilised' : 'Optimal';
};
const STATUS_TONE: Record<string, 'success' | 'warning' | 'neutral'> = { Optimal: 'success', 'Above target': 'warning', 'Under-utilised': 'neutral' };

export const CoachWorkload: React.FC<{ month: string; onMonth: (m: string) => void }> = ({ month, onMonth }) => {
  const navigate = useNavigate();
  const { state, reload } = useEngine(() => Promise.all([engine.effective(month), engine.activeSchedule(month).catch(() => null)]), [month]);
  const [q, setQ] = useUrlState('q');
  // I1.4: classes actually held so far (approved attendance), next to the planned classes
  const [held, setHeld] = useState<StatusSummary['by_coach'] | null>(null);
  const latest = useLatest();
  const { config } = useAcademyConfig();
  const loadHeld = useCallback(() => {
    const mine = latest();
    const [y, m] = month.split('-').map(Number);
    const last = `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
    const today = todayISO();
    if (`${month}-01` > today) return;
    return attendanceApi.statusSummary(`${month}-01`, today < last ? today : last).then((r) => mine() && setHeld(r.by_coach)).catch(() => undefined);
  }, [month, latest]);
  useEffect(() => {
    setHeld(null);
    void loadHeld();
  }, [loadHeld]);
  useLiveVersion(loadHeld, ['attendance', 'coach_attendance', 'sessions']);
  const [st, setSt] = useUrlState('status');
  const [editing, setEditing] = useState<EditorState | null>(null);
  const [dispatch, setDispatch] = useState<{ coach: string; scheduleId: string } | null>(null);
  // a hand-over / Undo moves classes between coaches: the numbers follow at once (BREAK_HANDOVER Part 7)
  useLiveVersion(reload, ['schedule', 'config', 'attendance', 'sessions', 'coach_attendance']);
  // Part 6.2: Absolute / +Additional / Total attendance per coach (engine name → Clevermate coach)
  const metrics = useMonthMetrics(month);
  const coachList = useCoaches();
  const idOf = (name: string) => coachList.find((c) => c.engine_key && c.engine_key.toUpperCase() === name.toUpperCase())?.profile_id;
  const metricOf = (name: string) => {
    const id = idOf(name);
    return id ? metrics?.get(id) : undefined;
  };
  return (
    <>
      <FilterBar>
        <Input aria-label="Search coach or level" placeholder="Search coach or level" className="w-56" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select aria-label="Status" className="w-auto" value={st} onChange={(e) => setSt(e.target.value)}>
          <option value="">Any status</option><option>Optimal</option><option>Under-utilised</option><option>Above target</option>
        </Select>
        <Button size="sm" className="ml-auto" icon={<Plus className="w-4 h-4" />} onClick={() => setEditing({ mode: 'new', date: `${month}-01` })}>Add class</Button>
      </FilterBar>
      <EngineView state={state} reload={reload}>
        {([eff, active]: [any, any]) => {
          const all: CoachRow[] = eff.coach_summaries || [];
          const needle = q.trim().toLowerCase();
          const rows = all.filter((r) => (!st || status(r) === st) && (!needle || `${r.coach_name} ${(r.levels_taught || []).join(' ')}`.toLowerCase().includes(needle)));
          const scheduleId: string | undefined = active?.schedule_id || active?.schedule?.schedule_id;
          const max = Math.max(1, ...rows.map((r) => r.classes_scheduled || 0));
          const hours = rows.reduce((n, r) => n + (r.total_hours || 0), 0);
          const withMax = rows.filter((r) => r.monthly_capacity_max);
          const util = withMax.length ? Math.round((100 * withMax.reduce((n, r) => n + r.classes_scheduled / (r.monthly_capacity_max as number), 0)) / withMax.length) : null;
          const columns: Column<CoachRow>[] = [
            { key: 'coach', header: 'Coach', render: (r) => <CoachName name={r.coach_name} className="font-medium" />, sortValue: (r) => r.coach_name },
            {
              key: 'classes', header: 'Classes', align: 'right', sortValue: (r) => r.classes_scheduled,
              render: (r) => (
                <span className="inline-flex items-center gap-2">
                  <span className="hidden md:inline-block w-24 h-1.5 rounded-full bg-surface-muted overflow-hidden"><span className="block h-full bg-primary" style={{ width: `${(100 * (r.classes_scheduled || 0)) / max}%` }} /></span>
                  <span className="tabular-nums">{r.classes_scheduled}</span>
                </span>
              ),
            },
            {
              key: 'held', header: 'Held so far', align: 'right', hideOnMobile: true, sortValue: (r) => held?.[r.coach_name.toUpperCase()]?.classes_held ?? -1,
              render: (r) => {
                const h = held?.[r.coach_name.toUpperCase()];
                return held === null ? <span className="text-fg-subtle">—</span> : (
                  <span className="tabular-nums" title={h ? `${h.classes_held} classes with approved attendance · ${h.students_attended} students present · ${h.absences} absences · ${h.not_submitted} not submitted` : 'No published classes yet'}>
                    {h?.classes_held ?? 0}{h?.not_submitted ? <span className="text-warning-700"> · {h.not_submitted} not submitted</span> : null}
                  </span>
                );
              },
            },
            {
              key: 'att', header: 'Attendance', align: 'right', sortValue: (r) => metricOf(r.coach_name)?.absolute_pct ?? -1,
              render: (r) => (metrics === null ? <span className="text-fg-subtle">…</span> : <MetricsInline metrics={metricOf(r.coach_name)} breakdownHref={idOf(r.coach_name) ? `/coaches/attendance?coach=${idOf(r.coach_name)}&month=${month}&mode=monthly` : undefined} />),
            },
            { key: 'total', header: 'Total', align: 'right', sortValue: (r) => metricOf(r.coach_name)?.total_pct ?? -1, render: (r) => <TotalInline metrics={metricOf(r.coach_name)} /> },
            { key: 'hours', header: 'Hours', align: 'right', sortValue: (r) => r.total_hours, render: (r) => <span className="tabular-nums">{r.total_hours}</span> },
            { key: 'students', header: 'Student seats', align: 'right', sortValue: (r) => r.unique_students, render: (r) => <span className="tabular-nums">{r.unique_students}</span> },
            { key: 'target', header: 'Target (max)', align: 'right', hideOnMobile: true, render: (r) => <span className="tabular-nums">{r.monthly_capacity_max || '—'}</span> },
            {
              key: 'util', header: 'Utilisation', align: 'right', sortValue: (r) => (r.monthly_capacity_max ? r.classes_scheduled / r.monthly_capacity_max : 0),
              render: (r) => <span className="tabular-nums">{r.monthly_capacity_max ? `${Math.round((100 * r.classes_scheduled) / r.monthly_capacity_max)}%` : '—'}</span>,
            },
            { key: 'status', header: 'Status', render: (r) => <Badge tone={STATUS_TONE[status(r)]}>{status(r)}</Badge>, sortValue: (r) => status(r) },
            { key: 'levels', header: 'Levels', hideOnMobile: true, render: (r) => <div className="flex flex-wrap gap-1">{(r.levels_taught || []).map((l) => {
              const n = levelNumber(l);
              return <Badge key={l} title={n ? levelTitle(n, config?.levels.find((x) => x.number === n)?.name) : undefined}>{n ? levelCode(n) : l}</Badge>;
            })}</div> },
            {
              key: 'actions', header: '', hideOnMobile: true,
              render: (r) => (
                <span className="flex gap-1 flex-wrap">
                  <Button size="sm" variant="ghost" icon={<CalendarDays className="w-3.5 h-3.5" />} onClick={() => navigate(`/schedule/coaches?coach=${encodeURIComponent(r.coach_name)}&month=${month}`)}>Timetable</Button>
                  <Button size="sm" variant="ghost" icon={<Plus className="w-3.5 h-3.5" />} onClick={() => setEditing({ mode: 'new', date: `${month}-01`, coach_name: r.coach_name })}>Class</Button>
                  {scheduleId && <Button size="sm" variant="ghost" icon={<Download className="w-3.5 h-3.5" />} onClick={() => engineFiles.coachExcel(scheduleId, r.coach_name, month)}>Excel</Button>}
                  {scheduleId && <Button size="sm" variant="ghost" icon={<Download className="w-3.5 h-3.5" />} onClick={() => engineFiles.coachIcs(scheduleId, r.coach_name, month)}>.ics</Button>}
                  {/* M6.08: dispatch & share (Excel + calendar + WhatsApp, editable text, print) */}
                  {scheduleId && <Button size="sm" variant="ghost" icon={<Share2 className="w-3.5 h-3.5" />} onClick={() => setDispatch({ coach: r.coach_name, scheduleId })}>Send…</Button>}
                </span>
              ),
            },
          ];
          return (
            <>
              <div className="grid grid-cols-3 gap-3 mb-3">
                <StatTile label="Coaches" value={rows.length} />
                <StatTile label="Hours" value={hours} />
                <StatTile label="Average utilisation" value={util} suffix={util === null ? undefined : '%'} hint="Information only, nothing is blocked" tone={util !== null && util > 100 ? 'warning' : 'neutral'} />
              </div>
              {rows.length > 0 && (
                <ChartCard className="mb-3" title="Classes per coach vs target" subtitle="Bar fills to the coach's monthly maximum; amber is above target" live={['schedule']}
                  table={{ columns: ['Coach', 'Classes', 'Target (max)', 'Status'], rows: [...rows].sort((a, b) => b.classes_scheduled - a.classes_scheduled).map((r) => [displayCoachName(r.coach_name), r.classes_scheduled, r.monthly_capacity_max || '—', status(r)]) }}>
                  <MeterList rows={[...rows].sort((a, b) => b.classes_scheduled - a.classes_scheduled).map((r) => {
                    const s = status(r);
                    return {
                      key: r.coach_name,
                      label: displayCoachName(r.coach_name),
                      value: r.classes_scheduled || 0,
                      max: r.monthly_capacity_max || max,
                      tone: s === 'Above target' ? 'warning' as const : s === 'Under-utilised' ? 'muted' as const : 'accent' as const,
                      figure: <span className="tabular-nums">{r.classes_scheduled}{r.monthly_capacity_max ? <span className="text-fg-muted"> / {r.monthly_capacity_max}</span> : null}</span>,
                      onClick: () => navigate(`/schedule/coaches?coach=${encodeURIComponent(r.coach_name)}&month=${month}`),
                    };
                  })} />
                </ChartCard>
              )}
              <Card padded={false}><Table columns={columns} rows={rows} rowKey={(r) => r.coach_name} initialSort={{ key: 'classes', dir: 'desc' }} /></Card>
              <p className="text-xs text-fg-muted mt-2">Showing {rows.length} of {all.length} coaches.</p>
              {editing && <ClassEditor state={editing} onClose={() => setEditing(null)} onSaved={() => (setEditing(null), reload())} />}
              <DispatchDialog open={Boolean(dispatch)} onClose={() => setDispatch(null)} coach={dispatch?.coach || ''} scheduleId={dispatch?.scheduleId || null} month={month} />
            </>
          );
        }}
      </EngineView>
    </>
  );
};
