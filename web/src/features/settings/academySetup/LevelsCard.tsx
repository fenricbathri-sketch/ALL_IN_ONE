/**
 * The academy's levels: add, order, isolate, tournaments, remove. Names and topics are edited in Curriculum (one place for a name).
 * Remove = hidden everywhere, old records keep the level (owner 2026-12-22); a removed level is folded under "Removed levels" with
 * Bring back, and Delete for one nothing ever used (the database checks; docs/LEVELS_CUSTOMIZABLE_PLAN_2026-12-22.md).
 */
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, EyeOff, Plus, RotateCcw, Trash2, Undo2, X } from 'lucide-react';
import { Alert, Button, Card, CardHeader, Field, Input, Select, StrictConfirm, Toggle } from '../../../components/ui';
import type { AcademyConfig, LevelConfig } from '../../../../shared/academyConfig';
import { MAX_LEVEL } from '../../../../shared/levels';
import { deleteLevel } from '../../academy/api';
import { Choice, ErrorLine, numOrEmpty, SetupCard, Unused } from './parts';

const NUMBERS = Array.from({ length: MAX_LEVEL }, (_, i) => i + 1);

interface Props extends SetupCard {
  /** The levels as saved (the draft may differ). */
  saved: LevelConfig[];
  /** Settings only (not the wizard): the saved version, whether the draft has unsaved changes, and what to do after a Delete. */
  version?: number;
  dirty?: boolean;
  onDeleted?: (config: AcademyConfig, level: number) => void;
  /** Levels to erase right after the next Save (Delete on a level in use: Save removes it, then it is deleted). */
  toDelete?: number[];
  onToDelete?: (levels: number[]) => void;
}

