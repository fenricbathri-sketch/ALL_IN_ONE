/**
 * Edit / move / new class (M2.13–M2.17): one drawer. Date, time (the academy's start times), coach (qualified for the
 * level; the current coach marked), level, batch type with its capacity, and the roster (students picked by ID, ranked
 * suggestions with notes). "Check rules" shows the rule problems; nothing is saved unchecked.
 * Class kind (owner 2026-12-23, docs/features/15): a new class asks "Regular class or Tournament?" on every day (Tournament
 * by default on a Sunday). A tournament has no seat limit, is extra (never uses a class of the month), and a student of
 * another level needs the admin's reason (the rule check asks for it: "Tournament Across Levels"). Any coach may run it; the one
 * with the fewest classes of the month is suggested (owner 2026-12-24).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { useEngine } from './useEngine';
import { Alert, Badge, Button, Drawer, Field, Input, Select, cx, toast } from '../../components/ui';
import { PersonPicker } from '../../components/people/PersonPicker';
import type { PersonOption } from '../people/api';
import { engine, EngineClass } from './engineApi';
import { addStudentProposal, cancelProposal, Checked, checkChange, editSteps, mergeChecks, newClassProposal, Proposal, saveChange } from './changes';
import { Override, RuleProblems } from './RuleProblems';
import { useBatchTypes } from '../academy/batchTypes';
import { levelNumber, useCoaches, useStartTimes } from './lookups';
import { SuggestedCoach, useFreeCoaches } from './SuggestedCoach';
import { useAcademyConfig } from '../academy/api';
import { Choice } from '../settings/academySetup/parts';
import { displayCoachName, displayStudentName } from '../../../shared/names';
import { classWords } from '../../../shared/academyConfig';
import { StudentName } from '../students/StudentPanel';
import { levelLabel, levelText } from '../../../shared/levels';
import { dayLabel, todayISO } from './shared';

export type EditorMode = 'edit' | 'new' | 'add_student';
export interface EditorState {
  mode: EditorMode;
  cls?: EngineClass;
  date?: string;
  /** Prefilled by drag and drop. */
  time_slot?: string;
  coach_name?: string;
  student?: { id: string; name: string };
}

