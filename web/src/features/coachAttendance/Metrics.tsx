/**
 * The three attendance numbers of a coach (BREAK_HANDOVER_BUILD_PROMPT Part 6.2), on Coach attendance and Coach work:
 *   Absolute Attendance — own classes only (cover / extra never count), coloured on the percentage scale
 *   +N Additional / Cover Classes — extra classes taken, with the cover ones listed (date, time, batch type, coach covered)
 *   Total Attendance % — (own taken + additional taken) / the month's baseline (their classes on the 1st) × 100
 * The numbers come from the server (shared/coachAttendance.ts attendanceMetrics); this file only shows them.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge, Card, PercentBadge, PercentFigure } from '../../components/ui';
import { useLiveVersion } from '../../lib/useLiveVersion';
import { useLatest } from '../../lib/useLatest';
import { batchTypeLabel, shortDate, weekdayOf } from '../../../shared/handover';
import { levelCode } from '../../../shared/levels';
import { formatShownPercent } from '../../../shared/percentScale';
import type { AttendanceMetrics } from '../../../shared/coachAttendance';
import { coachAtt, CoverClass } from './api';
import { STATUS_TEXT, STATUS_TONE } from './ClassRows';
import { useBatchTypes } from '../academy/batchTypes';

const plural = (n: number, one: string, many = `${one}es`) => `${n} ${n === 1 ? one : many}`;

export const MetricsPanel: React.FC<{ metrics: AttendanceMetrics; covers?: CoverClass[]; monthMode?: boolean }> = ({ metrics: m, covers = [], monthMode = true }) => {
  const { labels } = useBatchTypes();
  const [open, setOpen] = useState(false);
  const away = m.break_absent + m.leave_absent;
  return (
    <div className="grid gap-3 md:grid-cols-3" data-testid="attendance-metrics">
      <Card>
        <PercentFigure label="Absolute attendance" pct={m.absolute_pct}
          fraction={<>{m.own_taken} / {m.own_scheduled} own classes taken</>} />
        {away > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {m.break_absent > 0 && <Badge tone="danger">{m.break_absent} Absent (Break)</Badge>}
            {m.leave_absent > 0 && <Badge tone="danger">{m.leave_absent} Absent (Leave)</Badge>}
          </div>
        )}
        <p className="mt-1.5 text-xs text-fg-subtle">Own classes only. Cover classes never count here.</p>
      </Card>
      <Card>
        <div className="text-xs font-semibold text-fg-muted">Additional / cover classes</div>
        <div className="text-3xl font-bold tabular-nums leading-tight text-fg">+{m.additional_taken}</div>
        <div className="text-xs text-fg-muted tabular-nums">
          {m.additional_planned > m.additional_taken ? `${m.additional_planned} planned · ` : ''}{plural(m.cover_planned, 'cover class')}
          {m.cover_planned ? ` (${m.cover_taken} taken)` : ''}
        </div>
        {covers.length > 0 && (
          <button type="button" className="mt-1.5 text-xs text-primary-700 hover:underline inline-flex items-center gap-1" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />} {open ? 'Hide' : 'Show'} cover classes
          </button>
        )}
      </Card>
      <Card>
        <PercentFigure label="Total attendance" pct={m.total_pct}
          fraction={m.baseline ? <>{m.total_taken} / {m.baseline} classes</> : monthMode ? 'No baseline yet for this month' : 'Shown for a whole month'} />
        <p className="mt-1.5 text-xs text-fg-subtle">Own + additional taken, against the classes planned on the 1st of the month.</p>
      </Card>
      {open && covers.length > 0 && (
        <Card padded={false} className="md:col-span-3 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-fg-muted bg-surface-muted">
                <tr>
                  <th className="text-left font-medium px-3 py-2">Date</th>
                  <th className="text-left font-medium px-3 py-2">Day</th>
                  <th className="text-left font-medium px-3 py-2">Time</th>
                  <th className="text-left font-medium px-3 py-2">Batch type</th>
                  <th className="text-left font-medium px-3 py-2">Level</th>
                  <th className="text-left font-medium px-3 py-2">Covered for</th>
                  <th className="text-left font-medium px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {covers.map((c, i) => (
                  <tr key={`${c.date}-${c.time_slot}-${i}`}>
                    <td className="px-3 py-2 whitespace-nowrap">{shortDate(c.date)}</td>
                    <td className="px-3 py-2">{weekdayOf(c.date)}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{c.time_slot || '—'}</td>
                    <td className="px-3 py-2">{batchTypeLabel(c.batch_type, labels)}</td>
                    <td className="px-3 py-2 font-mono">{levelCode(c.level_number)}</td>
                    <td className="px-3 py-2">{c.covered_for} <span className="text-xs text-fg-muted">({c.leave_type === 'break' ? 'break' : 'leave'})</span></td>
                    <td className="px-3 py-2"><Badge tone={STATUS_TONE[c.status]}>{STATUS_TEXT[c.status]}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
};

/** A percentage on the colour scale, or in plain text where every row has one colour (Coach work). */
const Percentage: React.FC<{ pct: number | null; title: string; plain?: boolean }> = ({ pct, title, plain }) =>
  plain ? <span className="font-semibold tabular-nums" title={title}>{formatShownPercent(pct)}</span> : <PercentBadge pct={pct} title={title} />;