export const LevelsCard: React.FC<Props> = ({ draft, up, err, wizard, saved, version, dirty, onDeleted, toDelete = [], onToDelete }) => {
  const [name, setName] = useState('');
  const [deleting, setDeleting] = useState<LevelConfig | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const levels = [...draft.levels].sort((a, b) => a.sort_order - b.sort_order || a.number - b.number);
  const savedLevel = (n: number) => saved.find((l) => l.number === n);
  /** Removed and saved so: folded, with Bring back and Delete. */
  const isRemoved = (l: LevelConfig) => !l.active && savedLevel(l.number)?.active === false;
  /** The list: the levels in use, one switched to Removed until it is saved, and a new one not saved yet. The wizard folds what the
   *  academy does not use. */
  const shown = wizard ? levels.filter((l) => l.active) : levels.filter((l) => !isRemoved(l));
  const removed = wizard ? [] : levels.filter(isRemoved);
  /** The wizard uses a level that is not used before it makes a new one. */
  const spare = wizard ? [...levels].sort((a, b) => a.number - b.number).find((l) => !l.active) : undefined;
  const highest = Math.max(0, ...draft.levels.map((l) => l.number));
  const free = spare?.number ?? NUMBERS.find((n) => n > highest) ?? NUMBERS.find((n) => !draft.levels.some((l) => l.number === n));
  const edit = (n: number, change: (l: LevelConfig) => void) => up((d) => change(d.levels.find((l) => l.number === n)!));
  /** Two shown levels change places; a removed level keeps its own place, so its neighbours never become neighbours (engine). The
   *  whole list gets its places again, so two levels never share one. */
  const move = (at: number, by: number) => up((d) => {
    const order = levels.map((l) => l.number);
    const x = order.indexOf(shown[at].number), y = order.indexOf(shown[at + by].number);
    [order[x], order[y]] = [order[y], order[x]];
    for (const l of d.levels) l.sort_order = order.indexOf(l.number) + 1;
  });
  /** Settings: the buttons of a row. Remove = hidden (old records keep it); Delete = removed by Save, then erased if nothing used it. */
  const setUse = (n: number, on: boolean, erase = false) => {
    edit(n, (x) => void (x.active = on));
    onToDelete?.(erase ? [...toDelete.filter((x) => x !== n), n] : toDelete.filter((x) => x !== n));
  };
  /** A level added but not saved yet goes away at once. */
  const cancelNew = (n: number) => up((d) => void (d.levels = d.levels.filter((x) => x.number !== n)));
  const remove = async () => {
    if (!deleting || version === undefined) return;
    setBusy(true);
    setDeleteError(null);
    try {
      const c = await deleteLevel(deleting.number, version);
      onDeleted?.(c, deleting.number);
      setDeleting(null);
    } catch (e) {
      setDeleteError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const add = () => {
    if (!free || !name.trim()) return;
    if (spare) {
      up((d) => {
        Object.assign(d.levels.find((l) => l.number === free)!, { name: name.trim(), short_code: '', rating_min: null, rating_max: null, isolated: false, active: true });
        const order = [...levels.filter((l) => l.active).map((l) => l.number), free, ...levels.filter((l) => !l.active && l.number !== free).map((l) => l.number)];
        for (const l of d.levels) l.sort_order = order.indexOf(l.number) + 1;
      });
    } else up((d) => void d.levels.push({
      number: free, name: name.trim(), sort_order: Math.max(0, ...d.levels.map((l) => l.sort_order)) + 1,
      isolated: false, tournament_day: 'none', tournament_group: null, active: true,
    }));
    setName('');
  };
  return (
    <Card>
      <CardHeader title="Levels"
        subtitle={wizard ? 'In the order a student climbs them. The topics of each level are in Curriculum.' : <>In the order a student climbs them. Rename a level or edit its topics in <Link className="underline" to="/curriculum">Curriculum</Link>. <b>Remove</b> hides a level on every screen (old records keep it); <b>Delete</b> also erases it when nothing ever used it. Both happen when you save.</>} />
      {err('levels') && <Alert tone="danger">{err('levels')}</Alert>}
      {draft.basics && (
        <div className="mb-3">
          <Choice label="How a level is shown" value={draft.basics.level_display} onChange={(v) => up((d) => void (d.basics!.level_display = v))}
            options={[{ id: 'number', name: 'By number', text: 'Level 3, with the name beside it where there is room.' }, { id: 'name', name: 'By name', text: 'Only the name. Messages the engine writes still say Level 3.' }]} />
          <ErrorLine>{err('basics.level_display')}</ErrorLine>
        </div>
      )}
      <ul className="divide-y divide-border">
        {shown.map((l, i) => (
          <li key={l.number} className="py-2 flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="flex">
              <Button size="icon" variant="ghost" aria-label={`Move ${l.name} up`} disabled={i === 0} icon={<ArrowUp className="w-4 h-4" />} onClick={() => move(i, -1)} />
              <Button size="icon" variant="ghost" aria-label={`Move ${l.name} down`} disabled={i === shown.length - 1} icon={<ArrowDown className="w-4 h-4" />} onClick={() => move(i, 1)} />
            </span>
            <span className="min-w-40 flex-1 text-sm">
              <span className="font-medium">Level {l.number}</span>{wizard ? (
                <Input aria-label={`Name of Level ${l.number}`} className="mt-1" maxLength={80} placeholder="Enter a level name" value={l.name} onChange={(e) => edit(l.number, (x) => void (x.name = e.target.value))} />
              ) : <> · {l.name}{!savedLevel(l.number) && <span className="text-fg-muted"> (new)</span>}
                {savedLevel(l.number) && !savedLevel(l.number)!.active && <span className="text-fg-muted"> (brought back, save to use it)</span>}
                {!l.active && <span className="text-warning-800"> ({toDelete.includes(l.number) ? 'deleted' : 'removed'} when you save)</span>}</>}
            </span>
            {!wizard && (
              <span className="flex gap-1">
                {!savedLevel(l.number) ? (
                  <Button size="sm" variant="ghost" icon={<X className="w-4 h-4" />} onClick={() => cancelNew(l.number)}>Cancel</Button>
                ) : !savedLevel(l.number)!.active ? (
                  // brought back, not saved yet: only Undo (a Delete here would leave a pending erase for a later, unrelated Save)
                  <Button size="sm" variant="ghost" icon={<Undo2 className="w-4 h-4" />} onClick={() => setUse(l.number, false)}>Undo</Button>
                ) : l.active ? (
                  <>
                    <Button size="sm" variant="secondary" icon={<EyeOff className="w-4 h-4" />} title="Hidden on every screen; old records keep it" onClick={() => setUse(l.number, false)}>Remove</Button>
                    <Button size="sm" variant="ghost" className="text-danger-700" icon={<Trash2 className="w-4 h-4" />} title="Save removes it, then it is erased if nothing ever used it" onClick={() => setUse(l.number, false, true)}>Delete</Button>
                  </>
                ) : (
                  <Button size="sm" variant="ghost" icon={<Undo2 className="w-4 h-4" />} onClick={() => setUse(l.number, true)}>Undo</Button>
                )}
              </span>
            )}
            <Toggle checked={l.isolated} onChange={(v) => edit(l.number, (x) => void (x.isolated = v))} label={<span className="text-xs font-normal">Never mixes with other levels</span>} />
            <Select aria-label={`Level ${l.number} tournaments`} className="w-52" value={l.tournament_day}
              onChange={(e) => edit(l.number, (x) => void (x.tournament_day = e.target.value as LevelConfig['tournament_day']))}>
              <option value="none">No Sunday tournaments</option>
              <option value="sunday">Plays Sunday tournaments</option>
            </Select>
            <Input aria-label={`Level ${l.number} tournament group`} type="number" min={1} max={20} placeholder="Group" className="w-24"
              value={l.tournament_group ?? ''} disabled={l.tournament_day === 'none'} onChange={(e) => edit(l.number, (x) => void (x.tournament_group = numOrEmpty(e.target.value)))} />
            <Input aria-label={`Level ${l.number} short name`} className="w-20" maxLength={6} placeholder={`L${l.number}`} title="Short name in narrow tables"
              value={l.short_code === `L${l.number}` ? '' : l.short_code ?? ''} onChange={(e) => edit(l.number, (x) => void (x.short_code = e.target.value.trim()))} />
            <span className="flex items-center gap-1 text-xs text-fg-muted" title="The student form suggests this level for a rating in the range">
              Rating
              {(['rating_min', 'rating_max'] as const).map((k) => (
                <Input key={k} aria-label={`Level ${l.number} ${k === 'rating_min' ? 'lowest' : 'highest'} rating`} type="number" min={0} max={3500} className="w-20" placeholder={k === 'rating_min' ? 'from' : 'to'}
                  value={l[k] ?? ''} onChange={(e) => edit(l.number, (x) => void (x[k] = numOrEmpty(e.target.value)))} />
              ))}
            </span>
            {wizard && <Toggle checked={l.active} onChange={(v) => edit(l.number, (x) => void (x.active = v))} label={<span className="text-xs font-normal">In use</span>} />}
            {['number', 'name', 'sort_order', 'tournament_day', 'tournament_group', 'short_code', 'rating', 'rating_min', 'rating_max'].map((k) => <ErrorLine key={k}>{err(`levels.${l.number}.${k}`)}</ErrorLine>)}
          </li>
        ))}
      </ul>
      {wizard && (
        <Unused count={levels.filter((l) => !l.active).length} what="levels">
          {levels.filter((l) => !l.active).map((l) => (
            <Toggle key={l.number} checked={false} onChange={() => edit(l.number, (x) => void (x.active = true))} label={<span className="text-xs font-normal">Use Level {l.number} · {l.name}</span>} />
          ))}
        </Unused>
      )}
      {removed.length > 0 && (
        <details className="mt-3" data-removed-levels>
          <summary className="py-1 text-xs text-fg-muted cursor-pointer">Removed levels: {removed.length}</summary>
          <p className="mt-1 text-xs text-fg-muted">Hidden on every screen; old classes, reports and students who left keep the name. Delete works only for a level nothing ever used{dirty ? ': save or undo your changes first' : ''}.</p>
          <ul className="mt-2 divide-y divide-border">
            {removed.map((l) => (
              <li key={l.number} className="py-2 flex flex-wrap items-center gap-2 text-sm">
                <span className="min-w-40 flex-1"><span className="font-medium">Level {l.number}</span> · {l.name}</span>
                <Button size="sm" variant="secondary" icon={<RotateCcw className="w-4 h-4" />} onClick={() => setUse(l.number, true)}>Bring back</Button>
                {version !== undefined && (
                  <Button size="sm" variant="ghost" icon={<Trash2 className="w-4 h-4" />} disabled={dirty || busy}
                    title={dirty ? 'Save or undo your changes first' : undefined} onClick={() => { setDeleteError(null); setDeleting(l); }}>Delete</Button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
      <StrictConfirm open={!!deleting} danger busy={busy} title={deleting ? `Delete Level ${deleting.number}?` : 'Delete the level?'} confirmLabel="Delete the level"
        message={<>Level {deleting?.number} · {deleting?.name} and its topics are erased. This works only when no student, class, report or record ever had it; otherwise it stays removed.</>}
        onConfirm={remove} onClose={() => !busy && setDeleting(null)}>
        {deleteError && <Alert tone="danger">{deleteError}</Alert>}
      </StrictConfirm>
      <p className="text-xs text-fg-muted mt-2">Levels with the same tournament group number play together. Empty means a level plays alone.</p>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <Field label={free ? `Name of the new Level ${free}` : 'There is no room for another level'} htmlFor="ac-new-level" className="w-64">
          <Input id="ac-new-level" value={name} maxLength={80} disabled={!free} placeholder="Enter a level name" onChange={(e) => setName(e.target.value)} />
        </Field>
        <Button variant="secondary" icon={<Plus className="w-4 h-4" />} disabled={!free || !name.trim()} onClick={add}>Add level</Button>
      </div>
    </Card>
  );
};
