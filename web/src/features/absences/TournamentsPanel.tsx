/**
 * Tournaments (prompt.md requirement 11, owner answers 2026-11-16 / 17).
 *   Automatic: the engine builds each eligible level's Sunday tournament (9, 10 or 11 AM) from the month in Academy
 *     Configuration (January 2027 here) — listed below from the published schedule. Any coach may run it; the one with the
 *     fewest classes of the month takes it (owner 2026-12-24, docs/features/15 §7).
 *   Manual / grand / weekday: pick a date, levels, batch types, time and coach → the engine shows who has a class that
 *     day and who could be added → preview → typed confirmation → Undo. Class kind (owner 2026-12-23): the tournament is
 *     EXTRA: everyone keeps their regular class and also plays, it never uses one of the month's classes, and a student
 *     whose class is at the same time is not offered.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { useLatest } from '../../lib/useLatest';
import { useLiveVersion } from '../../lib/useLiveVersion';
import { Plus, RotateCcw, Trophy } from 'lucide-react';
import { Alert, Badge, Button, Card, EmptyState, Field, Input, Spinner, StrictConfirm, cx } from '../../components/ui';
import { PersonPicker } from '../../components/people/PersonPicker';
import { displayCoachName, displayStudentName } from '../../../shared/names';
import { monthLabel } from '../schedule/shared';
import { useAcademyConfig } from '../academy/api';
import { useBatchTypes } from '../academy/batchTypes';
import { useCoaches } from '../schedule/lookups';
import { SuggestedCoach, useFreeCoaches } from '../schedule/SuggestedCoach';
import { levelLabel, levelSpan, levelText } from '../../../shared/levels';
import { TournamentInput, TournamentPlan, changeSets, clock12, shortDate, tournaments } from './api';
import { StudentNames, StudentProfileButton } from '../students/StudentPanel';
import { dateOfRule } from '../../../shared/week';

type Kind = 'manual' | 'grand';

export const TournamentsPanel: React.FC<{ month: string; onMonth: (m: string) => void }> = ({ month, onMonth }) => {
  const [data, setData] = useState<Awaited<ReturnType<typeof tournaments.month>> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [form, setForm] = useState<Kind | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [undo, setUndo] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);
  const latest = useLatest();
  const load = useCallback(() => {
    const mine = latest();                                      // (a late answer for the month before never replaces this one)
    setErr(null);
    tournaments.month(month).then((r) => mine() && setData(r)).catch((e) => mine() && setErr(e.message));
  }, [month, latest]);
  useEffect(load, [load]);
  useLiveVersion(load);

  const byDate = new Map<string, any[]>();
  for (const s of data?.sessions || []) byDate.set(s.class_date, [...(byDate.get(s.class_date) || []), s]);
  const autoFrom = data?.auto_from;

  return (
    <div className="space-y-4">
      {data?.enabled === false && <Alert tone="info">Tournaments are switched off for this academy. The ones already planned are still listed here.</Alert>}
      {data?.enabled !== false && <div className="flex flex-wrap items-center gap-2">
        <Button icon={<Plus className="w-4 h-4" />} onClick={() => (setForm('manual'), setMsg(null))}>Tournament</Button>
        {data?.grand?.enabled !== false && <Button variant="secondary" icon={<Trophy className="w-4 h-4" />} onClick={() => (setForm('grand'), setMsg(null))}>Grand tournament</Button>}
      </div>}
      {err && <Alert tone="danger">{err}</Alert>}
      {msg && <Alert tone="success">{msg}</Alert>}
      {data && data.enabled !== false && (
        <Card className="text-sm space-y-1">
          <div><b>Mode:</b> {data.sunday_enabled === false ? 'No regular Sunday tournaments — add a tournament by hand when you want one' : data.mode === 'manual' ? 'Manual — the academy creates every tournament' : 'Automatic — the engine builds the Sunday tournaments'}</div>
          {data.sunday_enabled !== false && data.mode !== 'manual' && (
            <div className="text-fg-muted">
              Each eligible level or group of levels plays its own Sunday tournament, 1 hour at {data.sunday_slots.map((s) => clock12(s)).join(', ')}, inside the monthly classes. Any coach may run it: the one with the fewest classes of the month takes it.
              {autoFrom ? (month < autoFrom ? <> The engine builds them from <b>{monthLabel(autoFrom)}</b>; {monthLabel(month)} keeps its published classes (add tournaments by hand here).</> : <> Built by the engine since {monthLabel(autoFrom)}.</>) : null}
            </div>
          )}
        </Card>
      )}
      {form && <TournamentForm key={form} kind={form} month={month} grand={data?.grand} onClose={() => setForm(null)}
        onDone={(text) => (setForm(null), setMsg(text), load())} />}

      {!data ? (err ? <Button variant="secondary" onClick={load}>Try again</Button> : <Spinner label="Loading…" />) : (
        <>
          {(data.academy || []).length > 0 && (
            <Card className="space-y-2">
              <h3 className="font-semibold text-sm">Created by the academy</h3>
              <ul className="divide-y divide-border text-sm">
                {data.academy.map((t: any) => (
                  <li key={t.id} className="py-2 flex flex-wrap items-center gap-2">
                    <Trophy className="w-4 h-4 text-warning-700" />
                    <span className="font-medium">{t.title}</span>
                    <span className="text-fg-muted">{shortDate(t.tournament_date)} {clock12(t.start_time)}–{clock12(t.end_time)}</span>
                    <Badge>{t.players} players</Badge>
                    <Badge tone="neutral">{t.converted ? `${t.converted} with a class that day · ` : ''}{t.added} {t.converted ? 'added' : 'players'}</Badge>
                    {t.kind === 'grand' && <Badge tone="warning">Grand</Badge>}
                    {t.status === 'undone' ? <Badge>Undone</Badge> : (
                      <Button size="sm" variant="ghost" className="ml-auto" icon={<RotateCcw className="w-3.5 h-3.5" />} onClick={() => setUndo(t)}>Undo</Button>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {byDate.size === 0 ? (
            <Card><EmptyState icon={<Trophy className="w-5 h-5" />} title={`No tournaments in ${monthLabel(month)}`} message="Published tournament classes appear here (and with 🏆 in every schedule view)." /></Card>
          ) : (
            <Card className="space-y-3">
              <h3 className="font-semibold text-sm">In the schedule</h3>
              {[...byDate.entries()].map(([d, rows]) => (
                <div key={d}>
                  <div className="text-xs font-semibold text-fg-muted">{shortDate(d)}</div>
                  <ul className="text-sm">
                    {rows.map((s: any) => (
                      <li key={s.id} className={cx('flex flex-wrap items-center gap-2 py-1', s.status === 'cancelled' && 'line-through text-fg-muted')}>
                        <span className="tabular-nums w-20">{clock12(s.start_time)}</span>
                        <span>{s.tournament?.label || s.batch_label || 'Tournament'}</span>
                        <span className="text-fg-muted">{displayCoachName(s.coach_name)}</span>
                        <Badge>{s.players}</Badge>
                        {s.tournament?.kind === 'sunday' && <Badge tone="primary">Engine</Badge>}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </Card>
          )}
        </>
      )}
      <StrictConfirm open={Boolean(undo)} word="UNDO" confirmLabel="Undo tournament" busy={busy} onClose={() => setUndo(null)}
        title={`Undo ${undo?.title || 'tournament'}?`}
        message={<>The schedule goes back to what it was before this tournament. Refused once a student has played (attendance recorded).</>}
        onConfirm={async () => {
          setBusy(true);
          try {
            await changeSets.undo(undo.change_set_id, 'Tournament undone');
            setUndo(null);
            setMsg(`${undo.title} undone.`);
            load();
          } catch (e: any) {
            setErr(e.message);
            setUndo(null);
          } finally {
            setBusy(false);
          }
        }} />
    </div>
  );
};

const TournamentForm: React.FC<{ kind: Kind; month: string; grand: any; onClose: () => void; onDone: (text: string) => void }> = ({ kind, month, grand, onClose, onDone }) => {
  const groups: number[][] = kind === 'grand' ? (grand?.groups || []) : [];
  const [title, setTitle] = useState(kind === 'grand' ? 'Grand tournament' : '');
  const [date, setDate] = useState((kind === 'grand' && dateOfRule(grand?.date_rule, month)) || `${month}-15`);
  const [start, setStart] = useState(kind === 'grand' ? grand?.starts || '19:00' : '18:00');
  const [end, setEnd] = useState(kind === 'grand' ? grand?.ends || '20:30' : '19:00');
  const [levels, setLevels] = useState<number[]>([]);
  // the academy's active levels (Settings), never a fixed 1–10 list
  const { config: academy } = useAcademyConfig();
  const activeLevels = (academy?.levels || []).filter((l) => l.active).map((l) => l.number).sort((x, y) => x - y);
  const others = activeLevels.filter((n) => !groups.some((g) => g.includes(n)));
  const batchTypes = useBatchTypes();
  const [pickedTypes, setTypes] = useState<string[] | null>(null);   // none picked yet = all of them
  const types = pickedTypes ?? batchTypes.list.map((b) => b.code);
  const [coaches, setCoaches] = useState<(string | null)[]>(kind === 'grand' ? groups.map(() => null) : [null]);
  const [plan, setPlan] = useState<TournamentPlan | null>(null);
  const [add, setAdd] = useState<Set<string>>(new Set());
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [previewed, setPreviewed] = useState<{ asked: string; answer: any } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // The coaches who are free then, fewest classes of the month first; each group of a grand tournament gets another one
  const accounts = useCoaches();
  const keyOf = (id: string | null) => accounts.find((c) => c.profile_id === id)?.engine_key;
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const minutes = toMin(end) - toMin(start);
  const playing = kind === 'grand' ? groups.flat() : levels;
  const free = useFreeCoaches(minutes >= 30 && minutes <= 240 ? { date, start_time: start, duration_minutes: minutes, levels: playing.map((n) => `Level ${n}`).join(',') } : null)
    .filter((f) => accounts.some((c) => c.engine_key === f.coach) && !coaches.some((id) => keyOf(id) === f.coach));
  const suggestionFor = (i: number) => (coaches[i] ? undefined : free[coaches.slice(0, i).filter((x) => !x).length]);

  const input = (): TournamentInput => ({
    kind, title: title.trim() || undefined, date, start_time: start, end_time: end, batch_types: types,
    coach_ids: coaches.filter(Boolean) as string[], ...(kind === 'grand' ? { groups } : { levels }),
  });
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  const findPlayers = () => run(async () => {
    const r = await tournaments.plan(input());
    setPlan(r.plan);
    setAdd(new Set(r.plan.groups.flatMap((g) => g.optional.filter((o) => o.default && o.student_id).map((o) => o.student_id!))));
    setSkip(new Set());
  });
  const asked = () => ({ ...input(), add_student_ids: [...add], skip_student_ids: [...skip] });
  const doPreview = () => run(async () => {
    const ask = asked();
    setPreviewed({ asked: JSON.stringify(ask), answer: await tournaments.preview(ask) });
  });
  // What was checked is what is saved: after any change in the form (a player, the date, a coach, the name) it has to be checked again
  const preview = previewed?.asked === JSON.stringify(asked()) ? previewed.answer : null;
  const apply = () => run(async () => {
    await changeSets.apply(preview.change_set_id);
    setConfirm(false);
    onDone(`${preview.title} on ${shortDate(preview.date)} saved: ${preview.groups.map((g: any) => `${g.label} (${g.players})`).join(', ')}. Undo is on this page.`);
  });
  const flip = (set: Set<string>, fn: (s: Set<string>) => void, id: string) => {
    const x = new Set(set);
    x.has(id) ? x.delete(id) : x.add(id);
    fn(x);
  };

  return (
    <Card className="space-y-3">
      <h3 className="font-semibold flex items-center gap-2"><Trophy className="w-4 h-4" /> {kind === 'grand' ? 'Grand tournament' : 'Tournament on any day'}</h3>
      {err && <Alert tone="danger">{err}</Alert>}
      <div className="grid sm:grid-cols-4 gap-2">
        <Field label="Name" htmlFor="t-title" className="sm:col-span-2"><Input id="t-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={kind === 'grand' ? 'Grand tournament' : 'e.g. Weekday tournament'} /></Field>
        <Field label="Date" htmlFor="t-date"><Input id="t-date" type="date" value={date} onChange={(e) => (setDate(e.target.value), setPlan(null))} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Start" htmlFor="t-start"><Input id="t-start" type="time" value={start} onChange={(e) => (setStart(e.target.value), setPlan(null))} /></Field>
          <Field label="End" htmlFor="t-end"><Input id="t-end" type="time" value={end} onChange={(e) => (setEnd(e.target.value), setPlan(null))} /></Field>
        </div>
      </div>
      {kind === 'manual' ? (
        <fieldset>
          <legend className="text-xs font-medium mb-1">Levels (may mix — your decision)</legend>
          <div className="flex flex-wrap gap-1.5">{activeLevels.map((n) => (
            <Button key={n} size="sm" variant={levels.includes(n) ? 'primary' : 'secondary'} onClick={() => (setLevels(levels.includes(n) ? levels.filter((x) => x !== n) : [...levels, n].sort((a, b) => a - b)), setPlan(null))}>{levelLabel(n)}</Button>
          ))}</div>
        </fieldset>
      ) : <p className="text-sm text-fg-muted">Levels {groups.map((g) => levelSpan(g)).join(' and ')} play together (Academy Configuration).{others.length > 0 && ` Level${others.length > 1 ? 's' : ''} ${levelSpan(others)} keep${others.length > 1 ? '' : 's'} their classes.`}</p>}
      <fieldset>
        <legend className="text-xs font-medium mb-1">Batch types</legend>
        <div className="flex gap-1.5">{batchTypes.list.map(({ code: b, name }) => (
          <Button key={b} size="sm" variant={types.includes(b) ? 'primary' : 'secondary'} onClick={() => (setTypes(types.includes(b) ? types.filter((x) => x !== b) : [...types, b]), setPlan(null))}>{name}</Button>
        ))}</div>
      </fieldset>
      <div className="grid sm:grid-cols-2 gap-2">
        {coaches.map((c, i) => (
          <Field key={i} label={kind === 'grand' ? `Coach — levels ${levelSpan(groups[i])}` : 'Coach'} htmlFor={`t-coach-${i}`}>
            <PersonPicker id={`t-coach-${i}`} kind="coach" value={c} onChange={(id) => (setCoaches(coaches.map((x, j) => (j === i ? id : x))), setPlan(null))} placeholder="Pick a coach" />
            <SuggestedCoach suggestion={suggestionFor(i)} onPick={(k) => (setCoaches(coaches.map((x, j) => (j === i ? accounts.find((a) => a.engine_key === k)?.profile_id || null : x))), setPlan(null))} />
          </Field>
        ))}
      </div>
      <div className="flex gap-2">
        <Button onClick={findPlayers} loading={busy && !plan} disabled={(kind === 'manual' && !levels.length) || coaches.some((x) => !x) || !types.length}>Find players</Button>
        <Button variant="ghost" onClick={onClose}>Close</Button>
      </div>

      {plan && (
        <div className="space-y-3 border-t border-border pt-3">
          {plan.problems.map((p) => <Alert key={p} tone="danger">{p}</Alert>)}
          {plan.groups.map((g, gi) => (
            <div key={gi} className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-sm">{g.label}</span>
                <span className="text-fg-muted text-sm">{displayCoachName(g.coach)}</span>
                {g.coach_conflict && <Badge tone="danger">{g.coach_conflict}</Badge>}
              </div>
              <div className="grid md:grid-cols-2 gap-3 text-sm">
                <div>
                  <div className="text-xs font-semibold text-fg-muted mb-1">Have a class that day: they keep it and also play ({g.convert.length})</div>
                  <ul className="space-y-1">{g.convert.map((r) => r.student_id && (
                    <li key={r.student_id}><label className="flex items-start gap-2 cursor-pointer">
                      <input type="checkbox" checked={!skip.has(r.student_id)} onChange={() => flip(skip, setSkip, r.student_id!)} />
                      <span>{displayStudentName(r.student_name)} <StudentProfileButton code={r.student_code || r.student_id} name={displayStudentName(r.student_name)} /> <span className="text-xs text-fg-muted">{levelText(r.student_level)} · {r.batch_type}{r.keeps ? ` · keeps ${clock12(r.keeps.time_slot)} ${displayCoachName(r.keeps.coach)}` : ''}</span></span>
                    </label></li>
                  ))}</ul>
                </div>
                <div>
                  <div className="text-xs font-semibold text-fg-muted mb-1">No class that day: add? (extra, never uses one of the month's classes)</div>
                  <ul className="space-y-1">{g.optional.map((r) => r.student_id && (
                    <li key={r.student_id}><label className="flex items-start gap-2 cursor-pointer">
                      <input type="checkbox" checked={add.has(r.student_id)} onChange={() => flip(add, setAdd, r.student_id!)} />
                      <span>{displayStudentName(r.student_name)} <StudentProfileButton code={r.student_code || r.student_id} name={displayStudentName(r.student_name)} /> <span className="text-xs text-fg-muted">{levelText(r.student_level)} · extra</span></span>
                    </label></li>
                  ))}</ul>
                  {g.skipped.length > 0 && <p className="text-xs text-fg-muted mt-1">Not offered: <StudentNames people={g.skipped.map((s) => ({ code: s.student_code || s.student_id, label: s.student_name, after: ` (${s.why})` }))} /></p>}
                </div>
              </div>
            </div>
          ))}
          <div className="flex gap-2">
            <Button onClick={doPreview} loading={busy}>Preview</Button>
          </div>
          {preview && (
            <Alert tone="success" className="space-y-2">
              <div>Checked by the engine: {preview.groups.map((g: any) => `${g.label} — ${g.players} players`).join('; ')}. Every regular class stays. Nothing is saved yet.</div>
              <Button variant="success" onClick={() => setConfirm(true)}>Save tournament…</Button>
            </Alert>
          )}
        </div>
      )}
      <StrictConfirm open={confirm} word="CONFIRM" confirmLabel="Save tournament" busy={busy} danger={false} onClose={() => setConfirm(false)} onConfirm={apply}
        title="Save this tournament?" message={<>The tournament is extra: every regular class stays, and nobody uses a class of the month for it. Undo is available until someone plays.</>} />
    </Card>
  );
};
