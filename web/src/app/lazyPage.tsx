import React from 'react';
import { Loader2 } from 'lucide-react';
import { Button, EmptyState } from '../components/ui';

/**
 * Pages load on first open instead of with the whole app (optimisation pass 2026-12-14, hotspot #9: one 478 KB-gzip
 * script held every page).
 *
 * After a new version is deployed, a tab that was already open may ask for a page file of the OLD build, which no
 * longer exists (the server answers 404). Then the page reloads once to pick up the new build. If it still fails (no
 * connection), a message with a Reload button is shown instead of a blank screen. The reload is remembered for a
 * minute per tab, so it can never loop.
 */
const RELOAD_KEY = 'cm_chunk_reload_at';

function reloadedRecently(): boolean {
  try {
    const at = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
    return Date.now() - at < 60_000;
  } catch {
    return true; // no storage: never reload by ourselves
  }
}

const LoadFailed: React.FC = () => (
  <EmptyState
    title="This page could not be loaded"
    message="Check the internet connection, then reload. A new version of the app may also have just been published."
    action={<Button onClick={() => window.location.reload()}>Reload</Button>}
  />
);

/** `lazyPage(() => import('../pages/X'), 'X')` for a page exported by name. */
export function lazyPage<M extends Record<string, unknown>, K extends keyof M & string>(load: () => Promise<M>, name: K) {
  return React.lazy(async () => {
    try {
      const m = await load();
      return { default: m[name] as React.ComponentType<any> };
    } catch (err) {
      if (!reloadedRecently()) {
        try {
          sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
        } catch {
          /* ignore */
        }
        window.location.reload();
        return new Promise<never>(() => undefined); // the page is going away
      }
      console.error('[lazyPage] could not load', name, err);
      return { default: LoadFailed };
    }
  });
}

/** Shown in the page area while a page's file loads (the menu and header stay). */
export const PageLoading: React.FC = () => (
  <div className="flex justify-center py-16" aria-busy="true">
    <span className="sr-only">Loading</span>
    <Loader2 aria-hidden className="w-6 h-6 text-primary animate-spin" />
  </div>
);
