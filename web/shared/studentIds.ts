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

/**
 * A sample ID for the hints (CUST-08), made the way the database makes one (public.next_student_code): the batch type's own start,
 * else the academy's start + the type's code, then the level, then a 3-digit number (001 here; the real one counts up per type and
 * level, and showing a sample never takes one). Uses the first active level and an active type without its own start when there is
 * one; ownStart = that type's own start wins over the academy's. null when there is no active level or type, or no valid start.
 */
export function sampleStudentId(start: string | null | undefined,
  types: { code: string; student_id_prefix?: string | null; active?: boolean }[],
  levels: { number: number; active?: boolean }[]): { id: string; type: string; level: number; ownStart: boolean } | null {
  const clean = cleanIdStart(start);
  const live = types.filter((t) => t.active !== false && t.code);
  const level = levels.filter((l) => l.active !== false && l.number >= 1).map((l) => l.number).sort((a, b) => a - b)[0];
  if (!clean || !live.length || level === undefined) return null;
  const type = live.find((t) => !t.student_id_prefix) ?? live[0];
  const ownStart = !!type.student_id_prefix;
  return { id: `${ownStart ? type.student_id_prefix : clean + type.code}${level}001`, type: type.code, level, ownStart };
}

/** The hint under the ID start (CUST-08): a sample, never "the next ID", and the type's own start when it wins. */
export function sampleIdText(start: string | null | undefined, types: Parameters<typeof sampleStudentId>[1], levels: Parameters<typeof sampleStudentId>[2]): string | undefined {
  const s = sampleStudentId(start, types, levels);
  if (!s) return undefined;
  const base = `Sample: ${s.id} for a Level ${s.level} student in batch type ${s.type} (the last 3 digits count up per type and level).`;
  return s.ownStart ? `${base} Batch type ${s.type} has its own ID start, which is used instead of this one.` : base;
}
