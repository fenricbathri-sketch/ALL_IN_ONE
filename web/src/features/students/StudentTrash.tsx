/**
 * Students → Delete that can be undone (MASTER_ENGINEERING_PROMPT Part A5; owner decision 1, 2026-12-13).
 *
 * Delete hides the student everywhere and keeps everything (classes, batch seat, quotas, history); an Undo on the message
 * and Restore on the Deleted tab bring them back as they were. "Delete permanently…" (Force delete PIN) stays on the
 * Deleted tab. Super Admins only; the server and the database check the role again (server/routes/studentTrash.ts).
 */
import React, { useState } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { refreshLiveVersion } from '../../lib/useLiveVersion';
import { Alert, Button, EmptyState, Input, Modal, toast } from '../../components/ui';
import { displayCoachName, displayStudentName } from '../../../shared/names';
import type { Student } from '../../types';
import { academyZone } from '../../../shared/zone';
import { levelLabel } from '../../../shared/levels';

export interface DeletedStudent {
  id: string;
  full_name: string;
  name_keep_exact: boolean | null;
  student_code: string | null;
  level: number;
  batch_type: string | null;
  deleted_at: string;
  deleted_by: string | null;
  deleted_by_name: string | null;
  status_before: 'current' | 'past';
  assigned_coach_id: string | null;
  coach_name: string | null;
}

export const trashApi = {
  list: () => apiFetch<{ ready: boolean; rows: DeletedStudent[] }>('/api/student-trash'),
  remove: (ids: string[], reason: string) => apiFetch<{ count: number }>('/api/student-trash', { method: 'POST', body: { ids, reason } }),
  restore: (ids: string[]) => apiFetch<{ count: number }>('/api/student-trash/restore', { method: 'POST', body: { ids } }),
};

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** Undo on the message = the same Restore as the Deleted tab (a second press is refused, nothing doubles). */
function undoToast(ids: string[], text: string, after: () => void) {
  toast.show(text, {
    tone: 'success',
    onUndo: () =>
      trashApi
        .restore(ids)
        .then((r) => toast.show(`${plural(r.count, 'student')} restored.`, { tone: 'success' }))
        .catch((e) => toast.show(e?.message || 'Could not restore.', { tone: 'danger' }))
        .finally(() => {
          refreshLiveVersion();
          after();
        }),
  });
}

/** Confirm a delete (no PIN: nothing is lost and it can be undone). */
export const SoftDeleteDialog: React.FC<{ students: Student[] | null; onClose: () => void; onDone: () => void }> = ({ students, onClose, onDone }) => {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const n = students?.length || 0;
  const go = async () => {
    setBusy(true);
    setErr('');
    try {
      const ids = (students || []).map((s) => s.id);
      const r = await trashApi.remove(ids, reason.trim());
      undoToast(ids, `${plural(r.count, 'student')} deleted. Restore them any time from Students → Deleted.`, onDone);
      setReason('');
      refreshLiveVersion();
      onDone();
    } catch (e: any) {
      setErr(e?.message || 'Could not delete.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={Boolean(students)}
      onClose={onClose}
      title={n === 1 ? `Delete ${students![0].full_name}?` : `Delete ${n} students?`}
      description="They leave every list, schedule and Action Center from today. Nothing is erased: classes, batch seat, quota and history are kept, and Restore brings them back as they were."
      footer={
        <>
          <Button onClick={onClose}>Keep</Button>
          <Button variant="danger" id="students-soft-delete-confirm" loading={busy} icon={<Trash2 className="w-4 h-4" />} onClick={go}>
            {n === 1 ? 'Delete student' : `Delete ${n} students`}
          </Button>
        </>
      }
    >
      <div className="space-y-2">
        {n > 1 && (
          <ul className="rounded-md border border-border bg-surface-muted px-3 py-2 text-sm max-h-40 overflow-y-auto">
            {(students || []).slice(0, 50).map((s) => (
              <li key={s.id}>{displayStudentName(s.full_name, s.name_keep_exact)} {s.student_code && <span className="font-mono text-fg-muted">{s.student_code}</span>}</li>
            ))}
            {n > 50 && <li className="text-fg-muted">and {n - 50} more</li>}
          </ul>
        )}
        <Input aria-label="Reason" placeholder="Reason (optional)" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
        {err && <Alert tone="danger">{err}</Alert>}
      </div>
    </Modal>
  );
};

const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { timeZone: academyZone(), day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
};

/** Students → Deleted tab. */
export const DeletedStudents: React.FC<{
  rows: DeletedStudent[];
  ready: boolean;
  loading: boolean;
  onChanged: () => void;
  onDeleteForGood: (rows: DeletedStudent[]) => void;
}> = ({ rows, ready, loading, onChanged, onDeleteForGood }) => {
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const restore = async (ids: string[]) => {
    setBusy(ids.join(','));
    setErr('');
    try {
      const r = await trashApi.restore(ids);
      toast.show(`${plural(r.count, 'student')} restored.`, { tone: 'success' });
      refreshLiveVersion();
    } catch (e: any) {
      setErr(e?.message || 'Could not restore.');
    } finally {
      setBusy('');
      onChanged();
    }
  };
  if (!ready) {
    return <Alert tone="warning">Deleted students can be restored once the database update 20261231090000_student_soft_delete is applied.</Alert>;
  }
  if (rows.length === 0) return <EmptyState title={loading ? 'Loading…' : 'No deleted students'} message="Students you delete stay here until you restore them or delete them permanently." />;
  return (
    <div className="space-y-2" id="students-deleted">
      <p className="text-xs text-fg-muted">
        Deleted students are hidden everywhere; their classes, seat, quota and history are kept. Restore brings them back as they were.
      </p>
      {err && <Alert tone="danger">{err}</Alert>}
      <ul className="bg-surface border border-border rounded-lg divide-y divide-border text-sm">
        {rows.map((r) => (
          <li key={r.id} data-deleted-student={r.id} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            <span>
              <span className="font-semibold">{displayStudentName(r.full_name, Boolean(r.name_keep_exact))}</span>
              {r.student_code && <span className="ml-1.5 font-mono text-xs text-fg-muted">{r.student_code}</span>}
              <span className="block text-xs text-fg-muted">
                {levelLabel(r.level)}{r.coach_name ? ` · ${displayCoachName(r.coach_name)}` : ''} · was {r.status_before === 'past' ? 'a past student' : 'current'}
                {' · '}deleted {when(r.deleted_at)}{r.deleted_by_name ? ` by ${r.deleted_by_name}` : ''}
              </span>
            </span>
            <span className="flex gap-1">
              <Button size="sm" variant="primary" icon={<RotateCcw className="w-4 h-4" />} loading={busy === r.id} disabled={Boolean(busy)} onClick={() => restore([r.id])}>
                Restore
              </Button>
              <Button size="sm" variant="ghost" className="text-danger-700" icon={<Trash2 className="w-4 h-4" />} disabled={Boolean(busy)} onClick={() => onDeleteForGood([r])}>
                Delete permanently…
              </Button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};
