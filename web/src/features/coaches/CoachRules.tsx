/**
 * Coach scheduling rules (prompt requirement 7, M8.13–M8.14): per coach account — the scheduling name and aliases,
 * levels with priority, general / preferred / morning availability (preferred timing is tried first, general availability
 * is the fallback), monthly minimum / maximum, daily class limits Monday–Sunday, tournament role, flex, special comments,
 * and FIDE (one ID + Classical / Rapid / Blitz). Saved in Clevermate and audited; the engine reads it at once.
 */
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveVersion } from '../../lib/useLiveVersion';
import { FIDE_FORMATS, FIDE_LABELS, fideFieldErrors } from '../../../shared/fide';
import { Pencil } from 'lucide-react';
import { Alert, Badge, Button, Card, CardHeader, Drawer, EmptyState, Field, Input, Select, Spinner, Textarea, Toggle } from '../../components/ui';
import { AvailabilityEditor, AvailabilitySummary } from '../../components/people/AvailabilityEditor';
import { FormConflict } from '../../components/FormConflict';
import { ApiError, apiFetch } from '../../lib/api';
import { changedFields, type Opened, same, startFrom } from '../../lib/formChanges';
import { displayCoachName } from '../../../shared/names';
import { compareLevels, levelCode, levelTitle } from '../../../shared/levels';
import { Availability, normalizeAvailability, WEEKDAYS_SHORT } from '../../../shared/academyConfig';
import { useAcademyConfig } from '../academy/api';
import { resetCoachCache } from '../schedule/lookups';
import { weekWords } from '../../../shared/week';

/** One coach as GET /api/coaches/scheduling returns it (also opened from the coach profile panel). */
export interface Coach {
  profile_id: string;
  full_name: string;
  username: string;
  name_keep_exact: boolean;
  active: boolean;
  engine_key: string;
  monthly_min: number | null;
  monthly_max: number | null;
  max_in_a_row?: number | null;
  max_per_week?: number | null;
  daily_caps: number[];
  general_availability: Availability;
  preferred_availability: Availability;
  morning_availability: Availability;
  tournament_role: 'regular_and_tournament' | 'tournament_only' | 'last_resort' | 'excluded';
  is_flex: boolean;
  aliases: string[];
  special_comments: string;
  fide_classical_id: string | null;
  fide_classical: number | null;
  fide_rapid_id: string | null;
  fide_rapid: number | null;
  fide_blitz_id: string | null;
  fide_blitz: number | null;
  levels: { level: number; rank: number }[];
}

const ROLES = [
  ['regular_and_tournament', 'Regular classes + tournaments'],
  ['tournament_only', 'Tournaments only'],
  ['last_resort', 'Last resort for tournaments'],
  ['excluded', 'Never runs tournaments'],
] as const;

