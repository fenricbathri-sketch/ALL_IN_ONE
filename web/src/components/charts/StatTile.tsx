import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { C, compact, useTween, useTweenNumber, useWidth } from './core';
import { cx } from '../ui';

/** 12-point trend in the muted hue, the current (last) point in the accent. */
export const Sparkline: React.FC<{ values: number[]; height?: number; ariaLabel?: string; color?: string }> = ({ values, height = 28, ariaLabel, color }) => {
  const [ref, width] = useWidth<HTMLDivElement>(96);
  const v = useTween(values);
  if (values.length < 2) return null;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const x = (i: number) => 2 + (i / (values.length - 1)) * (width - 6);
  const y = (n: number) => 2 + (height - 4) * (1 - (n - min) / (max - min || 1));
  const d = v.map((n, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(n).toFixed(1)}`).join('');
  const last = v.length - 1;
  return (
    <div ref={ref} className="w-full">
      <svg width={width} height={height} role="img" aria-label={ariaLabel || `Trend: ${values.join(', ')}`} className="block overflow-visible">
        <path d={`${d}L${x(last)},${height}L${x(0)},${height}Z`} fill={color || C.accent} style={{ fillOpacity: 'var(--cm-chart-area-opacity)' }} />
        <path d={d} fill="none" stroke={color || C.muted} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={x(last)} cy={y(v[last])} r={3} fill={color || C.accent} stroke={C.surface} strokeWidth={1.5} />
      </svg>
    </div>
  );
};

/**
 * Stat tile (dataviz figure contract): label · value (glides to new numbers) · delta vs a named period, coloured by
 * direction × whether up is good, with an arrow (never colour alone) · optional sparkline · optional link.
 */
export const StatTile: React.FC<{
  label: string;
  value: number | null;
  format?: (n: number) => string;
  suffix?: string;
  delta?: { value: number; vs: string; upIsGood?: boolean; format?: (n: number) => string };
  trend?: number[];
  icon?: React.ReactNode;
  hint?: React.ReactNode;
  to?: string;
  tone?: 'neutral' | 'good' | 'warning' | 'critical';
  locked?: React.ReactNode;
  className?: string;
}> = ({ label, value, format = compact, suffix, delta, trend, icon, hint, to, tone = 'neutral', locked, className }) => {
  const shown = useTweenNumber(value ?? 0);
  const dir = !delta || delta.value === 0 ? 0 : delta.value > 0 ? 1 : -1;
  const good = dir === 0 ? null : (dir > 0) === (delta?.upIsGood ?? true);
  const toneBar = { neutral: '', good: 'var(--cm-chart-good)', warning: 'var(--cm-chart-warning)', critical: 'var(--cm-chart-critical)' }[tone];
  const body = (
    <div
      className={cx(
        'relative h-full bg-surface border border-border rounded-lg shadow-sm p-4 flex flex-col gap-1 min-w-0 overflow-hidden',
        to && 'hover:border-border-strong transition-colors',
        className
      )}
    >
      {toneBar && <span className="absolute left-0 top-3 bottom-3 w-0.5 rounded-full" style={{ background: toneBar }} aria-hidden />}
      <div className="flex items-center gap-1.5 text-xs text-fg-muted">
        {icon && <span className="shrink-0">{icon}</span>}
        <span className="truncate">{label}</span>
      </div>
      {locked ? (
        <div className="text-sm text-fg-muted mt-1">{locked}</div>
      ) : (
        <div className="flex items-baseline gap-1.5">
          <span className="text-2xl font-semibold text-fg leading-tight">{value === null ? '—' : format(shown)}</span>
          {suffix && <span className="text-sm text-fg-muted">{suffix}</span>}
        </div>
      )}
      {delta && !locked && (
        <div className={cx('inline-flex items-center gap-1 text-xs', good === null ? 'text-fg-muted' : good ? 'text-success-700' : 'text-danger-700')}>
          {dir > 0 ? <ArrowUpRight className="w-3.5 h-3.5" /> : dir < 0 ? <ArrowDownRight className="w-3.5 h-3.5" /> : <Minus className="w-3.5 h-3.5" />}
          <span className="font-mono tabular-nums">{dir > 0 ? '+' : ''}{(delta.format || compact)(delta.value)}</span>
          <span className="text-fg-muted">vs {delta.vs}</span>
        </div>
      )}
      {hint && !locked && <div className="text-xs text-fg-muted truncate">{hint}</div>}
      {trend && trend.length > 1 && !locked && (
        <div className="mt-auto pt-1">
          <Sparkline values={trend} ariaLabel={`${label}, trend`} />
        </div>
      )}
    </div>
  );
  return to ? (
    <Link to={to} className="block h-full rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-focus">
      {body}
    </Link>
  ) : (
    body
  );
};

/** A row of tiles that wraps on phones. */
export const KpiRow: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className }) => (
  <div className={cx('grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3', className)}>{children}</div>
);
