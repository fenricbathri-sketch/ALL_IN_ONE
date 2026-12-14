/**
 * Percentage visuals that share the ONE colour scale (shared/percentScale.ts, BREAK_HANDOVER_BUILD_PROMPT Part 2 and
 * "Loader & Visualization Technology"): plain CSS + inline SVG, design tokens only, no chart or animation library.
 *
 *   <ProgressLoader done={…} />   counts 0 → 1 → 2 … → 100 %, its colour walking the scale; it reaches 100 only when the
 *                                 real work has finished (`done`), and then within ~0.4 s — a ready answer is never held
 *                                 back for the animation. `value` (0–100) makes it follow real progress instead.
 *   <PercentBadge pct={85} />     a compact score chip
 *   <PercentFigure pct={124} fraction="87 / 70 classes" />   the big bold number with the exact count below
 *   <MatchDonut parts=… />        one SVG circle per part (stroke-dasharray), the match % in the middle
 * Motion respects prefers-reduced-motion (the loader jumps straight to the real value).
 */
import React, { useEffect, useRef, useState } from 'react';
import { cx } from './cx';
import { formatShownPercent, percentColor } from '../../../shared/percentScale';

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** The shown loader value: eases toward `target`; pending work creeps toward 95 % (never claims to be finished). */
export function useProgress(done: boolean, value?: number | null): number {
  const [shown, setShown] = useState(0);
  const shownRef = useRef(0);
  const started = useRef(typeof performance !== 'undefined' ? performance.now() : 0);
  useEffect(() => {
    if (!done && value == null) started.current = performance.now();
  }, [done, value]);
  useEffect(() => {
    if (reducedMotion()) {
      const v = done ? 100 : Math.max(0, Math.min(100, value ?? 0));
      shownRef.current = v;
      setShown(v);
      return;
    }
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      let target: number;
      if (done) target = 100;
      else if (value != null) target = Math.max(0, Math.min(99, value));
      // no real progress reported: approach 95 % (half-way in ~0.6 s), never reaching it
      else target = 95 * (1 - Math.exp(-(now - started.current) / 850));
      const cur = shownRef.current;
      // finishing: at least 250 %/s, so 0 → 100 takes ≤ 0.4 s once the answer is there
      const speed = done ? Math.max(250, (100 - cur) * 6) : Math.max(20, (target - cur) * 5);
      const next = cur < target ? Math.min(target, cur + (speed * dt) / 1000) : cur;
      if (next !== cur) {
        shownRef.current = next;
        setShown(next);
      }
      if (!(done && next >= 100)) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [done, value]);
  return shown;
}

export const ProgressLoader: React.FC<{
  done: boolean;
  /** real progress 0–100, when the work reports it */
  value?: number | null;
  label?: React.ReactNode;
  className?: string;
  /** called once the bar has reached 100 % */
  onFinished?: () => void;
  size?: 'sm' | 'md';
}> = ({ done, value, label, className, onFinished, size = 'md' }) => {
  const shown = useProgress(done, value);
  const whole = Math.floor(shown);
  const color = percentColor(whole);
  const fired = useRef(false);
  useEffect(() => {
    if (whole >= 100 && done && !fired.current) {
      fired.current = true;
      onFinished?.();
    }
    if (!done) fired.current = false;
  }, [whole, done, onFinished]);
  return (
    <div className={cx('w-full', className)} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={whole}
      aria-label={typeof label === 'string' ? label : 'Progress'}>
      <div className="flex items-baseline justify-between gap-2 mb-1 text-xs">
        <span className="text-fg-muted truncate">{label}</span>
        <span className="font-mono font-semibold tabular-nums" style={{ color: color.ink }}>{whole}%</span>
      </div>
      <div className={cx('w-full rounded-full overflow-hidden', size === 'sm' ? 'h-1.5' : 'h-2.5')} style={{ background: 'var(--cm-scale-track)' }}>
        <div className="h-full rounded-full" style={{ width: `${shown}%`, background: color.fill, transition: 'background-color 160ms linear' }} />
      </div>
    </div>
  );
};

export const PercentBadge: React.FC<{ pct: number | null | undefined; className?: string; title?: string; children?: React.ReactNode }> = ({ pct, className, title, children }) => {
  const c = percentColor(pct);
  return (
    <span title={title} className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums whitespace-nowrap', className)}
      style={{ background: c.fill, color: c.on }}>
      {children ?? formatShownPercent(pct)}
    </span>
  );
};

/** The big bold percentage (scale colour) and, under it, the exact count it comes from. */
export const PercentFigure: React.FC<{ pct: number | null | undefined; fraction?: React.ReactNode; label?: React.ReactNode; className?: string; size?: 'md' | 'lg' }> = ({ pct, fraction, label, className, size = 'lg' }) => {
  const c = percentColor(pct);
  return (
    <div className={cx('min-w-0', className)}>
      {label && <div className="text-xs font-semibold text-fg-muted">{label}</div>}
      <div className={cx('font-bold tabular-nums leading-tight', size === 'lg' ? 'text-3xl' : 'text-xl')} style={{ color: c.ink }}>{formatShownPercent(pct)}</div>
      {fraction && <div className="text-xs text-fg-muted tabular-nums">{fraction}</div>}
    </div>
  );
};

export interface DonutPart {
  key: string;
  label: string;
  value: number;
  /** CSS colour; defaults to the neutral track */
  color?: string;
}

/**
 * The match donut: the first part is the match (coloured by the match % on the scale), the rest are context in the
 * colours given. Exact numbers sit in the legend; the middle shows the match %.
 */
export const MatchDonut: React.FC<{ parts: DonutPart[]; pct: number | null; size?: number; ariaLabel: string; centerLabel?: string }> = ({ parts, pct, size = 132, ariaLabel, centerLabel = 'match' }) => {
  const total = parts.reduce((s, p) => s + Math.max(0, p.value), 0);
  const stroke = Math.round(size * 0.13);
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const main = percentColor(pct);
  let offset = 0;
  return (
    <div className="flex flex-wrap items-center gap-4">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={ariaLabel} className="shrink-0">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--cm-scale-track)" strokeWidth={stroke} />
        {total > 0 && parts.map((p, i) => {
          const len = (Math.max(0, p.value) / total) * circ;
          const el = (
            <circle key={p.key} cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke}
              stroke={i === 0 ? main.fill : p.color || 'var(--cm-scale-track)'}
              strokeDasharray={`${len} ${circ - len}`} strokeDashoffset={-offset}
              transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ transition: 'stroke-dasharray 300ms var(--cm-ease)' }} />
          );
          offset += len;
          return el;
        })}
        <text x="50%" y="48%" textAnchor="middle" dominantBaseline="middle" className="font-bold" style={{ fill: main.ink, fontSize: size * 0.2 }}>
          {formatShownPercent(pct)}
        </text>
        <text x="50%" y="66%" textAnchor="middle" dominantBaseline="middle" style={{ fill: 'var(--cm-fg-muted)', fontSize: size * 0.09 }}>{centerLabel}</text>
      </svg>
      <ul className="text-sm space-y-1">
        {parts.map((p, i) => (
          <li key={p.key} className="flex items-center gap-2">
            <span className="inline-block w-3 h-3 rounded-sm" style={{ background: i === 0 ? main.fill : p.color || 'var(--cm-scale-track)' }} aria-hidden />
            <span className="font-semibold tabular-nums">{p.value}</span>
            <span className="text-fg-muted">{p.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};
