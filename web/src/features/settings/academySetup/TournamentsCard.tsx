/** Tournaments: the master switch, the regular ones on Sunday, the grand one of the month. */
import React from 'react';
import { Plus, X } from 'lucide-react';
import { Button, Card, CardHeader, Field, Input, Select, Toggle } from '../../../components/ui';
import { PersonPicker } from '../../../components/people/PersonPicker';
import { AcademyConfig, WEEKDAYS } from '../../../../shared/academyConfig';
import { levelCode, levelSpan } from '../../../../shared/levels';
import { Chips, Choice, ErrorLine, num, numOrEmpty, SetupCard, TimeInput } from './parts';

const PLACES = ['First', 'Second', 'Third', 'Fourth', 'Last'];

export const TournamentsCard: React.FC<SetupCard> = ({ draft, up, err }) => {
  const t = draft.tournaments;
  const set = (change: Partial<AcademyConfig['tournaments']>) => up((d) => void Object.assign(d.tournaments, change));
  const grand = (change: (g: AcademyConfig['tournaments']['grand']) => void) => up((d) => change(d.tournaments.grand));
  const groups = t.grand.groups.filter((g) => g.length);
  // CUST-07: the preview follows the draft's own level order (not the saved one)
  const draftOrder = [...draft.levels].sort((a, b) => (a.sort_order ?? a.number) - (b.sort_order ?? b.number) || a.number - b.number).map((l) => l.number);
  return (
    <Card>
      <CardHeader title="Tournaments" subtitle="Regular tournaments are always on Sunday. A tournament on another day is added by hand." />
      <Toggle checked={t.enabled !== false} onChange={(v) => set({ enabled: v })} label="The academy has tournaments" description="Off: none are planned and none can be added. Planned ones stay listed." />
      <ErrorLine>{err('tournaments.enabled') || err('tournaments.sunday_enabled')}</ErrorLine>
      {t.enabled !== false && (
        <div className="mt-4 space-y-4">
          <fieldset className="rounded-md border border-border p-3 space-y-3">
            <legend className="px-1 text-xs font-medium">Sunday tournaments</legend>
            <Toggle checked={t.sunday_enabled !== false} onChange={(v) => set({ sunday_enabled: v })} label="Regular tournaments on Sunday" description="Off: you can still add a tournament by hand, on any day." />
            {t.sunday_enabled !== false && (
              <>
                <Choice label="Who plans them" value={t.mode} onChange={(v) => set({ mode: v })} options={[
                  { id: 'automatic', name: 'Automatic', text: 'The engine places every student who plays in their level’s tournament, run by that level’s coach.' },
                  { id: 'manual', name: 'Manual', text: 'You create them yourself, on any date, for chosen levels and batch types.' },
                ]} />
                <ErrorLine>{err('tournaments.mode')}</ErrorLine>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Start times" hint="Inside Sunday's opening hours." error={err('tournaments.sunday_slots')}>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {t.sunday_slots.map((at, i) => (
                        <span key={i} className="inline-flex items-center gap-1">
                          <TimeInput label={`Sunday tournament time ${i + 1}`} value={at} onChange={(v) => up((d) => void (d.tournaments.sunday_slots[i] = v))} />
                          <button type="button" aria-label={`Remove time ${i + 1}`} className="p-1 text-fg-muted hover:text-fg cursor-pointer" onClick={() => up((d) => void d.tournaments.sunday_slots.splice(i, 1))}><X className="w-4 h-4" /></button>
                        </span>
                      ))}
                      <Button size="sm" variant="ghost" icon={<Plus className="w-3.5 h-3.5" />} onClick={() => up((d) => void d.tournaments.sunday_slots.push('10:00'))}>Time</Button>
                    </div>
                  </Field>
                  <Field label="Most tournaments per student a month" hint="Empty = no limit (every Sunday)" error={err('tournaments.per_student_per_month')}>
                    <Input type="number" min={1} max={10} className="w-28" value={t.per_student_per_month ?? ''} onChange={(e) => set({ per_student_per_month: numOrEmpty(e.target.value) })} />
                  </Field>
                </div>
              </>
            )}
          </fieldset>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Players per tournament" hint="Most players empty = no limit" error={err('tournaments.size')}>
              <div className="flex items-center gap-2">
                <Input aria-label="Fewest players" type="number" min={2} max={100} className="w-24" value={t.min_size} onChange={(e) => set({ min_size: num(e.target.value) })} />
                <span className="text-fg-muted text-sm">to</span>
                <Input aria-label="Most players" type="number" min={2} max={100} className="w-24" placeholder="No limit" value={t.max_size ?? ''} onChange={(e) => set({ max_size: numOrEmpty(e.target.value) })} />
              </div>
            </Field>
            <Field label="Batch types that play" error={err('tournaments.batch_types')}>
              <Chips<string> label="Batch types that play" value={t.batch_types} onChange={(v) => set({ batch_types: v })}
                options={draft.batch_types.filter((b) => b.active !== false).map((b) => ({ id: b.code, name: b.name || b.code }))} />
            </Field>
            <Field label="Coordinator (optional)" hint="Any coach may run a tournament: the one with the fewest classes of the month takes it." error={err('tournaments.coordinator')}>
              <PersonPicker kind="coach" value={t.coordinator_profile_id} onChange={(id) => set({ coordinator_profile_id: id })} placeholder="No coordinator" />
            </Field>
          </div>
          <fieldset className="rounded-md border border-border p-3 space-y-3">
            <legend className="px-1 text-xs font-medium">Grand tournament</legend>
            <Toggle checked={t.grand.enabled} onChange={(v) => grand((g) => void (g.enabled = v))} label="One grand tournament a month"
              description={`${groups.length ? `Levels ${groups.map((g) => levelSpan(g, draftOrder)).join(' and ')} together. ` : ''}It is extra: nobody uses a class of the month for it. You add it on Schedule → Tournaments.`} />
            {t.grand.enabled && (
              <>
                <div className="flex items-center gap-2">
                  <TimeInput label="Grand tournament starts" value={t.grand.starts} onChange={(v) => grand((g) => void (g.starts = v))} />
                  <span className="text-fg-muted text-sm">to</span>
                  <TimeInput label="Grand tournament ends" value={t.grand.ends} onChange={(v) => grand((g) => void (g.ends = v))} />
                </div>
                <Field label="Usual date" htmlFor="ac-grand-date" className="max-w-xs" hint="The date the form suggests. You can always pick another one.">
                  <Select id="ac-grand-date" value={t.grand.date_rule ?? 'by_hand'} onChange={(e) => grand((g) => void (g.date_rule = e.target.value))}>
                    <option value="by_hand">No usual date</option>
                    {PLACES.flatMap((p) => WEEKDAYS.map((d) => <option key={p + d} value={`${p.toLowerCase()}_${d.toLowerCase()}`}>{p} {d} of the month</option>))}
                  </Select>
                </Field>
                {t.grand.groups.map((levels, i) => (
                  <div key={i} className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium w-16">Group {i + 1}</span>
                    <Chips<number> label={`Grand tournament group ${i + 1}`} value={levels} onChange={(v) => grand((g) => void (g.groups[i] = v.sort((a, b) => a - b)))}
                      options={draft.levels.filter((l) => l.active).map((l) => ({ id: l.number, name: levelCode(l.number) }))} />
                    <Button size="sm" variant="ghost" icon={<X className="w-4 h-4" />} onClick={() => grand((g) => void g.groups.splice(i, 1))}>Remove</Button>
                  </div>
                ))}
                <Button size="sm" variant="ghost" icon={<Plus className="w-4 h-4" />} onClick={() => grand((g) => void g.groups.push([]))}>Add a group of levels</Button>
              </>
            )}
            <ErrorLine>{err('tournaments.grand') || err('tournaments.grand_date')}</ErrorLine>
          </fieldset>
        </div>
      )}
    </Card>
  );
};
