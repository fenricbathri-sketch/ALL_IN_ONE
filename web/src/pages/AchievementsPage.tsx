import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ForcePageButton } from '../features/forceDelete/ForcePageButton';
import { formatFideRating } from '../../shared/fide';
import { PersonPicker } from '../components/people/PersonPicker';
import { useSearchParams } from 'react-router-dom';
import { Award, ExternalLink, Medal, Plus, Trash2, Trophy } from 'lucide-react';
import { Alert, Badge, Button, Card, ConfirmDialog, Drawer, EmptyState, Field, FilterBar, Input, PageHeader, RefreshButton, SearchInput, Select, Skeleton, Table, Tabs, Textarea, Toggle } from '../components/ui';
import type { Column } from '../components/ui';
import { LockGate, useLockGate } from '../features/locks/LockGate';
import { FormConflict } from '../components/FormConflict';
import { apiFetch, ApiError } from '../lib/api';
import { changedFields, differing, type Opened, startFrom } from '../lib/formChanges';
import { didNotArrive } from '../lib/reads';
import { getSupabase } from '../lib/supabase';
import { StudentName } from '../features/students/StudentPanel';
import { BarChart, C, ChartCard, Donut, slot } from '../components/charts';
import { useLiveVersion } from '../lib/useLiveVersion';
import { academyToday } from '../../shared/zone';

export interface RecordRow {
  id: string;
  student_id: string | null;
  student_name: string | null;
  student_level: number | null;
  tournament_name: string | null;
  location: string | null;
  category: 'district' | 'state' | 'fide' | null;
  fide_format: 'classical' | 'rapid' | 'blitz' | null;
  fide_id: string | null;
  fide_rating: number | null;
  position: number | null;
  awards: string[];
  evidence_url: string | null;
  tournament_date: string | null;
  notes: string | null;
  updated_at: string;
  updated_by_name: string | null;
}

const CAT: Record<string, string> = { district: 'District', state: 'State', fide: 'FIDE' };
const FMT: Record<string, string> = { classical: 'Classical', rapid: 'Rapid', blitz: 'Blitz' };
const AWARD: Record<string, string> = { trophy: 'Trophy', medal: 'Medal', certificate: 'Certificate' };
export const ordinal = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
};

/** Achievements (features/02) — 🔒 lockable. */
export const AchievementsPage: React.FC = () => {
  const [gen, setGen] = useState(0); // a Force delete reloads the list
  return (
    <>
      <PageHeader
        title="Achievements"
        icon={<Trophy className="w-5 h-5" />}
        description="Tournament participation and achievements of every student."
        actions={<><RefreshButton size="md" /><ForcePageButton page="achievements" onDone={() => setGen((g) => g + 1)} what="Every achievement and tournament record goes for good, for every student. FIDE IDs and ratings on the student profile stay." /></>}
      />
      <LockGate page="records">
        <RecordsPanel key={gen} />
      </LockGate>
    </>
  );
};

