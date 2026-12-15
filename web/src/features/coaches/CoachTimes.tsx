/**
 * A coach's saved working hours and preferred timing, as the scheduler uses them (GET /api/coaches/scheduling), shown on
 * the Coaches page and edited from "Edit coach profile". The free-text availability note is a separate thing.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { Alert, Button } from '../../components/ui';
import { AvailabilitySummary } from '../../components/people/AvailabilityEditor';
import { apiFetch } from '../../lib/api';
import { useLiveVersion } from '../../lib/useLiveVersion';
import type { Availability } from '../../../shared/academyConfig';
import type { Coach } from './CoachRules';

const given = (a?: Availability | null) => (a && Object.values(a).some((w) => w.length > 0) ? a : null);

export interface CoachTimes {
  /** Scheduling rules by account id; null until the first load answers. */
  byId: Map<string, Coach> | null;
  failed: boolean;
  reload: () => void;
}

export function useCoachTimes(): CoachTimes {
  const [byId, setById] = useState<Map<string, Coach> | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(() => {
    apiFetch<{ coaches: Coach[] }>('/api/coaches/scheduling')
      .then((r) => { setById(new Map(r.coaches.map((c) => [c.profile_id, c]))); setFailed(false); })
      .catch(() => setFailed(true)); // what was loaded before stays on screen
  }, []);
  useEffect(reload, [reload]);
  useLiveVersion(reload, ['accounts', 'schedule']);
  return { byId, failed, reload };
}

/** "Works …" and "Prefers …" in words; `note` is the free-text note, shown after them. */
export const CoachTimesText: React.FC<{ times: CoachTimes; id: string; note?: string | null }> = ({ times, id, note }) => {
  const row = times.byId?.get(id);
  return (
    <>
      {!times.byId ? <span className="block text-fg-muted">{times.failed ? 'Could not load the hours' : 'Loading…'}</span> : row ? (
        <>
          <span className="block"><span className="text-fg-muted">Works: </span><AvailabilitySummary value={given(row.general_availability)} /></span>
          <span className="block"><span className="text-fg-muted">Prefers: </span><AvailabilitySummary value={given(row.preferred_availability)} /></span>
        </>
      ) : <span className="block text-fg-muted">No scheduling rules yet</span>}
      {note && <span className="block text-fg-muted">Note: {note}</span>}
    </>
  );
};

/** The block inside "Edit coach profile": the saved times and the button that opens their editor. */
export const CoachTimesSection: React.FC<{ times: CoachTimes; id: string; saved: string; onEdit: () => void }> = ({ times, id, saved, onEdit }) => (
  <div id="coach-form-times" className="rounded-md border border-border p-3 space-y-2">
    <div className="font-semibold text-fg">Working hours and preferred times</div>
    <CoachTimesText times={times} id={id} />
    {saved && <Alert tone="success">{saved}</Alert>}
    {times.byId?.has(id) && (
      <Button id="coach-form-edit-times" type="button" size="sm" icon={<Clock className="w-3.5 h-3.5" />} onClick={onEdit}>Set working hours and preferred times</Button>
    )}
  </div>
);
