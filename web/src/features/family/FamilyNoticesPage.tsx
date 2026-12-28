/**
 * Family notices (docs/features/16_family_app.md §2): the leave notices families
 * send from the app, and messages to the families. A notice is a record only: accepting it changes no
 * schedule, attendance or quota. No contact data here, so no lock: Admins and Super Admins
 * (the server and the database check it; a Coach is refused).
 *
 * Calls: one list per tab; an answer redraws its own row; the list loads again when the shared refresh check sees a new
 * audit line (a family's new notice writes one).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarOff, Check, Eye, Send, X } from 'lucide-react';
import {
  Alert, Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, RefreshButton, Skeleton, Tabs, Textarea, toast,
} from '../../components/ui';
import { apiFetch } from '../../lib/api';
import { didNotArrive } from '../../lib/reads';
import { useLiveVersion } from '../../lib/useLiveVersion';
import { displayName } from '../../../shared/names';
import { messageErrors, noticeDates, withAnswer, type FamilyNotice, type NoticeAction } from './familyForm';

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const STATUS: Record<FamilyNotice['status'], { label: string; tone: 'warning' | 'primary' | 'success' | 'danger' }> = {
  sent: { label: 'New', tone: 'warning' },
  seen: { label: 'Seen', tone: 'primary' },
  accepted: { label: 'Accepted', tone: 'success' },
  declined: { label: 'Declined', tone: 'danger' },
};
type Tab = 'open' | 'recent';

export const FamilyNoticesPage: React.FC = () => {
  const [tab, setTab] = useState<Tab>('open');
  const [rows, setRows] = useState<FamilyNotice[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [answering, setAnswering] = useState<{ n: FamilyNotice; action: 'accept' | 'decline' } | null>(null);
  const [writing, setWriting] = useState(false);
  const wanted = useRef<Tab>(tab);

  const load = useCallback(async () => {
    setError('');
    try {
      const r = await apiFetch<{ notices: FamilyNotice[] }>(`/api/family-notices?scope=${tab}`);
      if (wanted.current === tab) setRows(r.notices);   // a slow answer of the other tab never lands here
    } catch (e) {
      if (wanted.current === tab) setError(didNotArrive(e) ? `${errText(e)} What you see may be out of date.` : errText(e));
    }
  }, [tab]);
  useEffect(() => {
    wanted.current = tab;
    setRows(null);
    void load();
  }, [tab, load]);
  useLiveVersion(() => void load(), ['audit']);

  const answer = async (n: FamilyNotice, action: NoticeAction, reply = '') => {
    if (busy) return;
    setBusy(`${n.id}:${action}`);
    setError('');
    try {
      const r = await apiFetch<{ status: FamilyNotice['status']; staff_reply: string | null }>(`/api/family-notices/${n.id}`, { method: 'POST', body: { action, reply: reply.trim() || null } });
      setRows((x) => (x ? withAnswer(x, n.id, r.status, r.staff_reply) : x));
      if (action !== 'seen') toast.show(`Notice ${r.status}. The family sees it in the app.`);
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy('');
      setAnswering(null);
    }
  };

  return (
    <>
      <PageHeader
        title="Family notices"
        icon={<CalendarOff className="w-5 h-5" />}
        description="Leave notices families send from the app. A notice is a record: it changes no class, attendance or quota."
        actions={
          <>
            <Button size="md" variant="primary" icon={<Send className="w-4 h-4" />} onClick={() => setWriting(true)}>Message families</Button>
            <RefreshButton size="md" />
          </>
        }
      />
      <Tabs<Tab> value={tab} onChange={setTab} tabs={[{ id: 'open', label: 'To answer' }, { id: 'recent', label: 'Last 90 days' }]} className="mb-4" />
      {error && (
        <Alert tone="danger" className="mb-3">
          {error} <button type="button" className="underline font-medium" onClick={() => void load()}>Try again</button>
        </Alert>
      )}
      {!rows ? (
        !error && <Card><Skeleton lines={6} /></Card>
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState icon={<CalendarOff className="w-5 h-5" />} title={tab === 'open' ? 'Nothing to answer' : 'No leave notices in the last 90 days'}
            message="When a family sends a leave notice from the app, it shows here." />
        </Card>
      ) : (
        <ul className="space-y-3" aria-label="Leave notices">
          {rows.map((n) => (
            <li key={n.id}>
              <Card className="space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium text-fg">{displayName('student', n.student_name)}</p>
                    <p className="text-xs text-fg-muted">
                      {[n.student_code, n.family].filter(Boolean).join(' · ')}{n.student_status === 'past' ? ' · left the academy' : ''}
                    </p>
                  </div>
                  <Badge tone={STATUS[n.status].tone}>{STATUS[n.status].label}</Badge>
                </div>
                <p className="text-sm font-medium text-fg">{noticeDates(n)}</p>
                <p className="text-sm text-fg whitespace-pre-line break-words">{n.note}</p>
                {n.staff_reply && <p className="text-sm text-fg-muted break-words">Your reply: {n.staff_reply}</p>}
                {(n.status === 'sent' || n.status === 'seen') && (
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-border">
                    <Button size="sm" variant="success" icon={<Check className="w-3.5 h-3.5" />} disabled={Boolean(busy)} onClick={() => setAnswering({ n, action: 'accept' })}>Accept</Button>
                    <Button size="sm" icon={<X className="w-3.5 h-3.5" />} disabled={Boolean(busy)} onClick={() => setAnswering({ n, action: 'decline' })}>Decline</Button>
                    {n.status === 'sent' && (
                      <Button size="sm" variant="ghost" icon={<Eye className="w-3.5 h-3.5" />} loading={busy === `${n.id}:seen`} disabled={Boolean(busy)} onClick={() => void answer(n, 'seen')}>
                        Mark seen
                      </Button>
                    )}
                  </div>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}
      {answering && (
        <AnswerDialog {...answering} busy={Boolean(busy)} onClose={() => setAnswering(null)} onSend={(reply) => void answer(answering.n, answering.action, reply)} />
      )}
      {writing && <MessageDialog onClose={() => setWriting(false)} />}
    </>
  );
};

const AnswerDialog: React.FC<{ n: FamilyNotice; action: 'accept' | 'decline'; busy: boolean; onClose: () => void; onSend: (reply: string) => void }> = ({ n, action, busy, onClose, onSend }) => {
  const [reply, setReply] = useState('');
  return (
    <Modal open onClose={onClose} title={action === 'accept' ? 'Accept this notice?' : 'Decline this notice?'}
      description={`${displayName('student', n.student_name)}, ${noticeDates(n)}`}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant={action === 'accept' ? 'success' : 'danger'} loading={busy} onClick={() => onSend(reply)}>{action === 'accept' ? 'Accept' : 'Decline'}</Button>
        </>
      }>
      <Field label="Reply to the family" htmlFor="notice-reply" hint="Optional. The family reads it in the app. An answer cannot be changed later.">
        <Textarea id="notice-reply" rows={3} maxLength={300} value={reply} placeholder="Enter a short reply" onChange={(e) => setReply(e.target.value)} />
      </Field>
    </Modal>
  );
};

const MessageDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [d, setD] = useState({ title: '', body: '' });
  // one key per message: Send again after a lost answer never sends it twice; a changed text is a new message
  const [key, setKey] = useState(() => crypto.randomUUID());
  const edit = (change: Partial<typeof d>) => { setD({ ...d, ...change }); setKey(crypto.randomUUID()); };
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const errors = touched ? messageErrors(d) : {};
  const send = async () => {
    setTouched(true);
    if (busy || Object.keys(messageErrors(d)).length) return;
    setBusy(true);
    setError('');
    try {
      const r = await apiFetch<{ families: number }>('/api/family-messages', { method: 'POST', body: { key, title: d.title.trim(), body: d.body.trim() } });
      toast.show(r.families ? `Sent to ${r.families} ${r.families === 1 ? 'family' : 'families'}.` : 'No family uses the app yet, so nothing was sent.', { tone: r.families ? undefined : 'info' });
      onClose();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title="Message families" description="Every family with a current student gets it in the app. It cannot be taken back."
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" icon={<Send className="w-4 h-4" />} loading={busy} onClick={() => void send()}>Send</Button>
        </>
      }>
      <div className="space-y-3">
        <Field label="Title" htmlFor="msg-title" required error={errors.title}>
          <Input id="msg-title" value={d.title} maxLength={120} placeholder="Enter a title" onChange={(e) => edit({ title: e.target.value })} invalid={Boolean(errors.title)} />
        </Field>
        <Field label="Message" htmlFor="msg-body" required error={errors.body} hint="Up to 500 characters. Phones show only “You have a new message from the academy” until the app is opened.">
          <Textarea id="msg-body" rows={5} value={d.body} maxLength={500} placeholder="Enter the message" onChange={(e) => edit({ body: e.target.value })} invalid={Boolean(errors.body)} />
        </Field>
        {error && <Alert tone="danger">{error}</Alert>}
      </div>
    </Modal>
  );
};
