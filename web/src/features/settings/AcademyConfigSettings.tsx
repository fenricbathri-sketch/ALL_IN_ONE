/**
 * Settings → Academy Configuration: levels, batch types, opening hours, coach rules, tournaments, monthly classes, timetable style.
 * One draft for all parts (the cards are in academySetup/). Edit → "Check changes" (the server lists exactly what would be affected)
 * → save; anything that touches published classes needs a typed confirmation; something that would break records is blocked. Every save
 * is audited and versioned; an older version goes through the same check. Nothing is moved automatically: affected classes appear in
 * the Action Center. Only settings that already do something are shown (docs/PLAN_DYNAMIC_ACADEMY.md §7).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { History, RotateCcw, Save } from 'lucide-react';
import { Alert, Button, Card, CardHeader, Input, Spinner, StrictConfirm, Tabs } from '../../components/ui';
import { ApiError, isUnanswered } from '../../lib/api';
import { useLiveVersion } from '../../lib/useLiveVersion';
import { deleteMarked, outcomeText, type MarkedItem } from './deleteMarked';
import { useAuth } from '../../app/AuthContext';
import { AcademyConfig, configFromVersion, WEEKDAYS } from '../../../shared/academyConfig';
import { ConfigPreview, ConfigVersion, deleteBatchType, deleteLevel, getConfigVersion, getIdStart, getSetupState, listConfigVersions, loadAcademyConfig, previewAcademyConfig, saveAcademyConfig } from '../academy/api';
import { BatchTypesCard } from './academySetup/BatchTypesCard';
import { HoursCard } from './academySetup/HoursCard';
import { ImpactList } from './academySetup/ImpactList';
import { IdStartCard } from './academySetup/IdStartCard';
import { LevelsCard } from './academySetup/LevelsCard';
import { CoachRulesCard, QuotaCard, TimetableCard } from './academySetup/RulesCards';
import { TournamentsCard } from './academySetup/TournamentsCard';
import { zoned, zoneLabel } from '../../../shared/zone';

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

type Part = 'levels' | 'types' | 'hours' | 'coaches' | 'tournaments' | 'quota' | 'timetable' | 'history';
const PARTS: [Part, string][] = [['levels', 'Levels'], ['types', 'Batch types'], ['hours', 'Opening hours'], ['coaches', 'Coach rules'],
  ['tournaments', 'Tournaments'], ['quota', 'Monthly classes'], ['timetable', 'Timetable style'], ['history', 'History']];
/** The part that shows a setting, by the first word of its key. */
const PART_OF: Record<string, Part> = {
  levels: 'levels', batch_types: 'types', basics: 'hours', windows: 'hours', hours: 'hours', morning: 'hours', class_minutes: 'hours', slot_step_minutes: 'hours',
  coach_rules: 'coaches', tournaments: 'tournaments', scheduling: 'quota', timetable: 'timetable',
};
const partOf = (key: string): Part | undefined => (key === 'basics.level_display' ? 'levels' : PART_OF[key.split('.')[0]]);

