/**
 * Contrast check of the design tokens (fix plan step 4): every academy accent × light / dark theme, the text and fill
 * pairings the UI kit uses must reach WCAG AA (4.5:1 for text). Reads src/styles/tokens.css itself, so a palette edit
 * that breaks readability fails here.  npm run check:contrast  (also part of test:unit via contrast.test.ts)
 */
import fs from 'node:fs';
import path from 'node:path';

const STYLES = path.join(import.meta.dirname ?? __dirname, '..', 'src', 'styles');
const CSS = fs.readFileSync(path.join(STYLES, 'tokens.css'), 'utf8') + '\n' + fs.readFileSync(path.join(STYLES, 'skins.css'), 'utf8');

/** The declarations of every rule whose selector matches exactly. */
function block(selector: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(CSS))) {
    const sel = m[1].replace(/\/\*[\s\S]*?\*\//g, '').trim();
    if (!sel.split(',').some((part) => part.trim() === selector)) continue;
    for (const d of m[2].replace(/\/\*[\s\S]*?\*\//g, '').split(';')) {
      const i = d.indexOf(':');
      if (i > 0) out[d.slice(0, i).trim()] = d.slice(i + 1).trim();
    }
  }
  return out;
}

export const ACCENT_IDS = ['ink', 'board', 'walnut', 'clay', 'plum', 'slate'] as const;
/** Looks other than Classic (skins.css) and the mode each one shows in (src/lib/theme.ts SKINS). */
export const SKIN_MODES = { paper: 'light', arctic: 'light', contrast: 'light', midnight: 'dark', forest: 'dark' } as const;

function vars(theme: 'light' | 'dark', accent: string, skin?: string): Record<string, string> {
  return {
    ...block(':root'),
    ...(accent === 'ink' ? {} : block(`:root[data-accent="${accent}"]`)),
    ...(theme === 'dark' ? block(':root[data-theme="dark"]') : {}),
    ...(skin ? block(`:root[data-skin="${skin}"]`) : {}),
  };
}

function resolve(v: Record<string, string>, name: string, depth = 0): string {
  const raw = v[name];
  if (raw === undefined) throw new Error(`missing ${name}`);
  const m = /^var\((--[\w-]+)\)$/.exec(raw);
  if (m && depth < 10) return resolve(v, m[1], depth + 1);
  return raw;
}

function lum(hex: string): number {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function ratio(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** [text token, background token, what it is] */
const PAIRS: [string, string, string][] = [
  ['--cm-on-primary', '--cm-primary', 'primary button text'],
  ['--cm-on-primary', '--cm-primary-hover', 'primary button text (hover)'],
  ['--cm-primary-700', '--cm-surface', 'accent text / links on cards'],
  ['--cm-primary-700', '--cm-bg', 'accent text on the page'],
  ['--cm-primary-700', '--cm-primary-50', 'accent badge'],
  ['--cm-fg', '--cm-bg', 'body text'],
  ['--cm-fg-muted', '--cm-bg', 'secondary text on the page'],
  ['--cm-fg-muted', '--cm-surface', 'secondary text on cards'],
  ['--cm-fg-muted', '--cm-surface-muted', 'secondary text on muted surfaces'],
  ['--cm-fg-subtle', '--cm-surface', 'muted text on cards'],
  ['--cm-fg-subtle', '--cm-bg', 'muted text on the page'],
  ['--cm-on-solid', '--cm-success-600', 'text on a green fill'],
  ['--cm-on-solid', '--cm-danger-600', 'text on a red fill'],
  ['--cm-on-warning', '--cm-warning-600', 'text on an amber fill'],
  ['--cm-on-warning', '--cm-warning-500', 'text on an amber fill (lighter)'],
  ['--cm-success-700', '--cm-success-50', 'success badge'],
  ['--cm-warning-800', '--cm-warning-50', 'warning badge'],
  ['--cm-danger-700', '--cm-danger-50', 'danger badge'],
  ['--cm-danger-700', '--cm-surface', 'error text'],
  ['--cm-nav-fg', '--cm-nav-bg', 'menu items'],
  ['--cm-nav-active-fg', '--cm-nav-active-bg', 'selected menu item'],
];

/** color-mix(in oklab, a share, b), as the browser works it out (opaque colours). */
function mixOklab(a: string, share: number, b: string): string {
  const lab = (hex: string): number[] => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * bl);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * bl);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * bl);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  };
  const [A, B] = [lab(a), lab(b)];
  const [L, x, y] = A.map((v, i) => v * share + B[i] * (1 - share));
  const l = (L + 0.3963377774 * x + 0.2158037573 * y) ** 3, m = (L - 0.1055613458 * x - 0.0638541728 * y) ** 3, s = (L - 0.0894841775 * x - 1.291485548 * y) ** 3;
  return `#${[4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
    .map((c) => Math.min(1, Math.max(0, c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)))
    .map((c) => Math.round(c * 255).toString(16).padStart(2, '0')).join('')}`;
}

