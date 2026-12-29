/**
 * Coaches → Priority (MASTER_ENGINEERING_PROMPT Part B2 §5): who may teach each level and in what order — the one list
 * the engine ranks coaches by. Every change is one audited transaction on the server (coach_priority_op): move up / down
 * or to a place, add a coach (last by default; coordinators and inactive coaches are refused), remove (classes are never
 * touched: the coach's future classes of that level are listed for review and appear in the Action Center), and a tier
 * per level (PRIMARY first, LAST_RESORT last; the rank stays). Behind the Settings PIN, as the editor it replaces.
 * Owner rule 2026-12-13: a change only affects NEW placements; existing classes keep their coach.
 * "Coach left" (coach_depart): off every list, coaching off, history kept, future classes listed for review.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowLeft, ArrowUp, ListOrdered, LogOut, Plus, X } from 'lucide-react';
import { Alert, Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Select, Skeleton } from '../components/ui';
import { LockGate, useLockGate } from '../features/locks/LockGate';
import { apiFetch } from '../lib/api';
import { didNotArrive } from '../lib/reads';
import { useLiveVersion } from '../lib/useLiveVersion';
import { displayCoachName } from '../../shared/names';
import { levelTitle } from '../../shared/levels';
import { resetCoachCache, useCoaches } from '../features/schedule/lookups';
import { askConfirm, toast } from '../components/ui';

type Tier = 'PRIMARY' | 'NORMAL' | 'LAST_RESORT';
interface Entry {
  profile_id: string; full_name: string; name_keep_exact: boolean; rank: number; tier_override: Tier | null;
  default_tier: Tier; effective_tier: Tier; effective_rank: number; active: boolean;
}
interface LevelRow { level: number; name: string; coaches: Entry[] }
interface Flagged { session_id: string; date: string; start_time: string; batch: string | null; issue: string }

const TIER_LABEL: Record<Tier, string> = { PRIMARY: 'Primary', NORMAL: 'Normal', LAST_RESORT: 'Last resort' };

export const CoachPriorityPage: React.FC = () => (
  <>
    <PageHeader
      title="Coach priority"
      icon={<ListOrdered className="w-5 h-5" />}
      description="Who may teach each level, first choice first. A change only affects new students' placements; existing classes keep their coach."
      actions={<Link to="/coaches" className="text-xs text-primary-700 hover:underline inline-flex items-center gap-1"><ArrowLeft className="w-3.5 h-3.5" /> Coaches</Link>}
    />
    <LockGate page="settings">
      <PriorityBody />
    </LockGate>
  </>
);

const PriorityBody: React.FC = () => {
  const { handleLockError } = useLockGate();
  const [levels, setLevels] = useState<LevelRow[] | null>(null);
  const [tiersReady, setTiersReady] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState<LevelRow | null>(null);
  const [flagged, setFlagged] = useState<{ level: number | null; levelName?: string; who: string; items: Flagged[] } | null>(null);
  const [departing, setDeparting] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await apiFetch<{ levels: LevelRow[]; tiers_ready: boolean }>('/api/coach-priority');
      setLevels(r.levels);
      setTiersReady(r.tiers_ready);
      setError('');
    } catch (e) {
      if (!handleLockError(e)) setError((e as Error).message);
      setLevels((x) => (didNotArrive(e) && x) || []);
    }
  }, [handleLockError]);
  useEffect(() => {
    void load();
  }, [load]);
  useLiveVersion(() => void load(), ['config', 'accounts']);

  const run = async (level: number, body: Record<string, unknown>, done?: string) => {
    setBusy(true);
    try {
      const r = await apiFetch<{ changed: boolean; flagged: Flagged[] }>(`/api/coach-priority/${level}/op`, { method: 'POST', body });
      if (done && r.changed) toast.show(done);
      await load();
      return r;
    } catch (e) {
      if (!handleLockError(e)) toast.show((e as Error).message, { tone: 'danger' });
      return null;
    } finally {
      setBusy(false);
    }
  };

  if (levels === null) return <Card><Skeleton lines={8} /></Card>;
  return (
    <div className="space-y-4">
      {error && <Alert tone="danger">{error}</Alert>}
      {!tiersReady && <Alert tone="info">Tiers need the database update 20261231110000_coach_priority_table. Moving, adding and removing work now.</Alert>}
      {levels.length === 0 ? (
        <Card><EmptyState title="No levels" message="Turn levels on in Settings → Academy configuration." /></Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {levels.map((l) => (
            <Card key={l.level} padded={false} className="overflow-hidden">
              <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-border bg-surface-muted">
                <h2 className="text-sm font-semibold text-fg">{levelTitle(l.level, l.name)}</h2>
                <Button size="sm" variant="secondary" icon={<Plus className="w-3.5 h-3.5" />} disabled={busy} onClick={() => setAdding(l)}>Add coach</Button>
              </div>
              {l.coaches.length === 0 ? (
                <p className="px-4 py-3 text-sm text-warning-700">No coach is listed: new students of this level cannot be placed.</p>
              ) : (
                <ol className="divide-y divide-border">
                  {l.coaches.map((c, i) => {
                    const name = displayCoachName(c.full_name, c.name_keep_exact);
                    return (
                      <li key={c.profile_id} className="flex flex-wrap items-center gap-2 px-4 py-2 text-sm">
                        <span className="w-6 text-right tabular-nums text-fg-muted">{c.rank}</span>
                        <span className="flex-1 min-w-0 sm:min-w-[6rem] font-medium text-fg break-words">
                          {name}
                          {!c.active && <Badge className="ml-1.5">inactive</Badge>}
                          {tiersReady && c.effective_rank !== c.rank && <span className="ml-1.5 text-xs text-fg-muted">(engine order {c.effective_rank})</span>}
                        </span>
                        {tiersReady && (
                          <Select
                            aria-label={`Tier of ${name} for ${l.name}`}
                            className="order-last w-full sm:order-none sm:w-auto text-xs"
                            value={c.tier_override || ''}
                            disabled={busy}
                            onChange={(e) => void run(l.level, { op: 'tier', profile_id: c.profile_id, tier: e.target.value || null }, 'Tier saved.')}
                          >
                            <option value="">Default ({TIER_LABEL[c.default_tier]})</option>
                            {(Object.keys(TIER_LABEL) as Tier[]).map((t) => <option key={t} value={t}>{TIER_LABEL[t]}</option>)}
                          </Select>
                        )}
                        <Button size="icon" variant="ghost" aria-label={`Move ${name} up`} disabled={busy || i === 0}
                          onClick={() => void run(l.level, { op: 'move', profile_id: c.profile_id, direction: 'up' })}><ArrowUp className="w-4 h-4" /></Button>
                        <Button size="icon" variant="ghost" aria-label={`Move ${name} down`} disabled={busy || i === l.coaches.length - 1}
                          onClick={() => void run(l.level, { op: 'move', profile_id: c.profile_id, direction: 'down' })}><ArrowDown className="w-4 h-4" /></Button>
                        <Button size="icon" variant="ghost" aria-label={`Remove ${name} from ${l.name}`} disabled={busy}
                          onClick={async () => {
                            if (!(await askConfirm({ title: `Remove ${name} from ${l.name}?`, message: 'Their classes stay as they are; future ones are listed for review.', confirmLabel: 'Remove' }))) return;
                            const r = await run(l.level, { op: 'remove', profile_id: c.profile_id }, `${name} removed from ${levelTitle(l.level, l.name)}.`);
                            if (r && r.flagged.length) setFlagged({ level: l.level, levelName: levelTitle(l.level, l.name), who: name, items: r.flagged });
                          }}><X className="w-4 h-4" /></Button>
                      </li>
                    );
                  })}
                </ol>
              )}
            </Card>
          ))}
        </div>
      )}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-fg">A coach has left the academy</h2>
            <p className="text-xs text-fg-muted">Takes the coach off every level list and turns coaching off. Past classes, attendance and history stay; future classes are kept and listed for review.</p>
          </div>
          <Button variant="secondary" icon={<LogOut className="w-4 h-4" />} disabled={busy || !tiersReady} onClick={() => setDeparting(true)}>Coach left</Button>
        </div>
        {!tiersReady && <p className="mt-2 text-xs text-fg-muted">Available after the database update 20261231110000_coach_priority_table.</p>}
      </Card>
      {departing && (
        <DepartCoach busy={busy} onClose={() => setDeparting(false)}
          onDepart={async (profile, name, reason) => {
            setBusy(true);
            try {
              const r = await apiFetch<{ changed: boolean; flagged: Flagged[] }>(`/api/coaches/${profile}/depart`, { method: 'POST', body: { reason } });
              toast.show(r.changed ? `${name} marked as left.` : `${name} had already left.`);
              resetCoachCache();
              setDeparting(false);
              await load();
              if (r.flagged.length) setFlagged({ level: null, who: name, items: r.flagged });
            } catch (e) {
              if (!handleLockError(e)) toast.show((e as Error).message, { tone: 'danger' });
            } finally {
              setBusy(false);
            }
          }} />
      )}
      {adding && (
        <AddCoach level={adding} busy={busy} onClose={() => setAdding(null)}
          onAdd={async (profile, position) => {
            const r = await run(adding.level, { op: 'add', profile_id: profile, position }, 'Coach added.');
            if (r) setAdding(null);
          }} />
      )}
      {flagged && (
        <Modal open onClose={() => setFlagged(null)} title={`${flagged.who}: classes to review`}
          footer={<><Link to="/schedule/attention" className="text-sm text-primary-700 underline mr-auto">Open the Action Center</Link><Button onClick={() => setFlagged(null)}>Done</Button></>}>
          {flagged.level === null ? (
            <p className="text-sm text-fg-muted mb-2">No class was changed. These future classes are still with {flagged.who}, who has left. After the next engine run the Action Center lists them under Fix now with suggested coaches; move each one through the Daily Planner.</p>
          ) : (
            <p className="text-sm text-fg-muted mb-2">Nothing was changed. These future {flagged.levelName} classes are still with {flagged.who}, who is no longer listed for the level. After the next engine run the Action Center lists them under Decisions with suggested listed coaches: keep them, add the coach back, or move each one.</p>
          )}
          <ul className="text-sm space-y-1">
            {flagged.items.map((f) => <li key={f.session_id}>{f.date} {f.start_time} · {f.batch || 'class'}</li>)}
          </ul>
        </Modal>
      )}
    </div>
  );
};

const DepartCoach: React.FC<{ busy: boolean; onClose: () => void; onDepart: (profile: string, name: string, reason: string) => void }> = ({ busy, onClose, onDepart }) => {
  const coaches = useCoaches().filter((c) => c.active);
  const [pick, setPick] = useState('');
  const [reason, setReason] = useState('');
  const [sure, setSure] = useState(false);
  const chosen = coaches.find((c) => c.profile_id === pick);
  const name = chosen ? displayCoachName(chosen.full_name, chosen.name_keep_exact) : '';
  return (
    <Modal open onClose={onClose} title="A coach has left"
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="danger" disabled={!pick || !sure || busy} onClick={() => onDepart(pick, name, reason)}>Mark as left</Button></>}>
      <div className="space-y-3">
        <Select aria-label="Coach" value={pick} onChange={(e) => { setPick(e.target.value); setSure(false); }}>
          <option value="">Choose a coach</option>
          {coaches.map((c) => <option key={c.profile_id} value={c.profile_id}>{displayCoachName(c.full_name, c.name_keep_exact)}</option>)}
        </Select>
        <Field label="Reason (optional)" htmlFor="depart-reason"><Input id="depart-reason" maxLength={300} value={reason} placeholder="Enter a short reason" onChange={(e) => setReason(e.target.value)} /></Field>
        {pick && (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5" checked={sure} onChange={(e) => setSure(e.target.checked)} />
            <span>{name} is taken off every level list and coaching is turned off. Their sign-in is not changed (Accounts can deactivate it). Turning coaching back on later needs the levels added again.</span>
          </label>
        )}
      </div>
    </Modal>
  );
};

const AddCoach: React.FC<{ level: LevelRow; busy: boolean; onClose: () => void; onAdd: (profile: string, position: number | null) => void }> = ({ level, busy, onClose, onAdd }) => {
  const coaches = useCoaches();
  const listed = new Set(level.coaches.map((c) => c.profile_id));
  const options = coaches.filter((c) => c.active && !listed.has(c.profile_id));
  const [pick, setPick] = useState('');
  const [place, setPlace] = useState('');
  return (
    <Modal open onClose={onClose} title={`Add a coach to ${levelTitle(level.level, level.name)}`}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={!pick || busy} onClick={() => onAdd(pick, place ? Number(place) : null)}>Add</Button></>}>
      {options.length === 0 ? (
        <p className="text-sm text-fg-muted">Every active coach is already listed for this level.</p>
      ) : (
        <div className="space-y-3">
          <Select aria-label="Coach" value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">Choose a coach</option>
            {options.map((c) => <option key={c.profile_id} value={c.profile_id}>{displayCoachName(c.full_name, c.name_keep_exact)}</option>)}
          </Select>
          <Select aria-label="Place" value={place} onChange={(e) => setPlace(e.target.value)}>
            <option value="">Last (place {level.coaches.length + 1})</option>
            {level.coaches.map((_, i) => <option key={i} value={i + 1}>Place {i + 1}</option>)}
          </Select>
          <p className="text-xs text-fg-muted">Coordinators run tournaments only and cannot be listed.</p>
        </div>
      )}
    </Modal>
  );
};