export const AcademyConfigSettings: React.FC = () => {
  const { isSuperAdmin } = useAuth();
  const [canSetUp, setCanSetUp] = useState(false);
  const [config, setConfig] = useState<AcademyConfig | null>(null);
  const [draft, setDraft] = useState<AcademyConfig | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [part, setPart] = useState<Part>('levels');
  const [preview, setPreview] = useState<ConfigPreview | null>(null);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger' | 'warning'; text: string; stale?: boolean } | null>(null);

  /** Levels marked Delete: Save removes them, then each is erased if nothing ever used it (Settings → Levels). */
  const [toDelete, setToDelete] = useState<number[]>([]);
  /** Batch types marked Delete, the same way (Settings → Batch types). */
  const [typesToDelete, setTypesToDelete] = useState<string[]>([]);
  const show = (c: AcademyConfig) => {
    setConfig(c);
    setDraft(clone(c));
    setToDelete([]);
    setTypesToDelete([]);
  };
  /** Always the newest: another page (the engine rules) may have saved a version since. */
  const load = () => loadAcademyConfig(true).then((c) => {
    show(c);
    setLoadError(null);
    setMsg(null);
  }).catch((e) => setLoadError(e.message));
  useEffect(() => void load(), []);
  /** Where new student IDs start; null until read (or before the migration that adds it: the card stays away). */
  const [idStart, setIdStart] = useState<string | null>(null);
  useEffect(() => void getIdStart().then(setIdStart).catch(() => setIdStart(null)), []);
  useEffect(() => {
    if (isSuperAdmin) getSetupState().then((s) => setCanSetUp(s.can_apply)).catch(() => undefined);
  }, [isSuperAdmin]);

  const dirty = useMemo(() => !!(config && draft && JSON.stringify(settingsOf(config)) !== JSON.stringify(settingsOf(draft))), [config, draft]);
  // Another window or person saved a version (F05, 2026-12-31): shown at once when nothing is being changed here. Otherwise the
  // draft stays and the page says so; the state is looked at after the answer, because somebody may have started typing meanwhile.
  const now = useRef({ version: 0, dirty: false, busy: false });
  now.current = { version: config?.version ?? 0, dirty, busy: saving || checking || confirmOpen };
  useLiveVersion(() => loadAcademyConfig(true).then((c) => {
    const here = now.current;
    if (!here.version || here.busy || c.version <= here.version) return; // our own save shows its version by itself
    if (!here.dirty) {
      show(c);
      setMsg(null);
    } else {
      setMsg({ tone: 'warning', text: `Someone else saved version ${c.version} while you were changing version ${here.version}. Your changes are still here, but they can't be saved over it. Load the newest version and make them again.`, stale: true });
    }
  }).catch(() => undefined), ['config']);
  // any edit invalidates the last check
  useEffect(() => setPreview(null), [draft]);

  if (loadError && !config) return <Alert tone="danger">{loadError} <Button size="sm" variant="ghost" onClick={load}>Try again</Button></Alert>;
  if (!config || !draft) return <Spinner label="Loading the academy configuration…" />;

  const up = (change: (d: AcademyConfig) => void) =>
    setDraft((d) => {
      const n = clone(d!);
      change(n);
      return n;
    });

  const check = async () => {
    setChecking(true);
    setMsg(null);
    try {
      const p = await previewAcademyConfig(settingsOf(draft));
      setPreview(p);
      const wrong = Object.keys(p.errors);
      if (wrong.length) {
        setMsg({ tone: 'danger', text: 'Nothing is saved yet. Fix the settings listed here first.' });
        if (!wrong.some((k) => partOf(k) === part)) setPart(wrong.map(partOf).find(Boolean) ?? part);
      }
      return p;
    } catch (e: any) {
      setMsg({ tone: 'danger', text: e.message });
      return null;
    } finally {
      setChecking(false);
    }
  };

  const doSave = async (p: ConfigPreview) => {
    setSaving(true);
    try {
      // only the levels this Save removes (in use as saved, removed in the draft): never a stale mark
      const erase = toDelete.filter((n) => draft.levels.some((l) => l.number === n && !l.active) && config.levels.some((l) => l.number === n && l.active));
      const eraseTypes = typesToDelete.filter((c) => draft.batch_types.some((b) => b.code === c && b.active === false) && config.batch_types.some((b) => b.code === c && b.active !== false));
      const r = await saveAcademyConfig(settingsOf(draft), config.version, p.needs_confirm ? p.impact_hash : null, reason);
      // then the levels and types marked Delete, one by one (CUST-10: one that something used stays removed, with the reason; a
      // stale version or an answer that never came stops the rest and the settings are read again, so each says what happened)
      const marked: MarkedItem[] = [...erase.map((level) => ({ kind: 'level' as const, level })), ...eraseTypes.map((code) => ({ kind: 'type' as const, code }))];
      const res = await deleteMarked(marked, r.config.version,
        (item, v) => (item.kind === 'level' ? deleteLevel(item.level, v) : deleteBatchType(item.code, v)), () => loadAcademyConfig(true));
      const now = res.config ?? r.config;
      const { deleted: gone, notes: kept } = outcomeText(res.outcomes);
      show(now);
      setPreview(null);
      setReason('');
      setConfirmOpen(false);
      const saved = r.changed.length ? `Saved as version ${now.version}. The engine uses it from the next schedule build.` : 'Nothing changed.';
      const deleted = gone.length ? ` Deleted: ${gone.join(', ')}.` : '';
      setMsg(kept.length ? { tone: 'warning', text: `${saved}${deleted} ${kept.join(' ')}` } : { tone: 'success', text: `${saved}${deleted}` });
    } catch (e: any) {
      setConfirmOpen(false);
      if (e instanceof ApiError && e.code === 'stale') {
        setMsg({ tone: 'warning', text: e.message, stale: true });
      } else if (isUnanswered(e)) {
        // CUST-10: the save may have gone through; the draft stays, and a second Save is refused safely if it did (version check)
        setMsg({ tone: 'warning', text: 'No answer from the server, so it is not sure the save went through. Your changes are still here. Load the settings again to check, or Save again: if the first save went through, the second is refused and nothing is saved twice.', stale: true });
      } else if (e instanceof ApiError && e.code === 'needs_confirm') {
        await check();
        setMsg({ tone: 'warning', text: 'What this change affects has changed since you checked. Look at the list again, then save.' });
      } else setMsg({ tone: 'danger', text: e.message });
    } finally {
      setSaving(false);
    }
  };

  const onSave = async () => {
    const p = preview || (await check());
    if (!p || Object.keys(p.errors).length || p.blocking) return;
    if (p.needs_confirm) setConfirmOpen(true);
    else await doSave(p);
  };

  const errors = Object.entries(preview?.errors || {});
  const card = { draft, up, err: (key: string) => preview?.errors?.[key] || null };

  return (
    <div className="space-y-4 pb-28">
      <Alert tone="info">
        Changes apply from the next schedule build. Classes already published are never moved silently: anything the change would affect is listed
        before you save, and needs your confirmation.
        {canSetUp && <> The academy has no students yet: you can also <Link className="underline" to="/setup">start from a template</Link>.</>}
      </Alert>
      <Tabs<Part> value={part} onChange={setPart} tabs={PARTS.map(([id, label]) => ({ id, label, count: errors.filter(([k]) => partOf(k) === id).length || undefined }))} />

      {part === 'levels' && (
        <LevelsCard {...card} saved={config.levels} version={config.version} dirty={dirty} toDelete={toDelete} onToDelete={setToDelete}
          onDeleted={(c, n) => { show(c); setMsg({ tone: 'success', text: `Level ${n} deleted (version ${c.version}).` }); }} />
      )}
      {part === 'types' && idStart !== null && <IdStartCard value={idStart} onSaved={setIdStart} types={config.batch_types} levels={config.levels} />}
      {part === 'types' && <BatchTypesCard {...card} saved={config.batch_types.map((b) => b.code)} savedActive={config.batch_types.filter((b) => b.active !== false).map((b) => b.code)} idStart={idStart ?? 'CM'}
        version={config.version} dirty={dirty} toDelete={typesToDelete} onToDelete={setTypesToDelete}
        onDeleted={(c, code) => { show(c); setMsg({ tone: 'success', text: `Batch type ${code} deleted (version ${c.version}).` }); }} />}
      {part === 'hours' && <HoursCard {...card} />}
      {part === 'coaches' && <CoachRulesCard {...card} />}
      {part === 'tournaments' && <TournamentsCard {...card} />}
      {part === 'quota' && <QuotaCard {...card} />}
      {part === 'timetable' && <TimetableCard {...card} />}
      {part === 'history' && (
        <ConfigHistory current={config.version} onUse={(v, old) => {
          setDraft(configFromVersion(old, config));
          setMsg({ tone: 'warning', text: `The settings of version ${v} are filled in; nothing is saved yet. Check the changes, then save.` });
        }} />
      )}

      {preview && <ImpactList preview={preview} />}
      {msg && (
        <Alert tone={msg.tone}>
          {msg.text}
          {msg.stale && <Button size="sm" variant="ghost" className="ml-2" onClick={load}>Load the newest version (drops your changes)</Button>}
          {errors.length > 0 && <ul className="mt-1 list-disc pl-5 text-sm">{errors.map(([k, text]) => <li key={k}>{where(k)}: {text}</li>)}</ul>}
        </Alert>
      )}

      {/* Sticky save bar */}
      <div className="fixed bottom-0 inset-x-0 z-30 border-t border-border bg-surface px-4 py-3 md:pl-[calc(var(--cm-sidebar-width)+1rem)]">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center gap-2">
          <span className="text-sm text-fg-muted mr-auto">{dirty ? 'Unsaved changes' : `Version ${config.version}`}</span>
          {dirty && (
            <>
              <Input aria-label="Reason (optional)" placeholder="Reason (optional)" className="max-w-xs" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
              <Button variant="ghost" icon={<RotateCcw className="w-4 h-4" />} onClick={() => (setDraft(clone(config)), setMsg(null))}>Undo changes</Button>
              <Button variant="secondary" loading={checking} onClick={check}>Check changes</Button>
              <Button variant="primary" icon={<Save className="w-4 h-4" />} loading={saving} disabled={!!preview?.blocking} onClick={onSave}>Save</Button>
            </>
          )}
        </div>
      </div>

      <StrictConfirm
        open={confirmOpen}
        title="Confirm the configuration change"
        message="These upcoming classes or batches are affected. Nothing is moved: they appear in the Action Center so you can fix them."
        confirmLabel="Save configuration"
        danger={false}
        busy={saving}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => preview && doSave(preview)}
      >
        {preview && <ImpactList preview={preview} only="confirm" compact />}
      </StrictConfirm>
    </div>
  );
};