/** The records list + form. With `studentId` it is the Student Profile → Achievements tab. */
export const RecordsPanel: React.FC<{ studentId?: string; studentName?: string }> = ({ studentId, studentName }) => {
  const { handleLockError } = useLockGate();
  const [params, setParams] = useSearchParams();
  const [rows, setRows] = useState<RecordRow[] | null>(null);
  const [required, setRequired] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<Partial<RecordRow> | null>(params.get('new') === '1' ? { student_id: studentId || null } : null);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [fmt, setFmt] = useState('');
  const [award, setAward] = useState('');
  const [year, setYear] = useState('');
  const [view, setView] = useState<'list' | 'students'>('list');

  const load = useCallback(async () => {
    try {
      const [r, s] = await Promise.all([
        apiFetch<{ rows: RecordRow[] }>(`/api/records${studentId ? `?student=${studentId}` : ''}`),
        apiFetch<{ required: boolean }>('/api/records/settings'),
      ]);
      setRows(r.rows);
      setRequired(s.required);
      setError('');
    } catch (e) {
      if (!handleLockError(e)) setError((e as Error).message);
      setRows((x) => (didNotArrive(e) && x) || []);
    }
  }, [studentId, handleLockError]);
  useEffect(() => {
    load();
  }, [load]);
  // Live: a record added or changed by anyone redraws the list and the charts
  useLiveVersion(load, ['records', 'students']);

  const years = useMemo(() => [...new Set((rows || []).map((r) => r.tournament_date?.slice(0, 4)).filter(Boolean) as string[])].sort().reverse(), [rows]);
  const shown = (rows || []).filter(
    (r) =>
      (!q.trim() || `${r.student_name || ''} ${r.tournament_name || ''} ${r.location || ''}`.toLowerCase().includes(q.trim().toLowerCase())) &&
      (!cat || r.category === cat) &&
      (!fmt || r.fide_format === fmt) &&
      (!award || r.awards.includes(award)) &&
      (!year || r.tournament_date?.startsWith(year))
  );

  const columns: Column<RecordRow>[] = [
    ...(!studentId ? [{ key: 'student', header: 'Student', sortValue: (r: RecordRow) => r.student_name, render: (r: RecordRow) => r.student_name ? <StudentName id={r.student_id}>{r.student_name}</StudentName> : <span className="text-fg-subtle">No student yet</span> }] : []),
    { key: 'tournament', header: 'Tournament', sortValue: (r) => r.tournament_name, render: (r) => <span><span className="font-medium text-fg">{r.tournament_name || '—'}</span><span className="block text-xs text-fg-muted">{r.location || ''}</span></span> },
    { key: 'cat', header: 'Category', sortValue: (r) => r.category, render: (r) => (r.category ? <Badge tone={r.category === 'fide' ? 'primary' : 'neutral'}>{CAT[r.category]}{r.fide_format ? ` · ${FMT[r.fide_format]}` : ''}</Badge> : '—') },
    { key: 'pos', header: 'Position', align: 'right', sortValue: (r) => r.position ?? 99999, render: (r) => (r.position ? <span className="font-semibold">{ordinal(r.position)}</span> : '—') },
    { key: 'awards', header: 'Awards', hideOnMobile: true, render: (r) => <span className="flex gap-1">{r.awards.map((a) => <Badge key={a} tone="warning">{AWARD[a]}</Badge>)}</span> },
    { key: 'rating', header: 'FIDE rating', align: 'right', hideOnMobile: true, sortValue: (r) => r.fide_rating, render: (r) => (r.category === 'fide' ? formatFideRating(r.fide_rating) : '—') },
    { key: 'date', header: 'Date', sortValue: (r) => r.tournament_date, render: (r) => (r.tournament_date ? new Date(`${r.tournament_date}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—') },
    { key: 'link', header: '', hideOnMobile: true, render: (r) => (r.evidence_url ? <a href={r.evidence_url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="text-primary-700" aria-label="Evidence"><ExternalLink className="w-4 h-4" /></a> : null) },
  ];

  const byStudent = useMemo(() => {
    const m = new Map<string, RecordRow[]>();
    shown.forEach((r) => m.set(r.student_name || 'No student yet', [...(m.get(r.student_name || 'No student yet') || []), r]));
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [shown]);

  return (
    <>
      {!studentId && rows && rows.length > 0 && <RecordCharts rows={shown} />}
      {!studentId && (
        <Card className="mb-4">
          <Toggle
            checked={required}
            onChange={async (on) => {
              try {
                await apiFetch('/api/records/settings', { method: 'PUT', body: { required: on } });
                setRequired(on);
              } catch (e) {
                if (!handleLockError(e)) setError((e as Error).message);
              }
            }}
            label="Enable Required Details"
            description={required ? 'Required: student, tournament name, address / city, category, and format for FIDE. FIDE ID, rating, position, awards and link stay optional.' : 'Every field is optional; incomplete records can be saved.'}
          />
        </Card>
      )}
      <FilterBar>
        <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search student or tournament" />
        <Select value={cat} onChange={(e) => setCat(e.target.value)} className="w-auto" aria-label="Category">
          <option value="">All categories</option>
          {Object.entries(CAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        <Select value={fmt} onChange={(e) => setFmt(e.target.value)} className="w-auto" aria-label="Format">
          <option value="">All formats</option>
          {Object.entries(FMT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        <Select value={award} onChange={(e) => setAward(e.target.value)} className="w-auto" aria-label="Award">
          <option value="">Any award</option>
          {Object.entries(AWARD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        <Select value={year} onChange={(e) => setYear(e.target.value)} className="w-auto" aria-label="Year">
          <option value="">All years</option>
          {years.map((y) => <option key={y}>{y}</option>)}
        </Select>
        <Button variant="primary" icon={<Plus className="w-4 h-4" />} className="ml-auto" onClick={() => setEditing({ student_id: studentId || null })}>
          Record
        </Button>
      </FilterBar>
      {!studentId && <Tabs<'list' | 'students'> value={view} onChange={setView} tabs={[{ id: 'list', label: 'All records' }, { id: 'students', label: 'By student' }]} />}
      {notice && <Alert tone="success" className="mb-3">{notice}</Alert>}
      {error && <Alert tone="danger" className="mb-3">{error}</Alert>}
      {rows === null ? (
        <Card>
          <Skeleton lines={6} />
        </Card>
      ) : view === 'list' || studentId ? (
        <Table columns={columns} rows={shown} rowKey={(r) => r.id} onRowClick={(r) => setEditing(r)} initialSort={{ key: 'date', dir: 'desc' }} empty={<Card><EmptyState icon={<Medal className="w-5 h-5" />} title="No records yet" message={`Add the first tournament${studentName ? ` for ${studentName}` : ''}.`} /></Card>} />
      ) : (
        <div className="space-y-3">
          {byStudent.map(([name, list]) => (
            <Card key={name}>
              <div className="flex justify-between mb-2">
                <StudentName id={list[0].student_id} className="font-semibold text-fg">{name}</StudentName>
                <span className="text-xs text-fg-muted">{list.length} record{list.length > 1 ? 's' : ''} · best {Math.min(...list.map((r) => r.position || 99999)) < 99999 ? ordinal(Math.min(...list.map((r) => r.position || 99999))) : '—'}</span>
              </div>
              <ul className="text-sm divide-y divide-border">
                {list.map((r) => (
                  <li key={r.id} className="py-1.5 flex justify-between gap-2 cursor-pointer hover:bg-surface-muted -mx-2 px-2 rounded" onClick={() => setEditing(r)}>
                    <span>{r.tournament_name || '—'} · {r.category ? CAT[r.category] : '—'}</span>
                    <span className="text-fg-muted">{r.position ? ordinal(r.position) : ''} {r.tournament_date?.slice(0, 4) || ''}</span>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
          {!byStudent.length && <Card><EmptyState title="No records match" /></Card>}
        </div>
      )}
      {editing && (
        <RecordForm
          initial={editing}
          required={required}
          fixedStudent={studentId ? { id: studentId, name: studentName || '' } : undefined}
          onClose={() => setEditing(null)}
          onSaved={(msg) => {
            setEditing(null);
            setNotice(msg);
            if (params.get('new')) setParams({});
            load();
          }}
        />
      )}
    </>
  );
};

/** A result as the form writes it. Without the category FIDE its details are empty: the database empties them too. */
const asForm = (r: Record<string, any>): Record<string, any> => ({
  student_id: r.student_id || '',
  tournament_name: r.tournament_name || '',
  location: r.location || '',
  category: r.category || '',
  fide_format: r.fide_format || '',
  fide_id: r.fide_id || '',
  fide_rating: r.fide_rating ?? '',
  position: r.position ?? '',
  awards: r.awards || [],
  evidence_url: r.evidence_url || '',
  tournament_date: r.tournament_date || '',
  notes: r.notes || '',
  session_id: r.session_id || '',
});
const FIDE_FIELDS = ['category', 'fide_format', 'fide_id', 'fide_rating'];
/** What is saved: numbers as text, the awards in the order the database keeps. */
const asSaved = (f: Record<string, any>): Record<string, unknown> => ({
  ...f, ...(f.category === 'fide' ? {} : { fide_format: '', fide_id: '' }),
  fide_rating: f.category === 'fide' ? String(f.fide_rating) : '', position: String(f.position), awards: [...f.awards].sort(),
});
const FIELD_LABEL: Record<string, string> = {
  student_id: 'Student', tournament_name: 'Tournament name', location: 'Tournament address or city', category: 'Category', fide_format: 'Format',
  fide_id: 'FIDE ID', fide_rating: 'FIDE rating', position: 'Position secured', awards: 'Awards', evidence_url: 'Evidence', tournament_date: 'Date',
  notes: 'Notes', session_id: 'Academy tournament',
};

const RecordForm: React.FC<{
  initial: Partial<RecordRow>;
  required: boolean;
  fixedStudent?: { id: string; name: string };
  onClose: () => void;
  onSaved: (msg: string) => void;
}> = ({ initial, required, fixedStudent, onClose, onSaved }) => {
  const { handleLockError } = useLockGate();
  const [f, setF] = useState<Record<string, any>>(() => asForm({ ...initial, student_id: initial.student_id || fixedStudent?.id }));
  // Two people edit one result: only what was changed here is sent, with what it was (2027-01-01)
  const [opened, setOpened] = useState<Opened>(() => ({ fields: asSaved(asForm(initial)), seen: { ...initial } }));
  const [conflict, setConflict] = useState<Record<string, unknown> | null>(null);
  const settle = (theirs: Record<string, unknown>, take: boolean) => {
    const values = Object.fromEntries(Object.entries(asForm(theirs)).filter(([k]) => k in theirs));
    if (take) setF((x) => ({ ...x, ...values }));
    setOpened((o) => startFrom(o, Object.fromEntries(Object.entries(asSaved(asForm({ ...o.fields, ...theirs }))).filter(([k]) => k in theirs)), theirs));
    setConflict(null);
    setMsg('');
  };
  // Group D (I5): the tournament class this record came from, picked among the student's tournaments that month
  const [tourneys, setTourneys] = useState<{ id: string; label: string }[]>([]);
  // Phase 6: a list that could not be read says so instead of looking like "no tournament this month"
  const [tourneysFailed, setTourneysFailed] = useState(false);
  useEffect(() => {
    let live = true;   // a late answer for another student or month never fills this one
    setTourneysFailed(false);
    if (!f.student_id) return setTourneys([]);
    const month = String(f.tournament_date || academyToday()).slice(0, 7);
    apiFetch<{ sessions: any[] }>(`/api/students/${f.student_id}/sessions?month=${month}`)
      .then((r) => live && setTourneys(r.sessions.filter((x) => x.kind === 'tournament').map((x) => ({
        id: x.id, label: `${new Date(`${x.class_date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} · ${x.tournament?.label || x.batch_label || 'Tournament'}`,
      }))))
      .catch(() => { if (live) { setTourneys([]); setTourneysFailed(true); } });
    return () => { live = false; };
  }, [f.student_id, f.tournament_date]);
  // Fix round 1 (1.2): a record is never dated before the student joined (the database refuses it too)
  const [joined, setJoined] = useState<string | null>(null);
  useEffect(() => {
    setJoined(null);
    if (!f.student_id) return;
    let alive = true;
    getSupabase()!.from('students').select('joining_date').eq('id', f.student_id).maybeSingle()
      .then(({ data }) => alive && setJoined((data as any)?.joining_date || null));
    return () => {
      alive = false;
    };
  }, [f.student_id]);
  const [students, setStudents] = useState<{ id: string; full_name: string }[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!fixedStudent)
      getSupabase()!.from('students').select('id, full_name').order('full_name').then(({ data }) => setStudents((data || []) as any));
  }, [fixedStudent]);
  // A new FIDE record of a format starts from that format's current ID and rating on the profile (features/06 A2, I5);
  // without a format, the student's latest FIDE ID (older behaviour).
  const [current, setCurrent] = useState<string>('');
  useEffect(() => {
    setCurrent('');
    if (f.category !== 'fide' || !f.student_id || initial.id) return;
    apiFetch<{ fide_id: string | null; formats: Record<string, { fide_id: string | null; rating: number | null }> | null }>(`/api/records/fide-default?student=${f.student_id}`)
      .then((r) => {
        const cur = f.fide_format ? r.formats?.[f.fide_format] : null;
        if (cur) setCurrent(`Current ${f.fide_format} rating: ${formatFideRating(cur.rating)}`);
        setF((x) => ({
          ...x,
          fide_id: x.fide_id || cur?.fide_id || r.fide_id || '',
          fide_rating: x.fide_rating !== '' && x.fide_rating != null ? x.fide_rating : cur?.rating ?? '',
        }));
      })
      .catch(() => undefined);
  }, [f.category, f.student_id, f.fide_format, initial.id]);

  const set = (k: string, v: any) => {
    setF((x) => ({ ...x, [k]: v }));
    setErrors((e) => {
      const n = { ...e };
      delete n[k];
      return n;
    });
  };
  const req = (k: string) => required && (['student_id', 'tournament_name', 'location', 'category'].includes(k) || (k === 'fide_format' && f.category === 'fide'));

  const save = async () => {
    const local: Record<string, string> = {};
    if (required) for (const k of ['student_id', 'tournament_name', 'location', 'category', ...(f.category === 'fide' ? ['fide_format'] : [])]) if (!String(f[k] || '').trim()) local[k] = k === 'fide_format' ? 'Required for FIDE tournaments.' : 'Required.';
    if (f.evidence_url && !/^https:\/\/\S+$/.test(f.evidence_url)) local.evidence_url = 'Paste a full https:// link.';
    if (Object.keys(local).length) {
      setErrors(local);
      setMsg('Please complete the highlighted fields.');
      return;
    }
    setBusy(true);
    setMsg('');
    try {
      const all = asSaved(f);
      const change = initial.id ? changedFields(opened, all, { groups: [FIDE_FIELDS] }) : null;
      const r = await apiFetch<{ warnings: string[] }>(initial.id ? `/api/records/${initial.id}` : '/api/records',
        { method: initial.id ? 'PATCH' : 'POST', body: change ? { ...change.fields, seen: change.seen } : all });
      onSaved(r.warnings?.length ? `Saved. ${r.warnings.join(' ')}` : 'Saved.');
    } catch (e) {
      if (handleLockError(e)) return;
      if (e instanceof ApiError && e.code === 'stale' && e.details?.current) setConflict(e.details.current);
      else if (e instanceof ApiError && e.details) {
        setErrors(e.details as Record<string, string>);
        setMsg(e.message);
      } else setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      open
      onClose={onClose}
      title={initial.id ? 'Edit record' : 'New tournament record'}
      footer={
        <>
          {initial.id && (
            <Button variant="ghost" className="mr-auto text-danger-700" icon={<Trash2 className="w-4 h-4" />} onClick={() => setConfirmDelete(true)}>
              Delete
            </Button>
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} disabled={Boolean(conflict)} onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {fixedStudent ? (
          <p className="text-sm text-fg">Student: <b>{fixedStudent.name}</b></p>
        ) : (
          <Field label="Student" htmlFor="rf-student" required={req('student_id')} error={errors.student_id}>
            <PersonPicker id="rf-student" kind="student" status="all" value={f.student_id || null} placeholder="Choose a student by name or Student ID"
              onChange={(id) => set('student_id', id || '')} invalid={Boolean(errors.student_id)} />
          </Field>
        )}
        <Field label="Tournament name" htmlFor="rf-name" required={req('tournament_name')} error={errors.tournament_name}>
          <Input id="rf-name" value={f.tournament_name} onChange={(e) => set('tournament_name', e.target.value)} placeholder="Enter tournament name" invalid={Boolean(errors.tournament_name)} />
        </Field>
        <Field label="Tournament address or city" htmlFor="rf-loc" required={req('location')} error={errors.location}>
          <Input id="rf-loc" value={f.location} onChange={(e) => set('location', e.target.value)} placeholder="Enter address or city" invalid={Boolean(errors.location)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Category" htmlFor="rf-cat" required={req('category')} error={errors.category}>
            <Select id="rf-cat" value={f.category} onChange={(e) => set('category', e.target.value)} invalid={Boolean(errors.category)}>
              <option value="">Choose</option>
              {Object.entries(CAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
          <Field label="Date" htmlFor="rf-date" error={errors.tournament_date}
            hint={joined ? `Not before the joining date (${new Date(`${joined}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })})` : 'For sorting and the timeline'}>
            <Input id="rf-date" type="date" min={joined || undefined} value={f.tournament_date} onChange={(e) => set('tournament_date', e.target.value)} />
          </Field>
        </div>
        <Field label="Academy tournament (optional)" htmlFor="rf-session" hint={tourneysFailed ? "The student's tournaments could not be read just now: change the date or open the form again to retry." : "Link the record to the tournament class it came from (the student's tournaments in the record's month)"}>
          <Select id="rf-session" value={f.session_id} onChange={(e) => set('session_id', e.target.value)}>
            <option value="">— Not an academy tournament —</option>
            {(initial as any).session_id && !tourneys.some((x) => x.id === (initial as any).session_id) && <option value={(initial as any).session_id}>{(initial as any).session_label || 'Linked tournament'}</option>}
            {tourneys.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
          </Select>
        </Field>
        {f.category === 'fide' && (
          <div className="grid grid-cols-3 gap-3 rounded-md border border-border p-3">
            <Field label="Format" htmlFor="rf-fmt" required={req('fide_format')} error={errors.fide_format}>
              <Select id="rf-fmt" value={f.fide_format} onChange={(e) => set('fide_format', e.target.value)} invalid={Boolean(errors.fide_format)}>
                <option value="">Choose</option>
                {Object.entries(FMT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field label="FIDE ID" htmlFor="rf-fid" error={errors.fide_id}>
              <Input id="rf-fid" inputMode="numeric" value={f.fide_id} onChange={(e) => set('fide_id', e.target.value.replace(/\D/g, ''))} placeholder="Optional" />
            </Field>
            <Field label="FIDE rating" htmlFor="rf-rating" error={errors.fide_rating} hint={current || 'Empty = Unrated. A newer record updates the profile’s current rating.'}>
              <Input id="rf-rating" type="number" min={1} max={3500} value={f.fide_rating} onChange={(e) => set('fide_rating', e.target.value)} placeholder="Optional" />
            </Field>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Position secured" htmlFor="rf-pos" hint={f.position ? ordinal(Number(f.position)) : 'e.g. 1, 2, 3, 10'} error={errors.position}>
            <Input id="rf-pos" type="number" min={1} value={f.position} onChange={(e) => set('position', e.target.value)} placeholder="Enter position" />
          </Field>
          <fieldset>
            <legend className="text-xs font-medium text-fg mb-1">Awards</legend>
            <div className="flex flex-wrap gap-3 pt-1">
              {Object.entries(AWARD).map(([k, v]) => (
                <label key={k} className="inline-flex items-center gap-1.5 text-sm">
                  <input type="checkbox" className="accent-[var(--cm-primary)]" checked={f.awards.includes(k)} onChange={(e) => set('awards', e.target.checked ? [...f.awards, k] : f.awards.filter((a: string) => a !== k))} />
                  {v}
                </label>
              ))}
            </div>
            {errors.awards && <p className="text-xs text-danger-700">{errors.awards}</p>}
          </fieldset>
        </div>
        <Field label="Evidence (Google Drive link)" htmlFor="rf-ev" hint="Photos, certificates, documents" error={errors.evidence_url}>
          <Input id="rf-ev" type="url" value={f.evidence_url} onChange={(e) => set('evidence_url', e.target.value)} placeholder="https://drive.google.com/…" invalid={Boolean(errors.evidence_url)} />
        </Field>
        <Field label="Notes" htmlFor="rf-notes">
          <Textarea id="rf-notes" rows={2} value={f.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Optional notes" />
        </Field>
        {conflict && (
          <FormConflict theirs={differing(conflict, asSaved(f))} mine={asSaved(f)} labels={FIELD_LABEL} people={{ student_id: 'student' }}
            show={(k, v) => (k === 'category' && v ? CAT[String(v)] : k === 'fide_format' && v ? FMT[String(v)]
              : k === 'awards' && Array.isArray(v) && v.length ? v.map((a) => AWARD[a] ?? a).join(', ')
              : k === 'session_id' && v ? tourneys.find((x) => x.id === v)?.label ?? 'another tournament' : undefined)}
            onTake={() => settle(conflict, true)} onKeep={() => settle(conflict, false)} />
        )}
        {msg && <Alert tone="danger">{msg}</Alert>}
        <p className="text-xs text-fg-muted flex items-center gap-1"><Award className="w-3.5 h-3.5" /> Every change is recorded in the audit log.</p>
      </div>
      <ConfirmDialog
        open={confirmDelete}
        title="Delete this record?"
        message="It disappears from the lists; the audit log keeps the history."
        confirmLabel="Delete"
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          try {
            await apiFetch(`/api/records/${initial.id}`, { method: 'DELETE' });
            onSaved('Record deleted.');
          } catch (e) {
            if (!handleLockError(e)) setMsg((e as Error).message);
            setConfirmDelete(false);
          }
        }}
      />
    </Drawer>
  );
};

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Achievements charts (UI_REDESIGN_PROMPT.md section 6), scoped by the page's filters: records per month by category,
 *  how students finished, and the students with the most records. */
const RecordCharts: React.FC<{ rows: RecordRow[] }> = ({ rows }) => {
  const months = useMemo(() => {
    const now = new Date(`${academyToday()}T12:00:00`);
    const keys = Array.from({ length: 12 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    });
    const cats = ['district', 'state', 'fide'];
    return keys.map((k) => ({
      label: MONTH_SHORT[Number(k.slice(5)) - 1],
      hint: k,
      values: cats.map((c) => rows.filter((r) => r.tournament_date?.startsWith(k) && r.category === c).length).concat(rows.filter((r) => r.tournament_date?.startsWith(k) && !r.category).length),
    }));
  }, [rows]);
  const finish = useMemo(() => {
    const n = (f: (p: number | null) => boolean) => rows.filter((r) => f(r.position)).length;
    return [
      { key: '1', label: '1st place', value: n((p) => p === 1), color: slot(0) },
      { key: '2', label: '2nd place', value: n((p) => p === 2), color: slot(1) },
      { key: '3', label: '3rd place', value: n((p) => p === 3), color: slot(2) },
      { key: '10', label: '4th to 10th', value: n((p) => p !== null && p >= 4 && p <= 10), color: slot(3) },
      { key: 'other', label: 'Other or not given', value: n((p) => p === null || p > 10), color: C.muted },
    ];
  }, [rows]);
  const top = useMemo(() => {
    const m = new Map<string, number>();
    rows.forEach((r) => r.student_name && m.set(r.student_name, (m.get(r.student_name) || 0) + 1));
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 8);
  }, [rows]);
  const podium = finish.slice(0, 3).reduce((a, p) => a + p.value, 0);
  return (
    <div className="grid lg:grid-cols-3 gap-4 mb-4">
      <ChartCard className="lg:col-span-2" title="Tournament records per month" subtitle="Last 12 months, by category" live={['records']}
        table={{ columns: ['Month', 'District', 'State', 'FIDE', 'No category'], rows: months.map((m) => [m.hint, ...m.values]) }}>
        <BarChart stacked height={210} data={months} ariaLabel="Tournament records per month by category"
          series={[{ key: 'district', label: 'District', color: slot(0) }, { key: 'state', label: 'State', color: slot(1) }, { key: 'fide', label: 'FIDE', color: slot(2) }, { key: 'none', label: 'No category', color: C.muted }]} />
      </ChartCard>
      <ChartCard title="How they finished" subtitle={`${rows.length} records`} live={['records']} table={{ columns: ['Finish', 'Records'], rows: finish.map((f) => [f.label, f.value]) }}>
        <Donut size={132} legend="below" parts={finish} ariaLabel="Records by finishing position" center={{ value: String(podium), label: 'on the podium' }} />
      </ChartCard>
      {top.length > 0 && (
        <ChartCard className="lg:col-span-3" title="Most tournament records" subtitle="Students, top 8" live={['records']} table={{ columns: ['Student', 'Records'], rows: top }}>
          <BarChart horizontal endLabels data={top.map(([n, v]) => ({ label: n, values: [v] }))} series={[{ key: 'n', label: 'Records', color: C.accent }]} ariaLabel="Students with the most records" />
        </ChartCard>
      )}
    </div>
  );
};
