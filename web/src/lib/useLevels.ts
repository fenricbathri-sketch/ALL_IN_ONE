/** Draws a component again when the academy's levels change (shared/levels.ts: in use, order, names); the answer is a counter. */
import { useSyncExternalStore } from 'react';
import { levelsVersion, watchLevels } from '../../shared/levels';

export const useLevelsVersion = (): number => useSyncExternalStore(watchLevels, levelsVersion, levelsVersion);
