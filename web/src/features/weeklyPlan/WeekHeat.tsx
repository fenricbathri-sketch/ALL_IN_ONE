/**
 * The heatmap: start times × seven days. One batch type chosen = the whole box in its colour; otherwise one strip for each type at the
 * bottom. The number always stands in the box, nobody needs the colour to read it. One tab stop: arrow keys move, Enter chooses.
 * All numbers come from shared/weeklyPlan.ts.
 */
import React, { useMemo, useState } from 'react';
import { cx } from '../../components/ui';
import { WEEKDAYS, WEEKDAYS_SHORT } from '../../../shared/academyConfig';
import type { PlanCell, PlanRow, PlanTotals, PlanUnit } from '../../../shared/weeklyPlan';
import { boxKey, heatStep, nextBox, NEUTRAL } from './logic';
import { hue, plural, TimeMark, timeText, TOURNAMENT } from './parts';

export type Line = { row: PlanRow; value: number; cells: PlanCell[] };
export type Choice = { kind: 'cell'; day: number; from: number } | { kind: 'day'; day: number } | { kind: 'row'; from: number } | { kind: 'student'; id: string } | { kind: 'missing' };

const noClass = (filtered: boolean): string => (filtered ? 'open, no class in this filter' : 'open, no class');
const UNIT: Record<PlanUnit, [string, string]> = { classes: ['class', 'classes'], students: ['student', 'students'], seats: ['free seat', 'free seats'] };

