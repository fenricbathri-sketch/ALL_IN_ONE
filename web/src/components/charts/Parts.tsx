import React, { useState } from 'react';
import { C, full, inkOn, pct, useLookVersion, useTween, useTweenNumber, useWidth } from './core';
import { ChartEmpty, Legend, Tip, TipRow } from './ChartCard';
import { cx } from '../ui';

export interface Part {
  key: string;
  label: string;
  value: number;
  color: string;
  /** hatch on this part (colour-blind / print backup channel; e.g. "pending") */
  hatch?: boolean;
  icon?: React.ReactNode;
  /** what is missing from the whole: left as bare track, still with its tooltip and legend line */
  empty?: boolean;
}
/** A value that is safe to draw (never NaN, Infinity or negative). */
const safe = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);

const arc = (cx: number, cy: number, r: number, a0: number, a1: number) => {
  const p = (a: number) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  const [x0, y0] = p(a0);
  const [x1, y1] = p(a1);
  return `M${x0.toFixed(2)},${y0.toFixed(2)}A${r},${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1.toFixed(2)},${y1.toFixed(2)}`;
};

/**
 * Donut: one whole split into ≤ 6 parts, read at a glance (owner asked for pies; dataviz rule keeps them to this job).
 * 2px surface gaps between parts, the hero figure in the middle, a legend with value + share beside it, hover and
 * keyboard tooltip per part, arcs sweep to new values when data changes. More than 6 parts → use bars.
 */
