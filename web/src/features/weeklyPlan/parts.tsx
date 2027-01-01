/** Small marks the heatmap, the class cards and the trial month share. */
import React from 'react';
import { cx } from '../../components/ui';
import { clock12, fromMinutes } from '../../../shared/academyConfig';
import { weeksIn, weeksText } from '../../../shared/weeklyPlan';
import { NEUTRAL } from './logic';

/** The custom property --c, the colour of a batch type. */
export const hue = (colour: string | undefined, more: Record<string, string> = {}): React.CSSProperties => ({ '--c': colour ?? NEUTRAL, ...more } as React.CSSProperties);

/** A tournament holds students of several types: letter T, no type's colour. */
export const TOURNAMENT = 'T';

export const Tile: React.FC<{ code: string | null; colour?: string }> = ({ code, colour }) => (
  <span className="wk-tile" style={hue(colour)} aria-hidden>{code ?? TOURNAMENT}</span>
);

export const timeText = (minutes: number, h24: boolean): string => (h24 ? fromMinutes(minutes % 1440) : clock12(fromMinutes(minutes % 1440)));

/** "6:00" with a small "PM". */
export const TimeMark: React.FC<{ minutes: number; h24: boolean }> = ({ minutes, h24 }) => {
  const [hour, half] = timeText(minutes, h24).split(' ');
  return <span className="wk-time">{hour}{half && <small>{half}</small>}</span>;
};

/** Four squares, one for each week of the month, and the same in words. */
export const Weeks: React.FC<{ mask: number }> = ({ mask }) => (
  <span className="wk-weeks text-fg-muted">
    <span className="wk-pips" aria-hidden>{[1, 2, 4, 8].map((b) => <i key={b} className={mask & b ? 'wk-yes' : ''} />)}</span>
    {weeksText(mask)}{weeksIn(mask) === 4 ? '' : ' week'}
  </span>
);

export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** A number with its name below; stands in a <dl>. */
export const Figure: React.FC<{ value: React.ReactNode; label: string; wide?: boolean }> = ({ value, label, wide }) => (
  <div className={cx('flex flex-col-reverse justify-end gap-0.5', wide && 'max-md:col-span-3')}>
    <dt className="text-xs text-fg-muted">{label}</dt>
    <dd className={cx('text-xl max-md:text-lg font-semibold leading-[26px] tabular-nums', !wide && 'font-mono')}>{value}</dd>
  </div>
);