export const WeekHeat: React.FC<{
  lines: Line[];
  totals: PlanTotals;
  unit: PlanUnit;
  days: number[];
  colours: Map<string, string>;
  typeName: (code: string | null) => string;
  /** A type, coach or level is chosen: an empty box can have a class the filter hides. */
  filtered: boolean;
  /** Exactly one batch type is shown. */
  single: boolean;
  /** Minutes between two rows that make a gap between them (morning, evening). */
  gap: number;
  h24: boolean;
  side: boolean;
  months: boolean;
  /** The marked student: the boxes they are in. */
  mark: { name: string; boxes: Set<string> } | null;
  choice: Choice | null;
  onChoose: (c: Choice) => void;
}> = ({ lines, totals, unit, days, colours, typeName, filtered, single, gap, h24, side, months, mark, choice, onChoose }) => {
  const open = useMemo(() => lines.map((l) => days.map((d) => (l.cells[d].state === 'closed' ? null : boxKey(d, l.row)))), [lines, days]);
  const [at, setAt] = useState<string | null>(null);
  const stop = at && open.some((line) => line.includes(at)) ? at : open.flat().find(Boolean) ?? null;
  const largest = useMemo(() => {
    let strip = 1, box = 1;
    for (const l of lines) for (const c of l.cells) {
      box = Math.max(box, c.value);
      for (const s of c.strips) strip = Math.max(strip, s.value);
    }
    return { strip, box };
  }, [lines]);

  const onKey = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;          // Alt + Left is the browser's Back
    const from = (e.target as HTMLElement).dataset.box;
    const next = from ? nextBox(open, from, e.key) : null;
    if (!next) return;
    e.preventDefault();
    setAt(next);
    e.currentTarget.querySelector<HTMLElement>(`[data-box="${next}"]`)?.focus();
  };

  return (
    <div className="wk-heat">
      <table className="wk-table" onKeyDown={onKey}>
        <caption className="sr-only">Fixed week, {UNIT[unit][1]}. Arrow keys move between the boxes, Enter shows the classes below.</caption>
        <colgroup><col className="wk-c0" />{days.map((d) => <col key={d} />)}{side && <col className="wk-c9" />}</colgroup>
        <thead>
          <tr>
            <th scope="col" className="wk-left">Time</th>
            {days.map((d) => (
              <th key={d} scope="col">
                <button type="button" aria-pressed={choice?.kind === 'day' && choice.day === d} aria-label={`${WEEKDAYS[d]}, all classes`} onClick={() => onChoose({ kind: 'day', day: d })}>
                  <span className="wk-long">{WEEKDAYS[d]}</span><span className="wk-short">{WEEKDAYS_SHORT[d]}</span>
                </button>
              </th>
            ))}
            {side && <th scope="col" className="wk-side">Week</th>}
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => {
            const time = timeText(l.row.from, h24);
            const outside = l.row.own && l.cells.some((c) => c.outside);
            return (
              <tr key={l.row.from} className={i > 0 && l.row.from > Math.max(lines[i - 1].row.to, lines[i - 1].row.from + gap) ? 'wk-gap' : undefined}>
                <th scope="row">
                  <button type="button" aria-pressed={choice?.kind === 'row' && choice.from === l.row.from} aria-label={`${time}, all days${outside ? ', outside the opening hours' : ''}`}
                    onClick={() => onChoose({ kind: 'row', from: l.row.from })}>
                    <TimeMark minutes={l.row.from} h24={h24} />
                    {outside && <span className="wk-out">not open</span>}
                  </button>
                </th>
                {days.map((d) => {
                  const c = l.cells[d];
                  if (c.state === 'closed') return <td key={d}><div className="wk-closed"><span className="sr-only">closed</span></div></td>;
                  const key = boxKey(d, l.row);
                  const here = !!mark?.boxes.has(key);
                  const whole = single && c.strips.length === 1 && c.strips[0].type !== null;
                  const label = [
                    `${WEEKDAYS[d]} ${time}: ${c.classes.length ? plural(c.value, ...UNIT[unit]) : noClass(filtered)}`,
                    c.strips.length > 0 && `(${c.strips.map((s) => `${typeName(s.type)} ${s.value}`).join(', ')})`,
                    c.coachNeeded && 'coach needed', c.outside && 'outside the opening hours', c.tail && 'an earlier class is still running', here && `${mark!.name} is here`,
                  ].filter(Boolean).join(', ').replace(', (', ' (');
                  return (
                    <td key={d}>
                      <button type="button" data-box={key} tabIndex={key === stop ? 0 : -1} title={label} aria-label={label}
                        aria-pressed={choice?.kind === 'cell' && choice.day === d && choice.from === l.row.from}
                        className={cx('wk-cell', !c.classes.length && 'wk-empty', whole && `wk-s${heatStep(c.value, largest.strip)}`, here && 'wk-mark')}
                        style={whole ? hue(colours.get(c.strips[0].type!)) : hue(undefined, { '--h': `${Math.round(16 + (10 * c.value) / largest.box)}px` })}
                        onFocus={() => setAt(key)} onClick={() => onChoose({ kind: 'cell', day: d, from: l.row.from })}>
                        {c.tail && <span className="wk-tail" />}
                        {c.coachNeeded && <span className="wk-warn" aria-hidden>!</span>}
                        <span className="wk-n">{c.classes.length ? c.value : '·'}</span>
                        {c.strips.length > 0 && !whole && (
                          <span className="wk-strips">
                            {c.strips.map((s) => (
                              <i key={s.type ?? ''} className={`wk-s${heatStep(s.value, largest.strip)}`} style={hue(s.type === null ? NEUTRAL : colours.get(s.type))}>{s.type ?? TOURNAMENT}{s.value}</i>
                            ))}
                          </span>
                        )}
                      </button>
                    </td>
                  );
                })}
                {side && <td className="wk-sum wk-side">{l.value}</td>}
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr><th scope="row">Week</th>{days.map((d) => <td key={d}>{totals.days[d].week}</td>)}{side && <td className="wk-side">{totals.week}</td>}</tr>
          {months && <tr><th scope="row">Month</th>{days.map((d) => <td key={d}>{totals.days[d].month}</td>)}{side && <td className="wk-side">{totals.month}</td>}</tr>}
        </tfoot>
      </table>
    </div>
  );
};

/** Grey boxes in the place of the heatmap while the first week is on its way. */
export const HeatWaiting: React.FC = () => (
  <div className="wk-heat" aria-hidden>
    <div className="grid grid-cols-7 gap-[3px]">{Array.from({ length: 42 }, (_, i) => <div key={i} className="wk-wait" />)}</div>
  </div>
);

export const Legend: React.FC<{ colour: string | undefined; unit: PlanUnit; filtered: boolean; tournaments: boolean; coachNeeded: boolean; mark: string | null }> = ({ colour, unit, filtered, tournaments, coachNeeded, mark }) => (
  <div className="wk-legend">
    <span>few <span className="wk-ramp" aria-hidden>{[1, 2, 3, 4].map((n) => <i key={n} className={`wk-s${n}`} style={hue(colour)} />)}</span> many {UNIT[unit][1]}</span>
    {tournaments && <span><span className="wk-tile" style={hue(undefined)}>{TOURNAMENT}</span> tournament, all types</span>}
    <span><span className="wk-closed wk-key" aria-hidden /> closed</span>
    <span>· {noClass(filtered)}</span>
    {coachNeeded && <span><b className="wk-warn" aria-hidden>!</b> coach needed</span>}
    {mark && <span><span className="wk-ramp" aria-hidden><i style={{ boxShadow: 'inset 0 0 0 2px var(--cm-primary)' }} /></span> {mark}</span>}
  </div>
);
