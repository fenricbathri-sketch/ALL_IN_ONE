/**
 * Coach workload (M6): classes, hours, student reach, target (monthly max), utilisation and status (Optimal ·
 * Under-utilised · Above target · No class times — information only), totals, search and status filter, a coach's timetable
 * (with Edit / Add class) and Excel / .ics / dispatch exports.
 * Every coach has the same colour (owner, 2026-12-20): the numbers and the status word tell them apart. Utilisation comes from
 * the engine (scheduler/app/engine/coach_load.py), the number it plans with: regular classes / class times in the coach's hours.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { attendanceApi, StatusSummary } from '../attendance/api';
import { todayISO } from './shared';
import { CalendarDays, Download, Plus, Share2 } from 'lucide-react';
import { Badge, Button, Card, FilterBar, Input, Select, Table } from '../../components/ui';
import { C, ChartCard, MeterList, StatTile } from '../../components/charts';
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
  regular_classes?: number;
  /** Class times in the coach's hours this month; null: no hours on record. */
  available_slots?: number | null;
  utilization_pct?: number | null;
}

/** The engine fills every coach up to this share of their class times before it holds anybody back. */
const BASELINE = 80;
const STATUSES = ['Optimal', 'Under-utilised', 'Above target', 'No class times'];
const status = (r: CoachRow) => {
  if (r.monthly_capacity_max && r.classes_scheduled > r.monthly_capacity_max) return 'Above target';
  if (!r.available_slots) return 'No class times';
  return (r.utilization_pct ?? 0) < BASELINE ? 'Under-utilised' : 'Optimal';
};
const percent = (r: CoachRow) => (r.utilization_pct == null ? '—' : `${r.utilization_pct}%`);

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
          <option value="">Any status</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}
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
          const slots = rows.reduce((n, r) => n + (r.available_slots || 0), 0);
          const used = rows.reduce((n, r) => n + (r.available_slots ? r.regular_classes || 0 : 0), 0);
          const byShare = [...rows].sort((a, b) => (b.utilization_pct ?? -1) - (a.utilization_pct ?? -1) || a.coach_name.localeCompare(b.coach_name));
          const columns: Column<CoachRow>[] = [
            { key: 'coach', header: 'Coach', render: (r) => <CoachName name={r.coach_name} className="font-medium" />, sortValue: (r) => r.coach_name },
            {
              key: 'classes', header: 'Classes', align: 'right', sortValue: (r) => r.classes_scheduled,
              render: (r) => (
                <span className="inline-flex items-center gap-2">
                  <span className="hidden md:inline-block w-24 h-1.5 rounded-full bg-surface-muted overflow-hidden"><span className="block h-full" style={{ width: `${(100 * (r.classes_scheduled || 0)) / max}%`, background: C.accent }} /></span>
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
                    {h?.classes_held ?? 0}{h?.not_submitted ? <span className="text-fg-muted"> · {h.not_submitted} not submitted</span> : null}
                  </span>
                );
              },
            },
            {
              key: 'att', header: 'Attendance', align: 'right', sortValue: (r) => metricOf(r.coach_name)?.absolute_pct ?? -1,
              render: (r) => (metrics === null ? <span className="text-fg-subtle">…</span> : <MetricsInline plain metrics={metricOf(r.coach_name)} breakdownHref={idOf(r.coach_name) ? `/coaches/attendance?coach=${idOf(r.coach_name)}&month=${month}&mode=monthly` : undefined} />),
            },
            { key: 'total', header: 'Total', align: 'right', sortValue: (r) => metricOf(r.coach_name)?.total_pct ?? -1, render: (r) => <TotalInline plain metrics={metricOf(r.coach_name)} /> },
            { key: 'hours', header: 'Hours', align: 'right', sortValue: (r) => r.total_hours, render: (r) => <span className="tabular-nums">{r.total_hours}</span> },
            { key: 'students', header: 'Student seats', align: 'right', sortValue: (r) => r.unique_students, render: (r) => <span className="tabular-nums">{r.unique_students}</span> },
            { key: 'target', header: 'Target (max)', align: 'right', hideOnMobile: true, render: (r) => <span className="tabular-nums">{r.monthly_capacity_max || '—'}</span> },
            {
              key: 'util', header: 'Utilisation', align: 'right', sortValue: (r) => r.utilization_pct ?? -1,
              render: (r) => (
                <span className="inline-flex flex-col items-end tabular-nums">
                  <span className="font-semibold">{percent(r)}</span>
                  {r.available_slots ? <span className="text-[11px] text-fg-muted">{r.regular_classes ?? 0} / {r.available_slots} class times</span> : null}
                </span>
              ),
            },
            { key: 'status', header: 'Status', render: (r) => <Badge>{status(r)}</Badge>, sortValue: (r) => status(r) },
            { key: 'levels', header: 'Levels', hideOnMobile: true, render: (r) => <div className="flex flex-wrap gap-1">{!r.levels_taught?.length && <span className="text-fg-muted">No level yet</span>}{(r.levels_taught || []).map((l) => {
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
                <StatTile label="Utilisation" value={slots ? Math.round((100 * used) / slots) : null} suffix={slots ? '%' : undefined} hint={slots ? `${used} of ${slots} class times used` : 'No class times yet'} />
              </div>
              {rows.length > 0 && (
                <ChartCard className="mb-3" title="Utilisation per coach" subtitle="Regular classes out of the class times in the coach's hours this month" live={['schedule']}
                  table={{ columns: ['Coach', 'Utilisation', 'Regular classes', 'Class times', 'Status'], rows: byShare.map((r) => [displayCoachName(r.coach_name), percent(r), r.regular_classes ?? 0, r.available_slots ?? '—', status(r)]) }}>
                  <MeterList rows={byShare.map((r) => ({
                    key: r.coach_name,
                    label: displayCoachName(r.coach_name),
                    value: r.regular_classes || 0,
                    max: r.available_slots || 1,
                    figure: r.available_slots
                      ? <><span className="font-semibold text-fg">{percent(r)}</span> · {r.regular_classes ?? 0} / {r.available_slots}</>
                      : 'No class times',
                    onClick: () => navigate(`/schedule/coaches?coach=${encodeURIComponent(r.coach_name)}&month=${month}`),
                  }))} />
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
