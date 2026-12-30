/** Small marks the heatmap and the class cards share. */
import React from 'react';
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
