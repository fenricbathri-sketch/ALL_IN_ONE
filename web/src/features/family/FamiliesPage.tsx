/**
 * Mobile app (docs/features/16_family_app.md §2). The academy's side of the
 * student / parent app: Student logins (every student, their family code, one click to make it) and Families (brothers and
 * sisters on one login, guardians, the sign-in e-mail).
 *
 * Behind the Contacts lock (guardian phones and e-mails are contact data); the server and the database check
 * both again, and a Coach reaches none of it. Calls: one list when the page opens, and the students' names (the shared
 * copy every picker uses); each change answers with that one family's card, which redraws its row: nothing is loaded
 * again after your own change. A family code is shown once, in its dialog, and kept nowhere else.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, KeyRound, LogOut, Plus, Power, Settings2, Smartphone, Trash2, Users } from 'lucide-react';
import {
  Alert, Badge, Button, Card, ConfirmDialog, Drawer, EmptyState, Field, FilterBar, Input, Modal, PageHeader, RefreshButton,
  SearchInput, Select, Skeleton, StatCard, Table, Tabs, Textarea, toast,
} from '../../components/ui';
import type { Column } from '../../components/ui';
import { LockGate, useLockGate } from '../locks/LockGate';
import { useAuth } from '../../app/AuthContext';
import { ApiError, apiFetch, isUnanswered } from '../../lib/api';
import { didNotArrive } from '../../lib/reads';
import { useLiveVersion } from '../../lib/useLiveVersion';
import { DeletionPanel, WebDeletions } from './FamilyDeletion';
import { listStudentNames } from '../../lib/students';
import { displayName } from '../../../shared/names';
import { levelLabel } from '../../../shared/levels';
import {
  alsoCovers, MAX_GUARDIANS, MAX_STUDENTS, createBody, draftOf, emptyGuardian, familiesByStudent, familyErrors, familyPatch, familySearchText, loginBody, studentLogins, withCard,
  type FamilyCard, type FamilyDraft, type FamilyList, type FamilyListSettings, type GuardianDraft, type LoginState, type StudentLogin, type StudentPick,
} from './familyForm';

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const studentName = (n: string) => displayName('student', n);

export const FamiliesPage: React.FC = () => {
  const { isSuperAdmin } = useAuth();
  return (
    <>
      <PageHeader
        title="Mobile app"
        icon={<Smartphone className="w-5 h-5" />}
        description="Who can sign in to the academy's mobile app: each student's family code, their family and guardians."
        actions={
          <>
            {isSuperAdmin && (
              <Link to="/family-app/settings">
                <Button size="md" icon={<Settings2 className="w-4 h-4" />}>App settings</Button>
              </Link>
            )}
            <RefreshButton size="md" />
          </>
        }
      />
      <LockGate page="contacts">
        <FamiliesBody />
      </LockGate>
    </>
  );
};

type Filter = 'all' | 'on' | 'off' | 'no_code' | 'deletion';
type View = 'students' | 'families';
interface ShownCode { family: string; code: string; expires_at: string; max_uses: number }

const FamiliesBody: React.FC = () => {
  const { handleLockError } = useLockGate();
  const { isSuperAdmin } = useAuth();
  const [data, setData] = useState<FamilyList | null>(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [view, setView] = useState<View>('students');
  const [open, setOpen] = useState<{ id: string | null } | null>(null);
  const [shown, setShown] = useState<ShownCode | null>(null);

  const [making, setMaking] = useState<string | null>(null);   // the row whose code is being made: kept here, so changing tabs never forgets it
  const reads = useRef(0);
  const changes = useRef(0);
  const load = useCallback(async (): Promise<void> => {
    const mine = ++reads.current;
    const seen = changes.current;
    setError('');
    try {
      const fresh = await apiFetch<FamilyList>('/api/family-app');
      if (mine !== reads.current) return;                 // a later read is on its way
      if (seen !== changes.current) return await load();  // your own change came in between: this answer may be older
      setData(fresh);
    } catch (e) {
      if (mine !== reads.current) return;
      // what was on screen stays (a reload that did not arrive never empties the list)
      if (!handleLockError(e)) setError(didNotArrive(e) ? `${errText(e)} What you see may be out of date.` : errText(e));
    }
  }, [handleLockError]);
  useEffect(() => {
    void load();
  }, [load]);
  // a child renamed, moved or left redraws the list (the Refresh button too); your own changes answer with the card
  useLiveVersion(() => void load(), ['students']);

  const putCard = useCallback((id: string, card: FamilyCard | null) => {
    changes.current++;
    setData((d) => (d ? { ...d, families: withCard(d.families, id, card) } : d));
  }, []);

  const families = data?.families ?? [];
  const inFamilies = useMemo(() => familiesByStudent(families), [families]);
  const needle = q.trim().toLowerCase();
  const shownRows = families.filter((f) =>
    (!needle || familySearchText(f).includes(needle))
    && (filter === 'all' || (filter === 'on' && f.status === 'active') || (filter === 'off' && f.status === 'disabled')
      || (filter === 'no_code' && f.status === 'active' && !f.code) || (filter === 'deletion' && f.deletion_requested)));

  const columns: Column<FamilyCard>[] = [
    {
      key: 'name',
      header: 'Family',
      sortValue: (f) => f.display_name,
      render: (f) => (
        <span className="block min-w-0">
          <span className="block font-medium text-fg">{f.display_name}</span>
          <span className="block text-xs text-fg-muted">
            {f.guardians.length ? f.guardians.map((g) => `${g.name} (${g.relation})`).join(', ') : 'No guardian given'}
          </span>
          {f.deletion_requested && <Badge tone="danger" className="mt-1">Asked to delete the account</Badge>}
        </span>
      ),
    },
    {
      key: 'children',
      header: 'Children',
      sortValue: (f) => f.children.length,
      render: (f) => (
        <ul className="space-y-0.5">
          {f.children.map((c) => (
            <li key={c.student_id} className="text-sm text-fg">
              {studentName(c.name)}
              <span className="text-xs text-fg-muted"> · {[c.student_code, c.status === 'past' && 'left'].filter(Boolean).join(' · ')}</span>
            </li>
          ))}
          {!f.children.length && <li className="text-xs text-fg-muted">No child left: link one or turn the family off</li>}
        </ul>
      ),
    },
    {
      key: 'code',
      header: 'Family code',
      sortValue: (f) => f.code?.expires_at ?? '',
      render: (f) => <CodeSummary f={f} />,
    },
    {
      key: 'devices',
      header: 'Signed in',
      align: 'right',
      hideOnMobile: true,
      sortValue: (f) => f.devices,
      render: (f) => <span className="tabular-nums">{f.devices ? `${f.devices} device${f.devices === 1 ? '' : 's'}` : '—'}</span>,
    },
    {
      key: 'status',
      header: 'Access',
      sortValue: (f) => f.status,
      render: (f) => (f.status === 'active' ? <Badge tone="success">On</Badge> : <Badge tone="neutral" title={f.disabled_reason || undefined}>Off</Badge>),
    },
  ];

  if (!data) {
    return error ? (
      <Alert tone="danger">
        {error} <button type="button" className="underline font-medium" onClick={() => void load()}>Try again</button>
      </Alert>
    ) : (
      <Card><Skeleton lines={8} /></Card>
    );
  }

  const openFamily = open?.id ? families.find((f) => f.id === open.id) ?? null : null;
  return (
    <>
      <AppState settings={data.settings} isSuperAdmin={isSuperAdmin} />
      {isSuperAdmin && <WebDeletions families={families} onDeleted={(id) => { putCard(id, null); toast.show('Family deleted. Its students stay.'); }} />}
      <Tabs<View> value={view} onChange={(v) => !making && setView(v)} tabs={[{ id: 'students', label: 'Student logins' }, { id: 'families', label: 'Families', count: families.length }]} />
      {error && <Alert tone="danger" className="mb-3">{error}</Alert>}
      {view === 'students' && <StudentLogins families={families} busy={making} setBusy={setMaking} reload={load} onCard={putCard} onCode={setShown} onManage={(id) => setOpen({ id })} />}
      {view === 'families' && (<>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <StatCard label="Families" value={families.length} icon={<Users className="w-4 h-4" />} />
        <StatCard label="Signed in on a device" value={families.filter((f) => f.devices > 0).length} tone="success" icon={<Smartphone className="w-4 h-4" />} />
        <StatCard label="On, without a code" value={families.filter((f) => f.status === 'active' && !f.code).length} tone="warning" icon={<KeyRound className="w-4 h-4" />}
          hint="They need a new family code to sign in" />
        <StatCard label="Turned off" value={families.filter((f) => f.status === 'disabled').length} icon={<Power className="w-4 h-4" />} />
      </div>
      <FilterBar>
        <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search families, children, guardians" aria-label="Search families" />
        <Select value={filter} onChange={(e) => setFilter(e.target.value as Filter)} aria-label="Show" className="sm:w-56">
          <option value="all">All families</option>
          <option value="on">On</option>
          <option value="off">Turned off</option>
          <option value="no_code">On, without a code</option>
          <option value="deletion">Asked to delete the account</option>
        </Select>
        <Button variant="primary" icon={<Plus className="w-4 h-4" />} onClick={() => setOpen({ id: null })}>New family</Button>
      </FilterBar>
      {families.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Smartphone className="w-5 h-5" />}
            title="No families yet"
            message="Add a family for one or more students, then give it a family code: the family signs in to the app with it."
            action={<Button variant="primary" icon={<Plus className="w-4 h-4" />} onClick={() => setOpen({ id: null })}>New family</Button>}
          />
        </Card>
      ) : (
        <Table<FamilyCard> columns={columns} rows={shownRows} rowKey={(f) => f.id} onRowClick={(f) => setOpen({ id: f.id })}
          initialSort={{ key: 'name', dir: 'asc' }} empty={<Card><EmptyState title="No family matches" compact /></Card>} />
      )}
      </>)}
      {open && (open.id === null || openFamily) && (
        <FamilyDrawer
          key={open.id ?? 'new'}
          family={openFamily}
          settings={data.settings}
          inFamilies={inFamilies}
          onClose={() => setOpen(null)}
          onCard={(id, card, created) => {
            putCard(id, card);
            if (created && card) setOpen({ id: card.id });
            if (!card) {
              setOpen(null);
              toast.show('Done. The family has no student left, so only a Super Admin sees it.', { tone: 'info' });
            }
          }}
          onDeleted={(id) => {
            putCard(id, null);
            setOpen(null);
            toast.show('Family deleted. Its students stay.');
          }}
          onCode={setShown}
          reload={load}
        />
      )}
      {open?.id && !openFamily && (
        // the family left the list (another person's change seen by a reload)
        <Modal open onClose={() => setOpen(null)} title="Family not in your list" footer={<Button onClick={() => setOpen(null)}>Close</Button>}>
          <p className="text-sm text-fg">This family was deleted, or it has no student left (then only a Super Admin sees it).</p>
        </Modal>
      )}
      {shown && <CodeDialog shown={shown} onClose={() => setShown(null)} />}
    </>
  );
};

// ── the student logins ───────────────────────────────────────────────────────────────────────────────────────────────
const LOGIN: Record<LoginState, { tone: 'success' | 'warning' | 'danger' | 'neutral' | 'primary'; label: string }> = {
  none: { tone: 'neutral', label: 'No login yet' },
  no_code: { tone: 'warning', label: 'Needs a new code' },
  ready: { tone: 'primary', label: 'Code given' },
  in: { tone: 'success', label: 'Signed in' },
  off: { tone: 'neutral', label: 'Turned off' },
  deletion: { tone: 'danger', label: 'Asked to delete' },
};
type LoginFilter = 'all' | LoginState;

/** A code call after which the list on screen is out of date: what to tell the person (null: an ordinary refusal). */
const codeProblem = (e: unknown): string | null =>
  isUnanswered(e) ? 'The server did not answer, so a new code may have been made that nobody saw. Make a new code to be sure.'
    : e instanceof ApiError && (e.code === 'login_exists' || e.code === 'code_changed') ? e.message : null;

