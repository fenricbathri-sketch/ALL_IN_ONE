import { useCallback, useEffect, useState } from 'react';
import { apiFetch, ApiError } from '../../lib/api';
import type { AcademyConfig, ImpactItem } from '../../../shared/academyConfig';
import { setBatchTypes } from './batchTypes';
import { applyBasicsOf } from '../../../shared/basics';

export interface ConfigPreview {
  errors: Record<string, string>;
  impact: ImpactItem[];
  impact_hash: string;
  blocking: boolean;
  needs_confirm: boolean;
  version: number;
}

export interface ConfigVersion {
  version: number;
  reason: string | null;
  impact: ImpactItem[];
  changed_by: string | null;
  changed_by_name: string | null;
  changed_at: string;
}

let cached: AcademyConfig | null = null;
const listeners = new Set<(c: AcademyConfig) => void>();

/** Screens that open together share one request (optimisation pass 2026-12-14: two forms on one page fetched twice). */
let inflight: Promise<AcademyConfig> | null = null;

export async function loadAcademyConfig(force = false): Promise<AcademyConfig> {
  if (cached && !force) return cached;
  if (inflight && !force) return inflight;
  const p = apiFetch<{ config: AcademyConfig }>('/api/academy-config').then((r) => {
    cached = r.config;
    setBatchTypes(r.config.batch_types);
    applyBasicsOf(r.config);
    listeners.forEach((l) => l(r.config));
    return r.config;
  });
  inflight = p;
  try {
    return await p;
  } finally {
    if (inflight === p) inflight = null;
  }
}

/** The academy configuration for forms (hours → presets, batch type names, levels). Staff pages only. */
export function useAcademyConfig() {
  const [config, setConfig] = useState<AcademyConfig | null>(cached);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    listeners.add(setConfig);
    if (!cached) loadAcademyConfig().catch((e) => setError(e.message));
    return () => {
      listeners.delete(setConfig);
    };
  }, []);
  const reload = useCallback(() => loadAcademyConfig(true).then(setConfig), []);
  return { config, error, reload };
}

export const previewAcademyConfig = (config: AcademyConfig) =>
  apiFetch<ConfigPreview>('/api/academy-config/preview', { method: 'POST', body: { config } });

export async function saveAcademyConfig(config: AcademyConfig, version: number, confirmHash: string | null, reason: string) {
  try {
    const r = await apiFetch<{ config: AcademyConfig; version: number; changed: string[] }>('/api/academy-config', {
      method: 'PUT',
      body: { config, version, confirm_hash: confirmHash, reason },
    });
    cached = r.config;
    setBatchTypes(r.config.batch_types);
    applyBasicsOf(r.config);
    listeners.forEach((l) => l(r.config));
    return r;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw e;
  }
}

export const getSetupState = () => apiFetch<{ setup_done: boolean; can_apply: boolean }>('/api/academy-setup');

/** The end of the setup wizard: the whole configuration, the names of the levels included. */
export async function saveAcademySetup(config: AcademyConfig, version: number, confirmHash: string | null): Promise<AcademyConfig> {
  const r = await apiFetch<{ config: AcademyConfig }>('/api/academy-setup', { method: 'POST', body: { config, version, confirm_hash: confirmHash } });
  cached = r.config;
  setBatchTypes(r.config.batch_types);
  applyBasicsOf(r.config);
  listeners.forEach((l) => l(r.config));
  return r.config;
}

export const getConfigVersion = (version: number) => apiFetch<{ config: AcademyConfig }>(`/api/academy-config/versions/${version}`).then((r) => r.config);

/** One engine rule as the database describes it (table academy_engine_rules). {main} and {shared} in a name are the academy's batch types. */
export interface EngineRule {
  key: string;
  rule_group: string;
  name: string;
  meaning: string;
  kind: 'switch' | 'whole' | 'decimal' | 'choice' | 'times' | 'times_by_day' | 'weekdays' | 'months';
  default_value: unknown;
  min_value: number | null;
  max_value: number | null;
  options: string[] | null;
  /** Changed by a Super Admin only. */
  advanced: boolean;
  value: unknown;
}

export const listEngineRules = () => apiFetch<{ rules: EngineRule[] }>('/api/academy-config/engine-rules').then((r) => r.rules);

export const listConfigVersions = () => apiFetch<{ versions: ConfigVersion[] }>('/api/academy-config/versions').then((r) => r.versions);
