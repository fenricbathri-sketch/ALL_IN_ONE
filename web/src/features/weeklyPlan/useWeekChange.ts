/**
 * One change of the saved week at a time (step L4b; docs/features/17_absolute_weekly_schedule.md, section 18): the form, the check, saving, Undo.
 *   - `seen`, what this person knew of the week, is taken when the form opens and renewed only by "Look again". The week on the screen loads
 *     again by itself every few seconds; taking it from there would hide that somebody else changed the class meanwhile. "Look again" also
 *     puts the form on the newest week (rebind)
 *   - every change of the form is checked by the server (a moment after the last key). Save works only on the check that belongs to the form
 *   - nothing that saves is ever repeated by itself
 *   - an answer belongs to the form it was asked for (`form`): is that one closed or another one open, a message says what came of it
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, apiFetch, isUnanswered } from '../../lib/api';
import { useLatest } from '../../lib/useLatest';
import { toast } from '../../components/ui';
import type { ChangeProblem, ChangeResult } from '../../../shared/weeklyChange';
import { hostOf, isFull, mayBeSaved, reasonsFor, placeKey, rebind, wanted, type Draft, type Wanted } from './changeLogic';
import type { PlanAnswer } from './logic';
import type { WeeklyPlanState } from './useWeeklyPlan';

const CHECK_MS = 300;
const WAKE_MS = 5_000;
const WAKE_TRIES = 12;

/** What is known about the form. `of`: the change this answer belongs to. */
type Look =
  | { state: 'rest' | 'checking' | 'waking' }
  | { state: 'ready'; of: string; result: ChangeResult }
  | { state: 'failed'; of: string; text: string }
  | { state: 'stale' }
  /** What the form is about is not there any more. */
  | { state: 'gone' };

export interface WeekChange {
  draft: Draft | null;
  /** Another number for each form that is opened. */
  form: number;
  /** null: something is still to be chosen. */
  ready: boolean;
  look: Look;
  reason: string;
  /** The form or a switch is being saved. */
  saving: boolean;
  /** The place (placeKey) whose switch is being saved. */
  switching: string | null;
  error: string | null;
  canSave: boolean;
  open: (d: Draft) => void;
  set: (d: Draft) => void;
  setReason: (r: string) => void;
  close: () => void;
  lookAgain: () => void;
  save: (said: string) => void;
  /** Switches one time off at once; the message has the Undo. */
  off: (d: { class_id: string; student_id: string; time_id: string }, said: string) => void;
  /** Switches it on again at once. Is there a problem, the form opens with it. */
  on: (d: Extract<Draft, { kind: 'weeks' | 'on' }>, said: string) => void;
  undo: (id: string) => Promise<void>;
  takeOver: (proposal: string, replace: number | null) => Promise<boolean>;
}

const post = <T,>(path: string, body: unknown) => apiFetch<T>(path, { method: 'POST', body });
const UNKNOWN = 'It is not known whether this was saved. Look at the week before you try again.';
const LOST = `The connection was lost. ${UNKNOWN}`;
const text = (e: unknown): string => (isUnanswered(e) ? LOST : String((e as Error)?.message || 'This did not work. Nothing was saved.'));
type Saved = Omit<ChangeResult, 'problems'> & { id: string };
/** `saving`: something was to be saved, so without an answer nobody knows whether it was. */
const failed = (title: string, e: unknown, saving = true) => {
  const lost = isUnanswered(e);
  toast.show(lost && saving ? 'The connection was lost' : title, { tone: 'danger', detail: !lost ? text(e) : saving ? UNKNOWN : 'The connection was lost. Nothing was saved.', timeout: 12_000 });
};