const StudentLogins: React.FC<{
  families: FamilyCard[];
  busy: string | null;
  setBusy: (key: string | null) => void;
  reload: () => Promise<void>;
  onCard: (id: string, card: FamilyCard | null) => void;
  onCode: (c: ShownCode) => void;
  onManage: (familyId: string) => void;
}> = ({ families, busy, setBusy, reload: reloadFamilies, onCard, onCode, onManage }) => {
  const { handleLockError } = useLockGate();
  const { students, err, reload } = useStudentNames();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<LoginFilter>('all');
  const [msg, setMsg] = useState('');
  const [replace, setReplace] = useState<StudentLogin | null>(null);

  const all = useMemo(() => studentLogins(students ?? [], families), [students, families]);
  const needle = q.trim().toLowerCase();
  const rows = all.filter((r) => (filter === 'all' || r.state === filter)
    && (!needle || `${r.student.full_name} ${r.student.student_code ?? ''} ${r.family?.display_name ?? ''}`.toLowerCase().includes(needle)));
  const people = (test: (s: LoginState) => boolean) => new Set(all.filter((r) => test(r.state)).map((r) => r.student.id)).size;

  /** One click, one call: a student's first login with its code, or a new code for the login they have. Only ever from a click. */
  const giveCode = async (r: StudentLogin) => {
    if (busy) return;
    setBusy(r.key);
    setMsg('');
    try {
      const c = await apiFetch<{ id?: string; code: string; expires_at: string; max_uses: number; family: FamilyCard | null }>(
        r.family ? `/api/family-app/families/${r.family.id}/code` : '/api/family-app/logins',
        { method: 'POST', body: r.family ? { seen_hint: r.family.code?.hint ?? null } : loginBody(studentName(r.student.full_name), r.student.id) });
      onCard((r.family?.id ?? c.id)!, c.family);
      onCode({ family: r.family?.display_name ?? studentName(r.student.full_name), code: c.code, expires_at: c.expires_at, max_uses: c.max_uses });
    } catch (e) {
      if (!handleLockError(e)) {
        const why = codeProblem(e);
        if (why) await reloadFamilies();   // what is on screen is no longer true: show it before the button works again
        setMsg(why ?? errText(e));
      }
    } finally {
      setBusy(null);
      setReplace(null);
    }
  };

  const columns: Column<StudentLogin>[] = [
    {
      key: 'student', header: 'Student', sortValue: (r) => r.student.full_name,
      render: (r) => (
        <span className="block min-w-0">
          <span className="block font-medium text-fg">{studentName(r.student.full_name)}</span>
          <span className="block text-xs text-fg-muted">{[r.student.student_code, levelLabel(r.student.level)].filter(Boolean).join(' · ')}</span>
        </span>
      ),
    },
    {
      key: 'state', header: 'App login', sortValue: (r) => LOGIN[r.state].label,
      render: (r) => <Badge tone={LOGIN[r.state].tone}>{LOGIN[r.state].label}</Badge>,
    },
    { key: 'code', header: 'Family code', sortValue: (r) => r.family?.code?.expires_at ?? '', render: (r) => (r.family ? <CodeSummary f={r.family} /> : <span className="text-xs text-fg-muted">—</span>) },
    {
      key: 'family', header: 'Family', hideOnMobile: true, sortValue: (r) => r.family?.display_name ?? '',
      render: (r) => (r.family ? (
        <span className="text-sm text-fg">{r.family.display_name}{r.family.children.length > 1 && <span className="text-xs text-fg-muted"> · {r.family.children.length} children</span>}</span>
      ) : <span className="text-xs text-fg-muted">—</span>),
    },
    {
      key: 'do', header: '', align: 'right',
      render: (r) => (
        <span className="flex flex-wrap justify-end gap-2">
          {r.state !== 'off' && r.state !== 'deletion' && (
            <Button size="sm" variant={r.family?.code ? 'secondary' : 'primary'} icon={<KeyRound className="w-3.5 h-3.5" />} loading={busy === r.key} disabled={Boolean(busy)}
              aria-label={`${r.family?.code ? 'New code' : 'Make family code'} for ${studentName(r.student.full_name)}`}
              onClick={() => (r.family?.code ? setReplace(r) : void giveCode(r))}>
              {r.family?.code ? 'New code' : 'Make family code'}
            </Button>
          )}
          {r.family && <Button size="sm" variant="ghost" disabled={Boolean(busy)} aria-label={`Manage the login of ${studentName(r.student.full_name)}`} onClick={() => onManage(r.family!.id)}>Manage</Button>}
        </span>
      ),
    },
  ];

  if (!students) {
    return err
      ? <Alert tone="danger">{err} <button type="button" className="underline font-medium" onClick={reload}>Try again</button></Alert>
      : <Card><Skeleton lines={8} /></Card>;
  }
  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <StatCard label="Students" value={new Set(all.map((r) => r.student.id)).size} icon={<Users className="w-4 h-4" />} />
        <StatCard label="Signed in" value={people((s) => s === 'in')} tone="success" icon={<Smartphone className="w-4 h-4" />} />
        <StatCard label="Code given, not signed in" value={people((s) => s === 'ready')} icon={<KeyRound className="w-4 h-4" />} />
        <StatCard label="No login yet" value={people((s) => s === 'none')} tone="warning" icon={<Plus className="w-4 h-4" />} />
      </div>
      <FilterBar>
        <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search students by name or ID" aria-label="Search student logins" />
        <Select value={filter} onChange={(e) => setFilter(e.target.value as LoginFilter)} aria-label="Show logins" className="sm:w-56">
          <option value="all">All students</option>
          {(Object.keys(LOGIN) as LoginState[]).map((k) => <option key={k} value={k}>{LOGIN[k].label}</option>)}
        </Select>
      </FilterBar>
      {err && <Alert tone="danger" className="mb-3">{err}</Alert>}
      {msg && <Alert tone="danger" className="mb-3">{msg}</Alert>}
      <Table<StudentLogin> columns={columns} rows={rows} rowKey={(r) => r.key} initialSort={{ key: 'student', dir: 'asc' }}
        empty={<Card><EmptyState title={all.length ? 'No student matches' : 'No current students yet'} compact /></Card>} />
      <ConfirmDialog open={Boolean(replace)} title="Replace the family code?" confirmLabel="Make a new code" busy={Boolean(busy)} onClose={() => setReplace(null)}
        onConfirm={() => replace && void giveCode(replace)}
        message={<>
          The code ending <span className="font-mono">…{replace?.family?.code?.hint}</span> stops working at once. Devices already signed in stay signed in.
          {replace?.family && alsoCovers(replace.family, replace.student.id, studentName) && ` This login is also for: ${alsoCovers(replace.family, replace.student.id, studentName)}.`}
        </>} />
    </>
  );
};

