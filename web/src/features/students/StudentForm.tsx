/**
 * Student form (prompt requirement 6 + 15): name, level, batch type and weekly availability are required; time preference,
 * preferred coach, chess.com, lichess and FIDE are optional. Clevermate details (features/06 A1): the Clevermate ID (given
 * automatically, CM + batch letter + level + number, never changed), Clevermate Credit (typed by staff, never calculated)
 * and the time zone (the academy's by default). FIDE (A2): Classical, Rapid and Blitz each have their own FIDE ID and rating; an
 * empty rating is "Unrated". DOB, photo and gender are Contact Details (behind the Contacts lock). The monthly quota is
 * filled in from the batch type (or the academy) and follows it; a number typed here is the student's own (null = none). Old records missing required details open here with those fields marked; they are completed on this save.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Drawer, Field, Input, Select, Textarea, Toggle } from '../../components/ui';
import { AvailabilityEditor } from '../../components/people/AvailabilityEditor';
import { PersonPicker } from '../../components/people/PersonPicker';
import { ApiError } from '../../lib/api';
import { extractUsername, USERNAME_PATTERN } from '../../lib/students';
import { getTodayString } from '../../lib/dateUtils';
import type { Student } from '../../types';
import { Availability, batchSizeText, batchTypeChoice, defaultMonthlyQuota, normalizeAvailability, tournamentEligibility } from '../../../shared/academyConfig';
import { useAcademyConfig } from '../academy/api';
import { useBatchTypes } from '../academy/batchTypes';
import { createStudent, saveStudent, StudentFields } from '../people/api';
import { FIDE_FORMATS, FIDE_LABELS, fideFieldErrors, formatFideRating } from '../../../shared/fide';
import { lifecycle } from './lifecycle';
import { apiFetch } from '../../lib/api';
import { EMPTY_PREFS, PreferredTimes, TimePrefs } from './PreferredTimes';
import { academyZone, zoneLabel } from '../../../shared/zone';
import { levelForRating, levelLabel } from '../../../shared/levels';

/** Time zones for the Clevermate details (every date of the student actions is an academy date). */
export const TIME_ZONES: [string, string][] = [
  ['Asia/Kolkata', 'IST (India, UTC+5:30)'], ['Asia/Dubai', 'Gulf (Dubai, UTC+4)'], ['Asia/Qatar', 'Arabia (Qatar, UTC+3)'],
  ['Asia/Singapore', 'Singapore (UTC+8)'], ['Asia/Kuala_Lumpur', 'Malaysia (UTC+8)'], ['Asia/Colombo', 'Sri Lanka (UTC+5:30)'],
  ['Europe/London', 'UK (London)'], ['Europe/Berlin', 'Central Europe (Berlin)'], ['America/New_York', 'US Eastern (New York)'],
  ['America/Chicago', 'US Central (Chicago)'], ['America/Los_Angeles', 'US Pacific (Los Angeles)'], ['Australia/Sydney', 'Australia (Sydney)'],
];

const TIME_PREFS = [
  { id: 'none', label: 'No preference' },
  { id: 'evening', label: 'Evening' },
  { id: 'morning', label: 'Morning' },
  { id: 'sunday', label: 'Sunday' },
] as const;

const num = (v: string) => (v.trim() === '' ? null : Number(v));

