/** What a configuration change affects, as the server worked it out. */
import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import { Alert, Badge, BadgeTone, Card, CardHeader } from '../../../components/ui';
import type { ImpactItem } from '../../../../shared/academyConfig';
import type { ConfigPreview } from '../../academy/api';

const SEVERITY: Record<ImpactItem['severity'], { tone: BadgeTone; label: string }> = {
  block: { tone: 'danger', label: 'Blocked' },
  confirm: { tone: 'warning', label: 'Needs confirmation' },
  info: { tone: 'neutral', label: 'For your info' },
};

export const ImpactList: React.FC<{ preview: ConfigPreview; only?: ImpactItem['severity']; compact?: boolean }> = ({ preview, only, compact }) => {
  const items = preview.impact.filter((i) => !only || i.severity === only);
  if (Object.keys(preview.errors).length) return null;
  if (!items.length) {
    return compact ? null : (
      <Alert tone="success"><span className="inline-flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" /> Nothing existing is affected. You can save.</span></Alert>
    );
  }
  return (
    <Card>
      {!compact && <CardHeader title="What this change affects" />}
      <ul className="space-y-3">
        {items.map((i) => (
          <li key={i.key} className="text-sm">
            <div className="flex items-start gap-2">
              <Badge tone={SEVERITY[i.severity].tone}>{SEVERITY[i.severity].label}</Badge>
              <span>{i.title}</span>
            </div>
            {i.items.length > 0 && (
              <ul className="mt-1 ml-6 list-disc text-xs text-fg-muted space-y-0.5 max-h-40 overflow-auto">
                {i.items.map((x, k) => <li key={k}>{x}</li>)}
                {i.count > i.items.length && <li>…and {i.count - i.items.length} more</li>}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
};
