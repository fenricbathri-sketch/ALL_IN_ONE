import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { KeyRound } from 'lucide-react';
import { useAuth, useProfile } from '../../app/AuthContext';
import { apiFetch } from '../../lib/api';
import { Alert, Button, Card, CardHeader, Field, Input, PageHeader, Textarea } from '../../components/ui';
import { rolesLabel, type UserProfile } from '../../types';
import { useAccountDetails } from '../../features/people/useAccountDetails';
import { ApiError } from '../../lib/api';
import { AvailabilityEditor, AvailabilitySummary } from '../../components/people/AvailabilityEditor';
import { FormConflict } from '../../components/FormConflict';
import { same } from '../../lib/formChanges';
import { AcademyConfig, Availability, normalizeAvailability, WEEKDAYS } from '../../../shared/academyConfig';

/**
 * My teaching hours (fix plan step 2, owner 2026-12-04): the weekly hours the scheduling engine uses for this coach
 * (coach_scheduling.general_availability). Saved here they apply from the next schedule build; the Admin's preferred timing
 * is shown read-only and must stay inside these hours.
 */
interface MyHours { is_coach: boolean; config: AcademyConfig; general_availability: Availability | null; preferred_availability: Availability | null }
const TeachingHoursCard: React.FC = () => {
  const [data, setData] = useState<MyHours | null>(null);
  const [value, setValue] = useState<Availability | null>(null);
  // An Admin can change these hours too: a save says what they were when this card got them (2027-01-01)
  const [seen, setSeen] = useState<Availability>({});
  const [conflict, setConflict] = useState<Availability | null>(null);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const startFrom = (hours: Availability | null): Availability => {
    const week = normalizeAvailability(hours);
    setSeen(hours ?? {});
    setValue(week);
    return week;
  };
  const load = async () => {
    const r = await apiFetch<MyHours>('/api/account/availability');
    setData(r);
    return r;
  };
  useEffect(() => {
    load().then((r) => startFrom(r.general_availability)).catch((e) => setLoadError(e.message));
  }, []);

  if (loadError) return <Card><CardHeader title="My teaching hours" /><Alert tone="danger">{loadError}</Alert></Card>;
  if (!data) return <Card><CardHeader title="My teaching hours" /><p className="text-sm text-fg-muted">Loading…</p></Card>;
  if (!data.is_coach) return null;

  const save = async () => {
    setBusy(true);
    setMsg(null);
    setErrors({});
    try {
      // Nothing changed here: the hours of now are taken first, so newer ones of an Admin are neither put back nor asked about
      const untouched = same(normalizeAvailability(seen), normalizeAvailability(value));
      const was = untouched ? (await load()).general_availability ?? {} : seen;
      const mine = untouched ? startFrom(was) : value;
      const r = await apiFetch<{ changed: boolean; general_availability: Availability; days_without_limit: number[] }>('/api/account/availability',
        { method: 'PUT', body: { general_availability: mine, seen: { general_availability: was } } });
      startFrom(r.general_availability);
      const blocked = (r.days_without_limit || []).map((d) => WEEKDAYS[d]).filter(Boolean);
      const base = r.changed ? 'Saved. The scheduler uses these hours from the next schedule build.' : 'No change.';
      setMsg(blocked.length
        ? { tone: 'danger', text: `${base} Your daily class limit is 0 on ${blocked.join(', ')}, so no class is placed there; ask an Admin to raise it.` }
        : { tone: 'success', text: base });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'stale' && err.details?.current) {
        setConflict(normalizeAvailability(err.details.current.general_availability));
        load().catch(() => undefined);             // the preferred timing below may be new, too; what was typed stays
        return;
      }
      if (err instanceof ApiError && err.details && typeof err.details === 'object') {
        setErrors(Object.fromEntries(Object.entries(err.details as Record<string, string>).map(([k, v]) => [`availability.${k}`, v])));
      }
      setMsg({ tone: 'danger', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  /** The Admin's hours are known now: put into the editor, or left alone. Either way the next save is checked against them. */
  const settle = (take: boolean) => {
    if (take) startFrom(conflict);
    else setSeen(conflict ?? {});
    setConflict(null);
  };
  const hasPreferred = Object.values(data.preferred_availability || {}).some((w) => (w as unknown[]).length > 0);
  return (
    <Card className="md:col-span-2">
      <CardHeader title="My teaching hours" subtitle="When you can teach each week. The scheduler only places your classes inside these hours." />
      <div className="space-y-3">
        <AvailabilityEditor config={data.config} value={value} onChange={setValue} errors={errors} disabled={busy} />
        {hasPreferred && (
          <div className="text-sm text-fg-muted">
            Preferred timing (set by the Admin, tried first): <AvailabilitySummary value={data.preferred_availability} />
          </div>
        )}
        {conflict && (
          <FormConflict theirs={{ general_availability: conflict }} mine={{ general_availability: value }} labels={{ general_availability: 'My teaching hours' }}
            button="Save my hours" onTake={() => settle(true)} onKeep={() => settle(false)} />
        )}
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
        <Button variant="primary" loading={busy} disabled={Boolean(conflict)} onClick={save}>Save my hours</Button>
      </div>
    </Card>
  );
};

const myDetails = (p: UserProfile) => ({ availability: p.availability || '', phone: p.phone || '', contact_email: p.contact_email || '' });

/** Own profile: availability and work contact details (same endpoint as the workspace coach card). */
export const ProfilePage: React.FC = () => {
  const profile = useProfile();
  const { coachProfile, reloadProfile } = useAuth();
  const [form, setForm] = useState(() => myDetails(profile));
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const details = useAccountDetails(form, (v) => setForm((f) => ({ ...f, ...v })), 'Save');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  // The profile is loaded again when any account changes: what was typed here stays
  useEffect(() => {
    details.follow(myDetails(profile));
  }, [profile]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const { fields, seen } = details.change();
      if (Object.keys(fields).length) {
        await apiFetch('/api/account/profile', { method: 'PATCH', body: { ...fields, seen } });
        details.saved(fields);
      }
      await reloadProfile();
      setMsg({ tone: 'success', text: 'Saved.' });
    } catch (err: any) {
      if (!details.isConflict(err)) setMsg({ tone: 'danger', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="Profile & password" description={`${profile.full_name} · ${profile.username} · ${rolesLabel(profile.role, coachProfile?.coach_status === 'active')}`} />
      <div className="grid md:grid-cols-2 gap-4">
        <Card>
          <CardHeader title="My details" subtitle="Visible to Admins." />
          <form onSubmit={save} className="space-y-3">
            <Field label="Note about availability" htmlFor="avail" hint="Optional, for the Admin (e.g. exam weeks). Your teaching hours are set below.">
              <Textarea id="avail" rows={3} value={form.availability} onChange={set('availability')} placeholder="Enter a note (optional)" />
            </Field>
            <Field label="Work phone" htmlFor="phone">
              <Input id="phone" value={form.phone} onChange={set('phone')} placeholder="Enter phone number" />
            </Field>
            <Field label="Work email" htmlFor="email">
              <Input id="email" type="email" value={form.contact_email} onChange={set('contact_email')} placeholder="Enter email address" />
            </Field>
            {details.box}
            {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
            <Button type="submit" variant="primary" loading={busy} disabled={details.asking}>
              Save
            </Button>
          </form>
        </Card>
        <Card>
          <CardHeader title="Password" subtitle="Change the password you sign in with." />
          <Link to="/account/password">
            <Button icon={<KeyRound className="w-4 h-4" />}>Change password</Button>
          </Link>
        </Card>
        <TeachingHoursCard />
      </div>
    </>
  );
};