export const StudentForm: React.FC<{ editing: Student | null; onClose: () => void; onSaved: (message: string) => void }> = ({ editing, onClose, onSaved }) => {
  // Set once the first Save created the student (so a retry after a refused preferred-times save edits that record)
  const [createdId, setCreatedId] = useState<string | null>(null);
  const { config } = useAcademyConfig();
  const types = useBatchTypes();
  const [f, setF] = useState(() => ({
    full_name: editing?.full_name || '',
    keep: Boolean(editing?.name_keep_exact),
    level: editing?.level ? String(editing.level) : '',
    batch_type: types.find(editing?.batch_type)?.code ?? editing?.batch_type ?? '',
    time_preference: editing?.time_preference || 'none',
    preferred_coach_id: editing?.preferred_coach_id || null,
    assigned_coach_id: editing?.assigned_coach_id || null,
    chesscom: editing?.chesscom_username || '',
    lichess: editing?.lichess_username || '',
    fide_classical_id: editing?.fide_classical_id || '',
    fide_classical: editing?.fide_classical != null ? String(editing.fide_classical) : '',
    fide_rapid_id: editing?.fide_rapid_id || '',
    fide_rapid: editing?.fide_rapid != null ? String(editing.fide_rapid) : '',
    fide_blitz_id: editing?.fide_blitz_id || '',
    fide_blitz: editing?.fide_blitz != null ? String(editing.fide_blitz) : '',
    region_timezone: editing?.region_timezone || academyZone(),
    credit: '',
    monthly_classes: editing?.monthly_classes != null ? String(editing.monthly_classes) : '',
    joining_date: editing?.joining_date || getTodayString(),
    start_date: editing?.start_date || '',
    standing: (editing?.standing_exceptions || []).join('\n'),
    batch_id: editing?.batch_id || '',
    linked: editing?.linked_student_id || null,
  }));
  const [availability, setAvailability] = useState<Availability | null>(editing?.availability ? normalizeAvailability(editing.availability) : null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [creditLoaded, setCreditLoaded] = useState(!editing);
  const [creditOriginal, setCreditOriginal] = useState('');
  // Preferred times (Group H, H2): saved after the student, only when changed
  const [prefs, setPrefs] = useState<TimePrefs>(EMPTY_PREFS);
  const [prefsDirty, setPrefsDirty] = useState(false);
  const [prefErrors, setPrefErrors] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!editing) return;
    apiFetch<{ prefs: TimePrefs }>(`/api/students/${editing.id}/time-preferences`)
      .then((r) => setPrefs({ ...EMPTY_PREFS, ...r.prefs, temporary_overrides: (r.prefs.temporary_overrides || []).map((o) => ({ ...o, availability: normalizeAvailability(o.availability) })) }))
      .catch(() => undefined);
  }, [editing]);
  useEffect(() => {
    if (!editing) return;
    lifecycle.info(editing.id).then((i) => {
      const c = i.credit == null ? '' : String(Number(i.credit));
      setCreditOriginal(c);
      setF((x) => ({ ...x, credit: c }));
    }).catch(() => undefined).finally(() => setCreditLoaded(true));
  }, [editing]);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => {
    setF((x) => ({ ...x, [k]: v }));
    setErrors((e) => {
      const n = { ...e };
      delete n[k as string];
      return n;
    });
  };

  // An old record with missing details opens with those fields marked
  useEffect(() => {
    if (!editing) return;
    const missing: Record<string, string> = {};
    if (!editing.batch_type) missing.batch_type = 'Required — please choose.';
    if (!editing.availability) missing.availability = 'Required — set the weekly availability.';
    if (Object.keys(missing).length) setErrors(missing);
  }, [editing]);

  const levels = useMemo(() => (config?.levels || []).filter((l) => l.active || String(l.number) === f.level), [config, f.level]);
  const ratings = [f.fide_classical, f.fide_rapid, f.fide_blitz].map(Number).filter((r) => r > 0);
  const fitting = levelForRating(config?.levels || [], ratings.length ? Math.max(...ratings) : null);
  const morningOn = Boolean(config?.morning.enabled);
  const oneOnOne = types.list.find((b) => b.one_on_one);
  // The monthly quota is filled in as soon as the batch type is chosen; only a number typed here is saved as the student's own
  const usual = config && f.batch_type ? defaultMonthlyQuota(config, f.batch_type) : null;
  const [ownQuota, setOwnQuota] = useState(editing?.monthly_classes != null);
  const shownQuota = ownQuota ? f.monthly_classes : usual ? String(usual.count) : '';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    const local: Record<string, string> = {};
    const name = f.full_name.trim().replace(/\s+/g, ' ');
    const chesscom = extractUsername(f.chesscom, 'chesscom');
    const lichess = extractUsername(f.lichess, 'lichess');
    if (!name) local.full_name = 'Enter the student’s name.';
    if (!f.level) local.level = 'Choose the level.';
    if (!f.batch_type) local.batch_type = `Choose ${batchTypeChoice(types.list)}.`;
    if (ownQuota && !(Number(f.monthly_classes) >= 1 && Number(f.monthly_classes) <= 31)) local.monthly_classes = 'A number from 1 to 31.';
    if (!availability || !Object.values(availability).some((w: [string, string][]) => w.length > 0)) local.availability = 'Set at least one day with a time window.';
    if (chesscom && !USERNAME_PATTERN.test(chesscom)) local.chesscom_username = 'Letters, numbers, "_" and "-" (2–30).';
    if (lichess && !USERNAME_PATTERN.test(lichess)) local.lichess_username = 'Letters, numbers, "_" and "-" (2–30).';
    Object.assign(local, fideFieldErrors(f));
    if (f.credit.trim() && !/^\d{1,8}(\.\d{1,2})?$/.test(f.credit.trim())) local.clevermate_credit = 'A number of 0 or more, with up to 2 decimals.';
    if (Object.keys(local).length) {
      setErrors(local);
      setMessage('Please fix the marked fields.');
      return;
    }
    const fields: StudentFields = {
      full_name: name,
      name_keep_exact: f.keep,
      level: Number(f.level),
      batch_type: f.batch_type,
      availability,
      time_preference: f.time_preference as StudentFields['time_preference'],
      preferred_coach_id: f.preferred_coach_id,
      assigned_coach_id: f.assigned_coach_id,
      batch_id: f.batch_id.trim() || null,
      chesscom_username: chesscom || null,
      lichess_username: lichess || null,
      joining_date: f.joining_date,
      start_date: f.start_date || null,
      fide_classical_id: f.fide_classical_id.trim() || null,
      fide_classical: num(f.fide_classical),
      fide_rapid_id: f.fide_rapid_id.trim() || null,
      fide_rapid: num(f.fide_rapid),
      fide_blitz_id: f.fide_blitz_id.trim() || null,
      fide_blitz: num(f.fide_blitz),
      region_timezone: f.region_timezone || academyZone(),
      ...(creditLoaded && f.credit.trim() !== creditOriginal ? { clevermate_credit: f.credit.trim() } : {}),
      standing_exceptions: f.standing.split('\n').map((x) => x.trim()).filter(Boolean),
      linked_student_id: f.linked,
      monthly_classes: ownQuota ? Number(f.monthly_classes) : null,
    };
    setBusy(true);
    try {
      // A student created on an earlier try (preferred times refused) is updated now, never created a second time
      const savedId = editing?.id || createdId;
      const r = savedId ? await saveStudent(savedId, fields) : await createStudent(fields);
      if (!savedId && r.id) setCreatedId(r.id);
      if (prefsDirty) {
        try {
          await apiFetch(`/api/students/${r.id || savedId}/time-preferences`, { method: 'PUT', body: { ...prefs, source: prefs.source || 'confirmed' } });
        } catch (perr) {
          // the student is saved; only the preferred times need fixing
          if (perr instanceof ApiError && perr.details && typeof perr.details === 'object') setPrefErrors(perr.details as Record<string, string>);
          setMessage(`${name} was saved, but the preferred times were not: ${(perr as Error).message}`);
          setBusy(false);
          return;
        }
      }
      onSaved(savedId ? `${name}’s details were saved.` : `${name} was added (${r.student_code}).`);
    } catch (err) {
      if (err instanceof ApiError && err.details && typeof err.details === 'object') {
        // The server's field keys: availability.3 → shown under the availability editor
        const d = err.details as Record<string, string>;
        setErrors(d);
        setMessage(err.message);
      } else setMessage((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const availErrors = Object.fromEntries(Object.entries(errors).filter(([k]) => k.startsWith('availability.')));
  return (
    <Drawer
      open
      onClose={onClose}
      size="lg"
      title={editing ? `Edit student · ${editing.full_name}` : 'Add student'}
      description={editing?.student_code ? `Student ID ${editing.student_code}` : 'The Student ID is given automatically when you save.'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" form="student-form" loading={busy}>{editing ? 'Save changes' : 'Add student'}</Button>
        </>
      }
    >
      <form id="student-form" onSubmit={submit} className="space-y-4" noValidate>
        <fieldset className="rounded-md border border-border p-3 space-y-2">
          <legend className="px-1 text-xs font-medium">Academy details</legend>
          <div className="grid sm:grid-cols-3 gap-3">
            <Field label="Student ID" hint={editing?.student_code ? (editing.previous_codes?.length ? `Earlier ID: ${editing.previous_codes.join(', ')}` : 'Never changes') : 'CM + batch letter + level + number, e.g. CMI1001'}>
              <Input value={editing?.student_code || 'Given automatically on save'} readOnly aria-label="Student ID" />
            </Field>
            <Field label="Academy Credit" htmlFor="sf-credit" error={errors.clevermate_credit} hint="Typed by staff only; never calculated">
              <Input id="sf-credit" inputMode="decimal" value={f.credit} disabled={!creditLoaded} placeholder="e.g. 2.5" onChange={(e) => set('credit', e.target.value.replace(/[^\d.]/g, ''))} />
            </Field>
            <Field label="Time zone" htmlFor="sf-tz" error={errors.region_timezone} hint={`Classes stay in academy time (${zoneLabel()})`}>
              <Select id="sf-tz" value={f.region_timezone} onChange={(e) => set('region_timezone', e.target.value)}>
                {(TIME_ZONES.some(([z]) => z === f.region_timezone) ? TIME_ZONES : [[f.region_timezone, f.region_timezone] as [string, string], ...TIME_ZONES]).map(([z, l]) => <option key={z} value={z}>{l}</option>)}
              </Select>
            </Field>
          </div>
        </fieldset>
        <Field label="Student name" htmlFor="sf-name" required error={errors.full_name}>
          <Input id="sf-name" value={f.full_name} maxLength={120} placeholder="Enter student name" autoFocus onChange={(e) => set('full_name', e.target.value)} invalid={!!errors.full_name} />
        </Field>
        <Toggle checked={f.keep} onChange={(v) => set('keep', v)} label="Keep exact spelling" description="Show the name exactly as typed (e.g. R. K. Arjun, McDonald). Otherwise it is shown in Title Case." />
        <div className="grid sm:grid-cols-3 gap-3">
          <Field label="Level" htmlFor="sf-level" required error={errors.level}>
            <Select id="sf-level" value={f.level} onChange={(e) => set('level', e.target.value)} invalid={!!errors.level}>
              <option value="">Choose a level</option>
              {levels.map((l) => <option key={l.number} value={l.number}>{levelLabel(l.number, l.name)}</option>)}
            </Select>
            {!editing && fitting !== null && String(fitting) !== f.level && (
              <Button size="sm" variant="ghost" className="mt-1" onClick={() => set('level', String(fitting))}>Use {levelLabel(fitting)}: it fits the rating</Button>
            )}
          </Field>
          <Field label="Batch type" htmlFor="sf-bt" required error={errors.batch_type}>
            <Select id="sf-bt" value={f.batch_type} onChange={(e) => set('batch_type', e.target.value)} invalid={!!errors.batch_type}>
              <option value="">Choose a batch type</option>
              {types.all.filter((b) => b.active !== false || b.code === f.batch_type).map((b) => <option key={b.code} value={b.code}>{b.name} ({batchSizeText(b)})</option>)}
            </Select>
          </Field>
          <Field label="Monthly quota" htmlFor="sf-mc" error={errors.monthly_classes}
            hint={ownQuota ? 'Only for this student, from this month on. Classes already planned stay.' : usual ? `Classes a month, from ${usual.from}. Type another number for this student only.` : 'Filled in when you choose the batch type'}>
            <Input id="sf-mc" inputMode="numeric" maxLength={2} value={shownQuota} disabled={!usual && !ownQuota} invalid={!!errors.monthly_classes}
              onChange={(e) => { setOwnQuota(true); set('monthly_classes', e.target.value.replace(/\D/g, '')); }} />
            {ownQuota && usual && (
              <Button size="sm" variant="ghost" className="mt-1" onClick={() => { setOwnQuota(false); set('monthly_classes', ''); }}>Use {usual.count}, the number of {usual.from}</Button>
            )}
          </Field>
        </div>
        {(() => {
          const t = tournamentEligibility(config, f.level ? Number(f.level) : null, f.batch_type);
          return t ? <p className={`text-xs ${t.eligible ? 'text-success-700' : 'text-fg-muted'}`}>Tournaments: {t.text}</p> : null;
        })()}
        <Field label="Time preference" htmlFor="sf-tp" error={errors.time_preference}>
          <Select id="sf-tp" value={f.time_preference} onChange={(e) => set('time_preference', e.target.value as typeof f.time_preference)}>
            {TIME_PREFS.filter((t) => t.id !== 'morning' || morningOn || f.time_preference === 'morning').map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </Select>
        </Field>
        <Field label="Weekly availability" required error={errors.availability} hint="A time window for each day the student can come; a day with no window is unavailable.">
          {config ? (
            <AvailabilityEditor config={config} value={availability} onChange={setAvailability} allowMorning={f.time_preference === 'morning'} errors={availErrors}
              onNoPreference={() => set('time_preference', 'none')} />
          ) : <p className="text-sm text-fg-muted">Loading the academy hours…</p>}
        </Field>
        {config && (
          <PreferredTimes config={config} value={prefs} childName={f.full_name} errors={prefErrors} allowMorning={f.time_preference === 'morning'}
            onChange={(v) => { setPrefs(v); setPrefsDirty(true); setPrefErrors({}); }} />
        )}
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Preferred coach" hint="Optional">
            <PersonPicker kind="coach" value={f.preferred_coach_id} level={f.level ? Number(f.level) : null} onChange={(id) => set('preferred_coach_id', id)} placeholder="No preference" />
          </Field>
          <Field label="Assigned coach" hint="Optional (the engine assigns the level's coach)">
            <PersonPicker kind="coach" value={f.assigned_coach_id} level={f.level ? Number(f.level) : null} onChange={(id) => set('assigned_coach_id', id)} placeholder="Not assigned" />
          </Field>
          <Field label="chess.com ID" htmlFor="sf-cc" error={errors.chesscom_username} hint="Username or profile link">
            <Input id="sf-cc" value={f.chesscom} onChange={(e) => set('chesscom', e.target.value)} autoCapitalize="none" spellCheck={false} />
          </Field>
          <Field label="lichess ID" htmlFor="sf-li" error={errors.lichess_username} hint="Username or profile link">
            <Input id="sf-li" value={f.lichess} onChange={(e) => set('lichess', e.target.value)} autoCapitalize="none" spellCheck={false} />
          </Field>
        </div>
        <fieldset className="rounded-md border border-border p-3 space-y-2">
          <legend className="px-1 text-xs font-medium">FIDE (optional) — each format has its own FIDE ID and rating</legend>
          {FIDE_FORMATS.map((fmt) => {
            const idKey = `fide_${fmt}_id` as const;
            const rKey = `fide_${fmt}` as const;
            return (
              <div key={fmt} className="grid grid-cols-[5.5rem_1fr_1fr] gap-2 items-start">
                <span className="text-sm font-medium pt-7">{FIDE_LABELS[fmt]}</span>
                <Field label="FIDE ID" htmlFor={`sf-${idKey}`} error={errors[idKey]}>
                  <Input id={`sf-${idKey}`} inputMode="numeric" value={f[idKey]} placeholder="3–12 digits" onChange={(e) => set(idKey, e.target.value.replace(/\D/g, ''))} />
                </Field>
                <Field label="Rating" htmlFor={`sf-${rKey}`} error={errors[rKey]} hint={formatFideRating(f[rKey]) === 'Unrated' ? 'Unrated' : undefined}>
                  <Input id={`sf-${rKey}`} inputMode="numeric" value={f[rKey]} placeholder="Unrated" onChange={(e) => set(rKey, e.target.value.replace(/\D/g, ''))} />
                </Field>
              </div>
            );
          })}
        </fieldset>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Joining date" htmlFor="sf-join"><Input id="sf-join" type="date" min="2000-01-01" value={f.joining_date} onChange={(e) => set('joining_date', e.target.value)} /></Field>
          <Field label="Classes start from" htmlFor="sf-start" hint="Only for a mid-month joiner: they get the classes that fit"><Input id="sf-start" type="date" value={f.start_date} onChange={(e) => set('start_date', e.target.value)} /></Field>
        </div>
        <details className="rounded-md border border-border p-3">
          <summary className="text-sm font-medium cursor-pointer">More scheduling options</summary>
          <div className="space-y-3 mt-3">
            <Field label="Standing exceptions" htmlFor="sf-stand" hint="One per line, e.g. “Saturday 06:00 AM” — extra start times this student may use">
              <Textarea id="sf-stand" rows={3} value={f.standing} onChange={(e) => set('standing', e.target.value)} />
            </Field>
            <Field label="Master batch" htmlFor="sf-batch" hint="Optional: the batch this student belongs to (the engine joins or creates classes if empty)">
              <Input id="sf-batch" value={f.batch_id} onChange={(e) => set('batch_id', e.target.value)} />
            </Field>
            <Field label="Linked student" hint={`Optional: shares a class with this student${oneOnOne ? ` (a shared ${oneOnOne.name})` : ''}`}>
              <PersonPicker kind="student" value={f.linked} exclude={editing ? [editing.id] : []} onChange={(id) => set('linked', id)} placeholder="Nobody" />
            </Field>
          </div>
        </details>
        {message && <Alert tone="danger">{message}</Alert>}
      </form>
    </Drawer>
  );
};
