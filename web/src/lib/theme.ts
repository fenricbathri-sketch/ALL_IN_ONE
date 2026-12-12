/**
 * Look + light / dark. Sets <html data-skin> and <html data-theme>, which tokens.css and skins.css read.
 *
 * Looks (UI_REDESIGN_PROMPT.md section 5, per person, this browser): Classic follows the light / dark / system choice and
 * the academy's accent; every other look has its own mode and accent. A change fires `cm-theme-change` on window so
 * anything that reads computed colours (the phone's status bar) can follow.
 */
export type ThemePref = 'light' | 'dark' | 'system';
export type SkinId = 'classic' | 'paper' | 'arctic' | 'midnight' | 'forest' | 'contrast';

export interface SkinInfo {
  id: SkinId;
  label: string;
  hint: string;
  /** null = follows the light / dark / system choice */
  mode: 'light' | 'dark' | null;
}

export const SKINS: SkinInfo[] = [
  { id: 'classic', label: 'Classic', hint: 'Graphite tournament hall, light or dark', mode: null },
  { id: 'paper', label: 'Paper', hint: 'Warm cream score sheet, ink blue', mode: 'light' },
  { id: 'arctic', label: 'Arctic', hint: 'Cool grey-blue, crisp corners', mode: 'light' },
  { id: 'midnight', label: 'Midnight', hint: 'Deep navy for evening sessions', mode: 'dark' },
  { id: 'forest', label: 'Forest', hint: 'Green board felt, mint accent', mode: 'dark' },
  { id: 'contrast', label: 'High contrast', hint: 'Black ink, strong borders', mode: 'light' },
];

const KEY = 'clevermate_theme';
const SKIN_KEY = 'clevermate_skin';

export function getThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'light' || v === 'dark' || v === 'system') return v;
  } catch {
    /* storage unavailable */
  }
  return 'light';
}

export function getSkin(): SkinId {
  try {
    const v = localStorage.getItem(SKIN_KEY);
    if (SKINS.some((s) => s.id === v)) return v as SkinId;
  } catch {
    /* storage unavailable */
  }
  return 'classic';
}

function resolve(pref: ThemePref): 'light' | 'dark' {
  if (pref !== 'system') return pref;
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** The mode a look shows in (Classic: the person's light / dark / system choice). */
export function modeOf(skin: SkinId, pref: ThemePref = getThemePref()): 'light' | 'dark' {
  return SKINS.find((s) => s.id === skin)?.mode ?? resolve(pref);
}

export function applyTheme(pref: ThemePref = getThemePref(), skin: SkinId = getSkin()) {
  const root = document.documentElement;
  if (skin === 'classic') root.removeAttribute('data-skin');
  else root.setAttribute('data-skin', skin);
  root.setAttribute('data-theme', modeOf(skin, pref));
  // The phone's status bar takes the page's surface colour (tokens.css), so it follows the look
  const surface = getComputedStyle(root).getPropertyValue('--cm-surface').trim();
  const meta = document.querySelector('meta[name="theme-color"]');
  if (surface && meta) meta.setAttribute('content', surface);
  window.dispatchEvent(new Event('cm-theme-change'));
}

export function setThemePref(pref: ThemePref) {
  try {
    localStorage.setItem(KEY, pref);
  } catch {
    /* storage unavailable */
  }
  applyTheme(pref);
}

export function setSkin(skin: SkinId) {
  try {
    if (skin === 'classic') localStorage.removeItem(SKIN_KEY);
    else localStorage.setItem(SKIN_KEY, skin);
  } catch {
    /* storage unavailable */
  }
  applyTheme(getThemePref(), skin);
}

if (typeof window !== 'undefined') {
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
    if (getThemePref() === 'system') applyTheme('system');
  });
}
