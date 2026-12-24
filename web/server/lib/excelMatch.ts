/**
 * Excel start, step 3: who is who in the file (docs/PLAN_excel_start_2026-12-21.md section 4). Pure, no database.
 *   same ID and the name fits → the same person · same name + same date of birth → the same person · same name, another date of
 *   birth → different people · same name without one, or a close name → a question, never a guess · else a new person.
 * Dates of birth are compared here and go into the plan for the database; they never go into what the browser gets.
 */
import type { Answers, CheckPerson, CheckQuestion, FileNote, Who, WhoClass } from '../../shared/excelStart';

type Free = Record<string, [string, string][]>;
export interface FileStudent { row: number; name: string; id: string; dob: string | null; level: number | null; batch_type: string | null; monthly_classes: number | null; free: Free; free_unread?: string[] }
export interface FileCoach { row: number; name: string; dob: string | null; designation: string; levels: number[]; free: Free; free_unread?: string[] }
export interface FileRow { row: number; name: string; id: string; classes: { date: string; start: string; coach: string }[] }
export interface StartFile {
  month: string | null; month_now: { locked: boolean; classes: number } | null; students: FileStudent[]; coaches: FileCoach[]; schedule: FileRow[];
  problems: { sheet: string; row: number | null; text: string; stops: boolean }[];
  /** Who plays when a Sunday class of the file is a tournament (the engine's own rule); null or missing: every class is a regular class. */
  sunday_tournaments?: { levels: number[]; batch_types: string[] } | null;
}
export interface KnownStudent {
  id: string; name: string; code: string | null; old_codes: string[]; level: number; level_unresolved: boolean; batch_type: string | null;
  monthly_classes: number | null; left: boolean; dob: string | null;
}
export interface KnownCoach { id: string; name: string; keys: string[]; left: boolean; levels: number[]; dob: string | null }
export interface OpenDay { weekday: number; opens: string; closes: string }
export interface Known { students: KnownStudent[]; coaches: KnownCoach[]; hours?: OpenDay[] }

export interface PlanPerson { key: string; kind: 'student' | 'coach'; action: 'new' | 'same' | 'ask' | 'left_out'; id?: string; person: Record<string, unknown>; candidates?: string[]; why?: string }
export interface PlanSeat { date: string; start: string; student: string; coach: string; coach_name: string }
export interface MatchResult {
  people: PlanPerson[]; seats: PlanSeat[]; stops: FileNote[]; notes: FileNote[]; shown: CheckPerson[];
  questions: (Omit<CheckQuestion, 'candidates'> & { candidates: string[] })[]; classes: number; not_in_file: number;
}

/** Capitals, extra spaces, dots and accents never matter. */
export const normName = (s: string): string =>
  s.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[.,'’`_]/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase();
const normId = (s: string | null | undefined) => String(s || '').trim().toUpperCase();

/** One letter wrong in a longish name, or two in a long one. */
function fewLettersApart(a: string, b: string): boolean {
  const max = Math.min(a.length, b.length) >= 10 ? 2 : Math.min(a.length, b.length) >= 4 ? 1 : 0;
  if (!max || Math.abs(a.length - b.length) > max) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = row;
  }
  return prev[b.length] <= max;
}
/** "ARUN K" / "ARUN KUMAR" / "KUMAR ARUN" / "ARUNN KUMAR": near enough to ask, never to decide. Takes normalised names. */
export function closeNames(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b || fewLettersApart(a.replace(/ /g, ''), b.replace(/ /g, ''))) return true;
  const [short, long] = [a.split(' '), b.split(' ')].sort((x, y) => x.length - y.length);
  const left = [...long];
  let whole = false;
  for (const w of [...short].sort((x, y) => y.length - x.length)) {
    let i = left.indexOf(w);
    if (i >= 0) whole ||= w.length > 2;
    else i = left.findIndex((l) => (w.length === 1 || l.length === 1) && l[0] === w[0]);
    if (i < 0) return false;
    left.splice(i, 1);
  }
  return whole;
}

/** keys: a coach's other names (the engine's name for them, other spellings). */
interface Person { id: string; name: string; keys?: string[]; left: boolean; dob: string | null }
const namesOf = (p: Person) => [p.name, ...(p.keys || [])].map(normName);
type Verdict = { action: 'new' | 'same' | 'ask'; id?: string; why?: string; candidates?: string[]; stop?: string; note?: string };
const MAX_CANDIDATES = 5;

