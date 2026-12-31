/** One line of the audit history as "Recent changes" shows it (RecentChanges.tsx). Without React, so it can be tested. */
import { actionLabel, changeText, recordLabel, type AuditEvent } from '../../lib/auditText';
import { displayCoachName } from '../../../shared/names';

export interface RecentChange {
  uid: string;
  at: string;
  title: string;
  detail: string;
  refused: boolean;
  who: string;
  where: string;
  /** Done by the app itself after another change: in the list, but no pop-up of its own. */
  quiet: boolean;
}

const MODULE_WORD: Record<string, string> = { schedule: 'Schedule', people: 'People', action_center: 'Action Center', academy_config: 'Academy Config' };

export function toRecentChange(r: AuditEvent): RecentChange {
  const engineLine = r.uid.startsWith('eng:');
  const title = engineLine ? r.target_label || actionLabel(r.action) : [actionLabel(r.action), recordLabel(r)].filter(Boolean).join(' · ');
  const changes = r.changes && typeof r.changes === 'object'
    ? Object.entries(r.changes).filter(([, v]) => v && typeof v === 'object' && !v.changed).slice(0, 3)
        .map(([k, v]) => {
          const t = changeText(v);
          return `${k.replace(/_/g, ' ')}: ${t ? `${t.from} → ${t.to}` : 'changed'}`;
        }).join(' · ')
    : '';
  const detail = engineLine ? String(r.details?.detail || '') : r.reason || changes;
  const who = r.actor_name ? (r.actor_role === 'coach' ? displayCoachName(r.actor_name) : r.actor_name) : String(r.details?.by || r.details?.user || '') || 'Engine';
  return { uid: r.uid, at: r.at, title, detail, refused: r.result === 'refused', who, where: MODULE_WORD[r.module] || r.module, quiet: r.action === 'weekly_plan.search' && r.details?.automatic === true };
}
