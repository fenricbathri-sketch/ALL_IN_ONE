/**
 * The pictures of the family app's highlights (docs/features/16_family_app.md §5).
 * The database works out the child's own good news and names one of four drawings; the answer carries the drawing itself
 * (a data: address), in the academy's two colours. So the phone needs no second request and shows it offline.
 * Drawings only, never photos: a picture of a child would need its own permission.
 */
type Picture = 'trophy' | 'medal' | 'certificate' | 'level';

interface HighlightRow { highlight_id: string; title: string; subtitle: string | null; date: string; picture: string }
export interface Highlight { highlight_id: string; title: string; subtitle: string | null; image_url: string; date: string }

const HEX = /^#[0-9A-Fa-f]{6}$/;
/** The app's own colours (public.family_academy: an academy that chose none). */
const PRIMARY = '#1E1B4B';
const ACCENT = '#D97706';

const STAR = 'M0-34 10-11 34-9 16 7 22 31 0 18-22 31-16 7-34-9-10-11z';

// Each drawing stays between y = 80 and y = 320 around the middle: a phone cuts the sides, a tablet the top and bottom.
const DRAWINGS: Record<Picture, (accent: string) => string> = {
  trophy: (a) => `<g fill="none" stroke="${a}" stroke-width="14"><path d="M545 118c-52-6-56 74 14 82M655 118c52-6 56 74-14 82"/></g>`
    + `<path fill="${a}" d="M540 94h120v62c0 42-26 70-52 76v32h32c10 0 16 8 16 18v14H544v-14c0-10 6-18 16-18h32v-32c-26-6-52-34-52-76z"/>`
    + `<path fill="#fff" d="${STAR}" transform="translate(600 154) scale(.85)"/><path fill="#fff" fill-opacity=".9" d="M524 300h152v14H524z"/>`,
  medal: (a) => `<path fill="#fff" fill-opacity=".9" d="m548 84 40 92h40l-40-92z"/><path fill="#fff" fill-opacity=".6" d="m652 84-40 92h-40l40-92z"/>`
    + `<circle cx="600" cy="238" r="74" fill="${a}"/><circle cx="600" cy="238" r="58" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="5"/>`
    + `<path fill="#fff" d="${STAR}" transform="translate(600 238)"/>`,
  certificate: (a) => `<rect x="478" y="96" width="244" height="180" rx="12" fill="#fff"/>`
    + `<g fill="none" stroke="#1F2937" stroke-opacity=".3" stroke-width="8" stroke-linecap="round"><path d="M508 138h112M508 168h148M508 198h84"/></g>`
    + `<path fill="${a}" d="m652 246-18 66 30-16 30 16-18-66z"/><circle cx="664" cy="236" r="38" fill="${a}"/>`
    + `<path fill="#fff" d="${STAR}" transform="translate(664 236) scale(.6)"/>`,
  level: (a) => `<g fill="#fff"><path fill-opacity=".35" d="M450 260h84v56h-84z"/><path fill-opacity=".6" d="M538 222h84v94h-84z"/><path fill-opacity=".9" d="M626 184h124v132H626z"/></g>`
    + `<g fill="${a}"><circle cx="688" cy="106" r="22"/><path d="M664 128h48v10h-48zM676 138h24c0 18 6 26 16 34h-56c10-8 16-16 16-34zM652 172h72v12h-72z"/></g>`,
};

const BOARD = [[0, 0], [0, 200], [100, 100], [100, 300], [200, 0], [200, 200], [900, 100], [900, 300], [1000, 0], [1000, 200], [1100, 100], [1100, 300]]
  .map(([x, y]) => `M${x} ${y}h100v100h-100z`).join('');

const made = new Map<string, string>();
/** One drawing as a data: address. An unknown name (a newer database) gets the certificate; a bad colour, the app's own. */
export function highlightPicture(picture: string, primary?: unknown, accent?: unknown): string {
  const kind: Picture = Object.hasOwn(DRAWINGS, picture) ? (picture as Picture) : 'certificate';
  const p = typeof primary === 'string' && HEX.test(primary) ? primary : PRIMARY;
  const a = typeof accent === 'string' && HEX.test(accent) ? accent : ACCENT;
  const key = `${kind}|${p}|${a}`;
  let url = made.get(key);
  if (!url) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 400"><path fill="${p}" d="M0 0h1200v400H0z"/><path fill="#fff" fill-opacity=".06" d="${BOARD}"/>${DRAWINGS[kind](a)}</svg>`;
    url = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
    if (made.size >= 200) made.clear();   // academies × 4 drawings: never grows without an end
    made.set(key, url);
  }
  return url;
}

/** The database's highlights as the app's contract has them (HighlightSchema): the picture's name becomes the picture. */
export function withPictures(rows: unknown, colors: unknown): Highlight[] {
  const c = (colors ?? {}) as { primary?: unknown; accent?: unknown };
  return (Array.isArray(rows) ? (rows as HighlightRow[]) : []).map((r) => ({
    highlight_id: r.highlight_id, title: r.title, subtitle: r.subtitle ?? null, image_url: highlightPicture(r.picture, c.primary, c.accent), date: r.date,
  }));
}