export const ClassEditor: React.FC<{ state: EditorState; onClose: () => void; onSaved: (msg: string) => void }> = ({ state, onClose, onSaved }) => {
  const { mode, cls } = state;
  const { config } = useAcademyConfig();
  const types = useBatchTypes();
  const coaches = useCoaches();
  const [date, setDate] = useState(cls?.date || state.date || '');
  const [slot, setSlot] = useState(state.time_slot || cls?.time_slot || '');
  const [coach, setCoach] = useState(state.coach_name || cls?.coach_name || '');
  const [level, setLevel] = useState(cls?.student_level || '');
  const [pickedType, setBtype] = useState(cls?.batch_type || '');
  // Class kind: null = not chosen yet, so the default follows the date (Tournament on a Sunday, Regular class otherwise)
  const [pickedKind, setKind] = useState<'regular' | 'tournament' | null>(null);
  const sunday = /^\d{4}-\d{2}-\d{2}$/.test(date) && new Date(`${date}T12:00:00`).getDay() === 0;
  const kind = mode === 'new' ? pickedKind ?? (sunday ? 'tournament' : 'regular') : (cls?.is_tournament || cls?.tournament ? 'tournament' : 'regular');
  const tourney = mode === 'new' && kind === 'tournament';
  const btype = pickedType || types.main.engine_code;
  const [roster, setRoster] = useState<{ id: string; name: string }[]>(
    mode === 'edit' && cls ? cls.student_ids.map((id, i) => ({ id, name: cls.student_names[i] || id })) : state.student ? [state.student] : []
  );
  const [pickerIds, setPickerIds] = useState<string[]>([]);
  const [checked, setChecked] = useState<Checked | null>(null);
  const [override, setOverride] = useState<Override>({ subtype: 'rule_exception', reason: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const starts = useStartTimes(date);
  const slotOptions = starts.some((s) => s.label === slot) || !slot ? starts : [{ label: slot, value: slot }, ...starts];

  const levelNum = levelNumber(level);
  // A tournament has no seat limit (rule 3); its own levels are the level's Sunday group (e.g. Level 3 → Levels 3 and 4)
  const cap = tourney || (mode !== 'new' && kind === 'tournament') ? Infinity : (types.find(btype) ?? types.main).max_size;
  const tournament = useMemo(() => {
    if (!tourney || levelNum == null) return null;
    const rule = config?.levels.find((l) => l.number === levelNum);
    const nums = rule?.tournament_day === 'sunday' && rule.tournament_group != null
      ? (config?.levels || []).filter((l) => l.active && l.tournament_day === 'sunday' && l.tournament_group === rule.tournament_group).map((l) => l.number).sort((a, b) => a - b)
      : [levelNum];
    const levels = nums.map((n) => `Level ${n}`);
    return { kind: 'by_hand' as const, label: `${levels.join(' + ')} Tournament`, levels, duration_minutes: config?.class_minutes || 60, extra: true as const };
  }, [tourney, levelNum, config]);
  const isTournament = kind === 'tournament';
  const free = useFreeCoaches(isTournament && mode !== 'add_student' ? {
    date, start_time: slot, duration_minutes: cls?.tournament?.duration_minutes || config?.class_minutes || undefined,
    levels: (tournament?.levels || cls?.tournament?.levels || []).join(','), class_id: cls?.class_id,
  } : null);
  const eligible = coaches.filter((c) => c.active && (isTournament || levelNum == null || c.levels.some((l) => l.level === levelNum)));
  const coachList = eligible.some((c) => c.engine_key === coach) || !coach ? eligible : [...eligible, ...coaches.filter((c) => c.engine_key === coach)];
  useEffect(() => setChecked(null), [date, slot, coach, level, btype, roster.length, kind]);

  /** What is checked is what is saved: the engine takes one change at a time (see editSteps). */
  const steps = (): Proposal[] => {
    if (mode === 'new') return [newClassProposal({ date, time_slot: slot, coach_name: coach, student_level: level, batch_type: btype, student_ids: roster.map((r) => r.id), tournament })];
    if (!cls) return [];
    if (mode === 'add_student') return [addStudentProposal(cls, roster.map((r) => r.id))];
    return editSteps(cls, roster, { date, time_slot: slot, coach_name: coach });
  };

  const check = async () => {
    setBusy(true);
    setError('');
    try {
      setChecked(mergeChecks(await Promise.all(steps().map(checkChange))));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!checked) return check();
    setBusy(true);
    setError('');
    try {
      const why = mode === 'new' ? (tourney ? 'Tournament added from the schedule' : 'Class added from the schedule') : mode === 'add_student' ? 'Student added from the schedule' : 'Class edited from the schedule';
      for (const step of steps()) await saveChange(step, checked, override, why);
      onSaved(mode === 'new' ? (tourney ? 'Tournament added.' : 'Class added.') : mode === 'add_student' ? 'Student added.' : 'Class saved.');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const title = mode === 'new' ? (tourney ? 'New tournament' : 'New class') : mode === 'add_student' ? 'Add students to this class' : 'Edit class';
  const needRoster = mode === 'add_student' && roster.length === 0;
  const nothingChanged = mode === 'edit' && steps().length === 0;
  const over = roster.length > cap;
  const canSave = !(needRoster || nothingChanged || (mode === 'new' && (!date || !slot || !coach || !level)) || checked?.blocked || (checked?.needsReason && override.reason.trim().length < 5));

  return (
    <Drawer
      open
      onClose={onClose}
      size="lg"
      title={title}
      description={cls ? `${displayCoachName(cls.coach_name)} · ${cls.time_slot} · ${cls.date}` : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Close</Button>
          {checked ? (
            <Button variant="primary" loading={busy} disabled={!canSave} onClick={save}>{checked.needsReason ? 'Save as exception' : 'Save'}</Button>
          ) : (
            <Button variant="primary" loading={busy} disabled={needRoster || nothingChanged || (mode === 'new' && (!date || !slot || !coach || !level))} onClick={check}>Check rules</Button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        {mode === 'new' && (
          <Field label="Regular class or Tournament?" required hint={sunday ? 'Sundays are tournament days; a regular class is allowed too.' : 'A tournament is allowed on any day.'}>
            <Choice<'regular' | 'tournament'> label="Regular class or Tournament?" value={kind} onChange={setKind}
              options={[
                { id: 'regular', name: 'Regular class', text: 'Counts in the monthly classes.' },
                { id: 'tournament', name: 'Tournament', text: 'Extra: any number of players, never uses a monthly class.' },
              ]} />
          </Field>
        )}
        {mode !== 'add_student' && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Date" htmlFor="ce-date" required>
              <Input id="ce-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label="Time" htmlFor="ce-slot" required hint="The academy's start times">
              <Select id="ce-slot" value={slot} onChange={(e) => setSlot(e.target.value)}>
                <option value="">Choose a time</option>
                {slotOptions.map((s) => <option key={s.value} value={s.label}>{s.label}</option>)}
              </Select>
            </Field>
            {mode === 'new' && (
              <>
                <Field label="Level" htmlFor="ce-level" required>
                  <Select id="ce-level" value={level} onChange={(e) => setLevel(e.target.value)}>
                    <option value="">Choose a level</option>
                    {(config?.levels || []).filter((l) => l.active).map((l) => <option key={l.number} value={`Level ${l.number}`}>{levelLabel(l.number, l.name)}</option>)}
                  </Select>
                </Field>
                <Field label="Batch type" htmlFor="ce-bt" hint={tourney && tournament ? `Plays: ${tournament.levels.join(', ')}` : undefined}>
                  <Select id="ce-bt" value={btype} onChange={(e) => setBtype(e.target.value)}>
                    {types.list.map((b) => <option key={b.code} value={b.engine_code}>{b.name} (max {b.max_size})</option>)}
                  </Select>
                </Field>
              </>
            )}
            <Field label="Coach" htmlFor="ce-coach" required className="col-span-2" hint={isTournament ? 'Any coach may run a tournament.' : levelNum ? `Coaches who teach ${levelLabel(levelNum)}` : undefined}>
              <PersonPicker id="ce-coach" kind="coach" level={isTournament ? null : levelNum} placeholder="Choose a coach"
                value={coaches.find((c) => c.engine_key === coach)?.profile_id || null}
                onChange={(id) => setCoach(coaches.find((c) => c.profile_id === id)?.engine_key || '')} />
              {isTournament && <SuggestedCoach suggestion={free[0]} chosen={coach} onPick={setCoach} />}
              {cls && coach !== cls.coach_name && <span className="block text-xs text-fg-muted mt-1">Current coach: {displayCoachName(cls.coach_name)}</span>}
              {coach && !coachList.some((c) => c.engine_key === coach) && <span className="block text-xs text-warning-800 mt-1">This coach does not teach this level — the rule check will say so.</span>}
            </Field>
          </div>
        )}

        <Field label={mode === 'add_student' ? 'Add students' : 'Students'} hint={cap === Infinity ? `${roster.length} players · no limit` : `${roster.length} of ${cap} seats${cls ? ` · ${types.name(cls.batch_type)}` : ''}`}>
          <div className="space-y-2">
            <ul className="flex flex-wrap gap-1">
              {roster.map((r) => (
                <li key={r.id} className="inline-flex items-center gap-1 text-xs bg-surface-muted rounded-full pl-2 pr-1 py-0.5">
                  <StudentName code={r.id}>{displayStudentName(r.name)}</StudentName>
                  {(mode === 'edit' || mode === 'add_student' || mode === 'new') && (
                    <button type="button" aria-label={`Remove ${r.name}`} className="p-0.5 rounded-full hover:bg-danger-100 text-fg-muted hover:text-danger-700 cursor-pointer"
                      onClick={() => setRoster((x) => x.filter((y) => y.id !== r.id))}>
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </li>
              ))}
              {roster.length === 0 && <li className="text-xs text-fg-muted">No students yet</li>}
            </ul>
            <PersonPicker
              kind="student"
              multiple
              level={isTournament ? null : levelNum ?? levelNumber(cls?.student_level)}   // (a tournament holds several levels, and guests)
              value={pickerIds}
              exclude={[]}
              placeholder="Add a student by name or Student ID"
              onChange={(_ids, people: PersonOption[]) => {
                const have = new Set(roster.map((r) => r.id));
                const fresh = people.filter((p) => p.code && !have.has(p.code)).map((p) => ({ id: p.code as string, name: p.full_name }));
                if (fresh.length) setRoster((x) => [...x, ...fresh]);
                setPickerIds([]);
              }}
            />
            {over && <Alert tone="warning">{classWords(`That is more than the ${cap} seats a ${types.name(btype)} class has.`)} The rule check will list it.</Alert>}
            {date && (
              <Candidates date={date} levels={tournament?.levels || cls?.tournament?.levels || [level || cls?.student_level || '']} btype={btype} have={roster.map((r) => r.id)}
                onAdd={(r) => setRoster((x) => (x.some((y) => y.id === r.id) ? x : [...x, r]))} />
            )}
          </div>
        </Field>

        {checked && <RuleProblems checked={checked} override={override} onOverride={setOverride} />}
        {error && <Alert tone="danger">{error}</Alert>}
        {mode === 'edit' && cls && (
          <CancelClass cls={cls} onDone={onSaved} />
        )}
      </div>
    </Drawer>
  );
};

/** Delete class: students go back to the Action Center as missing a class. A class whose day has passed asks for a reason first. */
const CancelClass: React.FC<{ cls: EngineClass; onDone: (msg: string) => void }> = ({ cls, onDone }) => {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [why, setWhy] = useState('');
  const past = cls.date < todayISO();
  const month = cls.date.slice(0, 7);
  const go = async () => {
    setBusy(true);
    try {
      const p = cancelProposal(cls);
      const checked = await checkChange(p);
      const reason = past ? why.trim() : 'Class cancelled from the schedule';
      const saved: any = await saveChange(p, checked, { subtype: 'manual', reason }, reason);
      const id = saved?.exception_id as string | undefined;
      // Undo is the same restore as Action Center → Deleted classes (checked again, safe to press twice); that list never brings a
      // past class back, so there the change itself is undone
      if (id) {
        toast.show('Class deleted.', { tone: 'success', onUndo: () => (past ? engine.revertException(id, month) : engine.restoreDeletedClass(id, month))
          .then(() => { toast.show('Class restored.', { tone: 'success' }); onDone('Class restored.'); })
          .catch((e) => toast.show(e.message || 'Could not restore the class.', { tone: 'danger' })) });
      }
      onDone(past ? 'Class deleted from the record of that day.'
        : 'Class cancelled. Its students are listed in the Action Center as missing a class. Restore it from Action Center → Deleted classes.');
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="border-t border-border pt-3">
      {!open ? (
        <Button variant="ghost" className="text-danger-700" icon={<Trash2 className="w-4 h-4" />} onClick={() => setOpen(true)}>Delete this class…</Button>
      ) : (
        <Alert tone="danger" className="flex flex-wrap items-center justify-between gap-2">
          <span>{past ? `${dayLabel(cls.date)} has passed. Delete this class (${cls.student_ids.length} students) from the record of that day?`
            : `Cancel this class (${cls.student_ids.length} students)? They go back to the Action Center as missing a class.`}</span>
          {past && (
            <Field label="Reason (at least 5 characters)" htmlFor="cancel-why" required className="basis-full">
              <Input id="cancel-why" value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Why this past class is deleted" />
            </Field>
          )}
          <span className="flex gap-1"><Button size="sm" onClick={() => setOpen(false)}>Keep</Button>
            <Button size="sm" variant="danger" loading={busy} disabled={past && why.trim().length < 5} onClick={go}>{past ? 'Delete class' : 'Cancel class'}</Button></span>
        </Alert>
      )}
      {err && <p className="text-xs text-danger-700 mt-1">{err}</p>}
    </div>
  );
};


/**
 * M2.15 — suggested students for this class: students still missing classes this month first, then the best fit
 * (free that day, same level, same batch type), each with what does not fit ("has a class this day", "level unknown",
 * "different level", "different batch type"). The rule check still decides; this only ranks.
 */
const Candidates: React.FC<{ date: string; levels: string[]; btype: string; have: string[]; onAdd: (r: { id: string; name: string }) => void }> = ({ date, levels, btype, have, onAdd }) => {
  const month = date.slice(0, 7);
  const { data } = useEngine(() => engine.effective(month), [month]);
  const types = useBatchTypes();
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    if (!data) return [];
    const busy = new Set((data.scheduled_classes || []).filter((c) => c.date === date).flatMap((c) => c.student_ids || []));
    const own = levels.filter(Boolean).map((l) => l.toLowerCase());
    const type = types.find(btype)?.code;
    const needle = q.trim().toLowerCase();
    const taken = new Set(have);
    return ((data.student_schedules || []) as any[])
      .filter((s) => !taken.has(String(s.student_id)))
      .filter((s) => !needle || [s.student_name, s.student_id, s.student_level].some((v) => String(v || '').toLowerCase().includes(needle)))
      .map((s) => {
        const done = (s.scheduled_classes_count ?? (s.classes || []).length) - Number(s.compensation_classes || 0) + Number(s.holiday_cancelled || 0);
        const missing = Math.max(Number(s.required_classes || 0) - done, 0);
        const notes: string[] = [];
        // Fix round 1 (4.1): the same "On break" the Students page shows; the engine refuses a class on a break day
        const onBreak = s.lifecycle === 'on_break' || Boolean(s.upcoming_break_start && date >= s.upcoming_break_start);
        if (onBreak) notes.push(s.break_start ? `On break since ${String(s.break_start).slice(5)}` : 'On break');
        if (busy.has(s.student_id)) notes.push('has a class this day');
        if (!s.student_level || s.student_level === 'Unassigned') notes.push('level unknown');
        else if (own.length && !own.includes(String(s.student_level).toLowerCase())) notes.push('different level');
        if (type && types.find(s.batch_type)?.code !== type) notes.push('different batch type');
        return { id: String(s.student_id), name: String(s.student_name || s.student_id), level: String(s.student_level || ''), type: String(s.batch_type || ''), missing, notes, onBreak };
      })
      .sort((a, b) => Number(a.onBreak) - Number(b.onBreak) || Number(b.missing > 0) - Number(a.missing > 0) || a.notes.length - b.notes.length || a.name.localeCompare(b.name))
      .slice(0, 30);
  }, [data, date, levels.join(','), btype, q, have, types]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!data) return null;
  return (
    <div className="rounded-md border border-border">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-border">
        <span className="text-xs font-semibold text-fg-muted">Suggested students — missing classes first, best fit first</span>
        <Input aria-label="Filter suggestions" placeholder="Name, ID or level" className="h-8 w-44 text-xs" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {list.length === 0 ? <p className="px-3 py-2 text-xs text-fg-muted">No other students in this month's plan match.</p> : (
        <ul className="max-h-48 overflow-y-auto divide-y divide-border">
          {list.map((c) => (
            <li key={c.id} className="px-3 py-1.5 flex flex-wrap items-center gap-2 text-xs">
              <StudentName code={c.id} className="font-medium text-fg">{displayStudentName(c.name)}</StudentName>
              <span className="text-fg-muted">{c.id} · {levelText(c.level)} · {types.name(c.type)}</span>
              {c.missing > 0 && <Badge tone="danger">missing {c.missing}</Badge>}
              {c.notes.map((n) => <Badge key={n} tone="warning">{n}</Badge>)}
              <Button size="sm" variant="ghost" className="ml-auto" icon={<Plus className="w-3.5 h-3.5" />} onClick={() => onAdd({ id: c.id, name: c.name })}>Add</Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
