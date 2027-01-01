/**
 * The ONE refresh check of the whole app (the earlier scheduler's "ScheduleChanged" events, M0.10; optimisation pass 2026-11-22).
 * Netlify functions can't hold an event stream open, so the app asks for one row of change counters every 10 s while
 * somebody works in the tab (less often when idle, H1b), on focus, and right after its own writes — straight from
 * Supabase (public.live_version(), active
 * accounts only), not through a web function. Each screen says which counters it follows and reloads only when one of
 * them moved. No screen runs a timer of its own any more.
 *
 * Counters (fees, records, students added for the live charts, 2026-12-12): schedule data (the engine's data version), academy configuration, accounts (role, coaching on / off,
 * approver switch, active / inactive, name — owner 2026-11-18), attendance (requests, records), class logs (Weekly
 * reports), coach attendance (Group K), curriculum, audit (the newest audit entry: Recent changes), and sessions (a
 * re-published month's class sessions, rosters and quotas: Today, My schedule, quota views — Part A4, 2026-12-13), and
 * weekly_plan (the Absolute Schedule: a new proposal, later every change of the fixed week — 2026-12-30).
 */
import { useEffect, useRef, useState } from 'react';
import { apiFetch } from './api';
import { getSupabase } from './supabase';
import { duringRefresh } from './sharedCache';
import { missedReloads } from './missedReloads';
import { readsOf } from './reads';

export type LiveKind = 'schedule' | 'config' | 'accounts' | 'attendance' | 'class_logs' | 'coach_attendance' | 'curriculum' | 'audit' | 'fees' | 'records' | 'students' | 'sessions' | 'weekly_plan';
type Versions = Partial<Record<LiveKind, number | null>>;
const KINDS: LiveKind[] = ['schedule', 'config', 'accounts', 'attendance', 'class_logs', 'coach_attendance', 'curriculum', 'audit', 'fees', 'records', 'students', 'sessions', 'weekly_plan'];
/** While somebody is working in the tab. Through our own web function (an older database) it stays at IDLE_MS, to spare the server. */
const POLL_MS = 10_000;
/** A minute after the last click, key or movement of the mouse. */
const IDLE_MS = 30_000;
/** How often the clock looks whether a check is due. Not how often it asks: with 10 s here, a check on focus or after an own write moved the next one to up to 19 s. */
const TICK_MS = 2_000;
/** Focus and visibilitychange arrive together: one check covers both. */
const MIN_GAP_MS = 4_000;

interface Listener {
  kinds: LiveKind[];
  fn: () => unknown;
  /** A page that waits for its Refresh button: told that something changed, instead of being loaded again */
  changed?: () => unknown;
}
const listeners = new Set<Listener>();
let last: Versions | null = null;
let timer: number | undefined;
let inflight: Promise<void> | null = null;
let lastPoll = 0;
/** When the last check came back (the live dot on charts: "updated 12 s ago"). */
export let lastCheckAt = 0;
/** The database function is older than this app (migration not applied yet): use the web function meanwhile. */
let viaApi = false;

async function readVersions(): Promise<Record<string, number | null>> {
  const sb = getSupabase();
  if (sb && !viaApi) {
    const { data, error } = await sb.rpc('live_version');
    if (!error && data) return data as Record<string, number | null>;
    // 42501 = not allowed (old grant) · PGRST202 = function not found: fall back, never fail the screens
    if (error && (error.code === '42501' || error.code === 'PGRST202' || /permission|not find/i.test(error.message))) viaApi = true;
    else if (error) throw error;
  }
  return apiFetch<Record<string, number | null>>('/api/live-version');
}

const remember = (v: Record<string, number | null>) => {
  last = Object.fromEntries(KINDS.map((k) => [k, v[`${k}_version`] ?? null])) as Versions;
  lastCheckAt = Date.now();
};

/**
 * A Refresh button (src/lib/refresh.ts): every open view loads again, whatever the counters say. The counters are read
 * first, so a change that lands while the views load is still seen by the next check, and one that is already in the
 * new data does not reload the page a second time.
 */
