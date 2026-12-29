/**
 * The setup wizard of a new academy (docs/features/14_dynamic_academy_config.md §3): choose a template, look at each part, save once.
 * Every step is filled in by the template, so any of them can be passed over. The steps are the cards of Settings → Academy configuration.
 * The server refuses it as soon as the academy has current students.
 */
import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Wand2 } from 'lucide-react';
import { Alert, Button, Card, CardHeader, Field, Input, PageHeader, Spinner, Tabs } from '../components/ui';
import { ApiError } from '../lib/api';
import { AcademyConfig, batchSizeText, defaultMonthlyQuota, openingText, WEEKDAYS_SHORT } from '../../shared/academyConfig';
import { configFromTemplate, TEMPLATES } from '../../shared/academyTemplates';
import { ConfigPreview, getSetupState, loadAcademyConfig, saveAcademyConfig, saveAcademySetup } from '../features/academy/api';
import { LockGate } from '../features/locks/LockGate';
import { where } from '../features/settings/AcademyConfigSettings';
import { BatchTypesCard } from '../features/settings/academySetup/BatchTypesCard';
import { HoursCard } from '../features/settings/academySetup/HoursCard';
import { ImpactList } from '../features/settings/academySetup/ImpactList';
import { LevelsCard } from '../features/settings/academySetup/LevelsCard';
import { Choice } from '../features/settings/academySetup/parts';
import { CoachRulesCard, QuotaCard, TimetableCard } from '../features/settings/academySetup/RulesCards';
import { TournamentsCard } from '../features/settings/academySetup/TournamentsCard';
import { setUpLater } from '../features/setup/SetupFirst';
import { useAuth } from '../app/AuthContext';
import { cleanIdStart, sampleIdText, suggestIdStart } from '../../shared/studentIds';

type Step = 'template' | 'levels' | 'types' | 'hours' | 'coaches' | 'classes' | 'tournaments' | 'finish';
const STEPS: [Step, string][] = [['template', 'Template'], ['levels', 'Levels'], ['types', 'Batch types'], ['hours', 'Opening hours'], ['coaches', 'Coach rules'],
  ['classes', 'Classes and timetable'], ['tournaments', 'Tournaments'], ['finish', 'Finish']];
/** The step that shows a setting, by the first word of its key. */
const STEP_OF: Record<string, Step> = {
  levels: 'levels', batch_types: 'types', basics: 'hours', windows: 'hours', hours: 'hours', morning: 'hours', class_minutes: 'hours', slot_step_minutes: 'hours',
  coach_rules: 'coaches', scheduling: 'classes', timetable: 'classes', tournaments: 'tournaments', student_id_start: 'types',
};
const stepOf = (key: string): Step => (key === 'basics.level_display' ? 'levels' : STEP_OF[key.split('.')[0]] ?? 'finish');
const STYLES = { build: 'The engine builds each month', follow: 'Your own timetable repeats', mixed: 'Your timetable repeats and the engine adds what is missing' };

export const SetupPage: React.FC = () => (
  <>
    <PageHeader title="Set up the academy" icon={<Wand2 className="w-5 h-5" />} description="Choose the template that is closest to your academy, then change what is different. Nothing is saved before the last step." />
    <LockGate page="settings"><Wizard /></LockGate>
  </>
);

