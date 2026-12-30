/**
 * Loads the fixed week and keeps it right (docs/features/17_absolute_weekly_schedule.md, section 10, "Built in L2f").
 *   - follows the shared change counters, no timer of its own. Two exceptions, each request only after the answer of the one
 *     before: every 3 seconds while a search runs, and a few repeats after a request that failed (repeatIn)
 *   - asks for a search by itself when the data has changed, once for the same data; the server refuses a second one too
 *   - a load that fails keeps the week that is on the screen
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, apiFetch } from '../../lib/api';
import { didNotArrive } from '../../lib/reads';
import { useLatest } from '../../lib/useLatest';
import { useLiveVersion } from '../../lib/useLiveVersion';
import { setWeekStart } from '../../../shared/week';
import { nextStep, pageState, repeatIn, searchNotAsked, type Busy, type PageState, type PlanAnswer } from './logic';

const POLL_MS = 3_000;
const WAKE_MS = 5_000;
/** About two minutes: an engine that sleeps needs up to one. */
const WAKE_TRIES = 12;

type Started = { started: boolean; reason?: 'already_searched' | 'search_running' };

export interface WeeklyPlanState {
  data: PlanAnswer | null;
  state: PageState;
  /** repeats: the app asks again by itself. */
  error: { text: string; forbidden: boolean; repeats: boolean } | null;
  reload: () => Promise<void>;
  searchAgain: () => void;
}

export function useWeeklyPlan(): WeeklyPlanState {
  const [data, setData] = useState<PlanAnswer | null>(null);
  const [error, setError] = useState<WeeklyPlanState['error']>(null);
  const [busy, setBusyState] = useState<Busy>(null);
  const busyNow = useRef<Busy>(null);
  const asked = useRef(false);
  const alive = useRef(false);
  const running = useRef(false);
  const repeats = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  const latest = useLatest();
  const setBusy = (b: Busy) => {
    busyNow.current = b;
    setBusyState(b);
  };
  const later = (fn: () => void, ms: number) => {
    window.clearTimeout(timer.current);
    if (alive.current) timer.current = window.setTimeout(fn, ms);
  };
  const say = (e: any, again = false) =>
    setError({ text: String(e?.message || 'The week could not be loaded.'), forbidden: e instanceof ApiError && e.status === 403, repeats: again });

  /**
   * A search runs now. Only asking for the week saves its answer, so a load that fails must not end the asking. `other`: it was not
   * started by this question and may have older data, so one more automatic search is allowed after it (the server refuses the same data).
   */
  const searchRuns = (other: boolean) => {
    running.current = true;
    if (other) asked.current = false;
  };

  /** Loads again a little later; false: it was tried often enough. */
  const repeat = (): boolean => {
    const ms = repeatIn(repeats.current);
    if (ms === null) return false;
    repeats.current += 1;
    later(load, ms);
    return true;
  };

  const search = useRef<(auto: boolean, tries?: number) => Promise<void>>(async () => undefined);
  const load = useCallback(async () => {
    // while the engine wakes up, the search that waits has the timer; it loads by itself afterwards
    if (busyNow.current === 'waking') return;
    const mine = latest();
    window.clearTimeout(timer.current);
    try {
      const a = await apiFetch<PlanAnswer>('/api/weekly-plan');
      if (!mine() || !alive.current) return;
      setWeekStart(a.config.basics?.week_starts_on);
      setData(a);
      setBusyState(busyNow.current);
      setError(null);
      running.current = a.last_search?.state === 'running';
      const next = nextStep(a, asked.current, busyNow.current);
      // Before a search it is not over yet: loads that work and searches that are refused would go round for ever
      if (next !== 'search') repeats.current = 0;
      if (next === 'poll') later(load, POLL_MS);
      else if (next === 'search') void search.current(true);
    } catch (e) {
      if (!mine() || !alive.current) return;
      setBusyState(busyNow.current);
      if (running.current) later(load, POLL_MS);
      say(e, running.current || (didNotArrive(e) && repeat()));
    }
  }, [latest]);

  search.current = async (auto, tries = 0) => {
    asked.current = true;
    if (!tries) setBusy('asking');
    setError(null);
    try {
      const r = await apiFetch<Started>('/api/weekly-plan/search', { method: 'POST', body: { auto } });
      repeats.current = 0;
      if (r.started || r.reason === 'search_running') searchRuns(!r.started);
    } catch (e) {
      if (!alive.current) return;
      if (e instanceof ApiError && e.code === 'scheduler_waking' && tries < WAKE_TRIES) {
        setBusy('waking');
        return later(() => void search.current(auto, tries + 1), WAKE_MS);
      }
      setBusy(null);
      if (auto && e instanceof ApiError && searchNotAsked(e.status) && repeat()) {
        asked.current = false; // the load that comes later asks again, if the data still needs it
        return say(e, true);
      }
      // 409: another window was quicker. Its search is the answer to this question too
      if (e instanceof ApiError && e.code === 'search_running') searchRuns(true);
      else {
        await load();
        if (alive.current) say(e);
        return;
      }
    }
    if (!alive.current) return;
    // The screen says "searching" until the next answer is there (load() clears it), else it would say "out of date" for a moment
    busyNow.current = null;
    await load();
  };

  useEffect(() => {
    alive.current = true;
    void load();
    return () => {
      alive.current = false;
      window.clearTimeout(timer.current);
      busyNow.current = null;
      asked.current = false;
    };
  }, [load]);
  // The repeats have ended without an answer: somebody who comes back to the window, or a connection that is back, starts them again
  useEffect(() => {
    const back = () => {
      if (repeatIn(repeats.current) !== null) return;
      repeats.current = 0;
      asked.current = false;
      void load();
    };
    window.addEventListener('focus', back);
    window.addEventListener('online', back);
    return () => {
      window.removeEventListener('focus', back);
      window.removeEventListener('online', back);
    };
  }, [load]);
  // Registered before the listener that loads: the data has changed, so one more automatic search is allowed
  useLiveVersion(() => {
    asked.current = false;
    repeats.current = 0;
  }, ['students', 'config', 'schedule', 'accounts']);
  useLiveVersion(load, ['weekly_plan', 'schedule', 'config', 'students', 'accounts']);

  return { data, state: pageState(data, !!error, busy), error, reload: load, searchAgain: () => void search.current(false) };
}
