/**
 * Where new student IDs start (owner 2026-12-22, decision 6): the setup wizard suggests the initials of the academy's name, the admin
 * can change it in Settings, and the database keeps it in academy_settings.student_id_start (1–8 capitals or digits, checked there
 * too). Clevermate's own start is CM and never comes from this suggestion. Renaming the academy never changes an ID already given.
 */
export const ID_START_PATTERN = /^[A-Z0-9]{1,8}$/;

/** A Latin letter or digit, accents taken off ("É" → "E"); anything else gives nothing. */
const plain = (ch: string): string => {
  const c = ch.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  return /^[A-Z0-9]$/.test(c) ? c : '';
};

/**
 * The suggested ID start: the first letter or digit of each word ("Royal Chess Academy" → "RCA"), the first two of a name with one
 * word ("Knights" → "KN"), at most 8; "Clevermate" keeps CM. Empty when the name has no Latin letter or digit: the admin types one then.
 */
export function suggestIdStart(academyName: string | null | undefined): string {
  if (/^\s*clevermate\s*$/i.test(String(academyName ?? ''))) return 'CM';   // Clevermate's own start stays CM
  const words = String(academyName ?? '')
    .split(/[\s\-_/&.,+()]+/)
    .map((w) => [...w].map(plain).join(''))
    .filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 2);
  return words.map((w) => w[0]).join('').slice(0, 8);
}

/** The typed start as the database keeps it, or null when it can't be one. */
export function cleanIdStart(v: string | null | undefined): string | null {
  const s = String(v ?? '').trim().toUpperCase();
  return ID_START_PATTERN.test(s) ? s : null;
}