const Wizard: React.FC = () => {
  const navigate = useNavigate();
  const { settings } = useAuth();
  /** Where new student IDs start: the initials of the academy's name until the admin types another (owner 2026-12-22). */
  const [idStart, setIdStart] = useState<string | null>(null);
  const idStartNow = idStart ?? suggestIdStart(settings?.academy_name);
  const [config, setConfig] = useState<AcademyConfig | null>(null);
  const [state, setState] = useState<{ setup_done: boolean; can_apply: boolean } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState<AcademyConfig | null>(null);
  const [step, setStep] = useState<Step>('template');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState<ConfigPreview | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const load = () => {
    setLoadError(null);
    Promise.all([loadAcademyConfig(true), getSetupState()]).then(([c, s]) => {
      setConfig(c);
      setState(s);
    }).catch((e) => setLoadError(e.message));
  };
  useEffect(load, []);

  if (loadError && !config) return <Alert tone="danger">{loadError} <Button size="sm" variant="ghost" onClick={load}>Try again</Button></Alert>;
  if (!config || !state) return <Spinner label="Loading the setup…" />;

  const up = (change: (d: AcademyConfig) => void) => {
    setConfirm(null);
    setDraft((d) => {
      const n = structuredClone(d!);
      change(n);
      return n;
    });
  };
  const choose = (key: string) => {
    setDraft(configFromTemplate(TEMPLATES.find((t) => t.key === key)!.config, config));
    setErrors({});
    setConfirm(null);
    setMsg(null);
  };
  const putOff = () => {
    setUpLater();
    navigate('/today');
  };
  /** The academy keeps the settings it has; the wizard doesn't open by itself again. */
  const keepAll = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await saveAcademyConfig({ ...config, basics: { ...config.basics!, setup_done: true } }, config.version, null, 'Setup skipped');
      navigate('/today');
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };
  const save = async (hash: string | null) => {
    if (!draft) return;
    setBusy(true);
    setMsg(null);
    setErrors({});
    const grand = draft.tournaments.grand;
    try {
      await saveAcademySetup({ ...draft, tournaments: { ...draft.tournaments, grand: { ...grand, groups: grand.groups.filter((g) => g.length) } } }, config.version, hash, cleanIdStart(idStartNow));
      setDone(true);
    } catch (e: any) {
      setConfirm(null);
      setMsg(e.message);
      if (e instanceof ApiError && e.status === 422 && e.details && !e.details.impact) {
        const wrong = Object.keys(e.details);
        setErrors(e.details);
        setMsg('Nothing is saved yet. Fix the settings listed here first.');
        setStep(stepOf(wrong[0]));
      } else if (e instanceof ApiError && e.details?.impact) {
        setConfirm({ errors: {}, impact: e.details.impact, impact_hash: e.details.impact_hash, blocking: e.code === 'blocked', needs_confirm: e.code === 'needs_confirm', version: config.version });
      } else if (e instanceof ApiError && e.code === 'stale') {
        loadAcademyConfig(true).then(setConfig).catch(() => undefined);
        setMsg('Somebody else changed the settings meanwhile. Finishing replaces them with yours: press Finish again to do that.');
      }
    } finally {
      setBusy(false);
    }
  };

  if (done) return <Done style={draft?.timetable?.style} />;
  if (!state.can_apply) {
    return (
      <Card>
        <CardHeader title="This academy already has students" subtitle="The setup replaces levels, batch types and hours together, so it is only for an academy without students." />
        <p className="text-sm">Change single settings in <Link className="underline" to="/settings/academy-config">Settings, Academy configuration</Link>. There you see what a change affects before you save.</p>
        {msg && <Alert tone="danger" className="mt-3">{msg}</Alert>}
        {!state.setup_done && <Button className="mt-3" variant="primary" loading={busy} onClick={keepAll}>Keep the settings as they are</Button>}
      </Card>
    );
  }

  const at = STEPS.findIndex(([s]) => s === step);
  const wrong = Object.entries(errors);
  const card = draft && { draft, up, err: (key: string) => errors[key] || null, wizard: true };
  return (
    <div className="space-y-4">
      {draft && <Tabs<Step> value={step} onChange={setStep} tabs={STEPS.map(([id, label], i) => ({ id, label: `${i + 1}. ${label}`, count: wrong.filter(([k]) => stepOf(k) === id).length || undefined }))} />}

      {step === 'template' && (
        <Card>
          <CardHeader title="What is your academy like?" subtitle="A template only fills in the next steps; you can change everything there and later in Settings." />
          <Choice label="Template" value={draft?.basics?.template_key ?? ''} onChange={choose} options={TEMPLATES.map((t) => ({ id: t.key, name: t.name, text: t.text }))} />
          {draft && <p className="mt-2 text-xs text-fg-muted">Choosing another template replaces what you changed in the next steps.</p>}
        </Card>
      )}
      {card && step === 'levels' && <LevelsCard {...card} saved={config.levels} />}
      {card && step === 'types' && (
        <Card>
          <CardHeader title="Student IDs" subtitle="The letters every new student ID starts with, before the batch type. Taken from the academy's name; you can change it later in Settings." />
          <Field label="ID start" htmlFor="setup-id-start" className="w-48" error={errors.student_id_start || (idStartNow && !cleanIdStart(idStartNow) ? 'Use 1 to 8 letters (A–Z) or digits.' : null)}
            hint={cleanIdStart(idStartNow) ? sampleIdText(idStartNow, draft!.batch_types, draft!.levels) : 'Empty keeps the start the academy has now.'}>
            <Input id="setup-id-start" value={idStartNow} maxLength={8} placeholder="Enter letters, e.g. AB" onChange={(e) => setIdStart(e.target.value.toUpperCase())} />
          </Field>
        </Card>
      )}
      {card && step === 'types' && <BatchTypesCard {...card} saved={config.batch_types.map((b) => b.code)} idStart={cleanIdStart(idStartNow) ?? undefined} />}
      {card && step === 'hours' && <HoursCard {...card} />}
      {card && step === 'coaches' && <CoachRulesCard {...card} />}
      {card && step === 'classes' && <><QuotaCard {...card} /><TimetableCard {...card} /></>}
      {card && step === 'tournaments' && <TournamentsCard {...card} />}
      {draft && step === 'finish' && <Summary draft={draft} idStart={cleanIdStart(idStartNow)} />}

      {msg && (
        <Alert tone="danger">
          {msg}
          {wrong.length > 0 && <ul className="mt-1 list-disc pl-5 text-sm">{wrong.map(([k, text]) => <li key={k}>{where(k)}: {text}</li>)}</ul>}
        </Alert>
      )}
      {confirm && <ImpactList preview={confirm} />}

      <div className="flex flex-wrap items-center gap-2">
        {at > 0 && <Button variant="ghost" icon={<ArrowLeft className="w-4 h-4" />} onClick={() => setStep(STEPS[at - 1][0])}>Back</Button>}
        {step === 'template' && (
          <>
            {!state.setup_done && <Button variant="ghost" loading={busy} onClick={keepAll}>Keep the settings as they are</Button>}
            <Button variant="ghost" onClick={putOff}>{state.setup_done ? 'Cancel' : 'Set up later'}</Button>
          </>
        )}
        <span className="mr-auto" />
        {step !== 'finish' && (
          <>
            <Button variant="secondary" disabled={!draft} onClick={() => setStep('finish')}>Skip to the end</Button>
            <Button variant="primary" disabled={!draft} icon={<ArrowRight className="w-4 h-4" />} onClick={() => setStep(STEPS[at + 1][0])}>Next</Button>
          </>
        )}
        {step === 'finish' && !confirm?.blocking && (
          <Button variant="primary" loading={busy} icon={<Check className="w-4 h-4" />} onClick={() => save(confirm?.impact_hash ?? null)}>{confirm ? 'Save all the same' : 'Finish'}</Button>
        )}
      </div>
    </div>
  );
};