export async function reloadAllViews(also?: () => unknown): Promise<void> {
  let moved: LiveKind[] = [];
  await readVersions()
    .then((v) => {
      const prev = last;
      remember(v);
      if (prev) moved = KINDS.filter((k) => prev[k] !== last![k]);
      window.dispatchEvent(new CustomEvent<LiveKind[]>('cm-live-check', { detail: KINDS }));
    })
    .catch(() => undefined); // counted by reads.ts; the views may still load
  const loads: unknown[] = [];
  const call = (fn: () => unknown) => {
    try {
      loads.push(fn());
    } catch (e) {
      loads.push(Promise.reject(e));
    }
  };
  duringRefresh(() => {
    [...listeners].forEach((l) => {
      // First seen here, so no later check will tell it. Before the load: a page that loads now drops the note again
      if (l.changed && l.kinds.some((k) => moved.includes(k))) l.changed();
      call(l.fn);
    });
    if (also) call(also);
  });
  await Promise.allSettled(loads);
}

/** Loads the screens that follow `kinds`; a read that failed on the way is asked for again (missedReloads.ts). */
const reloads = missedReloads<LiveKind>(async (kinds, missed) => {
  const failed = await readsOf(() => duringRefresh(() => {
    [...listeners].forEach((l) => {
      if (l.kinds.some((k) => kinds.includes(k))) (l.changed ?? l.fn)();
      // a page that waits for its Refresh button has been told already
      else if (!l.changed && l.kinds.some((k) => missed.includes(k))) l.fn();
    });
  }));
  return !failed.length;
});

async function check(): Promise<void> {
  if (document.visibilityState !== 'visible' || !listeners.size) return;
  lastPoll = Date.now();
  try {
    const v = await readVersions();
    const prev = last;
    remember(v);
    if (!prev) {
      window.dispatchEvent(new CustomEvent<LiveKind[]>('cm-live-check', { detail: [] }));
      return;
    }
    // A counter the database does not have yet (migration not applied) reads null both times: never a change
    const changed = KINDS.filter((k) => prev[k] !== last![k]);
    window.dispatchEvent(new CustomEvent<LiveKind[]>('cm-live-check', { detail: changed }));
    if (changed.length) void reloads.round(changed); // not waited for: the next check must not wait for slow pages
  } catch {
    /* offline or signed out: try again next time */
  }
}

/** An own write while a check is on its way: check once more after it, so the write is never missed. */
let again = false;
function poll(force = false): Promise<void> {
  if (inflight) {
    if (force) again = true;
    return inflight;
  }
  if (!force && Date.now() - lastPoll < MIN_GAP_MS) return Promise.resolve();
  inflight = check().finally(() => {
    inflight = null;
    if (again) {
      again = false;
      void poll(true);
    }
  });
  return inflight;
}
const onWake = () => {
  if (document.visibilityState === 'visible') reloads.wake();
  void poll();
};
/** api.ts after a successful write of this person: check at once (the change shows everywhere in this tab). */
const onOwnWrite = () => void poll(true);

/**
 * Idle back-off (Group H, H1b): a tab nobody is using checks less often — every 10 s while someone is using it (owner
 * 2026-12-30: "like real time"; one small row from Supabase, neither the web server nor the engine is woken), every 30 s
 * after one idle minute, every 2 min after 5, every 5 min after 30 — and checks at once when they come back. Every check
 * is a request to Supabase (egress), and an open screen reloads its data after each change it sees.
 */
const IDLE_STEPS: [idleMs: number, gapMs: number][] = [
  [30 * 60_000, 5 * 60_000],
  [5 * 60_000, 2 * 60_000],
  [60_000, IDLE_MS],
];
let lastActivity = Date.now();
/** Exported for its test. */
export const checkGap = (idleMs: number, throughServer: boolean): number =>
  Math.max(IDLE_STEPS.find(([idle]) => idleMs >= idle)?.[1] ?? POLL_MS, throughServer ? IDLE_MS : 0);