/** Whether families can sign in at all, and how (the Super Admin changes it in App settings). */
const AppState: React.FC<{ settings: FamilyListSettings; isSuperAdmin: boolean }> = ({ settings, isSuperAdmin }) =>
  settings.enabled ? (
    <Alert tone="info" className="mb-4">
      The mobile app is on. Families sign in with their family code
      {settings.otp_mode === 'when_email' ? ', then a one-time code e-mailed to their sign-in e-mail when they have one' : ' alone'}.
      A new code works for {settings.code_days} days and {settings.code_max_uses} sign-ins.
    </Alert>
  ) : (
    <Alert tone="warning" className="mb-4">
      <span className="font-medium">The mobile app is off for this academy:</span> nobody can sign in yet. You can add families and codes now.{' '}
      {isSuperAdmin ? <Link to="/family-app/settings" className="underline font-medium">Turn it on in App settings</Link> : 'A Super Admin turns it on in App settings.'}
    </Alert>
  );

const CodeSummary: React.FC<{ f: FamilyCard }> = ({ f }) => {
  if (f.status === 'disabled') return <span className="text-xs text-fg-muted">Stopped (turned off)</span>;
  if (!f.code) return <Badge tone="warning">No code</Badge>;
  return (
    <span className="block">
      <span className="font-mono text-sm text-fg">…{f.code.hint}</span>
      <span className="block text-xs text-fg-muted">until {day(f.code.expires_at)} · {f.code.uses} of {f.code.max_uses} sign-ins used</span>
    </span>
  );
};

