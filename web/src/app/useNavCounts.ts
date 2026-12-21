import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import { useLiveVersion } from '../lib/useLiveVersion';
import { onScreenMonth, screenMonth } from '../lib/scheduleMonth';
import type { BadgeKey } from './nav';

type Counts = Partial<Record<BadgeKey, number>>;

/**
 * Badge counts for the staff sidebar (pending approvals; the open problems on the Action Center page, for the month on screen
 * — owner 2026-12-21: exactly the page's number, so the page reports its own number too, `reportOpenProblems`). One shared copy for every screen that
 * shows them (the sidebar and Today used to fetch them separately, each on its own 60 s timer). Fetched once, then only
 * when attendance changes (approvals) or — at most every 2 minutes — when the schedule changes (attention; the server
 * keeps that count for 5 minutes anyway).
 */
let counts: Counts = {};
let loadedAt = 0;
/** The number the open Action Center page counted itself: it wins over the server's kept one until the page closes. */
let page: { month: string; n: number } | null = null;
let inflight: Promise<void> | null = null;
const subscribers = new Set<(c: Counts) => void>();

function load(force = false) {
  if (inflight) return inflight;
  if (!force && loadedAt && Date.now() - loadedAt < 120_000) return Promise.resolve();
  const month = screenMonth();
  inflight = apiFetch<{ counts: Counts }>(`/api/nav-counts?month=${month}`)
    .then((r) => {
      if (month !== screenMonth()) return;   // another month came on screen meanwhile: asked again below
      counts = { ...r.counts, ...(page?.month === month ? { attention: page.n } : {}) };
      loadedAt = Date.now();
      subscribers.forEach((s) => s(counts));
    })
    .catch(() => undefined)
    .finally(() => {
      inflight = null;
      if (month !== screenMonth()) void load(true);
    });
  return inflight;
}

export function useNavCounts(enabled: boolean): Counts {
  const [c, setC] = useState<Counts>(counts);
  useEffect(() => {
    if (!enabled) return;
    subscribers.add(setC);
    void load(!loadedAt);
    const off = onScreenMonth(() => void load(true));
    return () => {
      subscribers.delete(setC);
      off();
    };
  }, [enabled]);
  useLiveVersion(() => void load(true), ['attendance'], enabled);
  // the server keeps the attention count per schedule version, so following every schedule change is cheap
  useLiveVersion(() => void load(true), ['schedule'], enabled);
  return c;
}

/** After an own approval / review: the badge follows at once. */
export const refreshNavCounts = () => void load(true);

/** The Action Center page just counted its own open problems: the badge shows the same number at once. */
export function reportOpenProblems(month: string, n: number | null) {
  page = n === null ? null : { month, n };
  if (n === null || month !== screenMonth() || counts.attention === n) return;
  counts = { ...counts, attention: n };
  subscribers.forEach((s) => s(counts));
}

/** Signed out or another account signed in: never show the previous account's badges. */
export function resetNavCounts() {
  counts = {};
  page = null;
  loadedAt = 0;
  subscribers.forEach((s) => s(counts));
}
