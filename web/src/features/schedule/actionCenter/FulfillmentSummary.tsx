/** Schedule issues, on top (standard and advanced view): how much of what the short students are owed is placed. */
import React from 'react';
import { ChartCard, FulfillmentDonut } from '../../../components/charts';
import { fulfillment, fulfillmentOf, pctText } from '../../../../shared/operational';

export const FulfillmentSummary: React.FC<{ cards: { kind: string; student_name?: string | null; title?: string; scheduled?: unknown; required?: unknown }[] }> = ({ cards }) => {
  const short = cards.filter((c) => c.kind === 'missing');
  const all = fulfillmentOf(short);
  if (!all.cards) return null; // nobody is short: there is nothing to measure
  return (
    <ChartCard title="Schedule fulfillment" subtitle={`The ${all.cards} student${all.cards === 1 ? '' : 's'} with missing classes, together`} live={['schedule', 'config']}
      table={{
        columns: ['Student', 'Scheduled', 'Target', 'Missing', 'Share'],
        rows: short.map((c) => {
          const f = fulfillment(c.scheduled, c.required);
          return [c.student_name || c.title || '', f.scheduled, f.target, f.missing, pctText(f.pct)];
        }),
      }}>
      <FulfillmentDonut size="summary" name="Schedule fulfillment" value={all}
        subtext={`${all.scheduled}/${all.target} classes scheduled · ${all.missing} missing`} />
    </ChartCard>
  );
};
