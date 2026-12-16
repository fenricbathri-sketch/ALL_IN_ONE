/**
 * The academy's batch types in the browser, for staff and coaches: any signed-in account may read them (the table's access
 * rule), while the whole configuration is for staff pages only. Names, codes and sizes are always the academy's own; until
 * they have loaded, the Clevermate standard's are shown.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { getSupabase } from '../../lib/supabase';
import { allBatchTypes, BatchTypeRef, batchTypeName, findBatchType, HasBatchTypes, mainBatchType, sharedBatchTypes, STANDARD_BATCH_TYPES, usableBatchTypes } from '../../../shared/academyConfig';
import { batchTypeNames } from '../../../shared/handover';

let current: HasBatchTypes = null;
let inflight: Promise<void> | null = null;
const listeners = new Set<(t: HasBatchTypes) => void>();

/** The staff pages hand over the types of a configuration they loaded or saved, so nothing is fetched twice. */
export function setBatchTypes(types: BatchTypeRef[]) {
  current = { batch_types: types };
  listeners.forEach((l) => l(current));
}

async function load() {
  const supabase = getSupabase();
  if (!supabase) return;
  const { data, error } = await supabase.from('academy_batch_types').select('*');
  if (!error && data?.length && !current) setBatchTypes(data as BatchTypeRef[]);
}

export interface BatchTypes {
  /** The types a person can choose (hidden ones left out), in the academy's order. */
  list: BatchTypeRef[];
  /** The hidden ones too: older classes and past students keep theirs. */
  all: BatchTypeRef[];
  /** The name of a type, by its own code or the engine's. */
  name: (code: string | null | undefined) => string;
  /** The type a code means, also a hidden one. */
  find: (code: string | null | undefined) => BatchTypeRef | null;
  /** The type that is meant when nothing says which one (the standard: Group). */
  main: BatchTypeRef;
  /** The types with more than one student in a class, the biggest first (the standard: Group, Squad). */
  shared: BatchTypeRef[];
  /** The words of attendance and hand-over lists, by code: "Individual (1-to-1)". */
  labels: Record<string, string>;
  /** For the functions of shared/academyConfig. */
  from: HasBatchTypes;
}

export function useBatchTypes(): BatchTypes {
  const [from, setFrom] = useState<HasBatchTypes>(current);
  useEffect(() => {
    listeners.add(setFrom);
    setFrom(current);
    if (!current) void (inflight ??= load().finally(() => { inflight = null; }));
    return () => void listeners.delete(setFrom);
  }, []);
  return useMemo(() => ({
    list: usableBatchTypes(from),
    all: allBatchTypes(from),
    name: (code) => batchTypeName(from, code),
    find: (code) => findBatchType(from, code),
    main: mainBatchType(from),
    shared: sharedBatchTypes(from),
    labels: batchTypeNames(from?.batch_types ?? STANDARD_BATCH_TYPES),
    from,
  }), [from]);
}

/** A batch type's name in the academy's own words. */
export const BatchTypeName: React.FC<{ code: string | null | undefined }> = ({ code }) => <>{useBatchTypes().name(code)}</>;