export const CoachRules: React.FC = () => {
  const { config: academy } = useAcademyConfig();
  const levelNames: Record<number, string> = Object.fromEntries((academy?.levels || []).map((l) => [l.number, l.name]));
  const [coaches, setCoaches] = useState<Coach[] | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Coach | null>(null);
  const [msg, setMsg] = useState('');
  const load = () => apiFetch<{ coaches: Coach[] }>('/api/coaches/scheduling').then((r) => setCoaches(r.coaches)).catch((e) => setError(e.message));
  useLiveVersion(() => void load(), ['accounts', 'schedule']);
  useEffect(() => {
    load();
  }, []);
  return (
    <Card className="mt-4">
      <CardHeader title="Scheduling rules" subtitle="How the engine plans each coach: levels, availability (preferred timing first), limits and tournament role. The trainer priority order per level is in Settings → Engine rules." action={<Link className="text-xs text-primary-700 hover:underline" to="/schedule/months">Month plans</Link>} />
      {msg && <Alert tone="success" className="mb-3">{msg}</Alert>}
      {error && <Alert tone="danger">{error}</Alert>}
      {!coaches && !error && <Spinner label="Loading…" />}
      {coaches && coaches.length > 0 && coaches.some((c) => !c.active) && (
        <p className="text-xs text-fg-muted mb-2">
          Only accounts that coach now are listed. {coaches.filter((c) => !c.active).length} with coaching off (past coaches, or Admins / Super Admins without
          "+ Coach") are hidden; their rules are kept and come back if coaching is switched on again.
        </p>
      )}
      {coaches && coaches.length === 0 && <EmptyState title="No coach accounts yet" message="Create a coach above; their scheduling rules start empty and are edited here." />}
      {coaches && coaches.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-fg-muted text-left">
              <tr><th className="py-1 pr-3">Coach</th><th className="pr-3">Levels</th><th className="pr-3">Availability</th><th className="pr-3">Preferred</th><th className="pr-3">Limits</th><th /></tr>
            </thead>
            <tbody>
              {coaches.filter((c) => c.active).map((c) => (
                <tr key={c.profile_id} className="border-t border-border align-top">
                  <td className="py-2 pr-3">
                    <div className="font-medium">{displayCoachName(c.full_name, c.name_keep_exact)} {!c.active && <Badge tone="warning">Inactive</Badge>}</div>
                    <div className="text-xs text-fg-muted font-mono">{c.engine_key}{c.is_flex ? ' · flex' : ''}</div>
                  </td>
                  <td className="pr-3">
                    {c.levels.length ? <div className="flex flex-wrap gap-1">{[...c.levels].sort((a, b) => compareLevels(a.level, b.level)).map((l) => <Badge key={l.level} tone={l.rank === 1 ? 'primary' : 'neutral'} title={`${levelTitle(l.level, levelNames[l.level])} · priority ${l.rank}`}>{levelCode(l.level)}</Badge>)}</div> : <span className="text-warning-800 text-xs">No level yet</span>}
                  </td>
                  <td className="pr-3 text-xs max-w-xs"><AvailabilitySummary value={Object.values(c.general_availability || {}).some((w: [string, string][]) => w.length > 0) ? c.general_availability : null} /></td>
                  <td className="pr-3 text-xs max-w-xs"><AvailabilitySummary value={Object.values(c.preferred_availability || {}).some((w: [string, string][]) => w.length > 0) ? c.preferred_availability : null} /></td>
                  <td className="pr-3 text-xs">{c.monthly_min ?? 0}–{c.monthly_max ?? '∞'} a month · max {c.daily_caps?.join('/')} a day</td>
                  <td><Button size="sm" icon={<Pencil className="w-3.5 h-3.5" />} onClick={() => setEditing(c)}>Edit</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editing && <CoachRuleForm coach={editing} onClose={() => setEditing(null)} onSaved={(t) => { setEditing(null); setMsg(t); resetCoachCache(); load(); }} />}
    </Card>
  );
};

const hasWindows = (a: Availability) => Object.values(a || {}).some((w) => w.length > 0);

/** The union of two weekly availabilities (each day's windows of both, duplicates once). */
function mergeAvailability(a: Availability, b: Availability): Availability {
  const out: Availability = {};
  for (let d = 0; d < 7; d++) {
    const k = String(d);
    const seen = new Set<string>();
    out[k] = [...(a[k] || []), ...(b[k] || [])].filter((w) => !seen.has(w.join('-')) && seen.add(w.join('-')));
  }
  return normalizeAvailability(out);
}

type Rules = Pick<Coach, 'engine_key' | 'monthly_min' | 'monthly_max' | 'max_in_a_row' | 'max_per_week' | 'daily_caps' | 'tournament_role' | 'is_flex' | 'aliases' | 'special_comments'
  | 'name_keep_exact' | 'fide_classical_id' | 'fide_classical' | 'fide_rapid_id' | 'fide_rapid' | 'fide_blitz_id' | 'fide_blitz'>;
const text = (v: string | number | null | undefined) => (v == null ? '' : String(v));
/** The boxes of the form for these rules. */
const asForm = (c: Rules) => ({
  engine_key: c.engine_key,
  monthly_min: text(c.monthly_min),
  monthly_max: text(c.monthly_max),
  in_a_row: text(c.max_in_a_row),
  per_week: text(c.max_per_week),
  caps: (c.daily_caps?.length === 7 ? c.daily_caps : [4, 4, 4, 4, 4, 5, 2]).map(String),
  role: c.tournament_role,
  flex: c.is_flex,
  aliases: (c.aliases || []).join(', '),
  comments: c.special_comments || '',
  keep: c.name_keep_exact,
  fide_classical_id: text(c.fide_classical_id),
  fide_classical: text(c.fide_classical),
  fide_rapid_id: text(c.fide_rapid_id),
  fide_rapid: text(c.fide_rapid),
  fide_blitz_id: text(c.fide_blitz_id),
  fide_blitz: text(c.fide_blitz),
});
type RuleForm = ReturnType<typeof asForm>;
const num = (v: string) => (v.trim() === '' ? null : Number(v));
/** The boxes as they are saved. The names are those of the database, so what somebody else changed can be compared with them. */
const asSaved = (f: RuleForm): Record<string, unknown> => ({
  engine_key: f.engine_key,
  monthly_min: num(f.monthly_min),
  monthly_max: num(f.monthly_max),
  max_in_a_row: num(f.in_a_row),
  max_per_week: num(f.per_week),
  daily_caps: f.caps.map(Number),
  tournament_role: f.role,
  is_flex: f.flex,
  aliases: f.aliases.split(',').map((x) => x.trim()).filter(Boolean),
  special_comments: f.comments,
  name_keep_exact: f.keep,
  fide_classical_id: f.fide_classical_id.trim() || null,
  fide_classical: num(f.fide_classical),
  fide_rapid_id: f.fide_rapid_id.trim() || null,
  fide_rapid: num(f.fide_rapid),
  fide_blitz_id: f.fide_blitz_id.trim() || null,
  fide_blitz: num(f.fide_blitz),
});
/** The box of a saved field, where it has another name. */
const BOX: Record<string, keyof RuleForm> = {
  max_in_a_row: 'in_a_row', max_per_week: 'per_week', daily_caps: 'caps', tournament_role: 'role', is_flex: 'flex', special_comments: 'comments', name_keep_exact: 'keep',
};
const TIMES = ['general_availability', 'preferred_availability', 'morning_availability'] as const;
const LABELS: Record<string, string> = {
  engine_key: 'Scheduling name', monthly_min: 'Monthly minimum', monthly_max: 'Monthly maximum', max_in_a_row: 'Most classes in a row', max_per_week: 'Most classes a week',
  daily_caps: 'Classes a day (most), Monday to Sunday', general_availability: 'General availability', preferred_availability: 'Preferred timing',
  morning_availability: 'Morning availability', tournament_role: 'Tournament role', is_flex: 'Flex trainer', aliases: 'Other spellings', special_comments: 'Special comments',
  name_keep_exact: 'Keep exact spelling',
  ...Object.fromEntries(FIDE_FORMATS.flatMap((x) => [[`fide_${x}_id`, `FIDE ID (${FIDE_LABELS[x]})`], [`fide_${x}`, `Rating (${FIDE_LABELS[x]})`]])),
};

export const CoachRuleForm: React.FC<{ coach: Coach; onClose: () => void; onSaved: (msg: string) => void }> = ({ coach, onClose, onSaved }) => {
  const { config } = useAcademyConfig();
  const [f, setF] = useState<RuleForm>(() => asForm(coach));
  const [general, setGeneral] = useState<Availability>(normalizeAvailability(coach.general_availability));
  const [preferred, setPreferred] = useState<Availability>(normalizeAvailability(coach.preferred_availability));
  const [morning, setMorning] = useState<Availability>(normalizeAvailability(coach.morning_availability));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  // Two people edit one coach (the coach saves their own free times, too): only what was changed here is sent, with what it was (2027-01-01)
  const all = (): Record<string, unknown> => ({ ...asSaved(f), general_availability: general, preferred_availability: preferred, morning_availability: morning });
  const [opened, setOpened] = useState<Opened>(() => ({ fields: all(), seen: { ...coach } }));
  const [conflict, setConflict] = useState<Record<string, unknown> | null>(null);
  /** The other person's values are known now: put into the form, or left alone. Either way the next Save is checked against them. */
  const settle = (theirs: Record<string, unknown>, take: boolean) => {
    const boxes = asForm({ ...coach, ...theirs } as Rules);
    const times = Object.fromEntries(TIMES.filter((k) => k in theirs).map((k) => [k, normalizeAvailability(theirs[k] as Availability)]));
    if (take) {
      setF((x) => ({ ...x, ...Object.fromEntries(Object.keys(theirs).map((k) => BOX[k] ?? k).filter((k) => k in boxes).map((k) => [k, boxes[k as keyof RuleForm]])) }));
      if (times.general_availability) setGeneral(times.general_availability);
      if (times.preferred_availability) setPreferred(times.preferred_availability);
      if (times.morning_availability) setMorning(times.morning_availability);
    }
    const saved = { ...asSaved(boxes), ...times };
    setOpened((o) => startFrom(o, Object.fromEntries(Object.entries(saved).filter(([k]) => k in theirs)), theirs));
    setConflict(null);
    setMessage('');
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    const fideErr = fideFieldErrors(f);
    if (Object.keys(fideErr).length) {
      setErrors(fideErr);
      setMessage('Please fix the marked fields.');
      return;
    }
    setBusy(true);
    setErrors({});
    try {
      // One request, one database transaction: the rules and both limits are saved together or not at all
      // New general hours take the preferred ones along: only then does the database check that those still lie inside. Not the other way
      // round: general hours that were not touched here may be newer ones of the coach.
      const change = changedFields(opened, all(), { groups: same(opened.fields.general_availability, general) ? [] : [['general_availability', 'preferred_availability']] });
      const { max_in_a_row, max_per_week, ...rules } = change.fields;
      const limits = { ...('max_in_a_row' in change.fields ? { max_in_a_row } : {}), ...('max_per_week' in change.fields ? { max_per_week } : {}) };
      await apiFetch(`/api/coaches/${coach.profile_id}/scheduling`, { method: 'PATCH', body: { limits, ...rules, seen: change.seen } });
      onSaved(`${coach.full_name}'s scheduling rules were saved.`);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'stale' && err.details?.current) setConflict(err.details.current);
      else if (err instanceof ApiError && err.details && typeof err.details === 'object') {
        setErrors(err.details as Record<string, string>);
        setMessage(err.message);
      } else setMessage((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const prefix = (p: string) => Object.fromEntries(Object.entries(errors).filter(([k]) => k.startsWith(p)).map(([k, v]) => [k.replace(p, 'availability.'), v]));

  return (
    <Drawer open onClose={onClose} size="lg" title={`Scheduling rules · ${coach.full_name}`} description="Preferred timing is tried first; general availability is the fallback."
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="primary" type="submit" form="coach-rules" loading={busy} disabled={Boolean(conflict)}>Save</Button></>}>
      <form id="coach-rules" onSubmit={save} className="space-y-4" noValidate>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Scheduling name" htmlFor="cr-key" error={errors.engine_key} hint="How the engine and messages name this coach"><Input id="cr-key" value={f.engine_key} onChange={(e) => set('engine_key', e.target.value.toUpperCase())} /></Field>
          <Field label="Other spellings (aliases)" htmlFor="cr-alias" hint="Comma separated, e.g. an old spelling in an Excel file"><Input id="cr-alias" value={f.aliases} onChange={(e) => set('aliases', e.target.value)} /></Field>
        </div>
        <Toggle checked={f.keep} onChange={(v) => set('keep', v)} label="Keep exact spelling" description="Otherwise the name is shown in UPPERCASE." />
        <Field label="General availability" hint="When the coach can teach (inside the academy’s opening hours of each day)" error={errors.general_availability}>
          {config && <AvailabilityEditor config={config} value={general} onChange={setGeneral} errors={prefix('')} />}
        </Field>
        <Field label="Preferred timing" hint="Tried first; must lie inside the general availability" error={errors.preferred_availability}>
          {config && <AvailabilityEditor config={config} value={preferred} onChange={setPreferred} />}
        </Field>
        {hasWindows(preferred) && !hasWindows(general) && (
          <Alert tone="warning">
            <p>Preferred timing must lie inside the general availability, and this coach has no general availability yet, so the engine cannot plan any class for them.</p>
            <Button size="sm" variant="secondary" className="mt-2" onClick={() => setGeneral(mergeAvailability(general, preferred))}>
              Add these hours to general availability
            </Button>
          </Alert>
        )}
        {config?.morning.enabled && (
          <Field label="Morning availability" hint={`Only used for students who prefer Morning (${config.morning.opens}–${config.morning.closes})`}>
            <AvailabilityEditor config={config} value={morning} onChange={setMorning} allowMorning />
          </Field>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Monthly minimum" htmlFor="cr-min" hint="Preferred workload target"><Input id="cr-min" inputMode="numeric" value={f.monthly_min} onChange={(e) => set('monthly_min', e.target.value.replace(/\D/g, ''))} /></Field>
          <Field label="Monthly maximum" htmlFor="cr-max" hint="Empty = no limit"><Input id="cr-max" inputMode="numeric" value={f.monthly_max} onChange={(e) => set('monthly_max', e.target.value.replace(/\D/g, ''))} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Most classes in a row" htmlFor="cr-row" error={errors.max_in_a_row} hint="Empty = no limit (1–12). The new engine never plans more back to back">
            <Input id="cr-row" inputMode="numeric" className="max-w-[8rem]" value={f.in_a_row} onChange={(e) => set('in_a_row', e.target.value.replace(/\D/g, '').slice(0, 2))} />
          </Field>
          <Field label="Most classes a week" htmlFor="cr-week" error={errors.max_per_week} hint={`${weekWords()}. Empty = no limit (1–60). The engine never plans more`}>
            <Input id="cr-week" inputMode="numeric" className="max-w-[8rem]" value={f.per_week} onChange={(e) => set('per_week', e.target.value.replace(/\D/g, '').slice(0, 2))} />
          </Field>
        </div>
        <Field label="Classes a day (most)" error={errors.daily_caps}>
          <div className="grid grid-cols-7 gap-1.5">
            {WEEKDAYS_SHORT.map((d, i) => (
              <label key={d} className="text-center text-xs">{d}<Input aria-label={`${d} class limit`} inputMode="numeric" className="text-center px-1" value={f.caps[i]} onChange={(e) => set('caps', f.caps.map((x, j) => (j === i ? e.target.value.replace(/\D/g, '') : x)))} /></label>
            ))}
          </div>
        </Field>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Tournament role" htmlFor="cr-role"><Select id="cr-role" value={f.role} onChange={(e) => set('role', e.target.value as Coach['tournament_role'])}>{ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
          <div className="pt-6"><Toggle checked={f.flex} onChange={(v) => set('flex', v)} label="Flex trainer" description="Can cover other levels when needed" /></div>
        </div>
        <fieldset className="rounded-md border border-border p-3 space-y-2">
          <legend className="px-1 text-xs font-medium">FIDE (optional) — each format has its own FIDE ID and rating</legend>
          {FIDE_FORMATS.map((fmt) => {
            const idKey = `fide_${fmt}_id` as const;
            const rKey = `fide_${fmt}` as const;
            return (
              <div key={fmt} className="grid grid-cols-[5.5rem_1fr_1fr] gap-2 items-start">
                <span className="text-sm font-medium pt-7">{FIDE_LABELS[fmt]}</span>
                <Field label="FIDE ID" error={errors[idKey]}><Input inputMode="numeric" value={f[idKey]} placeholder="3–12 digits" onChange={(e) => set(idKey, e.target.value.replace(/\D/g, ''))} /></Field>
                <Field label="Rating" error={errors[rKey]}><Input inputMode="numeric" value={f[rKey]} placeholder="Unrated" onChange={(e) => set(rKey, e.target.value.replace(/\D/g, ''))} /></Field>
              </div>
            );
          })}
        </fieldset>
        <Field label="Special comments" htmlFor="cr-com"><Textarea id="cr-com" rows={2} maxLength={1000} value={f.comments} onChange={(e) => set('comments', e.target.value)} /></Field>
        {conflict && (
          <FormConflict theirs={conflict} mine={all()} labels={LABELS} show={(k, v) => (k === 'tournament_role' ? ROLES.find(([r]) => r === v)?.[1] : undefined)}
            onTake={() => settle(conflict, true)} onKeep={() => settle(conflict, false)} />
        )}
        {message && <Alert tone="danger">{message}</Alert>}
      </form>
    </Drawer>
  );
};