export const Donut: React.FC<{
  parts: Part[];
  center?: { value: React.ReactNode; label?: string };
  size?: number;
  /** colour of the ring where nothing is drawn (default: the quiet neutral) */
  track?: string;
  /** a small ring on a card: thinner stroke, smaller figure in the middle */
  dense?: boolean;
  /** the hovered part in a tooltip above the ring; without it the middle shows the part */
  tips?: boolean;
  ariaLabel: string;
  format?: (n: number) => string;
  legend?: 'side' | 'below' | 'none';
  onSelect?: (key: string) => void;
}> = ({ parts, center, size = 148, track = 'var(--cm-neutral-100)', dense, tips, ariaLabel, format = full, legend = 'side', onSelect }) => {
  const vals = useTween(parts.map((p) => safe(p.value)));
  const [hover, setHover] = useState<number | null>(null);
  const total = parts.reduce((a, p) => a + safe(p.value), 0);
  const shownTotal = vals.reduce((a, b) => a + b, 0);
  const R = size / 2;
  const stroke = Math.max(dense ? 7 : 12, Math.round(size * (dense ? 0.12 : 0.14)));
  const r = R - stroke / 2 - 2;
  const gap = parts.filter((p) => p.value > 0).length > 1 ? 2 / r : 0;
  const middle = hover !== null && !tips;
  let a = -Math.PI / 2;
  const id = React.useId().replace(/:/g, '');
  return (
    <div className={cx('flex items-center gap-5', legend === 'below' ? 'flex-col' : 'flex-wrap')}>
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} role="img" aria-label={`${ariaLabel}: ${parts.map((p) => `${p.label} ${format(p.value)} (${pct(p.value, total)}%)`).join(', ')}`}>
          <defs>
            {parts.map((p, i) =>
              p.hatch ? (
                <pattern key={i} id={`h${id}${i}`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <rect width="6" height="6" fill={p.color} />
                  <line x1="0" y1="0" x2="0" y2="6" stroke={C.surface} strokeWidth="1.5" opacity="0.55" />
                </pattern>
              ) : null
            )}
          </defs>
          <circle cx={R} cy={R} r={r} fill="none" stroke={track} strokeWidth={stroke} />
          {total > 0 &&
            parts.map((p, i) => {
              const share = shownTotal > 0 ? vals[i] / shownTotal : 0;
              const span = share * Math.PI * 2;
              const a0 = a + gap / 2;
              const a1 = a + span - gap / 2;
              a += span;
              if (span <= 0 || a1 <= a0) return null;
              const d = share > 0.9999 ? `M${R},${R - r}A${r},${r} 0 1 1 ${R - 0.01},${R - r}` : arc(R, R, r, a0, a1);
              return (
                <path
                  key={p.key}
                  d={d}
                  fill="none"
                  stroke={p.empty ? 'transparent' : p.hatch ? `url(#h${id}${i})` : p.color}
                  strokeWidth={hover === i ? stroke + (dense ? 2 : 4) : stroke}
                  opacity={hover !== null && hover !== i ? 0.45 : 1}
                  pointerEvents="stroke"
                  tabIndex={0}
                  role="graphics-symbol"
                  aria-label={`${p.label} ${format(p.value)}, ${pct(p.value, total)}%`}
                  className={cx('outline-none transition-[opacity,stroke-width]', onSelect && 'cursor-pointer')}
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                  onClick={() => onSelect?.(p.key)}
                />
              );
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center px-3">
          {middle ? (
            <>
              <span className="text-xl font-semibold text-fg">{format(parts[hover].value)}</span>
              <span className="text-xs text-fg-muted truncate max-w-full">{parts[hover].label} · {pct(parts[hover].value, total)}%</span>
            </>
          ) : center ? (
            <>
              <span className={cx('font-semibold text-fg tabular-nums', dense ? 'text-sm leading-none' : 'text-2xl leading-tight')}>{center.value}</span>
              {center.label && <span className={cx('text-xs text-fg-muted', dense && 'leading-none mt-0.5')}>{center.label}</span>}
            </>
          ) : null}
        </div>
        {tips && hover !== null && parts[hover] && (
          <div role="tooltip" className="pointer-events-none absolute left-1/2 bottom-full mb-1 z-10 -translate-x-1/2 rounded-md border border-border bg-surface-raised shadow-md px-2.5 py-1.5 text-xs text-fg whitespace-nowrap cm-pop">
            <TipRow color={parts[hover].color} value={format(safe(parts[hover].value))} label={`${parts[hover].label} · ${pct(safe(parts[hover].value), total)}%`} />
          </div>
        )}
      </div>
      {legend !== 'none' && (
        <ul className="space-y-1.5 text-sm min-w-0" aria-label="Legend">
          {parts.map((p, i) => (
            <li key={p.key} className={cx('flex items-center gap-2 text-fg', hover === i && 'font-medium')} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <svg width="10" height="10" aria-hidden className="shrink-0">
                <rect x="0.5" y="0.5" width="9" height="9" rx="2" fill={p.hatch ? `url(#h${id}${i})` : p.color} stroke={p.empty ? 'var(--cm-border-strong)' : 'none'} />
              </svg>
              {p.icon}
              <span className="truncate">{p.label}</span>
              <b className="font-mono tabular-nums ml-auto pl-2">{format(p.value)}</b>
              <span className="text-xs text-fg-muted font-mono w-9 text-right">{pct(p.value, total)}%</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

/**
 * Segmented bar: one whole in ≤ 6 parts. Tall (28px, share printed inside where it fits, legend below) or thin
 * (8px, no text — the figures sit beside it). Widths glide when the split changes.
 */
export const SegmentedBar: React.FC<{ parts: Part[]; tall?: boolean; ariaLabel: string; legend?: boolean; format?: (n: number) => string }> = ({
  parts,
  tall,
  ariaLabel,
  legend = true,
  format = full,
}) => {
  const [ref, width] = useWidth<HTMLDivElement>();
  const vals = useTween(parts.map((p) => Math.max(0, p.value)));
  const [hover, setHover] = useState<number | null>(null);
  useLookVersion(); // the label ink is worked out per fill, so redo it when the look changes
  const total = parts.reduce((a, p) => a + Math.max(0, p.value), 0);
  const shown = vals.reduce((a, b) => a + b, 0) || 1;
  const h = tall ? 28 : 8;
  const live = parts.filter((p) => p.value > 0).length;
  const usable = width - 2 * Math.max(0, live - 1);
  let x = 0;
  return (
    <div ref={ref} className="relative w-full">
      {total === 0 ? (
        <div className="rounded-full bg-surface-muted" style={{ height: h }} aria-label={`${ariaLabel}: nothing yet`} />
      ) : (
        <svg width={width} height={h} role="img" aria-label={`${ariaLabel}: ${parts.map((p) => `${p.label} ${format(p.value)} (${pct(p.value, total)}%)`).join(', ')}`} className="block">
          {parts.map((p, i) => {
            const w = (vals[i] / shown) * usable;
            const x0 = x;
            if (w > 0.5) x += w + 2;
            if (w <= 0.5) return null;
            const label = `${pct(p.value, total)}%`;
            const fits = tall && w > label.length * 7 + 12;
            return (
              <g key={p.key} tabIndex={0} className="outline-none" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}>
                <rect x={x0} y={0} width={w} height={h} rx={tall ? 4 : h / 2} fill={p.color} opacity={hover !== null && hover !== i ? 0.55 : 1} />
                {fits && (
                  <text x={x0 + 8} y={h / 2} dominantBaseline="central" style={{ fontSize: 12, fontWeight: 600, fill: inkOn(p.color) }}>{label}</text>
                )}
              </g>
            );
          })}
        </svg>
      )}
      {hover !== null && total > 0 && (
        <Tip x={width / 2} y={0} width={width}>
          <TipRow color={parts[hover].color} value={`${format(parts[hover].value)} · ${pct(parts[hover].value, total)}%`} label={parts[hover].label} />
        </Tip>
      )}
      {legend && <Legend className="mt-2" items={parts.map((p) => ({ label: p.label, color: p.color, value: tall ? undefined : format(p.value) }))} />}
    </div>
  );
};

/** Ratio against a limit. The fill carries severity (accent → warning → critical), the track is the same ramp, lighter. */
export const Meter: React.FC<{ value: number; max: number; tone?: 'accent' | 'good' | 'warning' | 'critical' | 'muted'; height?: number; ariaLabel?: string }> = ({
  value,
  max,
  tone = 'accent',
  height = 8,
  ariaLabel,
}) => {
  const v = useTweenNumber(value);
  const share = max > 0 ? Math.min(1, Math.max(0, v / max)) : 0;
  const color = { accent: C.accent, good: C.good, warning: C.warning, critical: C.critical, muted: C.muted }[tone];
  return (
    <div
      className="w-full rounded-full overflow-hidden"
      style={{ height, background: tone === 'accent' ? C.accentSoft : 'var(--cm-neutral-100)' }}
      role="meter"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-label={ariaLabel}
    >
      <div className="h-full rounded-full" style={{ width: `${share * 100}%`, background: color }} />
    </div>
  );
};

/** Several ratios, one per named row (quota used, seats filled). Name · bar · figure, bars aligned. */
export const MeterList: React.FC<{
  rows: { key: string; label: React.ReactNode; value: number; max: number; tone?: 'accent' | 'good' | 'warning' | 'critical' | 'muted'; figure?: React.ReactNode; onClick?: () => void }[];
  empty?: string;
}> = ({ rows, empty }) => {
  if (!rows.length) return <ChartEmpty text={empty} height={96} />;
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.key} className={cx('grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-sm max-sm:grid-cols-[1fr_auto]', r.onClick && 'cursor-pointer hover:opacity-80')} onClick={r.onClick}>
          <span className="truncate text-fg">{r.label}</span>
          <span className="max-sm:col-span-2 max-sm:order-3">
            <Meter value={r.value} max={r.max} tone={r.tone} ariaLabel={typeof r.label === 'string' ? r.label : undefined} />
          </span>
          <span className="font-mono tabular-nums text-xs text-fg-muted text-right">{r.figure ?? `${full(r.value)} / ${full(r.max)}`}</span>
        </li>
      ))}
    </ul>
  );
};

/**
 * Gauge: one score 0–100 against bands (month health). A 240° arc, the needle-free fill in the band's status colour,
 * the figure in the middle. Severity also in the word below (never colour alone).
 */
export const Gauge: React.FC<{ value: number | null; size?: number; label?: string; bands?: [number, number]; caption?: React.ReactNode; tone?: 'good' | 'warning' | 'critical' }> = ({
  value,
  size = 168,
  label,
  bands = [50, 80],
  caption,
  tone,
}) => {
  const v = useTweenNumber(value ?? 0);
  const R = size / 2;
  const stroke = Math.round(size * 0.09);
  const r = R - stroke / 2 - 2;
  const a0 = (150 * Math.PI) / 180;
  const sweep = (240 * Math.PI) / 180;
  const a1 = a0 + sweep * Math.min(1, Math.max(0, v / 100));
  const color = value === null ? C.muted : tone ? C[tone] : (value ?? 0) >= bands[1] ? C.good : (value ?? 0) >= bands[0] ? C.warning : C.critical;
  const h = Math.round(size * 0.82);
  return (
    <div className="relative" style={{ width: size, height: h }}>
      <svg width={size} height={h} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value ?? undefined} aria-label={label || 'Score'}>
        <path d={arc(R, R, r, a0, a0 + sweep)} fill="none" stroke="var(--cm-neutral-100)" strokeWidth={stroke} strokeLinecap="round" />
        {value !== null && v > 0.5 && <path d={arc(R, R, r, a0, a1)} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" />}
        {[bands[0], bands[1]].map((b) => {
          const a = a0 + sweep * (b / 100);
          return <line key={b} x1={R + (r - stroke / 2 - 3) * Math.cos(a)} y1={R + (r - stroke / 2 - 3) * Math.sin(a)} x2={R + (r - stroke / 2 - 8) * Math.cos(a)} y2={R + (r - stroke / 2 - 8) * Math.sin(a)} stroke={C.axis} strokeWidth={1.5} />;
        })}
      </svg>
      <div className="absolute inset-x-0 flex flex-col items-center" style={{ top: R - 26 }}>
        <span className="text-4xl font-semibold text-fg leading-none">{value === null ? '—' : Math.round(v)}</span>
        {label && <span className="text-xs text-fg-muted mt-1">{label}</span>}
        {caption && <span className="mt-1">{caption}</span>}
      </div>
    </div>
  );
};

/**
 * Heatmap: magnitude on a grid (weekday × hour, calendar). One hue, light → dark (the look's accent ramp), 2px surface
 * gaps, a scale legend, hover + keyboard per cell.
 */
export const Heatmap: React.FC<{
  rows: string[];
  cols: string[];
  values: number[][];
  ariaLabel: string;
  format?: (n: number) => string;
  cellHint?: (r: number, c: number) => string;
  unit?: string;
}> = ({ rows, cols, values, ariaLabel, format = full, cellHint, unit = '' }) => {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<{ r: number; c: number } | null>(null);
  const max = Math.max(0, ...values.flat());
  if (!rows.length || !cols.length || max === 0) return <ChartEmpty />;
  const labelW = Math.min(64, Math.max(...rows.map((r) => r.length)) * 7 + 8);
  const cw = Math.max(10, Math.min(40, (width - labelW) / cols.length));
  const ch = Math.min(28, Math.max(18, cw * 0.8));
  const step = (v: number) => (v <= 0 ? 0 : Math.min(5, 1 + Math.floor((v / max) * 4.999)));
  const labelEvery = Math.max(1, Math.ceil(30 / cw));
  const h = rows.length * ch + 20;
  return (
    <div ref={ref} className="relative w-full">
      <svg width={labelW + cols.length * cw} height={h} role="img" aria-label={ariaLabel} className="block max-w-full overflow-visible">
        {rows.map((rl, r) => (
          <g key={r}>
            <text x={labelW - 6} y={r * ch + ch / 2} dominantBaseline="central" textAnchor="end" className="fill-fg-muted" style={{ fontSize: 11 }}>{rl}</text>
            {cols.map((_, c) => {
              const v = values[r]?.[c] || 0;
              return (
                <rect
                  key={c}
                  x={labelW + c * cw + 1}
                  y={r * ch + 1}
                  width={cw - 2}
                  height={ch - 2}
                  rx={3}
                  fill={`var(--cm-seq-${step(v)})`}
                  stroke={hover && hover.r === r && hover.c === c ? C.ink : 'none'}
                  strokeWidth={1.5}
                  tabIndex={v ? 0 : -1}
                  className="outline-none"
                  onMouseEnter={() => setHover({ r, c })}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover({ r, c })}
                  onBlur={() => setHover(null)}
                  aria-label={`${rl} ${cols[c]}: ${format(v)}${unit}`}
                />
              );
            })}
          </g>
        ))}
        {cols.map((cl, c) =>
          c % labelEvery === 0 ? (
            <text key={c} x={labelW + c * cw + cw / 2} y={h - 4} textAnchor="middle" className="fill-fg-muted font-mono" style={{ fontSize: 11 }}>{cl}</text>
          ) : null
        )}
      </svg>
      {hover && (
        <Tip x={labelW + hover.c * cw + cw / 2} y={hover.r * ch} width={width}>
          <TipRow value={`${format(values[hover.r]?.[hover.c] || 0)}${unit}`} label={cellHint ? cellHint(hover.r, hover.c) : `${rows[hover.r]} · ${cols[hover.c]}`} />
        </Tip>
      )}
      <div className="flex items-center gap-1.5 mt-2 text-xs text-fg-muted">
        <span>Fewer</span>
        {[1, 2, 3, 4, 5].map((s) => (
          <span key={s} className="w-4 h-2.5 rounded-sm" style={{ background: `var(--cm-seq-${s})` }} />
        ))}
        <span>More</span>
      </div>
    </div>
  );
};
