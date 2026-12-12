import React, { useMemo, useState } from 'react';
import { C, compact, full, niceTicks, useTween, useWidth } from './core';
import { ChartEmpty, Legend, Tip, TipRow } from './ChartCard';

export interface LineSeries {
  key: string;
  label: string;
  color: string;
  values: (number | null)[];
  /** a soft wash under the line (single series or the one series that matters) */
  area?: boolean;
  /** a context series: thinner, no end dot */
  quiet?: boolean;
  /** a plan line (scheduled, target): dashed */
  dashed?: boolean;
}

/**
 * Trend over time (dataviz): 2px lines with round joins, an area wash at ~12%, hairline grid, one axis only.
 * A crosshair snaps to the nearest x and lists every series there (values lead). The last point of each series gets
 * an end dot with a 2px surface ring. Values glide when data changes. `marker` marks one x (today).
 */
export const LineChart: React.FC<{
  labels: string[];
  series: LineSeries[];
  height?: number;
  format?: (n: number) => string;
  reference?: { value: number; label: string };
  marker?: { index: number; label: string };
  ariaLabel: string;
  legend?: boolean;
  /** full labels for the tooltip (e.g. "Tue 9 Dec") */
  hints?: string[];
  /** click or Enter on a point (e.g. open that day) */
  onSelect?: (index: number) => void;
}> = ({ labels, series, height = 200, format = full, reference, marker, ariaLabel, legend, hints, onSelect }) => {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hi, setHi] = useState<number | null>(null);
  const flat = useMemo(() => series.flatMap((s) => labels.map((_, i) => s.values[i] ?? 0)), [series, labels]);
  const anim = useTween(flat);
  const max = Math.max(reference?.value || 0, ...flat, 0);
  if (!labels.length || series.every((s) => s.values.every((v) => v === null))) return <ChartEmpty height={height} />;
  const ticks = niceTicks(max || 1);
  const top = ticks[ticks.length - 1] || 1;
  const axisW = 36;
  const bottom = 22;
  const plotH = height - bottom - 8;
  const plotW = Math.max(40, width - axisW - 8);
  const n = labels.length;
  const x = (i: number) => axisW + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const y = (v: number) => 8 + plotH - (v / top) * plotH;
  const labelEvery = Math.max(1, Math.ceil((n * 40) / plotW));
  const showLegend = legend ?? series.length > 1;

  const pathOf = (si: number, closeArea = false) => {
    const pts: [number, number][] = [];
    series[si].values.forEach((v, i) => {
      if (v !== null && v !== undefined) pts.push([x(i), y(anim[si * n + i] || 0)]);
    });
    if (!pts.length) return '';
    const line = pts.map(([px, py], k) => `${k ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join('');
    return closeArea ? `${line}L${pts[pts.length - 1][0]},${y(0)}L${pts[0][0]},${y(0)}Z` : line;
  };

  const onMove = (e: React.MouseEvent<SVGRectElement>) => {
    const px = e.nativeEvent.offsetX;
    const i = n === 1 ? 0 : Math.round(((px - axisW) / plotW) * (n - 1));
    setHi(Math.min(n - 1, Math.max(0, i)));
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') setHi((h) => Math.min(n - 1, (h ?? -1) + 1));
    else if (e.key === 'ArrowLeft') setHi((h) => Math.max(0, (h ?? n) - 1));
    else if (e.key === 'Enter' && onSelect && hi !== null) onSelect(hi);
    else return;
    e.preventDefault();
  };

  return (
    <div ref={ref} className="relative w-full">
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={ariaLabel}
        tabIndex={0}
        onKeyDown={onKey}
        onFocus={() => setHi((h) => h ?? n - 1)}
        onBlur={() => setHi(null)}
        className="block overflow-visible outline-none focus-visible:outline-2"
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={axisW} x2={axisW + plotW} y1={y(t)} y2={y(t)} stroke={t === 0 ? C.axis : C.grid} strokeWidth={1} />
            <text x={axisW - 6} y={y(t)} dominantBaseline="central" textAnchor="end" className="fill-fg-muted font-mono" style={{ fontSize: 11 }}>{compact(t)}</text>
          </g>
        ))}
        {labels.map((l, i) =>
          i % labelEvery === 0 || (i === n - 1 && (n - 1) % labelEvery >= Math.ceil(labelEvery / 2) + 1) ? (
            <text key={i} x={x(i)} y={height - 6} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'} className="fill-fg-muted" style={{ fontSize: 11 }}>{l}</text>
          ) : null
        )}
        {marker && marker.index >= 0 && marker.index < n && (
          <g>
            <line x1={x(marker.index)} x2={x(marker.index)} y1={8} y2={8 + plotH} stroke={C.axis} strokeWidth={1} />
            <text x={marker.index > n / 2 ? x(marker.index) - 4 : x(marker.index) + 4} y={16} textAnchor={marker.index > n / 2 ? 'end' : 'start'} className="fill-fg-muted" style={{ fontSize: 11 }}>{marker.label}</text>
          </g>
        )}
        {series.map((s, si) => s.area && <path key={`a-${s.key}`} d={pathOf(si, true)} fill={s.color} style={{ fillOpacity: 'var(--cm-chart-area-opacity)' }} />)}
        {reference && (
          <g>
            <line x1={axisW} x2={axisW + plotW} y1={y(reference.value)} y2={y(reference.value)} stroke={C.inkMuted} strokeWidth={1.5} strokeDasharray="6 4" />
            <text x={axisW + plotW} y={y(reference.value) - 4} textAnchor="end" className="fill-fg-muted" style={{ fontSize: 11 }}>{reference.label} {format(reference.value)}</text>
          </g>
        )}
        {series.map((s, si) => (
          <path key={s.key} d={pathOf(si)} fill="none" stroke={s.color} strokeWidth={s.quiet ? 1.5 : 2} strokeDasharray={s.dashed ? '5 4' : undefined} strokeLinejoin="round" strokeLinecap={s.dashed ? 'butt' : 'round'} />
        ))}
        {series.map((s, si) => {
          if (s.quiet) return null;
          let last = -1;
          s.values.forEach((v, i) => {
            if (v !== null && v !== undefined) last = i;
          });
          if (last < 0) return null;
          return <circle key={`e-${s.key}`} cx={x(last)} cy={y(anim[si * n + last] || 0)} r={4} fill={s.color} stroke={C.surface} strokeWidth={2} />;
        })}
        {hi !== null && (
          <g pointerEvents="none">
            <line x1={x(hi)} x2={x(hi)} y1={8} y2={8 + plotH} stroke={C.inkMuted} strokeWidth={1} />
            {series.map((s, si) =>
              s.values[hi] === null || s.values[hi] === undefined ? null : (
                <circle key={s.key} cx={x(hi)} cy={y(anim[si * n + hi] || 0)} r={4} fill={s.color} stroke={C.surface} strokeWidth={2} />
              )
            )}
          </g>
        )}
        <rect x={axisW} y={0} width={plotW + 8} height={height - bottom + 4} fill="transparent" onMouseMove={onMove} onMouseLeave={() => setHi(null)} onClick={() => onSelect && hi !== null && onSelect(hi)} className={onSelect ? 'cursor-pointer' : undefined} />
      </svg>
      {hi !== null && (
        <Tip x={x(hi)} y={y(Math.max(...series.map((s) => s.values[hi] ?? 0)))} width={width}>
          <div className="text-fg-muted mb-0.5">{hints?.[hi] || labels[hi]}</div>
          {series.map((s) => (s.values[hi] === null || s.values[hi] === undefined ? null : <TipRow key={s.key} line color={s.color} value={format(s.values[hi] as number)} label={s.label} />))}
        </Tip>
      )}
      {showLegend && <Legend className="mt-2" items={series.map((s) => ({ label: s.label, color: s.color, shape: s.dashed ? ('dash' as const) : ('line' as const) }))} />}
    </div>
  );
};