// ── one family ───────────────────────────────────────────────────────────────────────────────────────────────────────
type Confirm = 'code' | 'off' | 'on' | 'sign_out' | null;

const FamilyDrawer: React.FC<{
  family: FamilyCard | null;
  settings: FamilyListSettings;
  inFamilies: Map<string, string[]>;
  onClose: () => void;
  onCard: (id: string, card: FamilyCard | null, created?: boolean) => void;
  onDeleted: (id: string) => void;
  onCode: (c: ShownCode) => void;
  reload: () => Promise<void>;
}> = ({ family, settings, inFamilies, onClose, onCard, onDeleted, onCode, reload }) => {
  const { handleLockError } = useLockGate();
  const isNew = !family;
  const [d, setD] = useState<FamilyDraft>(() => {
    const x = draftOf(family);
    return isNew ? { ...x, guardians: [emptyGuardian()] } : x;
  });
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [reason, setReason] = useState('');
  const [adding, setAdding] = useState(false);

  const errors = useMemo(() => (touched ? familyErrors(d, isNew) : {}), [touched, d, isNew]);
  const fail = async (e: unknown, what: string) => {
    if (handleLockError(e)) return;
    const why = what === 'code' ? codeProblem(e) : null;
    if (why) await reload();
    setMsg(why ?? errText(e));
  };
  /** one change at a time; its answer carries the family's card */
  const run = async (what: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(what);
    setMsg('');
    try {
      await fn();
    } catch (e) {
      await fail(e, what);
    } finally {
      setBusy(null);
      setConfirm(null);   // a refusal shows its sentence in the drawer, never under an open dialog
    }
  };

  const save = () => {
    setTouched(true);
    const e = familyErrors(d, isNew);
    if (Object.keys(e).length) {
      setMsg('Please fix the fields marked in red.');
      return;
    }
    void run('save', async () => {
      if (isNew) {
        const r = await apiFetch<{ id: string; family: FamilyCard | null }>('/api/family-app/families', { method: 'POST', body: createBody(d) });
        toast.show('Family saved. Give it a family code so it can sign in.');
        onCard(r.id, r.family, true);
        return;
      }
      const patch = familyPatch(family, d);
      if (!patch) {
        onClose();
        return;
      }
      const r = await apiFetch<{ family: FamilyCard | null }>(`/api/family-app/families/${family.id}`, { method: 'PATCH', body: patch });
      toast.show('Saved.');
      onCard(family.id, r.family);
      onClose();
    });
  };

  const link = (studentId: string, on: boolean) =>
    run(on ? 'link' : `unlink:${studentId}`, async () => {
      const r = await apiFetch<{ family: FamilyCard | null }>(`/api/family-app/families/${family!.id}/children`, { method: 'POST', body: { student_id: studentId, link: on } });
      setAdding(false);
      setConfirm(null);
      onCard(family!.id, r.family);
    });

  // a code only from a click (never from an effect: a second call would stop the first code at once)
  const issueCode = () =>
    run('code', async () => {
      const r = await apiFetch<{ code: string; expires_at: string; max_uses: number; family: FamilyCard | null }>(`/api/family-app/families/${family!.id}/code`, { method: 'POST', body: { seen_hint: family!.code?.hint ?? null } });
      setConfirm(null);
      onCard(family!.id, r.family);
      onCode({ family: family!.display_name, code: r.code, expires_at: r.expires_at, max_uses: r.max_uses });
    });
  const setActive = (active: boolean) =>
    run(active ? 'on' : 'off', async () => {
      const r = await apiFetch<{ family: FamilyCard | null; sessions_ended: number }>(`/api/family-app/families/${family!.id}/status`, { method: 'POST', body: { active, reason: active ? null : reason.trim() } });
      setConfirm(null);
      setReason('');
      toast.show(active ? 'The family is on again. Give it a new family code to sign in.' : `The family is off${r.sessions_ended ? `: ${r.sessions_ended} device${r.sessions_ended === 1 ? '' : 's'} signed out` : ''}.`);
      onCard(family!.id, r.family);
    });
  const signOut = () =>
    run('sign_out', async () => {
      const r = await apiFetch<{ family: FamilyCard | null; sessions_ended: number }>(`/api/family-app/families/${family!.id}/sign-out`, { method: 'POST' });
      setConfirm(null);
      toast.show(r.sessions_ended ? `${r.sessions_ended} device${r.sessions_ended === 1 ? '' : 's'} signed out.` : 'No device was signed in.');
      onCard(family!.id, r.family);
    });

  const setGuardian = (i: number, k: keyof GuardianDraft, v: string) =>
    setD((x) => ({ ...x, guardians: x.guardians.map((g, j) => (j === i ? { ...g, [k]: v } : g)) }));

  return (
    <>
      <Drawer
        open
        size="lg"
        onClose={onClose}
        title={isNew ? 'New family' : family.display_name}
        description={isNew ? 'A family signs in to the app and sees its own children only.' : family.status === 'active' ? 'On' : `Off${family.disabled_reason ? `: ${family.disabled_reason}` : ''}`}
        footer={
          <>
            <Button onClick={onClose}>{isNew ? 'Cancel' : 'Close'}</Button>
            <Button variant="primary" loading={busy === 'save'} disabled={Boolean(busy) && busy !== 'save'} onClick={save}>{isNew ? 'Save family' : 'Save changes'}</Button>
          </>
        }
      >
        <div className="space-y-5">
          {!isNew && family.deletion && <DeletionPanel family={family} onCard={(card) => onCard(family.id, card)} onDeleted={() => onDeleted(family.id)} />}
          {!isNew && <AccessPanel f={family} settings={settings} busy={busy} onAsk={setConfirm} onCode={() => (family.code ? setConfirm('code') : void issueCode())} />}

          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-fg">Family</h3>
            <Field label="Family name" htmlFor="fam-name" required error={errors.display_name} hint="Shown in the app, e.g. the family's surname.">
              <Input id="fam-name" value={d.display_name} maxLength={80} placeholder="Enter family name" onChange={(e) => setD({ ...d, display_name: e.target.value })}
                onBlur={() => setTouched(true)} invalid={Boolean(errors.display_name)} />
            </Field>
            <Field label="Sign-in e-mail" htmlFor="fam-email" error={errors.signin_email}
              hint={settings.otp_mode === 'when_email' ? 'Optional. With an e-mail, each sign-in also asks for a one-time code sent there.' : 'Optional. Sign-in uses the family code alone (App settings).'}>
              <Input id="fam-email" type="email" value={d.signin_email} placeholder="Enter e-mail address" onChange={(e) => setD({ ...d, signin_email: e.target.value })}
                onBlur={() => setTouched(true)} invalid={Boolean(errors.signin_email)} />
            </Field>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-fg">Children</h3>
            {isNew ? (
              <>
                <StudentPicker selected={d.student_ids} onChange={(ids) => setD({ ...d, student_ids: ids })} inFamilies={inFamilies} max={MAX_STUDENTS} />
                {errors.students && <p className="text-xs text-danger-700">{errors.students}</p>}
              </>
            ) : (
              <>
                <ul className="divide-y divide-border border border-border rounded-md">
                  {family.children.map((c) => (
                    <li key={c.student_id} className="flex items-center justify-between gap-3 px-3 py-2">
                      <span className="min-w-0">
                        <span className="block text-sm text-fg">{studentName(c.name)}</span>
                        <span className="block text-xs text-fg-muted">{[c.student_code, c.status === 'past' && 'left the academy'].filter(Boolean).join(' · ')}</span>
                      </span>
                      <Button size="sm" variant="ghost" icon={<Trash2 className="w-3.5 h-3.5" />} loading={busy === `unlink:${c.student_id}`}
                        disabled={Boolean(busy) || family.children.length <= 1} title={family.children.length <= 1 ? 'A family keeps at least one student. Turn it off instead.' : undefined}
                        onClick={() => void link(c.student_id, false)}>
                        Unlink
                      </Button>
                    </li>
                  ))}
                  {!family.children.length && <li className="px-3 py-2 text-xs text-fg-muted">No child left (a student was deleted for good). Link one, or turn the family off.</li>}
                </ul>
                {adding ? (
                  <StudentPicker single exclude={new Set(family.children.map((c) => c.student_id))} inFamilies={inFamilies} busy={busy === 'link'}
                    onPick={(id) => void link(id, true)} onCancel={() => setAdding(false)} />
                ) : (
                  family.children.length < MAX_STUDENTS && (
                    <Button size="sm" icon={<Plus className="w-3.5 h-3.5" />} disabled={Boolean(busy)} onClick={() => setAdding(true)}>Link a student</Button>
                  )
                )}
              </>
            )}
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-fg">Guardians</h3>
            <p className="text-xs text-fg-muted">The family sees these on each child's profile. Rows left empty are not saved.</p>
            {errors.guardians && <p className="text-xs text-danger-700">{errors.guardians}</p>}
            <ul className="space-y-3">
              {d.guardians.map((g, i) => (
                <li key={i} className="border border-border rounded-md p-3 grid sm:grid-cols-2 gap-2">
                  <Field label="Relation" htmlFor={`g-rel-${i}`} error={errors[`guardian.${i}.relation`]}>
                    <Input id={`g-rel-${i}`} value={g.relation} maxLength={40} placeholder="Enter relation, e.g. Mother" onChange={(e) => setGuardian(i, 'relation', e.target.value)} />
                  </Field>
                  <Field label="Name" htmlFor={`g-name-${i}`} error={errors[`guardian.${i}.name`]}>
                    <Input id={`g-name-${i}`} value={g.name} maxLength={80} placeholder="Enter guardian's name" onChange={(e) => setGuardian(i, 'name', e.target.value)}
                      onBlur={() => setTouched(true)} invalid={Boolean(errors[`guardian.${i}.name`])} />
                  </Field>
                  <Field label="Phone" htmlFor={`g-phone-${i}`} error={errors[`guardian.${i}.phone`]}>
                    <Input id={`g-phone-${i}`} type="tel" value={g.phone} placeholder="Enter phone number" onChange={(e) => setGuardian(i, 'phone', e.target.value)}
                      onBlur={() => setTouched(true)} invalid={Boolean(errors[`guardian.${i}.phone`])} />
                  </Field>
                  <Field label="E-mail" htmlFor={`g-email-${i}`} error={errors[`guardian.${i}.email`]}>
                    <Input id={`g-email-${i}`} type="email" value={g.email} placeholder="Enter e-mail address" onChange={(e) => setGuardian(i, 'email', e.target.value)}
                      onBlur={() => setTouched(true)} invalid={Boolean(errors[`guardian.${i}.email`])} />
                  </Field>
                  <div className="sm:col-span-2 flex justify-end">
                    <Button size="sm" variant="ghost" icon={<Trash2 className="w-3.5 h-3.5" />} onClick={() => setD({ ...d, guardians: d.guardians.filter((_, j) => j !== i) })}>
                      Remove guardian
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
            {d.guardians.length < MAX_GUARDIANS && (
              <Button size="sm" icon={<Plus className="w-3.5 h-3.5" />} onClick={() => setD({ ...d, guardians: [...d.guardians, emptyGuardian()] })}>Add guardian</Button>
            )}
          </section>
          {msg && <Alert tone="danger">{msg}</Alert>}
        </div>
      </Drawer>

      {/* the dialogs sit above the drawer (later in the page), never inside it */}
      {family && (
        <>
          <ConfirmDialog open={confirm === 'code'} title="Replace the family code?" confirmLabel="Make a new code" busy={busy === 'code'} onClose={() => setConfirm(null)} onConfirm={() => void issueCode()}
            message={<>The code ending <span className="font-mono">…{family.code?.hint}</span> stops working at once. Devices already signed in stay signed in.</>} />
          <ConfirmDialog open={confirm === 'off'} danger title="Turn the family off?" confirmLabel="Turn off" busy={busy === 'off'} confirmDisabled={!reason.trim()}
            onClose={() => setConfirm(null)} onConfirm={() => void setActive(false)}
            message="Every device of the family is signed out at once and its family code stops. You can turn it on again later; it then needs a new code.">
            <Field label="Reason" htmlFor="fam-off-reason" required hint="Kept with the family and in the audit log.">
              <Textarea id="fam-off-reason" value={reason} maxLength={300} rows={3} placeholder="Enter the reason, e.g. left the academy" onChange={(e) => setReason(e.target.value)} />
            </Field>
          </ConfirmDialog>
          <ConfirmDialog open={confirm === 'on'} title="Turn the family on again?" confirmLabel="Turn on" busy={busy === 'on'} onClose={() => setConfirm(null)} onConfirm={() => void setActive(true)}
            message="The family can sign in again once you give it a new family code." />
          <ConfirmDialog open={confirm === 'sign_out'} title="Sign every device out?" confirmLabel="Sign out" busy={busy === 'sign_out'} onClose={() => setConfirm(null)} onConfirm={() => void signOut()}
            message="For a lost or shared phone. The family can sign in again with its family code while the code still has sign-ins left." />
        </>
      )}
    </>
  );
};

/** The family's access: its code, devices, on / off. */
const AccessPanel: React.FC<{ f: FamilyCard; settings: FamilyListSettings; busy: string | null; onAsk: (c: Confirm) => void; onCode: () => void }> = ({ f, settings, busy, onAsk, onCode }) => (
  <Card className="space-y-3">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <div className="text-xs font-medium text-fg-muted">Family code</div>
        <CodeSummary f={f} />
      </div>
      <Button size="sm" variant={f.code ? 'secondary' : 'primary'} icon={<KeyRound className="w-3.5 h-3.5" />} loading={busy === 'code'}
        disabled={f.status !== 'active' || f.deletion_requested || Boolean(busy)}
        title={f.status !== 'active' ? 'Turn the family on first.' : f.deletion_requested ? 'The family asked to delete its account. Choose Keep account first.' : undefined} onClick={onCode}>
        {f.code ? 'New family code' : 'Make a family code'}
      </Button>
    </div>
    <p className="text-xs text-fg-muted">A new code works for {settings.code_days} days and {settings.code_max_uses} sign-ins, and stops the one before.</p>
    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border">
      <span className="text-sm text-fg">{f.devices ? `Signed in on ${f.devices} device${f.devices === 1 ? '' : 's'}` : 'Not signed in on any device'}</span>
      <span className="flex flex-wrap gap-2">
        {f.devices > 0 && <Button size="sm" icon={<LogOut className="w-3.5 h-3.5" />} disabled={Boolean(busy)} onClick={() => onAsk('sign_out')}>Sign every device out</Button>}
        {f.status === 'active' ? (
          <Button size="sm" variant="danger" icon={<Power className="w-3.5 h-3.5" />} disabled={Boolean(busy)} onClick={() => onAsk('off')}>Turn off</Button>
        ) : (
          <Button size="sm" variant="success" icon={<Power className="w-3.5 h-3.5" />} disabled={Boolean(busy)} onClick={() => onAsk('on')}>Turn on</Button>
        )}
      </span>
    </div>
  </Card>
);

/** The code, once: copy it and hand it to the family. Closed, it is gone (nothing keeps it: no storage, no toast, no address). */
const CodeDialog: React.FC<{ shown: ShownCode; onClose: () => void }> = ({ shown, onClose }) => {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shown.code);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={`Family code for ${shown.family}`} description="Shown only now. Write it down or copy it before you close this."
      footer={<Button variant="primary" onClick={onClose}>Done</Button>}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <code className="font-mono text-2xl tracking-wider text-fg bg-surface-muted border border-border rounded-md px-4 py-2 select-all" aria-label="Family code">{shown.code}</code>
          <Button icon={<Copy className="w-4 h-4" />} onClick={() => void copy()}>{copied ? 'Copied' : 'Copy'}</Button>
        </div>
        <ul className="text-sm text-fg space-y-1 list-disc pl-5">
          <li>In the mobile app: tap Sign in and type this code.</li>
          <li>Works until {day(shown.expires_at)}, for {shown.max_uses} sign-ins.</li>
          <li>Only this code works now: any older code of this family has stopped.</li>
          <li>Give it to the family yourself, or in a private message: anyone with the code can sign in as the family.</li>
        </ul>
      </div>
    </Modal>
  );
};

// ── choosing students ────────────────────────────────────────────────────────────────────────────────────────────────
/** Current students (the shared list: one download for every screen that picks students). */
function useStudentNames() {
  const [students, setStudents] = useState<StudentPick[] | null>(null);
  const [err, setErr] = useState('');
  const latest = useRef(0);
  const reload = useCallback(() => {
    const mine = ++latest.current;
    setErr('');
    listStudentNames()
      .then((rows) => mine === latest.current && setStudents((rows as unknown as StudentPick[]).filter((s) => s.status === 'current')))
      .catch((e) => mine === latest.current && setErr(errText(e)));
  }, []);
  useEffect(() => {
    reload();
    return () => {
      latest.current++;
    };
  }, [reload]);
  useLiveVersion(reload, ['students']);   // a new, renamed or past student shows without a page reload
  return { students, err, reload };
}

const StudentPicker: React.FC<{
  inFamilies: Map<string, string[]>;
  selected?: string[];
  onChange?: (ids: string[]) => void;
  max?: number;
  single?: boolean;
  exclude?: Set<string>;
  busy?: boolean;
  onPick?: (id: string) => void;
  onCancel?: () => void;
}> = ({ inFamilies, selected = [], onChange, max = MAX_STUDENTS, single, exclude, busy, onPick, onCancel }) => {
  const { students: all, err } = useStudentNames();
  const [q, setQ] = useState('');
  // a chosen student who left meanwhile is not in the list any more: not chosen either
  useEffect(() => {
    if (!all || !onChange) return;
    const still = selected.filter((id) => all.some((s) => s.id === id));
    if (still.length !== selected.length) onChange(still);
  }, [all, selected, onChange]);
  const needle = q.trim().toLowerCase();
  const rows = (all ?? []).filter((s) => !exclude?.has(s.id) && (!needle || `${s.full_name} ${s.student_code ?? ''}`.toLowerCase().includes(needle)));
  const chosen = (all ?? []).filter((s) => selected.includes(s.id));
  const toggle = (id: string) => onChange?.(selected.includes(id) ? selected.filter((x) => x !== id) : selected.length >= max ? selected : [...selected, id]);

  return (
    <div className="space-y-2">
      {!single && chosen.length > 0 && (
        <div className="flex flex-wrap gap-1.5" aria-label="Chosen students">
          {chosen.map((s) => (
            <button key={s.id} type="button" onClick={() => toggle(s.id)} className="cursor-pointer" title="Remove">
              <Badge tone="primary">{studentName(s.full_name)} ×</Badge>
            </button>
          ))}
        </div>
      )}
      <div className="flex gap-2">
        <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search students by name or ID" aria-label="Search students" />
        {single && onCancel && <Button onClick={onCancel}>Cancel</Button>}
      </div>
      {err && <Alert tone="danger">{err}</Alert>}
      {!all && !err ? (
        <Skeleton lines={4} />
      ) : (
        <ul className="max-h-64 overflow-y-auto overscroll-contain divide-y divide-border border border-border rounded-md" aria-label="Students">
          {rows.slice(0, 60).map((s) => {
            const others = inFamilies.get(s.id);
            const on = selected.includes(s.id);
            const line = (
              <span className="min-w-0 text-left">
                <span className="block text-sm text-fg">{studentName(s.full_name)}</span>
                <span className="block text-xs text-fg-muted">
                  {[s.student_code, levelLabel(s.level)].filter(Boolean).join(' · ')}
                  {others ? ` · already in ${others.join(', ')}` : ''}
                </span>
              </span>
            );
            return (
              <li key={s.id}>
                {single ? (
                  <button type="button" disabled={busy} onClick={() => onPick?.(s.id)}
                    className="w-full flex items-center justify-between gap-3 px-3 py-2 hover:bg-surface-muted cursor-pointer disabled:opacity-60">
                    {line}
                    <span className="text-xs font-medium text-primary-700 shrink-0">Link</span>
                  </button>
                ) : (
                  <label className="flex items-center gap-3 px-3 py-2 hover:bg-surface-muted cursor-pointer">
                    <input type="checkbox" className="accent-[var(--cm-primary)]" checked={on} disabled={!on && selected.length >= max} onChange={() => toggle(s.id)} />
                    {line}
                  </label>
                )}
              </li>
            );
          })}
          {rows.length === 0 && <li className="px-3 py-2 text-xs text-fg-muted">No current student matches.</li>}
          {rows.length > 60 && <li className="px-3 py-2 text-xs text-fg-muted">{rows.length - 60} more: type more of the name.</li>}
        </ul>
      )}
      {!single && <p className="text-xs text-fg-muted">{selected.length} of at most {max} chosen. Brothers and sisters can share one family.</p>}
    </div>
  );
};