const Summary: React.FC<{ draft: AcademyConfig; idStart: string | null }> = ({ draft, idStart }) => {
  const c = draft.coach_rules;
  const t = draft.tournaments;
  const rows: [string, React.ReactNode][] = [
    ...(idStart ? [['Student IDs start with', idStart] as [string, React.ReactNode]] : []),
    ['Levels', [...draft.levels].filter((l) => l.active).sort((a, b) => a.sort_order - b.sort_order).map((l) => l.name).join(', ')],
    ['Batch types', draft.batch_types.filter((b) => b.active !== false).map((b) => `${b.name} (${batchSizeText(b)})`).join(', ')],
    ['Opening hours', <ul>{WEEKDAYS_SHORT.map((d, i) => <li key={d}>{d}: {openingText(draft, i) || 'day off'}</li>)}</ul>],
    ['Coaches', c?.one_class_at_a_time === false
      ? `Up to ${c.max_parallel_classes} classes at the same time${c.max_students_at_once ? `, ${c.max_students_at_once} students together` : ''}` : 'One class at a time'],
    ['Classes', draft.scheduling.quota_mode === 'fixed' ? (draft.scheduling.quota_scope === 'batch_type'
      ? `A month: ${draft.batch_types.filter((b) => b.active !== false).map((b) => `${b.name} ${defaultMonthlyQuota(draft, b.code).count}`).join(', ')}` : `${draft.scheduling.monthly_quota} a month for each student`) : 'On the student’s usual weekdays, as many as the month has'],
    ['Timetable', STYLES[draft.timetable?.style ?? 'build']],
    ['Tournaments', t.enabled === false ? 'None' : t.sunday_enabled === false ? 'Only those you add yourself' : t.mode === 'automatic' ? 'Every Sunday, planned by the engine' : 'On Sunday, planned by you'],
  ];
  return (
    <Card>
      <CardHeader title="Check and finish" subtitle="This replaces the levels, batch types, hours and rules of the academy in one go. Levels and batch types you don't use are hidden." />
      <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[10rem_1fr]">
        {rows.map(([name, value]) => <React.Fragment key={name}><dt className="text-fg-muted">{name}</dt><dd>{value}</dd></React.Fragment>)}
      </dl>
    </Card>
  );
};

const Done: React.FC<{ style?: string }> = ({ style }) => (
  <Card>
    <CardHeader title="The academy is set up" icon={<CheckCircle2 className="w-4 h-4" />} subtitle="Everything can be changed later in Settings, Academy configuration." />
    <p className="text-sm">What comes next:</p>
    <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm">
      <li><Link className="underline" to="/settings/academy">Name and logo of the academy</Link></li>
      <li><Link className="underline" to="/curriculum">The topics of each level</Link></li>
      <li><Link className="underline" to="/coaches">Coaches, with their hours and levels</Link></li>
      <li><Link className="underline" to="/students">Students</Link></li>
      <li>{style === 'build' ? <Link className="underline" to="/schedule/months">Build the first month</Link> : <Link className="underline" to="/schedule/months">Upload your timetable as Excel and publish it</Link>}</li>
    </ol>
    <Link className="mt-3 inline-block" to="/today"><Button variant="primary">Go to Today</Button></Link>
  </Card>
);
