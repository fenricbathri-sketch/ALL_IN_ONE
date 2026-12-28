/**
 * Deleting a family's app account (docs/features/16_family_app.md §4; both stores require it). Two ways in:
 *   • the family asked in the app: it is signed out already and deleted by itself on the due day; staff can do it now, or
 *     keep the account when the family says so (DeletionPanel, in the family's drawer);
 *   • somebody filled in the public web form: a Super Admin checks who asked, then deletes the family it means, or closes
 *     the request with a note (WebDeletions, above the list).
 * The students and their records always stay.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Alert, Badge, Button, Card, ConfirmDialog, Field, Modal, Select, Textarea, toast } from '../../components/ui';
import { useLockGate } from '../locks/LockGate';
import { apiFetch } from '../../lib/api';
import { useLiveVersion } from '../../lib/useLiveVersion';
import { displayName } from '../../../shared/names';
import type { FamilyCard, WebDeletion } from './familyForm';

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export const DeletionPanel: React.FC<{ family: FamilyCard; onCard: (card: FamilyCard) => void; onDeleted: () => void }> = ({ family, onCard, onDeleted }) => {
  const { handleLockError } = useLockGate();
  const [ask, setAsk] = useState<'delete' | 'keep' | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const x = family.deletion;
  if (!x) return null;
  const send = async (complete: boolean) => {
    setBusy(true);
    setError('');
    try {
      const r = await apiFetch<{ deleted: boolean; family: FamilyCard | null }>(`/api/family-app/families/${family.id}/deletion`, { method: 'POST', body: { complete, reason: complete ? null : reason.trim() } });
      if (r.deleted) onDeleted();
      else {
        toast.show('Account kept. Give the family a new code so it can sign in.');
        if (r.family) onCard(r.family);
      }
    } catch (e) {
      if (!handleLockError(e)) setError(errText(e));
    } finally {
      setBusy(false);
      setAsk(null);
    }
  };
  return (
    <>
      <Alert tone="danger">
        <p className="font-medium">This family asked to delete its app account on {day(x.requested_at)}.</p>
        <p className="mt-1">
          It is signed out and its code has stopped. {x.due_at ? `The account is deleted by itself on ${day(x.due_at)}.` : ''} The students and their records stay.
        </p>
        {x.reason && <p className="mt-1 break-words">Their reason: {x.reason}</p>}
        <div className="flex flex-wrap gap-2 mt-3">
          <Button size="sm" variant="danger" icon={<Trash2 className="w-3.5 h-3.5" />} disabled={busy} onClick={() => setAsk('delete')}>Delete now</Button>
          <Button size="sm" disabled={busy} onClick={() => setAsk('keep')}>Keep account</Button>
        </div>
        {error && <p className="mt-2">{error}</p>}
      </Alert>
      <ConfirmDialog open={ask === 'delete'} danger title="Delete this family's app account?" confirmLabel="Delete now" busy={busy} onClose={() => setAsk(null)} onConfirm={() => void send(true)}
        message="Its guardians, codes, alerts and leave notices are deleted for good. The students and their academy records stay." />
      <ConfirmDialog open={ask === 'keep'} title="Keep this family's account?" confirmLabel="Keep account" busy={busy} confirmDisabled={reason.trim().length < 3}
        onClose={() => setAsk(null)} onConfirm={() => void send(false)} message="Only when the family itself says so. It needs a new family code to sign in again.">
        <Field label="Reason" htmlFor="keep-reason" required hint="Kept with the request.">
          <Textarea id="keep-reason" rows={3} maxLength={300} value={reason} placeholder="Enter the reason, e.g. the family called to keep it" onChange={(e) => setReason(e.target.value)} />
        </Field>
      </ConfirmDialog>
    </>
  );
};

export const WebDeletions: React.FC<{ families: FamilyCard[]; onDeleted: (familyId: string) => void }> = ({ families, onDeleted }) => {
  const { handleLockError } = useLockGate();
  const [rows, setRows] = useState<WebDeletion[]>([]);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<WebDeletion | null>(null);
  const load = useCallback(async () => {
    try {
      setRows((await apiFetch<{ requests: WebDeletion[] }>('/api/family-app/web-deletions')).requests);
      setError('');
    } catch (e) {
      if (!handleLockError(e)) setError(errText(e));
    }
  }, [handleLockError]);
  useEffect(() => {
    void load();
  }, [load]);
  useLiveVersion(() => void load(), ['students']);
  if (error) return <Alert tone="danger" className="mb-4">The web deletion requests did not load: {error}</Alert>;
  if (!rows.length) return null;
  return (
    <Card className="mb-4 space-y-3">
      <div>
        <h2 className="text-sm font-semibold text-fg">Web deletion requests</h2>
        <p className="text-xs text-fg-muted">Sent from the public form. Anyone can fill it in: check with the family (its number is in Contacts) before you delete.</p>
      </div>
      <ul className="divide-y divide-border">
        {rows.map((r) => (
          <li key={r.id} className="py-2 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 text-sm text-fg break-words">
              <p><span className="font-medium">{r.requester_name}</span>{r.student_name ? `, for ${r.student_name}` : ''} · {r.contact}</p>
              {r.message && <p className="text-fg-muted">{r.message}</p>}
              <p className="text-xs text-fg-muted">Sent {day(r.created_at)}{r.handled_note ? ` · ${r.handled_note}` : ''}</p>
            </div>
            {r.status === 'open' ? <Button size="sm" onClick={() => setOpen(r)}>Handle</Button>
              : <Badge tone={r.status === 'done' ? 'success' : 'neutral'}>{r.status === 'done' ? 'Done' : 'Rejected'}</Badge>}
          </li>
        ))}
      </ul>
      {open && (
        <HandleDialog request={open} families={families} onClose={() => setOpen(null)}
          onDone={(status, note, familyId) => {
            setRows((x) => x.map((r) => (r.id === open.id ? { ...r, status, handled_note: note } : r)));
            setOpen(null);
            if (familyId) onDeleted(familyId);
          }} />
      )}
    </Card>
  );
};

type Way = 'delete' | 'none' | 'reject';
const HandleDialog: React.FC<{
  request: WebDeletion; families: FamilyCard[]; onClose: () => void;
  onDone: (status: 'done' | 'rejected', note: string | null, familyId: string | null) => void;
}> = ({ request, families, onClose, onDone }) => {
  const { handleLockError } = useLockGate();
  const [way, setWay] = useState<Way>('delete');
  const [familyId, setFamilyId] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ready = way === 'delete' ? Boolean(familyId) : note.trim().length >= 3;
  const send = async () => {
    setBusy(true);
    setError('');
    const status = way === 'reject' ? 'rejected' : 'done';
    try {
      await apiFetch(`/api/family-app/web-deletions/${request.id}`, { method: 'POST', body: { status, note: note.trim() || null, family_id: way === 'delete' ? familyId : null } });
      onDone(status, note.trim() || null, way === 'delete' ? familyId : null);
    } catch (e) {
      if (!handleLockError(e)) setError(errText(e));
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={`Request from ${request.requester_name}`} description={`${request.contact}${request.student_name ? ` · for ${request.student_name}` : ''}`}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant={way === 'delete' ? 'danger' : 'primary'} disabled={!ready} loading={busy} onClick={() => void send()}>{way === 'delete' ? 'Delete the family' : 'Close request'}</Button>
        </>
      }>
      <div className="space-y-3">
        <Field label="What to do" htmlFor="wd-way">
          <Select id="wd-way" value={way} onChange={(e) => setWay(e.target.value as Way)}>
            <option value="delete">Delete the family's app account</option>
            <option value="none">Close: no such family, or already deleted</option>
            <option value="reject">Reject: not sent by the family</option>
          </Select>
        </Field>
        {way === 'delete' && (
          <Field label="Family" htmlFor="wd-family" required hint="Deleted for good; the students stay.">
            <Select id="wd-family" value={familyId} onChange={(e) => setFamilyId(e.target.value)}>
              <option value="">Choose the family</option>
              {families.map((f) => <option key={f.id} value={f.id}>{f.display_name}{f.children.length ? `: ${f.children.map((c) => displayName('student', c.name)).join(', ')}` : ''}</option>)}
            </Select>
          </Field>
        )}
        <Field label="Note" htmlFor="wd-note" required={way !== 'delete'} hint="Kept with the request.">
          <Textarea id="wd-note" rows={3} maxLength={300} value={note} placeholder="Enter a note, e.g. how you checked" onChange={(e) => setNote(e.target.value)} />
        </Field>
        {error && <Alert tone="danger">{error}</Alert>}
      </div>
    </Modal>
  );
};
