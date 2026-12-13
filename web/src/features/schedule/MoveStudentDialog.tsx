/**
 * One student out of their class and INTO another existing class (MASTER_ENGINEERING_PROMPT A1) — the Day Planner's
 * student drag. One change set (the engine's move_student): checked in order and saved all-or-nothing, so the student is
 * never left without a class, the class they join keeps its id, coach, time and students, and a class left empty is
 * cancelled. Same-day moves work (the student is out of the first class before "one class a day" is checked).
 */
import React, { useEffect, useState } from 'react';
import { Alert, Button, Modal, Skeleton, toast } from '../../components/ui';
import { apiFetch } from '../../lib/api';
import { changeSets } from '../absences/api';
import type { EngineClass } from './engineApi';

export const MoveStudentDialog: React.FC<{
  from: EngineClass; to: EngineClass; studentId: string; message: React.ReactNode; onClose: () => void; onDone: (msg: string) => void;
}> = ({ from, to, studentId, message, onClose, onDone }) => {
  const [preview, setPreview] = useState<{ change_set_id: string; title: string } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    apiFetch<{ change_set_id: string; title: string }>('/api/schedule/reschedule/join-preview', { method: 'POST', body: {
      month: from.date.slice(0, 7), class_id: from.class_id, class_date: from.date, to_date: to.date, to_class_id: to.class_id,
      student_ids: [studentId], reason: 'Student moved by drag and drop' } })
      .then((p) => alive && setPreview(p))
      .catch((e) => alive && setError(e.message));
    return () => { alive = false; };
  }, [from.class_id, from.date, to.class_id, to.date, studentId]);

  const apply = async () => {
    if (!preview) return;
    setBusy(true);
    try {
      const id = preview.change_set_id;
      await changeSets.apply(id);
      toast.show('Student moved.', { tone: 'success', onUndo: () => changeSets.undo(id, 'Undo of a student move')
        .then(() => { toast.show('Move undone.', { tone: 'success' }); onDone('Move undone.'); })
        .catch((e) => toast.show(e.message || 'Could not undo.', { tone: 'danger' })) });
      onDone('Student moved.');
    } catch (e: any) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Move student"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button variant="primary" loading={busy} disabled={!preview} onClick={apply}>Move</Button></>}>
      <div className="space-y-3 text-sm">
        <div>{message}</div>
        {!preview && !error && <Skeleton lines={2} />}
        {preview && <Alert tone="info">The engine checked it. The class they join stays as it is{from.student_ids.length === 1 ? '; the class they leave is cancelled (nobody left in it)' : ''}.</Alert>}
        {error && <Alert tone="danger">{error}</Alert>}
      </div>
    </Modal>
  );
};