const gapNow = () => checkGap(Date.now() - lastActivity, viaApi);
const onTick = () => {
  if (Date.now() - lastPoll >= gapNow() - 1_000) void poll();
};
const onActivity = () => {
  const wasIdle = Date.now() - lastActivity >= 60_000;
  lastActivity = Date.now();
  reloads.used();
  if (wasIdle && Date.now() - lastPoll >= gapNow()) void poll();
};
/** Moving the mouse counts too (2026-12-31): somebody who reads and points waited up to 30 s for another person's change. */
const ACTIVITY_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const;

function start() {
  if (timer !== undefined) return;
  timer = window.setInterval(onTick, TICK_MS);
  window.addEventListener('focus', onWake);
  window.addEventListener('online', onWake);
  window.addEventListener('cm-own-write', onOwnWrite);
  document.addEventListener('visibilitychange', onWake);
  ACTIVITY_EVENTS.forEach((e) => window.addEventListener(e, onActivity, { passive: true, capture: true }));
  lastActivity = Date.now();
  void poll(true);
}

function stop() {
  if (listeners.size) return;
  window.clearInterval(timer);
  timer = undefined;
  last = null;
  reloads.stop();
  window.removeEventListener('focus', onWake);
  window.removeEventListener('online', onWake);
  window.removeEventListener('cm-own-write', onOwnWrite);
  document.removeEventListener('visibilitychange', onWake);
  ACTIVITY_EVENTS.forEach((e) => window.removeEventListener(e, onActivity, { capture: true } as EventListenerOptions));
}

/**
 * Calls onChange when one of `kinds` changed (anywhere, by anyone). Default: schedule data or the academy configuration.
 * `enabled = false` (e.g. signed out) registers nothing.
 */
export function useLiveVersion(onChange: () => unknown, kinds: LiveKind[] = ['schedule', 'config'], enabled = true) {
  const ref = useRef(onChange);
  ref.current = onChange;
  const kindsKey = kinds.join(',');
  useEffect(() => {
    if (!enabled) return;
    const l: Listener = { kinds: kindsKey.split(',') as LiveKind[], fn: () => ref.current() };
    listeners.add(l);
    start();
    return () => {
      listeners.delete(l);
      stop();
    };
  }, [kindsKey, enabled]);
}

/**
 * For a page whose text must not change while somebody reads or copies it (Messages, owner 2026-12-21): a change is only
 * noted — the answer is when it was seen — and a Refresh button calls `load`. The page compares it with the time its
 * data was asked for (useEngine: loadedFrom), so a refresh that failed keeps the note and one that worked drops it.
 */
export function useChangedAt(load: () => unknown, kinds: LiveKind[] = ['schedule', 'config']): number {
  const [at, setAt] = useState(0);
  const ref = useRef(load);
  ref.current = load;
  const kindsKey = kinds.join(',');
  useEffect(() => {
    const l: Listener = { kinds: kindsKey.split(',') as LiveKind[], fn: () => ref.current(), changed: () => setAt(Date.now()) };
    listeners.add(l);
    start();
    return () => {
      listeners.delete(l);
      stop();
    };
  }, [kindsKey]);
  return at;
}

/** After an own write: check right away (others' screens pick it up within 10 s while they are used, 30 s after a quiet minute). */
export const refreshLiveVersion = () => void poll(true);

/**
 * After a write whose published copies are re-built in the background (queueResync: a coach hand-over, its Undo), the
 * class sessions and coach attendance counters move a few seconds AFTER the answer. A few follow-up checks (2, 5, 10,
 * 20 s) let every open view of this tab follow without waiting for the 30 s check (BREAK_HANDOVER Part 7). A new call
 * restarts the series; a check that finds nothing changed costs one small request.
 */
let settleTimers: number[] = [];
export function settleLiveVersion(delays: number[] = [2_000, 5_000, 10_000, 20_000]): void {
  settleTimers.forEach((t) => window.clearTimeout(t));
  settleTimers = delays.map((d) => window.setTimeout(() => void poll(true), d));
}
