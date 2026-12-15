/**
 * The operational donut (MASTER_IMPLEMENTATION_PROMPT 2.3, Scale B): one ring with its figure in the middle and the
 * exact count beside or below it. Two sizes:
 *   compact   on a card: small ring, short figure ("7 free", "60%"), the fraction below
 *   summary   on top of a page or in an opened card: larger ring with the legend
 * Every part has a tooltip (mouse and keyboard). The part drawn in the track colour is what is missing. The maths lives
 * in shared/operational.ts; a ring with no numbers stays empty.
 */
import React from 'react';
import { cx } from '../ui/cx';
import { Donut, Part } from './Parts';
import { fulfillment, Fulfillment, pctText, Recovery, SeatFigures } from '../../../shared/operational';

export const OperationalDonutChart: React.FC<{
  size?: 'compact' | 'summary';
  parts: Part[];
  center: { value: React.ReactNode; label?: string };
  /** the exact count: "3/5 · 2 missing" */
  subtext?: React.ReactNode;
  track: string;
  ariaLabel: string;
  className?: string;
}> = ({ size = 'compact', parts, center, subtext, track, ariaLabel, className }) =>
  size === 'compact' ? (
    <figure className={cx('m-0 inline-flex flex-col items-center gap-1 shrink-0 w-24', className)}>
      <Donut parts={parts} center={center} size={68} dense tips track={track} legend="none" ariaLabel={ariaLabel} />
      {subtext && <figcaption className="text-xs text-fg-muted tabular-nums text-center leading-tight">{subtext}</figcaption>}
    </figure>
  ) : (
    <figure className={cx('m-0 min-w-0', className)}>
      <Donut parts={parts} center={center} size={120} tips track={track} ariaLabel={ariaLabel} />
      {subtext && <figcaption className="text-xs text-fg-muted tabular-nums mt-2">{subtext}</figcaption>}
    </figure>
  );

type Size = 'compact' | 'summary';

/** Open (green) against filled (blue) seats. */
export const SeatsDonut: React.FC<{ seats: SeatFigures; size?: Size; enrolled?: number; subtext?: React.ReactNode; name: string }> = ({ seats: s, size, enrolled, subtext, name }) => (
  <OperationalDonutChart
    size={size}
    ariaLabel={name}
    track="var(--cm-neon-seat-track)"
    center={size === 'summary' ? { value: pctText(s.openPct), label: 'open' } : { value: s.open, label: 'free' }}
    parts={[
      { key: 'open', label: 'Open', value: s.open, color: 'var(--cm-neon-seat-open)' },
      { key: 'filled', label: 'Filled', value: s.filled, color: 'var(--cm-neon-seat-filled)' },
    ]}
    subtext={subtext ?? <>{enrolled === s.filled ? `${s.filled} enrolled` : `${s.filled} filled`} · {s.open} open / {s.capacity} seats</>}
  />
);

/** Scheduled classes against the target, coloured by how much of it is placed. */
export const FulfillmentDonut: React.FC<{ value: Fulfillment; size?: Size; subtext?: React.ReactNode; name: string }> = ({ value: f, size, subtext, name }) => (
  <OperationalDonutChart
    size={size}
    ariaLabel={name}
    track="var(--cm-neon-fulfill-track)"
    center={{ value: pctText(f.pct), label: size === 'summary' ? 'scheduled' : undefined }}
    parts={[
      { key: 'scheduled', label: 'Scheduled', value: f.scheduled, color: `var(--cm-neon-fulfill-${f.band})` },
      { key: 'missing', label: 'Missing', value: f.missing, color: 'var(--cm-neon-fulfill-track)', empty: true },
    ]}
    subtext={subtext ?? <>{f.scheduled}/{f.target} · {f.missing} missing</>}
  />
);
/** The same for one card; nothing when the card has no target (a clash, an idea, a notice). */
export const CardFulfillment: React.FC<{ scheduled?: unknown; required?: unknown; name: string; size?: Size }> = ({ scheduled, required, name, size }) => {
  const f = fulfillment(scheduled, required);
  return f.target ? <FulfillmentDonut value={f} name={name} size={size} /> : null;
};

/** Missed classes with a make-up (violet) against those still owed (peach). */
export const RecoveryDonut: React.FC<{ value: Recovery; subtext?: React.ReactNode; name: string }> = ({ value: r, subtext, name }) => (
  <OperationalDonutChart
    size="summary"
    ariaLabel={name}
    track="var(--cm-neon-recovery-track)"
    center={{ value: pctText(r.pct), label: 'recovered' }}
    parts={[
      { key: 'recovered', label: 'Recovered', value: r.recovered, color: 'var(--cm-neon-recovered)' },
      { key: 'pending', label: 'Pending', value: r.pending, color: 'var(--cm-neon-pending)' },
    ]}
    subtext={subtext}
  />
);
