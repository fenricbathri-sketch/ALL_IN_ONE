import { useCallback, useRef } from 'react';

/**
 * For a loader that can be asked again before it has answered (month changed, Refresh, a live change): only the newest
 * request may change the screen.
 *   const latest = useLatest();
 *   const mine = latest(); … await …; if (!mine()) return;
 */
export function useLatest() {
  const gate = useRef<ReturnType<typeof latestGate> | null>(null);
  if (!gate.current) gate.current = latestGate();
  const g = gate.current;
  return useCallback(() => g(), [g]);
}

/** The same gate outside React (APP-03: tested in server/lib/latestGate.test.ts). */
export function latestGate() {
  let seq = 0;
  return () => {
    const n = ++seq;
    return () => n === seq;
  };
}
