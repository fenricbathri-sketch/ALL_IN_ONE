/** Absolute Schedule → "Last changes" (step L4b): what was changed in the fixed week, by whom, and Undo for each. The newest 30; older ones are in the audit log. */
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Badge, Button, Card, EmptyState, Skeleton } from '../../components/ui';
import { apiFetch } from '../../lib/api';
import { useLatest } from '../../lib/useLatest';
import { useLiveVersion } from '../../lib/useLiveVersion';
import { displayStudentName } from '../../../shared/names';
import type { PlanAnswer } from './logic';
import type { WeekChange } from './useWeekChange';

interface Line { id: string; title: string; status: 'applied' | 'undone'; at: string; by: string | null; undone_at: string | null; undone_by: string | null; student_ids: string[] }
const time = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export const LastChanges: React.FC<{ data: PlanAnswer; change: WeekChange }> = ({ data, change }) => {
  const [lines, setLines] = useState<Line[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const latest = useLatest();
  const load = useCallback(async () => {
    const mine = latest();
    try {
      const r = await apiFetch<{ changes: Line[] }>('/api/weekly-plan/changes');
      if (mine()) { setLines(r.changes); setError(null); }
    } catch (e) {
      if (mine()) setError(String((e as Error)?.message || 'The changes could not be loaded.'));
    }
  }, [latest]);
  useEffect(() => { void load(); }, [load]);
  useLiveVersion(load, ['weekly_plan']);
  const names = (ids: string[]) => {
    const known = ids.map((id) => displayStudentName(data.students.find((s) => s.id === id)?.name) || 'a student who has left');
    return known.length > 6 ? `${known.slice(0, 6).join(', ')} and ${known.length - 6} more` : known.join(', ');
  };
  const undo = async (id: string) => {
    setBusy(id);
    await change.undo(id);
    await load();
    setBusy(null);
  };
  const again = error && <Alert tone="danger" className="flex flex-wrap items-center gap-3 mt-4"><span>{error}</span><Button size="sm" onClick={() => void load()}>Try again</Button></Alert>;
  if (!lines) return again || <div className="mt-4 space-y-2" aria-label="Loading the changes"><Skeleton className="h-12" /><Skeleton className="h-12" /><Skeleton className="h-12" /></div>;
  return (
    <div className="mt-4">
      {again}
      {!lines.length ? <Card><EmptyState title="No change yet" message="Each change of the fixed week is listed here and can be taken back." /></Card> : (
        <>
          <p className="text-sm text-fg-muted mb-2">The newest first. When a class was changed again later, take the later change back first.</p>
          <ul className="bg-surface border border-border rounded-lg px-4">
            {lines.map((l) => (
              <li key={l.id} className="wk-change">
                <div className="min-w-0">
                  <p className="font-medium first-letter:uppercase">{l.title}</p>
                  {l.student_ids.length > 0 && <p className="text-fg-muted">{names(l.student_ids)}</p>}
                </div>
                <p className="text-fg-muted">
                  {time(l.at)}{l.by && `, ${l.by}`}
                  {l.status === 'undone' && l.undone_at && <span className="block">Taken back {time(l.undone_at)}{l.undone_by && `, ${l.undone_by}`}</span>}
                </p>
                {l.status === 'undone' ? <Badge tone="neutral">Taken back</Badge>
                  : <Button size="sm" className="max-md:h-11" loading={busy === l.id} disabled={!!busy} aria-label={`Undo: ${l.title}`} onClick={() => void undo(l.id)}>Undo</Button>}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
};
