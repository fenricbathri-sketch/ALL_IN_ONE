/** The academy's levels: add, order, isolate, tournaments, hide. Names and topics are edited in Curriculum (one place for a name). */
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, Plus } from 'lucide-react';
import { Alert, Button, Card, CardHeader, Field, Input, Select, Toggle } from '../../../components/ui';
import type { LevelConfig } from '../../../../shared/academyConfig';
import { MAX_LEVEL } from '../../../../shared/levels';
import { Choice, ErrorLine, numOrEmpty, SetupCard, Unused } from './parts';

const NUMBERS = Array.from({ length: MAX_LEVEL }, (_, i) => i + 1);

export const LevelsCard: React.FC<SetupCard & { saved: number[] }> = ({ draft, up, err, wizard, saved }) => {
  const [name, setName] = useState('');
  const levels = [...draft.levels].sort((a, b) => a.sort_order - b.sort_order || a.number - b.number);
  /** The wizard uses a level that is not used before it makes a new one. */
  const spare = wizard ? [...levels].sort((a, b) => a.number - b.number).find((l) => !l.active) : undefined;
  const highest = Math.max(0, ...draft.levels.map((l) => l.number));
  const free = spare?.number ?? NUMBERS.find((n) => n > highest) ?? NUMBERS.find((n) => !draft.levels.some((l) => l.number === n));
  const edit = (n: number, change: (l: LevelConfig) => void) => up((d) => change(d.levels.find((l) => l.number === n)!));
  /** The whole list gets its places again, so two levels never share one. */
  const move = (at: number, by: number) => up((d) => {
    const order = levels.map((l) => l.number);
    [order[at], order[at + by]] = [order[at + by], order[at]];
    for (const l of d.levels) l.sort_order = order.indexOf(l.number) + 1;
  });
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
        subtitle={wizard ? 'In the order a student climbs them. The topics of each level are in Curriculum.' : <>In the order a student climbs them. Rename a level or edit its topics in <Link className="underline" to="/curriculum">Curriculum</Link>. A level that is no longer used is hidden, never deleted: old records keep it.</>} />
      {err('levels') && <Alert tone="danger">{err('levels')}</Alert>}
      {draft.basics && (
        <div className="mb-3">
          <Choice label="How a level is shown" value={draft.basics.level_display} onChange={(v) => up((d) => void (d.basics!.level_display = v))}
            options={[{ id: 'number', name: 'By number', text: 'Level 3, with the name beside it where there is room.' }, { id: 'name', name: 'By name', text: 'Only the name. Messages the engine writes still say Level 3.' }]} />
          <ErrorLine>{err('basics.level_display')}</ErrorLine>
        </div>
      )}
      <ul className="divide-y divide-border">
        {levels.map((l, i) => ({ l, i })).filter(({ l }) => !wizard || l.active).map(({ l, i }) => (
          <li key={l.number} className="py-2 flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="flex">
              <Button size="icon" variant="ghost" aria-label={`Move ${l.name} up`} disabled={i === 0} icon={<ArrowUp className="w-4 h-4" />} onClick={() => move(i, -1)} />
              <Button size="icon" variant="ghost" aria-label={`Move ${l.name} down`} disabled={i === levels.length - 1 || (wizard && !levels[i + 1].active)} icon={<ArrowDown className="w-4 h-4" />} onClick={() => move(i, 1)} />
            </span>
            <span className="min-w-40 flex-1 text-sm">
              <span className="font-medium">Level {l.number}</span>{wizard ? (
                <Input aria-label={`Name of Level ${l.number}`} className="mt-1" maxLength={80} placeholder="Enter a level name" value={l.name} onChange={(e) => edit(l.number, (x) => void (x.name = e.target.value))} />
              ) : <> · {l.name}{!saved.includes(l.number) && <span className="text-fg-muted"> (new)</span>}</>}
            </span>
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
            <Toggle checked={l.active} onChange={(v) => edit(l.number, (x) => void (x.active = v))} label={<span className="text-xs font-normal">{l.active ? 'In use' : 'Hidden'}</span>} />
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
