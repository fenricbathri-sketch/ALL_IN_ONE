/** The hand-overs already made for a coach (or a break), newest first, each with Undo (reason; refused once a class ran). */
import React, { useCallback, useEffect, useState } from 'react';
import { History, Undo2 } from 'lucide-react';
import { Alert, Badge, Button, Card, Skeleton, toast } from '../../components/ui';
import { settleLiveVersion, useLiveVersion } from '../../lib/useLiveVersion';
import { levelCode } from '../../../shared/levels';
import { batchTypeLabel, LEAVE_LABEL, shortDate } from '../../../shared/handover';
import { handoverApi, HistoryGroup } from './api';
import { ReasonModal } from './ReasonModal';

export const HandoverHistory: React.FC<{ coachId: string; breakId?: string | null; names: Record<string, string>; version: number; onUndone: () => Promise<void> }> = ({ coachId, breakId, names, version, onUndone }) => {
  const [groups, setGroups] = useState<HistoryGroup[] | null>(null);
  const [error, setError] = useState('');
  const [undoing, setUndoing] = useState<HistoryGroup | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const r = await handoverApi.history(breakId ? { break_id: breakId } : { coach_id: coachId });
      setGroups(r.groups);
      setError('');
    } catch (e) {
      setError((e as Error).message);
      setGroups((g) => g || []);
    }
  }, [coachId, breakId]);
  useEffect(() => {
    void load();
  }, [load, version]);
  useLiveVersion(() => void load(), ['schedule', 'coach_attendance']);

  const undo = async (reason: string) => {
    if (!undoing) return;
    setBusy(true);
    try {
      await handoverApi.undo(undoing.change_set_id, reason);
      toast.show('Hand-over undone: the classes are back with the coach.', { tone: 'success' });
      setUndoing(null);
      settleLiveVersion();
      await Promise.all([load(), onUndone()]);
    } catch (e) {
      toast.show((e as Error).message, { tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="space-y-3">
      <div className="flex items-center gap-2">
        <History className="w-4 h-4 text-fg-muted" aria-hidden />
        <h3 className="font-semibold text-fg">Hand-overs made</h3>
      </div>
      {error && <Alert tone="danger">{error}</Alert>}
      {groups === null ? <Skeleton lines={2} /> : groups.length === 0 ? (
        <p className="text-sm text-fg-muted">None yet.</p>
      ) : (
        <ul className="divide-y divide-border">
          {groups.map((g) => {
            const undone = g.status !== 'applied';
            return (
              <li key={g.change_set_id} className="py-2.5 flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-fg flex flex-wrap items-center gap-2">
                    {g.classes.length} class{g.classes.length === 1 ? '' : 'es'} → {[...new Set(g.classes.map((c) => c.cover_coach))].join(', ')}
                    <Badge tone="neutral">{LEAVE_LABEL[g.leave_type]}</Badge>
                    {undone && <Badge tone="warning">Undone</Badge>}
                  </div>
                  <div className="text-xs text-fg-muted">
                    {g.classes.slice(0, 6).map((c) => `${shortDate(c.date)} ${c.time_slot} · ${batchTypeLabel(c.batch_type, names)} · ${levelCode(c.level_number)}`).join('  |  ')}
                    {g.classes.length > 6 && ` … +${g.classes.length - 6}`}
                  </div>
                  {g.classes.some((c) => c.preference_override_reason) && (
                    <div className="text-xs text-warning-700">Override: {[...new Set(g.classes.map((c) => c.preference_override_reason).filter(Boolean))].join('; ')}</div>
                  )}
                </div>
                {!undone && (
                  <Button size="sm" icon={<Undo2 className="w-3.5 h-3.5" />} disabled={!g.can_undo}
                    title={g.can_undo ? 'Give the classes back to the coach' : 'A class of this hand-over already took place, so it cannot be undone.'}
                    onClick={() => setUndoing(g)}>Undo</Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <ReasonModal open={Boolean(undoing)} title="Undo this hand-over?" busy={busy} danger confirmLabel="Undo hand-over"
        description={undoing ? `${undoing.classes.length} class${undoing.classes.length === 1 ? '' : 'es'} go back to the coach. Refused if one already has attendance.` : ''}
        placeholder="e.g. Coach came back early" onClose={() => setUndoing(null)} onConfirm={(r) => void undo(r)} />
    </Card>
  );
};
