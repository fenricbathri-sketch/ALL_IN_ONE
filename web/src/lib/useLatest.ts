import { useCallback, useRef } from 'react';

/**
 * For a loader that can be asked again before it has answered (month changed, Refresh, a live change): only the newest
 * request may change the screen.
 *   const latest = useLatest();
 *   const mine = latest(); … await …; if (!mine()) return;
 */
export function useLatest() {
  const seq = useRef(0);
  return useCallback(() => {
    const n = ++seq.current;
    return () => n === seq.current;
  }, []);
}