/** Rules 2–6 for someone without a known ID. `taken`: people another row of the file already is. */
function byName(name: string, dob: string | null, all: Person[], taken: Set<string>, wakeUp: string): Verdict {
  const n = normName(name);
  const free = all.filter((p) => !taken.has(p.id));
  const same = free.filter((p) => namesOf(p).includes(n));
  const born = same.filter((p) => dob && p.dob === dob);
  if (born.length === 1) return born[0].left ? { action: 'same', stop: `is a past ${wakeUp}` } : { action: 'same', id: born[0].id };
  const other = (p: Person) => Boolean(dob && p.dob && p.dob !== dob);
  const past = same.some((p) => p.left && !other(p)) ? { note: 'someone with this name left the academy. If it is the same person, bring them back in the app first.' } : {};
  const ask = (list: Person[], why: string): Verdict => ({ action: 'ask', why, candidates: list.slice(0, MAX_CANDIDATES).map((p) => p.id), ...past });
  if (born.length && born.every((p) => p.left)) return { action: 'same', stop: `is a past ${wakeUp}` };
  if (born.length > 1) return ask(born.filter((p) => !p.left), 'More than one person has this name and this date of birth.');
  const open = same.filter((p) => !p.left && !other(p));
  if (open.length) return ask(open, 'The name is already in the academy, and the date of birth is missing in the file or in the app.');
  const close = free.filter((p) => !p.left && !other(p) && !namesOf(p).includes(n) && namesOf(p).some((x) => closeNames(n, x)));
  if (close.length) return ask(close, 'The name is close to a name in the academy.');
  return { action: 'new', ...past };
}

const weekdayOf = (date: string) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
function usualClasses(seats: { date: string; start: string; coach_name: string }[]): WhoClass[] {
  const n = new Map<string, { c: WhoClass; n: number }>();
  for (const s of seats) {
    const c = { weekday: weekdayOf(s.date), start: s.start, coach: s.coach_name };
    const k = JSON.stringify(c);
    n.set(k, { c, n: (n.get(k)?.n || 0) + 1 });
  }
  return [...n.values()].sort((a, b) => b.n - a.n || a.c.weekday - b.c.weekday).slice(0, 3).map((x) => x.c);
}

