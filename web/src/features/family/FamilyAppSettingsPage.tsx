/**
 * Mobile app → App settings (docs/features/16_family_app.md §2): whether the
 * academy's families can sign in, how, the consent text, and the app's home screen, links and colours.
 * Super Admin only, behind the Settings lock (the server and the database check both again). Calls: one read when the
 * page opens; Save sends only what changed and answers with what was saved (no second read). Every save is audited.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Smartphone } from 'lucide-react';
import { Alert, Button, Card, CardHeader, Field, Input, PageHeader, Select, Skeleton, Textarea, Toggle, toast } from '../../components/ui';
import { LockGate, useLockGate } from '../locks/LockGate';
import { apiFetch } from '../../lib/api';
import {
  COLOUR, COLOUR_KEYS, COLOUR_LABELS, LINK_KEYS, LINK_LABELS, settingsDraftOf, settingsErrors, settingsPatch,
  type FamilyAppSettings, type SettingsDraft,
} from './familyForm';

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export const FamilyAppSettingsPage: React.FC = () => (
  <>
    <PageHeader
      title="Mobile app settings"
      icon={<Smartphone className="w-5 h-5" />}
      description="Whether families can sign in, how, the consent they accept, and what the app shows."
      actions={
        <Link to="/family-app">
          <Button size="md" variant="ghost" icon={<ArrowLeft className="w-4 h-4" />}>Families</Button>
        </Link>
      }
    />
    <LockGate page="settings">
      <SettingsBody />
    </LockGate>
  </>
);

const SettingsBody: React.FC = () => {
  const { handleLockError } = useLockGate();
  const [saved, setSaved] = useState<FamilyAppSettings | null>(null);
  const [d, setD] = useState<SettingsDraft | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const r = await apiFetch<{ settings: FamilyAppSettings }>('/api/family-app/settings');
      setSaved(r.settings);
      setD(settingsDraftOf(r.settings));
    } catch (e) {
      if (!handleLockError(e)) setError(errText(e));
    }
  }, [handleLockError]);
  useEffect(() => {
    void load();
  }, [load]);

  const errors = useMemo(() => (d && touched ? settingsErrors(d) : {}), [d, touched]);
  const patch = useMemo(() => (saved && d ? settingsPatch(saved, d) : null), [saved, d]);

  if (!saved || !d) {
    return error ? (
      <Alert tone="danger">
        {error} <button type="button" className="underline font-medium" onClick={() => void load()}>Try again</button>
      </Alert>
    ) : (
      <Card><Skeleton lines={10} /></Card>
    );
  }

  const set = <K extends keyof SettingsDraft>(k: K, v: SettingsDraft[K]) => setD({ ...d, [k]: v });
  const save = async () => {
    setTouched(true);
    if (Object.keys(settingsErrors(d)).length) {
      setError('Please fix the fields marked in red.');
      return;
    }
    if (!patch) return;
    setBusy(true);
    setError('');
    try {
      const r = await apiFetch<{ settings: FamilyAppSettings | null }>('/api/family-app/settings', { method: 'PUT', body: patch });
      if (r.settings) {
        setSaved(r.settings);
        setD(settingsDraftOf(r.settings));
      } else await load();
      toast.show('Mobile app settings saved.');
    } catch (e) {
      if (!handleLockError(e)) setError(errText(e));
    } finally {
      setBusy(false);
    }
  };
  const versionChanged = d.consent_version.trim() !== saved.consent_version;
  const textChanged = d.consent_text.trim() !== (saved.consent_text ?? '');

  return (
    <div className="space-y-4 max-w-3xl">
      <Card>
        <Toggle
          checked={d.enabled}
          onChange={(v) => set('enabled', v)}
          label="Families can sign in to the app"
          description={d.enabled ? 'On: families with a family code can sign in and see their own children.' : 'Off: nobody can sign in. Families and codes can still be prepared.'}
        />
      </Card>

      <Card className="space-y-3">
        <CardHeader title="Sign-in" subtitle="Family codes are made on the Mobile app page and shown once." />
        <Field label="One-time code" htmlFor="fs-otp">
          <Select id="fs-otp" value={d.otp_mode} onChange={(e) => set('otp_mode', e.target.value as SettingsDraft['otp_mode'])}>
            <option value="when_email">E-mail a one-time code when the family has a sign-in e-mail</option>
            <option value="off">The family code alone</option>
          </Select>
        </Field>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="A new code works for (days)" htmlFor="fs-days" error={errors.code_days}>
            <Input id="fs-days" inputMode="numeric" value={d.code_days} onChange={(e) => set('code_days', e.target.value)} onBlur={() => setTouched(true)} invalid={Boolean(errors.code_days)} />
          </Field>
          <Field label="Sign-ins per code" htmlFor="fs-uses" error={errors.code_max_uses} hint="Each phone or browser that signs in uses one.">
            <Input id="fs-uses" inputMode="numeric" value={d.code_max_uses} onChange={(e) => set('code_max_uses', e.target.value)} onBlur={() => setTouched(true)} invalid={Boolean(errors.code_max_uses)} />
          </Field>
        </div>
        <p className="text-xs text-fg-muted">Codes made before a change keep their own days and sign-ins.</p>
      </Card>

      <Card className="space-y-3">
        <CardHeader title="Consent" subtitle="Families accept it before they see any child's details." />
        <Field label="Consent text" htmlFor="fs-consent" error={errors.consent_text} hint="Empty: the app's standard text.">
          <Textarea id="fs-consent" rows={6} value={d.consent_text} maxLength={2000} placeholder="Enter the consent text families accept"
            onChange={(e) => set('consent_text', e.target.value)} onBlur={() => setTouched(true)} invalid={Boolean(errors.consent_text)} />
        </Field>
        <Field label="Version" htmlFor="fs-version" error={errors.consent_version} hint="Give a new version when the text changes: every family accepts again.">
          <Input id="fs-version" value={d.consent_version} maxLength={20} placeholder="Enter version, e.g. 2027-01" onChange={(e) => set('consent_version', e.target.value)}
            onBlur={() => setTouched(true)} invalid={Boolean(errors.consent_version)} />
        </Field>
        {versionChanged && <Alert tone="warning">After saving, every family has to accept the consent again before the app shows their children.</Alert>}
        {textChanged && !versionChanged && <Alert tone="info">The text changes without a new version: families who accepted already are not asked again.</Alert>}
      </Card>

      <Card className="space-y-3">
        <CardHeader title="Home screen" />
        <Field label="City" htmlFor="fs-city" error={errors.city}>
          <Input id="fs-city" value={d.city} maxLength={80} placeholder="Enter city" onChange={(e) => set('city', e.target.value)} invalid={Boolean(errors.city)} />
        </Field>
        <Field label="Quote" htmlFor="fs-quote" error={errors.quote_text} hint="Optional, up to 200 characters.">
          <Textarea id="fs-quote" rows={2} value={d.quote_text} maxLength={200} placeholder="Enter a quote" onChange={(e) => set('quote_text', e.target.value)} invalid={Boolean(errors.quote_text)} />
        </Field>
        <Field label="Quote by" htmlFor="fs-author" error={errors.quote_author}>
          <Input id="fs-author" value={d.quote_author} maxLength={80} placeholder="Enter the quote's author" onChange={(e) => set('quote_author', e.target.value)} invalid={Boolean(errors.quote_author)} />
        </Field>
      </Card>

      <Card className="space-y-3">
        <CardHeader title="Links" subtitle="Buttons in the app. https:// addresses only; leave empty to hide one." />
        <div className="grid sm:grid-cols-2 gap-3">
          {LINK_KEYS.map((k) => (
            <Field key={k} label={LINK_LABELS[k]} htmlFor={`fs-link-${k}`} error={errors[`links.${k}`]}>
              <Input id={`fs-link-${k}`} type="url" value={d.links[k]} maxLength={300} placeholder="Enter https:// address"
                onChange={(e) => set('links', { ...d.links, [k]: e.target.value })} onBlur={() => setTouched(true)} invalid={Boolean(errors[`links.${k}`])} />
            </Field>
          ))}
        </div>
      </Card>

      <Card className="space-y-3">
        <CardHeader title="Colours" subtitle="The app's own colours. Leave empty for the app's standard ones." />
        <div className="grid sm:grid-cols-2 gap-3">
          {COLOUR_KEYS.map((k) => {
            const v = d.theme[k].trim();
            return (
              <Field key={k} label={COLOUR_LABELS[k]} htmlFor={`fs-col-${k}`} error={errors[`theme.${k}`]}>
                <span className="flex items-center gap-2">
                  {/* the swatch shows the academy's chosen value (its data), not a style of this page */}
                  <input type="color" aria-label={`${COLOUR_LABELS[k]}: pick`} className="h-[var(--cm-control-h)] w-12 shrink-0 rounded-md border border-border bg-surface cursor-pointer"
                    value={COLOUR.test(v) ? v : '#000000'} onChange={(e) => set('theme', { ...d.theme, [k]: e.target.value.toUpperCase() })} />
                  <Input id={`fs-col-${k}`} value={d.theme[k]} maxLength={7} placeholder="#RRGGBB" onChange={(e) => set('theme', { ...d.theme, [k]: e.target.value })}
                    onBlur={() => setTouched(true)} invalid={Boolean(errors[`theme.${k}`])} />
                  {v && <Button size="sm" variant="ghost" onClick={() => set('theme', { ...d.theme, [k]: '' })}>Clear</Button>}
                </span>
              </Field>
            );
          })}
        </div>
      </Card>

      {error && <Alert tone="danger">{error}</Alert>}
      <div className="flex flex-wrap items-center justify-end gap-2 sticky bottom-0 bg-bg py-3 border-t border-border">
        {saved.updated_at && <span className="text-xs text-fg-muted mr-auto">Last saved {new Date(saved.updated_at).toLocaleString()}</span>}
        <Button disabled={!patch || busy} onClick={() => { setD(settingsDraftOf(saved)); setTouched(false); setError(''); }}>Undo changes</Button>
        <Button variant="primary" loading={busy} disabled={!patch} onClick={() => void save()}>Save</Button>
      </div>
    </div>
  );
};
