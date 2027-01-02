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
  /** The newest answer, also before the page has drawn it. */
  newest: () => PlanAnswer | null;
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
  /** The repeats have ended without an answer. A mark of its own: the load after the last refused search works and starts the count again. */
  const gaveUp = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const newest = useRef<PlanAnswer | null>(null);
  const latest = useLatest();
  const setBusy = (b: Busy) => {
    busyNow.current = b;
    setBusyState(b);
  };
  const later = (fn: () => unknown, ms: number) => {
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

  /** Asks again a little later; false: it was tried often enough. */
  const repeat = (what: () => unknown): boolean => {
    const ms = repeatIn(repeats.current);
    if (ms === null) {
      gaveUp.current = true;
      return false;
    }
    repeats.current += 1;
    later(what, ms);
    return true;
  };
  /** The repeats start again from the first one, and one more automatic search is allowed. */
  const fresh = () => {
    asked.current = false;
    repeats.current = 0;
    gaveUp.current = false;
  };

  const search = useRef<(auto: boolean, tries?: number) => Promise<void>>(async () => undefined);
  /** true: it failed and has said so. */
  const loading = useRef<Promise<boolean> | null>(null);
  const load = useCallback((): Promise<boolean> => (loading.current = (async () => {
    // While the engine wakes up, the search that waits keeps the timer and decides what comes next; a saved change still has to be shown
    const waking = () => busyNow.current === 'waking';
    const mine = latest();
    if (!waking()) window.clearTimeout(timer.current);
    try {
      const a = await apiFetch<PlanAnswer>('/api/weekly-plan');
      if (!mine() || !alive.current) return false;
      setWeekStart(a.config.basics?.week_starts_on);
      newest.current = a;
      setData(a);
      setBusyState(busyNow.current);
      setError(null);
      running.current = a.last_search?.state === 'running';
      if (waking()) return false;
      const next = nextStep(a, asked.current, busyNow.current);
      // Before a search it is not over yet: loads that work and searches that are refused would go round for ever
      if (next !== 'search') repeats.current = 0;
      if (!a.out_of_date) gaveUp.current = false;
      if (next === 'poll') later(load, POLL_MS);
      else if (next === 'search') void search.current(true);
      return false;
    } catch (e) {
      if (!mine() || !alive.current) return false;
      setBusyState(busyNow.current);
      if (waking()) return say(e, true), true;
      const lost = didNotArrive(e); // a refusal (signed out, no access any more) is an answer: asking again changes nothing
      if (lost && running.current) later(load, POLL_MS);
      say(e, lost && (running.current || repeat(load)));
      return true;
    }
  })()), [latest]);

  search.current = async (auto, tries = 0) => {
    asked.current = true;
    if (!tries) setBusy('asking');
    setError(null);
    try {
      const r = await apiFetch<Started>('/api/weekly-plan/search', { method: 'POST', body: { auto } });
      repeats.current = 0;
      gaveUp.current = false;
      if (r.started || r.reason === 'search_running') searchRuns(!r.started);
    } catch (e) {
      if (!alive.current) return;
      if (e instanceof ApiError && e.code === 'scheduler_waking' && tries < WAKE_TRIES) {
        setBusy('waking');
        return later(() => void search.current(auto, tries + 1), WAKE_MS);
      }
      setBusy(null);
      // By itself: load first, it asks again if the data still needs it. After a click: the same search once more
      if (e instanceof ApiError && searchNotAsked(e.status) && repeat(auto ? load : () => search.current(false))) {
        asked.current = false;
        return say(e, true);
      }
      // 409: another window was quicker. Its search is the answer to this question too
      if (e instanceof ApiError && e.code === 'search_running') searchRuns(true);
      else {
        const told = await load();
        if (alive.current && !told) say(e);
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
  // Somebody who comes back to the window, or a connection that is back, starts the ended repeats again
  useEffect(() => {
    const back = () => {
      if (!gaveUp.current) return;
      fresh();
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
  useLiveVersion(fresh, ['students', 'config', 'schedule', 'accounts']);
  useLiveVersion(load, ['weekly_plan', 'schedule', 'config', 'students', 'accounts']);

  /** After an own change, and "Try again" in the red line. Done when the newest load is: the change counters can start one at the same moment, and then only that one counts. */
  const reload = async () => {
    if (gaveUp.current) fresh();
    let mine = load();
    await mine;
    while (loading.current && loading.current !== mine) await (mine = loading.current);
  };

  return { data, state: pageState(data, !!error, busy), error, reload, newest: () => newest.current, searchAgain: () => void search.current(false) };
}