export function matchFile(file: StartFile, known: Known, answers: Answers = {}): MatchResult {
  const stops: FileNote[] = file.problems.filter((p) => p.stops).map(({ sheet, row, text }) => ({ sheet, row, text }));
  const notes: FileNote[] = file.problems.filter((p) => !p.stops).map(({ sheet, row, text }) => ({ sheet, row, text }));
  const stop = (row: number | null, name: string, text: string) => stops.push({ row, name, text });
  const verdicts = new Map<string, Verdict>();
  const students = new Map(known.students.map((s) => [s.id, s]));
  const coaches = new Map(known.coaches.map((c) => [c.id, c]));

  // ── the file itself: every student can be told apart
  const byId = new Map<string, FileStudent>();
  const byNorm = new Map<string, FileStudent[]>();
  for (const s of file.students) {
    const id = normId(s.id);
    if (id && byId.has(id)) stop(s.row, s.name, `The ID ${s.id} is in the file twice (rows ${byId.get(id)!.row} and ${s.row}).`);
    else if (id) byId.set(id, s);
    byNorm.set(normName(s.name), [...(byNorm.get(normName(s.name)) || []), s]);
  }
  for (const list of byNorm.values())
    if (list.length > 1 && list.some((s) => !s.id)) stop(list[0].row, list[0].name, `${list[0].name} is in the file ${list.length} times (rows ${list.map((s) => s.row).join(', ')}). Give each of them an ID.`);

  // ── students: IDs first, so a row without one is never matched to somebody the file already names
  const taken = new Set<string>();
  const codeOwner = new Map<string, KnownStudent>();
  for (const s of known.students) for (const c of s.old_codes) codeOwner.set(normId(c), s);
  for (const s of known.students) if (s.code) codeOwner.set(normId(s.code), s);
  const sKey = (s: FileStudent) => `s${s.row}`;
  for (const s of file.students) {
    const k = s.id ? codeOwner.get(normId(s.id)) : undefined;
    if (!k) continue;
    const otherDay = Boolean(s.dob && k.dob && s.dob !== k.dob);
    if (closeNames(normName(s.name), normName(k.name)) && !otherDay) {
      if (taken.has(k.id)) stop(s.row, s.name, `${s.name} (${s.id}) is the same student as another row of the file (an old and a new ID).`);
      taken.add(k.id);
      verdicts.set(sKey(s), k.left ? { action: 'same', stop: 'is a past student' } : { action: 'same', id: k.id });
    } else if (k.left) {
      verdicts.set(sKey(s), { action: 'new', stop: `has the ID ${s.id}, which belonged to a past student. Give another ID; it` });
    } else {
      verdicts.set(sKey(s), { action: 'ask', candidates: [k.id], why: otherDay && normName(s.name) === normName(k.name) ? `The ID ${s.id} and the name fit, but the date of birth is different.` : `The ID ${s.id} belongs to another name. If this is a new student, they get a new ID.` });
    }
  }
  for (const s of file.students) {
    if (verdicts.has(sKey(s))) continue;
    const v = byName(s.name, s.dob, known.students, taken, 'student');
    if (v.action === 'same' && v.id) taken.add(v.id);
    verdicts.set(sKey(s), v);
  }

  // ── coaches: the same rules; the engine's name for a coach and other spellings of it are their names too
  const cTaken = new Set<string>();
  const cKey = (c: { row: number }) => `c${c.row}`;
  const keyOwner = new Map<string, KnownCoach>();
  for (const c of known.coaches) for (const k of c.keys) keyOwner.set(normName(k), c);
  const rows = new Map<string, FileCoach>();
  const addCoach = (c: FileCoach, key: string) => {
    // only in the Schedule, by exactly the name the app's own schedules use: that coach
    const k = c.row ? undefined : keyOwner.get(normName(c.name));
    const v: Verdict = k && !cTaken.has(k.id) ? (k.left ? { action: 'same', stop: 'is a past coach' } : { action: 'same', id: k.id }) : byName(c.name, c.dob, known.coaches, cTaken, 'coach');
    if (v.action === 'same' && v.id) cTaken.add(v.id);
    verdicts.set(key, v);
  };
  for (const c of file.coaches) {
    const n = normName(c.name);
    if (rows.has(n)) { stop(c.row, c.name, `${c.name} is on the Coaches sheet twice (rows ${rows.get(n)!.row} and ${c.row}). Write the names so that they are different.`); continue; }
    rows.set(n, c);
    addCoach(c, cKey(c));
  }

  // ── the schedule: every class belongs to a student and a coach of the file
  const coachKeys = new Map([...rows].map(([n, c]) => [n, cKey(c)]));
  const coachPeople = new Map<string, FileCoach>([...rows.values()].map((c) => [cKey(c), { ...c, levels: [...c.levels] }]));
  const seats: PlanSeat[] = [];
  const at = new Map<string, { coach: string; row: number }>();
  const inClass = new Map<string, { date: string; coach: string; students: FileStudent[] }>();
  for (const r of file.schedule) {
    const named = byNorm.get(normName(r.name)) || [];
    const s = r.id ? byId.get(normId(r.id)) || (named.length === 1 && !named[0].id ? named[0] : undefined) : named.length === 1 ? named[0] : undefined;
    const who = r.name || r.id;
    if (!s) {
      stop(r.row, who, !r.id && named.length > 1 ? `Schedule row ${r.row}: ${who} is there more than once. Write the ID in the Schedule sheet too.` : `Schedule row ${r.row}: ${who}${r.id && r.name ? ` (${r.id})` : ''} is not on the Students sheet.`);
      continue;
    }
    if (r.name && r.id && !closeNames(normName(r.name), normName(s.name))) {
      stop(r.row, who, `Schedule row ${r.row}: the ID ${r.id} is ${s.name} on the Students sheet, not ${r.name}.`);
      continue;
    }
    for (const c of r.classes) {
      const n = normName(c.coach);
      if (!coachKeys.has(n)) {
        // another spelling of a coach the file already has (ANAND / ANAND MADE UP): the same coach, never a second one
        const owner = keyOwner.get(n);
        const there = owner && [...coachPeople.keys()].find((k) => verdicts.get(k)!.id === owner.id || verdicts.get(k)!.candidates?.includes(owner.id));
        if (there) coachKeys.set(n, there);
      }
      if (!coachKeys.has(n)) {
        const near = [...rows].find(([other]) => closeNames(n, other));
        const key = `n${n}`;
        coachKeys.set(n, key);
        if (near && !keyOwner.has(n)) {
          stop(r.row, c.coach, `${c.coach} in the Schedule is not on the Coaches sheet. If this is ${near[1].name}, write the name the same way in both sheets; if not, add them to the Coaches sheet.`);
        } else {
          const only: FileCoach = { row: 0, name: c.coach, dob: null, designation: '', levels: [], free: {} };
          coachPeople.set(key, only);
          addCoach(only, key);
          if (verdicts.get(key)!.action === 'new') notes.push({ row: r.row, name: c.coach, text: `${c.coach} is only in the Schedule, not on the Coaches sheet, so there is no date of birth and no free time.` });
        }
      }
      const key = coachKeys.get(n)!;
      const slot = `${sKey(s)}|${c.date}|${c.start}`;
      const there = at.get(slot);
      if (there) {
        if (there.coach !== key) stop(r.row, s.name, `${s.name} has two coaches at the same time on ${c.date} (rows ${there.row} and ${r.row}).`);
        continue;
      }
      at.set(slot, { coach: key, row: r.row });
      seats.push({ date: c.date, start: c.start, student: sKey(s), coach: key, coach_name: c.coach });
      const cls = `${key}|${c.date}|${c.start}`;
      inClass.set(cls, { date: c.date, coach: key, students: [...(inClass.get(cls)?.students || []), s] });
    }
  }
  // The levels a coach teaches are added from the schedule. A Sunday tournament is not teaching (docs/features/15 §7): any coach may run one,
  // so it never makes a coach the regular coach of those levels. The engine's rule (mark_excel_sunday): 2 or more students, one of them may play.
  const sundays = file.sunday_tournaments;
  const levelOf = (s: FileStudent) => s.level ?? students.get(verdicts.get(sKey(s))?.id || '')?.level ?? null;
  const plays = (s: FileStudent) => sundays!.levels.includes(levelOf(s)!) && (!s.batch_type || sundays!.batch_types.includes(s.batch_type));
  const taught = new Map<string, Set<number>>();
  for (const c of inClass.values()) {
    if (sundays && weekdayOf(c.date) === 6 && c.students.length > 1 && c.students.some(plays)) continue;
    for (const s of c.students) if (s.level != null) taught.set(c.coach, (taught.get(c.coach) || new Set()).add(s.level));
  }
  for (const [key, levels] of taught) {
    const c = coachPeople.get(key);
    if (!c) continue;
    const v = verdicts.get(key);
    const has = new Set([...c.levels, ...(v?.action === 'same' && v.id ? coaches.get(v.id)!.levels : [])]);
    const more = [...levels].filter((l) => !has.has(l)).sort((a, b) => a - b);
    if (!more.length) continue;
    c.levels = [...c.levels, ...more].sort((a, b) => a - b);
    notes.push({ name: c.name, text: `${c.name}: Level ${more.join(', ')} added from the schedule.` });
  }

  // ── the plan, with the admin's answers
  const people: PlanPerson[] = [];
  const shown: CheckPerson[] = [];
  const questions: MatchResult['questions'] = [];
  const used = new Map<string, string>();
  const outside = known.hours ? seats.filter((x) => { const h = known.hours!.find((d) => d.weekday === weekdayOf(x.date)); return !h || x.start < h.opens || x.start >= h.closes; }) : [];
  if (outside.length) {
    const x = outside[0];
    const who = file.students.find((s) => sKey(s) === x.student)!;
    notes.unshift({ row: null, name: who.name, text: `${outside.length === 1 ? '1 class place is' : `${outside.length} class places are`} outside the academy's opening hours, for example ${who.name} on ${x.date} at ${x.start}. Is AM or PM missing? They are kept as written.` });
  }
  const add = (key: string, kind: 'student' | 'coach', row: number | null, name: string, person: Record<string, unknown>, who: Who, changes: (id: string | undefined) => string[]) => {
    const v = verdicts.get(key)!;
    if (v.stop) stop(row, name, `${name} ${v.stop}${v.stop.startsWith('is a past') ? '. Bring them back in the app first, then upload the file again.' : ' cannot be used again.'}`);
    if (v.note) notes.push({ row, name, text: `${name}: ${v.note}` });
    const said = v.action === 'ask' ? answers[key] : undefined;
    const valid = said && (said.answer !== 'same' || v.candidates!.includes(String(said.id)));
    const action = v.action === 'ask' && valid ? said!.answer : v.action;
    const id = action === 'same' ? (v.action === 'ask' ? said!.id : v.id) : undefined;
    if (v.action === 'ask') questions.push({ key, kind, name, why: v.why || '', person: who, candidates: v.candidates || [], seats: seats.filter((x) => x[kind] === key).length });
    if (id) {
      if (used.has(id)) stop(row, name, `${name} and ${used.get(id)} cannot both be the same person.`);
      used.set(id, name);
    }
    people.push({ key, kind, action, person, ...(id ? { id } : {}), ...(action === 'ask' ? { candidates: v.candidates, why: v.why } : {}) });
    // A new student always gets the academy's own ID (owner 2026-12-22): the file's ID is only an old ID, so no code is shown yet.
    if (action === 'new' || action === 'same') shown.push({ key, kind, name, code: kind === 'student' ? (id && students.get(id)?.code) || null : null, row: row || null, action, changes: changes(id) });
  };
  for (const s of file.students) {
    const key = sKey(s);
    const mine = seats.filter((x) => x.student === key);
    if (verdicts.get(key)!.action === 'ask' && !s.batch_type) stop(s.row, s.name, `${s.name}: the batch type is missing. Write it, so that the question about this student can be answered either way.`);
    const idTaken = verdicts.get(key)!.action === 'ask' && codeOwner.has(normId(s.id));       // somebody else's: a new student gets a new one
    add(key, 'student', s.row, s.name, { name: s.name, id: (!idTaken && s.id) || null, dob: s.dob, level: s.level, batch_type: s.batch_type, monthly_classes: s.monthly_classes, free: s.free, free_unread: s.free_unread || [] },
      { id: s.id || null, levels: s.level == null ? [] : [s.level], batch_type: s.batch_type, has_dob: Boolean(s.dob), classes: usualClasses(mine) }, (id) => {
        const k = id ? students.get(id) : undefined;
        const out: string[] = [];
        if (!k) {
          // As the database does it (excel_student, migration 20261231245000): a new ID; the file's ID is kept as an old ID unless it is
          // another student's already.
          // (one note for all of them below; only an ID that is another student's is named here)
          const fileId = normId(s.id || '');
          if (fileId && codeOwner.has(fileId)) out.push(`The file's ID ${s.id} is another student's, so it is not kept`);
          if (s.level == null) out.push('Level missing: the Action Center will ask for it');
          return out;
        }
        if (normName(k.name) !== normName(s.name)) out.push(`Name stays ${k.name}`);
        if (s.id && normId(s.id) !== normId(k.code)) out.push(`ID stays ${k.code || 'empty'}`);
        if (s.level != null && (s.level !== k.level || k.level_unresolved)) out.push(`Level ${k.level_unresolved ? 'missing' : k.level} → ${s.level}`);
        if (s.batch_type && s.batch_type !== k.batch_type) out.push(`Batch type ${k.batch_type || 'missing'} → ${s.batch_type}`);
        if (s.monthly_classes != null && s.monthly_classes !== k.monthly_classes) out.push(`Monthly classes ${k.monthly_classes ?? 'from Settings'} → ${s.monthly_classes}`);
        return out;
      });
  }
  const newOnes = people.filter((p) => p.kind === 'student' && p.action === 'new').length;
  if (newOnes) notes.push({ text: `${newOnes === 1 ? '1 new student gets' : `${newOnes} new students get`} the academy's own ID. An ID written in the file is kept as an old ID, so search and later uploads still find the student.` });
  for (const [key, c] of coachPeople) {
    const mine = seats.filter((x) => x.coach === key);
    add(key, 'coach', c.row || null, c.name, { name: c.name, dob: c.dob, designation: c.designation, levels: c.levels, free: c.free, free_unread: c.free_unread || [] },
      { levels: c.levels, designation: c.designation || null, has_dob: Boolean(c.dob), classes: usualClasses(mine).map((x) => ({ ...x, coach: null })) }, (id) => {
        const k = id ? coaches.get(id) : undefined;
        const more = k ? c.levels.filter((l) => !k.levels.includes(l)) : [];
        return more.length ? [`Level ${more.join(', ')} added`] : [];
      });
  }
  if (file.month && file.schedule.length && file.month_now?.locked) stops.push({ text: `${file.month} is published and locked. Unlock it on Schedule → Month plans first.` });
  else if (file.month && file.month_now?.classes) notes.push({ text: `${file.month} already has ${file.month_now.classes} classes. The schedule of the file replaces them.` });
  if (!file.students.length) stops.push({ text: 'The Students sheet is empty.' });
  return {
    people, seats, stops, notes, shown, questions,
    classes: new Set(seats.map((x) => `${x.date}|${x.start}|${x.coach}`)).size,
    not_in_file: known.students.filter((s) => !s.left && !used.has(s.id)).length,
  };
}