export function useWeekChange(plan: WeeklyPlanState): WeekChange {
  const { data } = plan;
  const now = useRef<PlanAnswer | null>(data);
  now.current = data;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [seen, setSeen] = useState<Record<string, number>>({});
  /** The week the form was filled in on. */
  const filledIn = useRef<PlanAnswer['week']>([]);
  const [gone, setGone] = useState(false);
  const [look, setLook] = useState<Look>({ state: 'rest' });
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [switching, setSwitching] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [again, setAgain] = useState(0);
  const latest = useLatest();
  const opener = useRef<Element | null>(null);
  const drafted = useRef(draft);
  drafted.current = draft;
  const [form, setForm] = useState(0);
  const formNow = useRef(0);
  const nextForm = () => setForm(++formNow.current);

  const change = useMemo((): Wanted | null => {
    if (!draft || !data) return null;
    const mustReplace = draft.kind === 'add' && isFull(data.week, data.students.find((s) => s.id === draft.student_id));
    return wanted(draft, data.week, mustReplace);
  }, [draft, data]);
  const key = change ? JSON.stringify(change) : '';

  /** A class of this change is another one now than when the form was opened. */
  const moved = useMemo(() => {
    if (!draft || !data || saving) return false;
    const ids = [hostOf(draft), 'into' in draft ? draft.into : null, ...(look.state === 'ready' ? look.result.before.map((c) => c.key) : [])];
    return ids.some((id) => !!id && seen[id] !== undefined && data.revisions[id] !== seen[id]);
  }, [draft, data, look, seen, saving]);
  const shown: Look = gone ? { state: 'gone' } : moved ? { state: 'stale' } : look;

  // ── The check ──
  useEffect(() => {
    const mine = latest();
    if (!key) return setLook({ state: 'rest' });
    setLook({ state: 'checking' });
    setError(null);
    let timer = 0;
    const ask = async (tries: number) => {
      try {
        const result = await post<ChangeResult>('/api/weekly-plan/preview', { ...JSON.parse(key), seen });
        if (mine()) setLook({ state: 'ready', of: key, result });
      } catch (e) {
        if (!mine()) return;
        if (e instanceof ApiError && e.code === 'stale') return setLook({ state: 'stale' });
        if (e instanceof ApiError && e.code === 'scheduler_waking' && tries < WAKE_TRIES) {
          setLook({ state: 'waking' });
          timer = window.setTimeout(() => void ask(tries + 1), WAKE_MS);
          return;
        }
        setLook({ state: 'failed', of: key, text: isUnanswered(e) ? 'The connection was lost. Nothing was saved.' : text(e) });
      }
    };
    timer = window.setTimeout(() => void ask(0), CHECK_MS);
    return () => {
      latest(); // an answer that is still on its way belongs to the form as it was
      window.clearTimeout(timer);
    };
  }, [key, seen, again, latest]);

  // The form has left the page: the keyboard goes back, when nothing else took it. Its button can be gone with the class (moved, deleted)
  useEffect(() => {
    const back = opener.current;
    if (draft || !back) return;
    opener.current = null;
    if (document.activeElement === document.body) (back instanceof HTMLElement && back.isConnected ? back : document.querySelector<HTMLElement>('.wk-details'))?.focus({ preventScroll: true });
  }, [draft]);

  const close = () => {
    nextForm();
    setDraft(null);
    setReason('');
    setError(null);
  };
  const open = (d: Draft) => {
    nextForm();
    opener.current = document.activeElement;
    filledIn.current = now.current?.week ?? [];
    setGone(false);
    setSeen(now.current?.revisions ?? {});
    setReason('');
    setError(null);
    setDraft(d);
  };

  const told = (id: string, said: string, dropped = 0) =>
    toast.show(said, { ...(dropped ? { detail: 'What was planned for later at this time ends too.' } : {}), onUndo: () => undo(id) });

  const undo = async (id: string) => {
    try {
      await post(`/api/change-sets/${id}/undo`, { reason: 'Undone in the Absolute Schedule' });
      toast.show('Taken back.');
    } catch (e) {
      failed('Not taken back', e);
    }
    await plan.reload();
  };

  const save = async (said: string) => {
    if (!change || saving || shown.state !== 'ready' || shown.of !== key) return;
    const mine = formNow.current;
    setSaving(true);
    setError(null);
    try {
      const r = await post<Saved>('/api/weekly-plan/apply', { ...change, seen, allow: reasonsFor(shown.result.problems, reason) });
      // The week is right before the form goes, so nobody sees the old one for a moment
      await plan.reload();
      if (formNow.current === mine) close();
      told(r.id, said, r.dropped.length);
    } catch (e) {
      if (formNow.current !== mine) {
        failed('Not saved', e);
        await plan.reload();
      } else if (e instanceof ApiError && e.code === 'stale') setLook({ state: 'stale' });
      else if (e instanceof ApiError && e.code === 'does_not_fit' && e.details?.problems) {
        setLook({ state: 'ready', of: key, result: e.details as ChangeResult });
        setError('Somebody else saved a change meanwhile. Nothing was saved, look at the check again.');
      } else {
        setError(text(e));
        if (isUnanswered(e)) await plan.reload();
      }
    } finally {
      setSaving(false);
    }
  };

  const flip = async (place: string, body: object, said: string, problem?: () => void) => {
    if (switching || saving) return;
    setSwitching(place);
    const mine = formNow.current;
    let asked = false;
    // A form that was opened meanwhile is not taken away
    const trouble = () => (formNow.current === mine ? problem!() : toast.show('Not switched on', { tone: 'warning', detail: 'Something speaks against it. Switch it on again to see what.', timeout: 12_000 }));
    try {
      const known = now.current?.revisions ?? {};
      // Only looked at first: a refused save is a line in the audit log and a message on every Admin's screen
      if (problem && !mayBeSaved((await post<ChangeResult>('/api/weekly-plan/preview', { ...body, seen: known })).problems, '')) return void trouble();
      asked = true;
      const r = await post<Saved>('/api/weekly-plan/apply', { ...body, seen: known });
      await plan.reload();
      told(r.id, said, r.dropped.length);
    } catch (e) {
      // Asleep: the form waits for the engine and then says more
      if (problem && e instanceof ApiError && (e.code === 'does_not_fit' || e.code === 'scheduler_waking')) trouble();
      else failed('Nothing was changed', e, asked || !problem);
      if (isUnanswered(e) || (e instanceof ApiError && e.code === 'stale')) await plan.reload();
    } finally {
      setSwitching(null);
    }
  };

  const lookAgain = async () => {
    const mine = formNow.current;
    await plan.reload();
    // What was chosen while the week loaded counts, and a form that was closed stays closed
    const newest = plan.newest(), d = drafted.current;
    if (formNow.current !== mine || !newest || !d) return;
    const next = rebind(d, filledIn.current, newest.week);
    setError(null);
    if (!next) return setGone(true);
    filledIn.current = newest.week;
    setSeen(newest.revisions);
    setDraft(next);
    setAgain((n) => n + 1);
  };

  return {
    draft, form, ready: !!change, look: shown, reason, saving, switching, error,
    canSave: !!change && !saving && shown.state === 'ready' && shown.of === key && mayBeSaved(shown.result.problems, reason),
    open, set: setDraft, setReason, close,
    lookAgain: () => void lookAgain(),
    save: (said) => void save(said),
    off: (d, said) => void flip(placeKey(d), { op: 'off', time_ids: [d.time_id] }, said),
    on: (d, said) => void flip(placeKey(d), { op: 'on', time_id: d.time_id }, said, () => open(d)),
    undo,
    takeOver: async (proposal, replace) => {
      try {
        const r = await post<{ id: string; problems: ChangeProblem[] }>('/api/weekly-plan/take-over', { proposal, ...(replace === null ? {} : { replace }) });
        await plan.reload();
        const n = r.problems.filter((p) => p.override !== 'note').length;
        toast.show('This is the fixed week now.', { ...(n ? { detail: `${n} of its times go against a rule of the academy and were accepted as proposed.` } : {}), onUndo: () => undo(r.id) });
        return true;
      } catch (e) {
        failed('The fixed week was not saved', e);
        await plan.reload();
        return false;
      }
    },
  };
}
