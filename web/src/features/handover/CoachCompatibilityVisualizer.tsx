/**
 * Can this coach take the classes? (MASTER_IMPLEMENTATION_PROMPT 2.3 / 4.2) Two stages, both on the one percentage
 * scale (Scale A, shared/percentScale.ts): a bar from 0 to 100 % while the server checks every class, then the match
 * donut with the exact counts. Nothing is recomputed here; the numbers are the server's.
 */
import React from 'react';
import { Alert, Badge, MatchDonut, PercentBadge, ProgressLoader } from '../../components/ui';
import type { Evaluation } from './api';

export const CoachCompatibilityVisualizer: React.FC<{
  /** classes being checked */
  classes: number;
  result?: Evaluation | null;
  error?: string | null;
  /** the bar has finished: show the donut */
  shown: boolean;
  onFinished: () => void;
}> = ({ classes, result: r, error, shown, onFinished }) => {
  if (!shown) return <ProgressLoader done={Boolean(r || error)} label={`Checking ${classes} class${classes === 1 ? '' : 'es'}`} onFinished={onFinished} />;
  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!r) return null;
  return (
    <>
      <MatchDonut
        ariaLabel={`${r.takeable} of ${r.total} classes takeable`}
        pct={r.match_pct}
        parts={[
          { key: 'ok', label: 'Takeable', value: r.takeable },
          { key: 'clash', label: 'Clashing', value: r.clashing, color: 'var(--cm-scale-critical)' },
          { key: 'level', label: 'Not eligible (level)', value: r.not_eligible, color: 'var(--cm-scale-low)' },
          ...(r.blocked ? [{ key: 'other', label: 'Not possible (leave / inactive)', value: r.blocked }] : []),
        ]}
      />
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <PercentBadge pct={r.match_pct} />
        <span className="font-semibold tabular-nums">{r.takeable} Takeable / {r.clashing} Clashing</span>
        {r.with_warnings > 0 && (
          <Badge tone="warning" title="Outside the coach's Availability or Preferred timing: takeable with an override reason">
            {r.with_warnings} outside their time
          </Badge>
        )}
        {r.is_new_coach && <Badge tone="neutral">No classes yet this month</Badge>}
      </div>
    </>
  );
};
