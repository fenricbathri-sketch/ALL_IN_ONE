/**
 * The ONE refresh of the whole app (MASTER_IMPLEMENTATION_PROMPT Part 8.1). Any Refresh button asks every open list,
 * count, badge and chart to load again — not only the panel it sits on, so two numbers on one page can never disagree.
 * Nothing comes from a browser cache: the shared copies are dropped first (sharedCache) and every read is `no-store`.
 *
 * One refresh at a time: pressing again while it runs joins the running one, and every Refresh button shows it.
 * What was on screen stays there until the new data is in. If a read fails the old numbers stay and a toast says so.
 */
import { useSyncExternalStore } from 'react';
import { toast } from '../components/ui/Toast';
import { readsOf } from './reads';
import { reloadAllViews } from './useLiveVersion';

/** Long enough to see that something happened, when the answers come at once. */
const MIN_SPIN_MS = 450;
export const REFRESH_TOAST = 'refresh-failed';

let running: Promise<boolean> | null = null;
const subscribers = new Set<() => void>();
const tell = () => subscribers.forEach((s) => s());

/** Reloads every open view, and `also` for data that follows no live counter. Answers whether everything loaded. */
export function refreshAll(also?: () => unknown): Promise<boolean> {
  if (running) return running;
  running = (async () => {
    const [failed] = await Promise.all([
      readsOf(() => reloadAllViews(also)),
      new Promise((r) => setTimeout(r, MIN_SPIN_MS)),
    ]);
    if (!failed.length) {
      toast.dismissKey(REFRESH_TOAST);
      return true;
    }
    toast.show('Could not refresh everything', {
      tone: 'danger',
      key: REFRESH_TOAST,
      detail: `${failed[0]} What you see may be out of date — try again in a moment.`,
    });
    return false;
  })().finally(() => {
    running = null;
    tell();
  });
  tell();
  return running;
}

/** True while a refresh is running (any button, any page). */
export const useRefreshing = () =>
  useSyncExternalStore(
    (fn) => {
      subscribers.add(fn);
      return () => void subscribers.delete(fn);
    },
    () => running !== null
  );