/** The compact form for a table row: absolute badge · +N · total badge with its fraction. */
export const MetricsInline: React.FC<{ metrics: AttendanceMetrics | undefined; breakdownHref?: string; plain?: boolean }> = ({ metrics: m, breakdownHref, plain }) => {
  if (!m) return <span className="text-fg-subtle">—</span>;
  return (
    <span className="inline-flex flex-wrap items-center justify-end gap-1.5">
      <Percentage plain={plain} pct={m.absolute_pct} title={`Absolute attendance: ${m.own_taken} / ${m.own_scheduled} own classes`} />
      {m.additional_taken > 0 && (breakdownHref
        ? <Link to={breakdownHref} className="text-xs font-semibold tabular-nums text-primary-700 underline decoration-dotted" title="Additional / cover classes taken — open the breakdown">+{m.additional_taken}</Link>
        : <span className="text-xs font-semibold tabular-nums text-fg" title="Additional / cover classes taken">+{m.additional_taken}</span>)}
    </span>
  );
};

export const TotalInline: React.FC<{ metrics: AttendanceMetrics | undefined; plain?: boolean }> = ({ metrics: m, plain }) => {
  if (!m || m.total_pct === null) return <span className="text-fg-subtle">—</span>;
  return (
    <span className="inline-flex flex-col items-end">
      <Percentage plain={plain} pct={m.total_pct} title="Total attendance: (own + additional taken) / classes planned on the 1st" />
      <span className="text-[11px] text-fg-muted tabular-nums">{m.total_taken} / {m.baseline} classes</span>
    </span>
  );
};

/** The month's metrics of every coach, by profile id — reloads live when attendance or the schedule changes. */
export function useMonthMetrics(month: string): Map<string, AttendanceMetrics> | null {
  const [map, setMap] = useState<Map<string, AttendanceMetrics> | null>(null);
  const latest = useLatest();
  const load = useCallback(() => {
    const mine = latest();
    return coachAtt.overview(month)
      .then((r) => mine() && setMap(new Map(r.coaches.filter((c) => c.metrics).map((c) => [c.coach_id, c.metrics as AttendanceMetrics]))))
      .catch(() => mine() && setMap((m) => m || new Map()));
  }, [month, latest]);
  useEffect(() => {
    setMap(null);
    void load();
  }, [load]);
  useLiveVersion(load, ['coach_attendance', 'schedule', 'sessions', 'attendance']);
  return map;
}
