/**
 * Schedule insights (UI_REDESIGN_PROMPT.md section 6): where the month's load sits (weekday × hour heatmap) and how it
 * runs day by day (columns). Fed by the classes the Full schedule tab already loaded, so filters scope it and a live
 * reload redraws it with the table.
 */
import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { BarChart, C, ChartCard, Heatmap } from '../../components/charts';
import { Button } from '../../components/ui';
import type { EngineClass } from './engineApi';
import { slotMinutes } from './shared';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const hourLabel = (h: number) => `${((h + 11) % 12) + 1}${h < 12 ? 'a' : 'p'}`;

export const ScheduleInsights: React.FC<{ rows: EngineClass[]; month: string }> = ({ rows, month }) => {
  const [open, setOpen] = useState(true);
  const { hours, grid, perDay, days } = useMemo(() => {
    const hs = new Set<number>();
    rows.forEach((c) => {
      const m = slotMinutes(c.time_slot);
      if (m < 24 * 60) hs.add(Math.floor(m / 60));
    });
    const hours = [...hs].sort((a, b) => a - b);
    const lo = hours[0] ?? 9;
    const hi = hours[hours.length - 1] ?? 20;
    const span = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
    const grid = DAYS.map(() => span.map(() => 0));
    const [y, mo] = month.split('-').map(Number);
    const last = new Date(y, mo, 0).getDate();
    const days = Array.from({ length: last }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
    const perDay = new Map<string, number>();
    rows.forEach((c) => {
      perDay.set(c.date, (perDay.get(c.date) || 0) + 1);
      const m = slotMinutes(c.time_slot);
      if (m >= 24 * 60) return;
      const wd = (new Date(`${c.date}T00:00:00`).getDay() + 6) % 7;
      grid[wd][Math.floor(m / 60) - lo] += 1;
    });
    return { hours: span, grid, perDay, days };
  }, [rows, month]);

  if (!rows.length) return null;
  const busiest = grid.flatMap((r, d) => r.map((v, h) => ({ v, d, h }))).sort((a, b) => b.v - a.v)[0];
  return (
    <div className="mb-3">
      <div className="flex items-center justify-between mb-2">
        <p className="text-sm text-fg-muted">
          Busiest slot: <span className="text-fg font-medium">{DAYS[busiest.d]} {hourLabel(hours[busiest.h])}</span>
          <span className="font-mono tabular-nums"> · {busiest.v} classes</span>
        </p>
        <Button size="sm" variant="ghost" icon={open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />} onClick={() => setOpen(!open)}>
          {open ? 'Hide charts' : 'Show charts'}
        </Button>
      </div>
      {open && (
        <div className="grid lg:grid-cols-5 gap-4">
          <ChartCard className="lg:col-span-3" title="When classes run" subtitle="Classes per weekday and starting hour, darker is busier" live={['schedule']}
            table={{ columns: ['Weekday', ...hours.map(hourLabel)], rows: DAYS.map((d, i) => [d, ...grid[i]]) }}>
            <Heatmap rows={DAYS} cols={hours.map(hourLabel)} values={grid} unit=" classes" ariaLabel="Classes per weekday and hour"
              cellHint={(r, c) => `${DAYS[r]} · ${hourLabel(hours[c])}`} />
          </ChartCard>
          <ChartCard className="lg:col-span-2" title="Classes per day" subtitle="Every date of the month" live={['schedule']}
            table={{ columns: ['Date', 'Classes'], rows: days.map((d) => [d, perDay.get(d) || 0]) }}>
            <BarChart height={180} ariaLabel="Classes per day"
              data={days.map((d) => ({ label: String(Number(d.slice(8))), hint: d, values: [perDay.get(d) || 0] }))}
              series={[{ key: 'n', label: 'Classes', color: C.accent }]} />
          </ChartCard>
        </div>
      )}
    </div>
  );
};
