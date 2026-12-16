import React, { useEffect, useState } from 'react';
import { BarChart3, Table2 } from 'lucide-react';
import { Card, cx } from '../ui';
import { lastCheckAt } from '../../lib/useLiveVersion';
import type { LiveKind } from '../../lib/useLiveVersion';

/** Rows for the table view: the accessible twin of every chart (dataviz: tooltips enhance, never gate). */
export interface ChartTable {
  columns: string[];
  rows: (string | number)[][];
}

/**
 * "Live · updated 12 s ago" (the signature detail). Rings once when a check brought new data for one of `kinds`.
 * Ticks every 15 s; the check itself is the app's one live check (useLiveVersion), nothing polls here.
 */
export const LiveDot: React.FC<{ kinds?: LiveKind[]; className?: string }> = ({ kinds, className }) => {
  const [, setTick] = useState(0);
  const [fresh, setFresh] = useState(0);
  const key = (kinds || []).join(',');
  useEffect(() => {
    const onCheck = (e: Event) => {
      const changed = (e as CustomEvent<LiveKind[]>).detail || [];
      if (!key || changed.some((k) => key.split(',').includes(k))) setFresh((n) => (changed.length ? n + 1 : n));
      setTick((n) => n + 1);
    };
    window.addEventListener('cm-live-check', onCheck);
    const t = window.setInterval(() => setTick((n) => n + 1), 15_000);
    return () => {
      window.removeEventListener('cm-live-check', onCheck);
      window.clearInterval(t);
    };
  }, [key]);
  const age = lastCheckAt ? Math.max(0, Math.round((Date.now() - lastCheckAt) / 1000)) : null;
  const when = age === null ? 'live' : age < 10 ? 'just now' : age < 60 ? `${Math.floor(age / 10) * 10}s ago` : `${Math.round(age / 60)} min ago`;
  return (
    <span className={cx('inline-flex items-center gap-1.5 text-xs text-fg-muted font-mono', className)} title="Updates by itself when anyone changes this data">
      <span key={fresh} className={cx('w-1.5 h-1.5 rounded-full', fresh ? 'cm-live-fresh' : '')} style={{ background: 'var(--cm-chart-good)' }} />
      {when}
    </span>
  );
};

/**
 * The frame of every chart: title, one-line subtitle, the live dot, actions, and a Chart / Table switch.
 * `busy` keeps the previous render at reduced opacity while data reloads (no skeleton flash, no layout jump).
 */
export const ChartCard: React.FC<{
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  live?: LiveKind[];
  table?: ChartTable;
  busy?: boolean;
  className?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}> = ({ title, subtitle, icon, action, live, table, busy, className, children, footer }) => {
  const [asTable, setAsTable] = useState(false);
  return (
    <Card className={cx('flex flex-col min-w-0', className)}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2 mb-3">
        <div className="min-w-0 flex-1 basis-40">
          <h3 className="text-sm font-semibold text-fg flex items-center gap-2">
            {icon && <span className="text-fg-muted">{icon}</span>}
            {title}
          </h3>
          {subtitle && <p className="text-xs text-fg-muted mt-0.5">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-2 shrink-0 [&>a.text-xs]:py-1.5 [&>a.text-xs]:-my-1.5">
          {live && <LiveDot kinds={live} />}
          {action}
          {table && (
            <button
              type="button"
              onClick={() => setAsTable((v) => !v)}
              className="p-1.5 rounded-md text-fg-muted hover:text-fg hover:bg-surface-muted cursor-pointer transition-colors"
              aria-pressed={asTable}
              title={asTable ? 'Show the chart' : 'Show as a table'}
              aria-label={asTable ? 'Show the chart' : 'Show as a table'}
            >
              {asTable ? <BarChart3 className="w-4 h-4" /> : <Table2 className="w-4 h-4" />}
            </button>
          )}
        </div>
      </div>
      <div className={cx('flex-1 min-w-0 transition-opacity', busy && 'opacity-60')}>
        {asTable && table ? <TableView table={table} /> : children}
      </div>
      {footer && <div className="mt-3">{footer}</div>}
    </Card>
  );
};

export const TableView: React.FC<{ table: ChartTable }> = ({ table }) => (
  <div className="overflow-auto max-h-80">
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-border">
          {table.columns.map((c, i) => (
            <th key={i} className={cx('py-1.5 px-2 text-xs font-medium text-fg-muted', i ? 'text-right' : 'text-left')}>{c}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {table.rows.map((r, i) => (
          <tr key={i} className="border-b border-border last:border-0">
            {r.map((v, j) => (
              <td key={j} className={cx('py-1.5 px-2 text-fg', j ? 'text-right font-mono tabular-nums' : 'text-left')}>{typeof v === 'number' ? v.toLocaleString('en-IN') : v}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

/** Swatch + name (+ value) rows. Marks carry the colour; text stays in text tokens. */
export const Legend: React.FC<{ items: { label: React.ReactNode; color: string; value?: React.ReactNode; shape?: 'rect' | 'line' | 'dash' }[]; className?: string }> = ({ items, className }) => (
  <ul className={cx('flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted', className)}>
    {items.map((it, i) => (
      <li key={i} className="inline-flex items-center gap-1.5">
        {it.shape === 'dash' ? (
          <span className="w-3.5 h-0 border-t-2 border-dashed" style={{ borderColor: it.color }} aria-hidden />
        ) : (
          <span className={it.shape === 'line' ? 'w-3 h-0.5 rounded-full' : 'w-2.5 h-2.5 rounded-sm'} style={{ background: it.color }} aria-hidden />
        )}
        <span className="text-fg">{it.label}</span>
        {it.value !== undefined && <span className="font-mono tabular-nums">{it.value}</span>}
      </li>
    ))}
  </ul>
);

/** Shared tooltip: value first (strong), label after. Positioned inside the chart's relative box. */
export const Tip: React.FC<{ x: number; y: number; width: number; children: React.ReactNode }> = ({ x, y, width, children }) => {
  const left = Math.min(Math.max(x, 70), Math.max(70, width - 70));
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-md border border-border bg-surface-raised shadow-md px-2.5 py-1.5 text-xs text-fg whitespace-nowrap cm-pop"
      style={{ left, top: Math.max(y - 8, 0) }}
    >
      {children}
    </div>
  );
};

export const TipRow: React.FC<{ color?: string; value: React.ReactNode; label: React.ReactNode; line?: boolean }> = ({ color, value, label, line }) => (
  <div className="flex items-center gap-2">
    {color && <span className={line ? 'w-3 h-0.5 rounded-full' : 'w-2 h-2 rounded-sm'} style={{ background: color }} aria-hidden />}
    <b className="font-semibold tabular-nums">{value}</b>
    <span className="text-fg-muted">{label}</span>
  </div>
);

/** Nothing to plot: a calm line, never an empty axis. */
export const ChartEmpty: React.FC<{ text?: string; height?: number }> = ({ text = 'No data yet for this period', height = 160 }) => (
  <div className="flex items-center justify-center rounded-md border border-dashed border-border text-sm text-fg-muted" style={{ minHeight: height }}>
    {text}
  </div>
);
