/**
 * A change that was seen but whose reload failed (2026-12-31, Gemini's finding F05: "Today" stayed old for good).
 * The shared check (useLiveVersion.ts) remembers the new counters before the pages have loaded. One read refused at that
 * moment (429, 503, a lost connection) left the page old until the next change. Now the same reload is repeated a few times,
 * and once more when somebody comes back to the window. Without React and without a browser, so it can be tested.
 */
/** 5 s for a lost connection, 60 s because the request limit counts by the minute. Then it waits for the next change or for somebody to come back. */
export const REPEAT_MS = [5_000, 20_000, 60_000];

export interface MissedReloads<K> {
  /** Reloads what follows `kinds`, and what an earlier failed reload still owes. */
  round(kinds: K[]): Promise<void>;
  /** Somebody came back: what is still owed is tried at once, and the repeats start again from the first. */
  wake(): void;
  /** Somebody is using the window: what is still owed after the last repeat is tried again, at most once a minute. */
  used(): void;
  /** Nothing is open any more. */
  stop(): void;
}

/** `run` starts the reloads and answers whether everything arrived. `missed` = seen before, so nobody has to be told again. */
export function missedReloads<K>(run: (kinds: K[], missed: K[]) => Promise<boolean>,
  timers = { set: (fn: () => void, ms: number): unknown => setTimeout(fn, ms), clear: (t: unknown) => clearTimeout(t as number), now: () => Date.now() }): MissedReloads<K> {
  const owed = new Set<K>();
  let tries = 0;
  let lastRun = 0;
  let timer: unknown = null;
  /** Rounds started before stop() must not bring anything back. */
  let life = 0;
  const cancel = () => {
    if (timer !== null) timers.clear(timer);
    timer = null;
  };
  const round = async (kinds: K[]): Promise<void> => {
    const missed = [...owed].filter((k) => !kinds.includes(k));
    if (!kinds.length && !missed.length) return;
    const mine = life;
    cancel();
    owed.clear();
    lastRun = timers.now();
    const arrived = await run(kinds, missed).catch(() => false);
    if (mine !== life) return;
    if (arrived) {
      if (!owed.size) tries = 0;
      return;
    }
    [...kinds, ...missed].forEach((k) => owed.add(k));
    // The repeats are used up. After a new change there is still one more: this round has cancelled the one that was waiting
    if (timer !== null || (tries >= REPEAT_MS.length && !kinds.length)) return;
    timer = timers.set(() => {
      timer = null;
      void round([]);
    }, REPEAT_MS[Math.min(tries++, REPEAT_MS.length - 1)]);
  };
  return {
    round,
    wake: () => {
      if (!owed.size) return;
      tries = 0;
      void round([]);
    },
    used: () => {
      if (owed.size && timer === null && timers.now() - lastRun >= 60_000) void round([]);
    },
    stop: () => {
      life++;
      cancel();
      owed.clear();
      tries = 0;
    },
  };
}