/** The numbers on the heatmap of the Absolute Schedule: eight colours and the neutral one, four steps each. */
function heatFailures(v: Record<string, string>, look: string, min: number): string[] {
  const surface = resolve(v, '--cm-surface');
  const none = /^color-mix\(in oklab, var\(--cm-fg\) (\d+)%, var\(--cm-surface\)\)$/.exec(resolve(v, '--cm-heat-none'));
  if (!none) throw new Error('--cm-heat-none is written in a way this check does not know');
  const colours = [...[1, 2, 3, 4, 5, 6, 7, 8].map((i) => resolve(v, `--cm-chart-${i}`)), mixOklab(resolve(v, '--cm-fg'), Number(none[1]) / 100, surface)];
  return colours.flatMap((colour, i) => [1, 2, 3, 4].flatMap((step) => {
    const r = ratio(resolve(v, step === 4 ? '--cm-heat-ink' : '--cm-fg'), mixOklab(colour, parseFloat(resolve(v, `--cm-heat-${step}`)) / 100, surface));
    return r < min ? [`${look}: heatmap colour ${i + 1}, step ${step} = ${r.toFixed(2)}:1`] : [];
  }));
}

export function contrastFailures(min = 4.5): string[] {
  const fails: string[] = [];
  for (const theme of ['light', 'dark'] as const) {
    fails.push(...heatFailures(vars(theme, 'ink'), theme, min));
    for (const accent of ACCENT_IDS) {
      const v = vars(theme, accent);
      for (const [fg, bg, what] of PAIRS) {
        const r = ratio(resolve(v, fg), resolve(v, bg));
        if (r < min) fails.push(`${theme} / ${accent}: ${what} (${fg} on ${bg}) = ${r.toFixed(2)}:1`);
      }
    }
  }
  // Each look brings its own accent, so the academy accent does not matter there
  for (const [skin, mode] of Object.entries(SKIN_MODES)) {
    const v = vars(mode, 'ink', skin);
    fails.push(...heatFailures(v, `look ${skin} (${mode})`, min));
    for (const [fg, bg, what] of PAIRS) {
      const r = ratio(resolve(v, fg), resolve(v, bg));
      if (r < min) fails.push(`look ${skin} (${mode}): ${what} (${fg} on ${bg}) = ${r.toFixed(2)}:1`);
    }
  }
  return fails;
}

if (process.argv[1] && /check-contrast\.ts$/.test(process.argv[1])) {
  const fails = contrastFailures();
  if (fails.length) {
    console.error(`Contrast below 4.5:1 (${fails.length}):\n  ${fails.join('\n  ')}`);
    process.exit(1);
  }
  console.log(`Contrast: every pairing ≥ 4.5:1 in light and dark for ${ACCENT_IDS.length} accents and ${Object.keys(SKIN_MODES).length} looks.`);
}
