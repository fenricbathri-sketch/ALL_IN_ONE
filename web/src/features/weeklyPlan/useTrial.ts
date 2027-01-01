/**
 * "Try as a month": starts the trial run and asks for its answer (docs/features/17_absolute_weekly_schedule.md, section 16, "Decided for
 * L3e"). Lives above the two views of the tab, so a report stays when somebody changes the view.
 *   - every 3 seconds, and only after the answer before; a request that got lost, and an engine that wakes up, are asked again
 *   - the report on the screen and the run on its way are two things: a run that fails never takes the last report away
 *   - it follows the change counters only to say that a report is old. It never runs again by itself
 */
import { useEffect, useRef, useState } from 'react';
import { ApiError, apiFetch } from '../../lib/api';
import { useLatest } from '../../lib/useLatest';
import { useChangedAt } from '../../lib/useLiveVersion';
import type { TrialResult } from '../../../shared/weeklyPlan';
import { repeatIn } from './logic';
import { failureOf, type RunState, type TrialAnswer } from './trialLogic';

const POLL_MS = 3_000;
const WAKE_MS = 5_000;
/** About two minutes, as for a search. */
const WAKE_TRIES = 12;

export interface TrialState {
  /** The last report that came, of any month: its own `month` says which. */
  report: TrialResult | null;
  /** Students, settings, accounts or the schedule have changed since its trial run was started. */
  moved: boolean;
  run: { state: RunState; month: string; text: string };
  start: (month: string) => void;
}
type Tries = { waking: number; lost: number };
const NONE: Tries = { waking: 0, lost: 0 };
/** A Refresh button loads no report again: only "Run again" does. */
const nothing = () => undefined;

export function useTrial(): TrialState {
  const [report, setReport] = useState<TrialResult | null>(null);
  const [run, setRun] = useState<TrialState['run']>({ state: 'rest', month: '', text: '' });
  /** When the run on its way was started, and the run of the report on the screen: what changed after that makes the report old. */
  const from = useRef(0);
  const [reportFrom, setReportFrom] = useState(0);
  // Only real changes: useLiveVersion would also call for a read of another page that failed and is repeated, and for every Refresh
  const changedAt = useChangedAt(nothing, ['students', 'config', 'schedule', 'accounts']);
  const alive = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const latest = useLatest();
  const later = (fn: () => unknown, ms: number) => {
    window.clearTimeout(timer.current);
    if (alive.current) timer.current = window.setTimeout(fn, ms);
  };

  /** One request of the run. `again`: the same request once more, later. */
  const ask = async <T,>(month: string, tries: Tries, asking: boolean, request: () => Promise<T>, then: (answer: T) => void, again: (tries: Tries) => void) => {
    const mine = latest();
    window.clearTimeout(timer.current);
    try {
      const answer = await request();
      if (mine() && alive.current) then(answer);
    } catch (e) {
      if (!mine() || !alive.current) return;
      const text = e instanceof Error ? e.message : '';
      const state = e instanceof ApiError ? failureOf(e.status, e.code, asking) : 'failed';
      const wait = state === 'waking' ? (tries.waking < WAKE_TRIES ? WAKE_MS : null) : state === 'lost' ? repeatIn(tries.lost) : null;
      if (wait === null) return setRun({ state: state === 'waking' || state === 'lost' ? 'failed' : state, month, text });
      setRun({ state, month, text });
      later(() => again({ ...tries, [state]: tries[state as keyof Tries] + 1 }), wait);
    }
  };

  const follow = (task: string, month: string, tries: Tries = NONE): Promise<void> =>
    ask(month, tries, true, () => apiFetch<TrialAnswer>(`/api/weekly-plan/trial/${encodeURIComponent(task)}`), (a) => {
      if (a.status === 'completed' && a.result) {
        setReport(a.result);
        setReportFrom(from.current);
        setRun({ state: 'rest', month, text: '' });
      } else if (a.status === 'queued' || a.status === 'running') {
        setRun({ state: a.status, month, text: '' });
        later(() => follow(task, month), POLL_MS);
      } else setRun({ state: 'failed', month, text: a.error ?? '' });
    }, (t) => void follow(task, month, t));

  const begin = (month: string, tries: Tries = NONE): Promise<void> =>
    ask(month, tries, false, () => apiFetch<{ task_id: string }>('/api/weekly-plan/trial', { method: 'POST', body: { month } }), (r) => {
      setRun({ state: 'starting', month, text: '' }); // also after "waking up"; whether it waits or runs, the first answer says
      later(() => follow(r.task_id, month), POLL_MS);
    }, (t) => void begin(month, t));

  const start = (month: string) => {
    from.current = Date.now(); // what changes while it runs counts too
    setRun({ state: 'starting', month, text: '' });
    void begin(month);
  };

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      window.clearTimeout(timer.current);
    };
  }, []);

  return { report, moved: changedAt >= reportFrom, run, start };
}