/** What this page saves: without the engine rules (they have their own page) and a grand tournament group nobody is in. */
function settingsOf(c: AcademyConfig): AcademyConfig {
  const { updated_at: _u, engine_rules: _r, ...rest } = c;
  const grand = c.tournaments.grand;
  return { ...rest, tournaments: { ...c.tournaments, grand: { ...grand, groups: grand.groups.filter((g) => g.length) } } };
}

/** "Batch types, G" for batch_types.G.size; "Opening hours, Monday" for windows.0. */
export function where(key: string): string {
  const [topic, id] = key.split('.');
  const name = PARTS.find(([p]) => p === PART_OF[topic])?.[1] ?? 'Settings';
  if (topic === 'levels' && id) return `Level ${id}`;
  if (topic === 'batch_types' && id) return `${name}, ${id}`;
  if ((topic === 'windows' || topic === 'hours') && WEEKDAYS[Number(id)] && id) return `${name}, ${WEEKDAYS[Number(id)]}`;
  return name;
}

const ConfigHistory: React.FC<{ current: number; onUse: (version: number, old: AcademyConfig) => void }> = ({ current, onUse }) => {
  const [versions, setVersions] = useState<ConfigVersion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  useEffect(() => {
    listConfigVersions().then(setVersions).catch((e) => setError(e.message));
  }, [current]);
  const use = async (version: number) => {
    setBusy(version);
    setError(null);
    try {
      onUse(version, await getConfigVersion(version));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <Card>
      <CardHeader title="History" icon={<History className="w-4 h-4" />}
        subtitle="Every saved configuration. Use an older one to go back: its settings are filled in for you to check and save. Level names and engine rules stay as they are; levels and batch types added since are hidden." />
      {error && <Alert tone="danger">{error}</Alert>}
      {!versions ? (!error && <Spinner label="Loading the history…" />) : (
        <ul className="divide-y divide-border text-sm">
          {versions.map((v) => (
            <li key={v.version} className="py-2 flex flex-wrap items-center gap-x-3 gap-y-0.5">
              <span className="font-medium">Version {v.version}</span>
              <span className="text-fg-muted">{zoned(v.changed_at, { dateStyle: 'medium', timeStyle: 'short' })} {zoneLabel()}</span>
              <span className="text-fg-muted mr-auto">{v.changed_by_name || 'System'}</span>
              {v.version === current ? <span className="text-xs text-fg-muted">In use</span>
                : <Button size="sm" variant="ghost" loading={busy === v.version} onClick={() => use(v.version)}>Use this version</Button>}
              {v.reason && <span className="w-full text-fg">{v.reason}</span>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
};
