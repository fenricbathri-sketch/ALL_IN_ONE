import React, { useMemo, useState } from 'react';
import { C, barPath, compact, full, hbarPath, niceTicks, useTween, useWidth } from './core';
import { ChartEmpty, Legend, Tip, TipRow } from './ChartCard';

export interface BarSeries {
  key: string;
  label: string;
  color: string;
}
export interface BarDatum {
  label: string;
  /** one value per series, same order as `series` */
  values: number[];
  /** optional: a longer name for the tooltip */
  hint?: string;
}

/**
 * Column / bar chart (dataviz mark spec): bars ≤ 24px, 4px rounded data end and square at the baseline, a 2px surface
 * gap between stacked segments and between grouped bars, hairline grid, optional dashed reference line (limit / target /
 * average) with its name and number, hover + keyboard tooltip per bar, values glide when data changes.
 * One series → one colour for every bar (or `highlight` one bar in the accent and the rest muted: emphasis).
 */
export const BarChart: React.FC<{
  data: BarDatum[];
  series: BarSeries[];
  stacked?: boolean;
  horizontal?: boolean;
  height?: number;
  /** index of the bar drawn in the accent; others take the muted colour (single series only) */
  highlight?: number;
  reference?: { value: number; label: string };
  format?: (n: number) => string;
  /** value at the bar end (single series, horizontal) */
  endLabels?: boolean;
  onSelect?: (index: number) => void;
  ariaLabel: string;
  legend?: boolean;
}> = ({ data, series, stacked, horizontal, height, highlight, reference, format = full, endLabels, onSelect, ariaLabel, legend }) => {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<{ i: number; x: number; y: number } | null>(null);
  const flat = useMemo(() => data.flatMap((d) => series.map((_, s) => d.values[s] || 0)), [data, series]);
  const anim = useTween(flat);
  const val = (i: number, s: number) => anim[i * series.length + s] || 0;
  const totals = data.map((d) => (stacked ? d.values.reduce((a, b) => a + (b || 0), 0) : Math.max(0, ...d.values.map((v) => v || 0))));
  const max = Math.max(reference?.value || 0, ...totals, 0);
  const ticks = niceTicks(max || 1);
  const top = ticks[ticks.length - 1] || 1;
  const showLegend = legend ?? series.length > 1;

  if (!data.length || max === 0) return <ChartEmpty height={height || 160} />;

  const colorOf = (i: number, s: number) =>
    series.length === 1 && highlight !== undefined ? (i === highlight ? C.accent : C.muted) : series[s].color;

  const tip = hover && (
    <Tip x={hover.x} y={hover.y} width={width}>
      <div className="text-fg-muted mb-0.5">{data[hover.i].hint || data[hover.i].label}</div>
      {series.map((s, si) => (
        <TipRow key={s.key} color={colorOf(hover.i, si)} value={format(data[hover.i].values[si] || 0)} label={s.label} />
      ))}
      {stacked && series.length > 1 && <TipRow value={format(totals[hover.i])} label="in all" />}
    </Tip>
  );

  if (horizontal) {
    const labelW = Math.min(Math.max(...data.map((d) => d.label.length)) * 7 + 12, Math.round(width * 0.38));
    const valueW = endLabels ? 56 : 8;
    const band = 32;
    const barH = Math.min(18, band - 10);
    const h = height || data.length * band + 8;
    const plotW = Math.max(40, width - labelW - valueW);
    const x = (v: number) => labelW + (v / top) * plotW;
    return (
      <div ref={ref} className="relative w-full">
        <svg width={width} height={h} role="img" aria-label={ariaLabel} className="block overflow-visible">
          {ticks.map((t) => (
            <line key={t} x1={x(t)} x2={x(t)} y1={0} y2={h - 4} stroke={C.grid} strokeWidth={1} />
          ))}
          {data.map((d, i) => {
            const y = 4 + i * band + (band - barH) / 2;
            let acc = 0;
            return (
              <g
                key={d.label + i}
                tabIndex={0}
                role="graphics-symbol"
                aria-label={`${d.label}: ${series.map((s, si) => `${s.label} ${format(d.values[si] || 0)}`).join(', ')}`}
                className={onSelect ? 'cursor-pointer outline-none' : 'outline-none'}
                onClick={() => onSelect?.(i)}
                onMouseMove={(e) => setHover({ i, x: e.nativeEvent.offsetX, y: y })}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover({ i, x: x(totals[i]) - 20, y })}
                onBlur={() => setHover(null)}
              >
                <rect x={0} y={y - (band - barH) / 2} width={width} height={band} fill="transparent" />
                <text x={labelW - 8} y={y + barH / 2} dominantBaseline="central" textAnchor="end" className="fill-fg" style={{ fontSize: 12 }}>
                  {d.label.length > 28 ? `${d.label.slice(0, 27)}…` : d.label}
                </text>
                {series.map((s, si) => {
                  const v = val(i, si);
                  if (stacked) {
                    const x0 = x(acc) + (acc > 0 ? 2 : 0);
                    acc += v;
                    const isLast = series.slice(si + 1).every((_, k) => (d.values[si + 1 + k] || 0) === 0);
                    return <path key={s.key} d={hbarPath(y, x(acc), barH, x0, 4, isLast)} fill={colorOf(i, si)} opacity={hover && hover.i !== i ? 0.55 : 1} />;
                  }
                  const gh = barH / series.length;
                  return <path key={s.key} d={hbarPath(y + si * gh + (si ? 1 : 0), x(v), gh - (series.length > 1 ? 1 : 0), labelW)} fill={colorOf(i, si)} opacity={hover && hover.i !== i ? 0.55 : 1} />;
                })}
                {endLabels && (
                  <text x={x(stacked ? totals[i] : Math.max(...d.values)) + 6} y={y + barH / 2} dominantBaseline="central" className="fill-fg-muted font-mono" style={{ fontSize: 11 }}>
                    {format(stacked ? totals[i] : Math.max(...d.values))}
                  </text>
                )}
              </g>
            );
          })}
          {reference && (
            <g>
              <line x1={x(reference.value)} x2={x(reference.value)} y1={0} y2={h - 4} stroke={C.inkMuted} strokeWidth={1.5} strokeDasharray="6 4" />
              <text x={x(reference.value) + 4} y={10} className="fill-fg-muted" style={{ fontSize: 11 }}>{reference.label} {format(reference.value)}</text>
            </g>
          )}
        </svg>
        {tip}
        {showLegend && <Legend className="mt-2" items={series.map((s) => ({ label: s.label, color: s.color }))} />}
      </div>
    );
  }

  const h = height || 200;
  const axisW = 36;
  const bottom = 22;
  const plotH = h - bottom - 8;
  const plotW = Math.max(40, width - axisW);
  const band = plotW / data.length;
  const groupW = Math.min(stacked || series.length === 1 ? 24 : 12 * series.length + 2 * (series.length - 1), band * 0.72);
  const y = (v: number) => 8 + plotH - (v / top) * plotH;
  const labelEvery = Math.max(1, Math.ceil((data.length * 34) / plotW));

  return (
    <div ref={ref} className="relative w-full">
      <svg width={width} height={h} role="img" aria-label={ariaLabel} className="block overflow-visible">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={axisW} x2={width} y1={y(t)} y2={y(t)} stroke={t === 0 ? C.axis : C.grid} strokeWidth={1} />
            <text x={axisW - 6} y={y(t)} dominantBaseline="central" textAnchor="end" className="fill-fg-muted font-mono" style={{ fontSize: 11 }}>{compact(t)}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const cx = axisW + band * i + band / 2;
          const x0 = cx - groupW / 2;
          let acc = 0;
          return (
            <g
              key={d.label + i}
              tabIndex={0}
              role="graphics-symbol"
              aria-label={`${d.hint || d.label}: ${series.map((s, si) => `${s.label} ${format(d.values[si] || 0)}`).join(', ')}`}
              className={onSelect ? 'cursor-pointer outline-none' : 'outline-none'}
              onClick={() => onSelect?.(i)}
              onMouseMove={() => setHover({ i, x: cx, y: y(totals[i]) })}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover({ i, x: cx, y: y(totals[i]) })}
              onBlur={() => setHover(null)}
            >
              <rect x={axisW + band * i} y={8} width={band} height={plotH} fill={hover?.i === i ? 'var(--cm-surface-muted)' : 'transparent'} opacity={0.6} />
              {series.map((s, si) => {
                const v = val(i, si);
                if (stacked) {
                  const base = y(acc) - (acc > 0 ? 2 : 0);
                  acc += v;
                  const isLast = series.slice(si + 1).every((_, k) => (d.values[si + 1 + k] || 0) === 0);
                  return <path key={s.key} d={barPath(x0, y(acc), groupW, base, 4, isLast)} fill={colorOf(i, si)} />;
                }
                const gw = series.length === 1 ? groupW : (groupW - 2 * (series.length - 1)) / series.length;
                return <path key={s.key} d={barPath(x0 + si * (gw + 2), y(v), gw, y(0))} fill={colorOf(i, si)} />;
              })}
              {i % labelEvery === 0 && (
                <text x={cx} y={h - 6} textAnchor="middle" className="fill-fg-muted" style={{ fontSize: 11 }}>{d.label}</text>
              )}
            </g>
          );
        })}
        {reference && (
          <g>
            <line x1={axisW} x2={width} y1={y(reference.value)} y2={y(reference.value)} stroke={C.inkMuted} strokeWidth={1.5} strokeDasharray="6 4" />
            <text x={width} y={y(reference.value) - 4} textAnchor="end" className="fill-fg-muted" style={{ fontSize: 11 }}>{reference.label} {format(reference.value)}</text>
          </g>
        )}
      </svg>
      {tip}
      {showLegend && <Legend className="mt-2" items={series.map((s) => ({ label: s.label, color: s.color }))} />}
    </div>
  );
};
