/**
 * Chart kit core (UI_REDESIGN_PROMPT.md section 4; dataviz skill): palette slots, number formats, the value tween and
 * the size observer. Every colour is a token (tokens.css → --cm-chart-*), so a look (skins.css) recolours every chart.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

/** Categorical slots in their fixed order (never cycled; a 9th series folds into "Other"). */
export const SLOTS = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => `var(--cm-chart-${i})`);
export const slot = (i: number) => SLOTS[Math.min(Math.max(i, 0), SLOTS.length - 1)];
export const C = {
  accent: 'var(--cm-chart-accent)',
  accentSoft: 'var(--cm-chart-accent-soft)',
  muted: 'var(--cm-chart-muted)',
  grid: 'var(--cm-chart-grid)',
  axis: 'var(--cm-chart-axis)',
  /** a plan / context line drawn behind the series that matters ("scheduled" behind "attended") */
  context: 'var(--cm-chart-context)',
  ink: 'var(--cm-fg)',
  inkMuted: 'var(--cm-fg-muted)',
  surface: 'var(--cm-surface)',
  good: 'var(--cm-chart-good)',
  warning: 'var(--cm-chart-warning)',
  serious: 'var(--cm-chart-serious)',
  critical: 'var(--cm-chart-critical)',
};
/** Sequential steps 0 (near nothing) … 5 (most), the look's accent ramp. */
export const SEQ = [0, 1, 2, 3, 4, 5].map((i) => `var(--cm-seq-${i})`);

const nf = new Intl.NumberFormat('en-IN');
/** 1,284 · 12.9K · 4.2M (axis ticks and tiles; Indian grouping for full numbers, like the rest of the app). */
export function compact(n: number): string {
  const a = Math.abs(n);
  if (a >= 10_000_000) return `${+(n / 10_000_000).toFixed(1)}Cr`;
  if (a >= 100_000) return `${+(n / 100_000).toFixed(1)}L`;
  if (a >= 10_000) return `${+(n / 1000).toFixed(1)}K`;
  return nf.format(Math.round(n));
}
export const full = (n: number) => nf.format(Math.round(n));
export const pct = (part: number, whole: number) => (whole > 0 ? Math.round((100 * part) / whole) : 0);

/** Clean axis ticks: 0 … ≥ max in up to 5 round steps. Whole numbers only: the axis prints no decimals, so 0.25 steps would read 0, 0, 1, 1, 1. */
export function niceTicks(max: number, count = 4): number[] {
  if (!(max > 0)) return [0, 1];
  const raw = Math.max(1, max / count);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw && Number.isInteger(s)) || Math.ceil(raw);
  const top = Math.ceil(max / step) * step;
  const out: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) out.push(Math.round(v * 1000) / 1000);
  return out;
}

const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Values glide from what was shown to the new numbers (≈ 320 ms, the token curve) — the "live" feel when data changes.
 * New positions start from 0. Reduced motion: no glide.
 */
export function useTween(target: number[], duration = 320): number[] {
  const [shown, setShown] = useState<number[]>(() => (reduced() ? target : target.map(() => 0)));
  const from = useRef<number[]>(shown);
  const key = target.join(',');
  useEffect(() => {
    if (reduced()) {
      from.current = target;
      setShown(target);
      return;
    }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const ease = (t: number) => 1 - (1 - t) ** 3;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const v = target.map((b, i) => (a[i] ?? 0) + (b - (a[i] ?? 0)) * ease(t));
      from.current = v;
      setShown(v);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, duration]);
  return shown.length === target.length ? shown : target.map((v, i) => shown[i] ?? 0);
}

/** A token colour (`var(--cm-…)`) as the browser resolves it for the current look; other colours as given. */
function resolveColor(c: string): string {
  if (typeof window === 'undefined') return c;
  const m = /^var\((--[\w-]+)\)$/.exec(c.trim());
  return m ? getComputedStyle(document.documentElement).getPropertyValue(m[1]).trim() || c : c;
}
function rgbOf(c: string): [number, number, number] | null {
  const s = c.trim();
  let m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
  if (m) {
    const h = m[1].length === 3 ? m[1].replace(/./g, (x) => x + x) : m[1];
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
  }
  m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(s);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}
const luminance = ([r, g, b]: [number, number, number]) => {
  const ch = (v: number) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
};
const contrast = (a: [number, number, number], b: [number, number, number]) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
/**
 * Text drawn ON a chart fill (shares inside a tall segmented bar): the light or the dark "on" ink, whichever reads
 * better on that fill in the current look. A yellow "warning" segment gets dark ink; a deep blue one gets light ink.
 */
export function inkOn(fill: string): string {
  const f = rgbOf(resolveColor(fill));
  const light = rgbOf(resolveColor('var(--cm-on-solid)'));
  const dark = rgbOf(resolveColor('var(--cm-on-warning)'));
  if (!f || !light || !dark) return 'var(--cm-on-solid)';
  return contrast(f, light) >= contrast(f, dark) ? 'var(--cm-on-solid)' : 'var(--cm-on-warning)';
}

/** Re-render when the look, light / dark, or the academy colour changes (they live on <html> attributes). */
export function useLookVersion(): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (typeof MutationObserver === 'undefined') return;
    const o = new MutationObserver(() => setN((x) => x + 1));
    o.observe(document.documentElement, { attributes: true, attributeFilter: ['data-skin', 'data-theme', 'data-accent', 'class'] });
    return () => o.disconnect();
  }, []);
  return n;
}

/** One number that glides (tiles, donut centres). */
export function useTweenNumber(n: number, duration?: number): number {
  return useTween([n], duration)[0];
}

/**
 * Width of a container (charts are responsive; height comes from the caller). A callback ref, so it also works when
 * the chart first renders its empty state and the measured box appears later.
 */
export function useWidth<T extends HTMLElement>(fallback = 320): [(el: T | null) => void, number] {
  const [w, setW] = useState(fallback);
  const ro = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: T | null) => {
    ro.current?.disconnect();
    ro.current = null;
    if (!el) return;
    setW(Math.max(120, el.clientWidth || fallback));
    if (typeof ResizeObserver === 'undefined') return;
    ro.current = new ResizeObserver(([e]) => setW(Math.max(120, Math.round(e.contentRect.width))));
    ro.current.observe(el);
  }, [fallback]);
  useEffect(() => () => ro.current?.disconnect(), []);
  return [ref, w];
}

/** Rounded data end, square at the baseline (dataviz mark spec: 4px). Vertical bar from y0 (baseline) up to y1. */
export function barPath(x: number, y1: number, w: number, y0: number, r = 4, round = true): string {
  const h = y0 - y1;
  if (h <= 0 || w <= 0) return '';
  const rr = round ? Math.min(r, w / 2, h) : 0;
  return `M${x},${y0}V${y1 + rr}Q${x},${y1} ${x + rr},${y1}H${x + w - rr}Q${x + w},${y1} ${x + w},${y1 + rr}V${y0}Z`;
}
/** Horizontal bar from x0 (baseline) right to x1. */
export function hbarPath(y: number, x1: number, h: number, x0: number, r = 4, round = true): string {
  const w = x1 - x0;
  if (w <= 0 || h <= 0) return '';
  const rr = round ? Math.min(r, h / 2, w) : 0;
  return `M${x0},${y}H${x1 - rr}Q${x1},${y} ${x1},${y + rr}V${y + h - rr}Q${x1},${y + h} ${x1 - rr},${y + h}H${x0}Z`;
}
