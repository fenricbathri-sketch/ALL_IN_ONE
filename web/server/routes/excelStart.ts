/**
 * Excel start, steps 3 and 4 (docs/PLAN_excel_start_2026-12-21.md): one Excel makes the students, the coaches and the schedule.
 *
 *   POST /api/excel-start/check           read the file, decide who is who, try the save and roll it back: nothing is saved
 *   POST /api/excel-start/save            the same file and answers, saved: people + questions in one transaction, then the classes
 *   GET  /api/excel-start/questions       the question cards of the Action Center, and classes that did not reach the schedule yet
 *   POST /api/excel-start/questions/:id   answer a card: the person is saved, their classes go into the month
 *   POST /api/excel-start/:id/retry       "Try again" · POST /api/excel-start/:id/close  give the rest up
 *
 * Staff only; the upload is Settings → Master data import (Settings PIN when that lock is ON), and so is a card that makes a new
 * coach account. The file never gives a login: a new coach gets role Coach and a random password that nobody is shown; an Admin
 * resets it when the coach should sign in. A date of birth is compared here and saved, and never sent to the browser.
 */
import { createHash, randomUUID } from 'node:crypto';
import { HttpError, ok } from '../core/http';
import type { Actor } from '../core/actor';
import type { RouteContext, RouteDef } from '../core/router';
import { getAdmin, rpc } from '../core/supabase';
import { schedulerFetch } from '../core/scheduler';
import { audit } from '../core/audit';
import { queueResync } from '../core/resync';
import { createUser } from './accounts';
import { publishNow } from './schedule';
import { Known, matchFile, MatchResult, normName, StartFile } from '../lib/excelMatch';
import type { Answers, FileNote, PlaceResult, StartCheck, Who } from '../../shared/excelStart';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Everything these routes reach outside themselves: replaced by fakes in server/lib/excelStartRoutes.test.ts. */
export const startDeps = {
  rpc: rpc as <T = any>(fn: string, args: Record<string, unknown>) => Promise<T>,
  schedulerFetch,
  audit,
  queueResync,
  publishNow,
  newCoach: async (actor: Actor, username: string, name: string) => {
    try {
      return String(((await createUser(actor, { username, full_name: name, combo: 'coach' })).body as any).user.id);
    } catch (e: any) {
      // these two are thrown after the login was made: it is not left behind
      if (e instanceof HttpError && ['partial_save', 'audit_failed'].includes(String(e.code))) {
        const { data, error } = await getAdmin().from('profiles').select('id').eq('username', username).maybeSingle();
        if (error) console.error('[excel-start] the account to remove could not be read:', error.message);   // Phase 6: said, not silent
        if (data?.id) await startDeps.removeAccount(String(data.id)).catch((err: any) => console.error('[excel-start] account not removed:', err?.message));
      }
      throw e;
    }
  },
  removeAccount: async (id: string) => {
    const { error } = await getAdmin().auth.admin.deleteUser(id);
    if (error) throw new Error(error.message);
  },
};

const fileName = (ctx: RouteContext) => String(ctx.body?.filename || '').trim();

/** What the file says, from the engine's reader. */
async function readFile(ctx: RouteContext): Promise<StartFile> {
  const filename = fileName(ctx);
  if (!/\.xlsx$/i.test(filename) || filename.length > 200) throw new HttpError(400, 'Choose an Excel file (.xlsx). An older .xls file: open it and save it as .xlsx.');
  const bytes = Buffer.from(String(ctx.body?.base64 || ''), 'base64');
  if (!bytes.length || bytes.length > 8 * 1024 * 1024) throw new HttpError(413, 'File is empty or larger than 8 MB.');
  const form = new FormData();
  form.append('file', new Blob([bytes]), filename);
  const r = await startDeps.schedulerFetch('/api/excel-start/read', { method: 'POST', form, actor: ctx.actor });
  if (r.status >= 400) throw new HttpError(r.status < 500 ? 400 : 502, typeof r.json?.detail === 'string' ? r.json.detail : 'The file could not be read.', 'scheduler_error');
  return r.json as StartFile;
}

/** APP-09: the most answers one check or save takes (a file reads at most 5,000 rows on each of its people sheets); more is refused, never cut. */
export const MAX_ANSWERS = 10_000;

function readAnswers(v: unknown): Answers {
  const out: Answers = {};
  const all = Object.entries(v && typeof v === 'object' ? (v as Record<string, any>) : {});
  if (all.length > MAX_ANSWERS) throw new HttpError(400, `Too many answers (${all.length.toLocaleString('en-GB')}; at most ${MAX_ANSWERS.toLocaleString('en-GB')}). Nothing was saved: check the file again.`, 'too_many_answers');
  for (const [k, a] of all)
    if (['same', 'new', 'left_out'].includes(a?.answer)) out[k] = { answer: a.answer, ...(UUID.test(String(a.id || '')) ? { id: String(a.id) } : {}) };
  return out;
}

/** What the admin saw: the file and everything of the academy it was compared with. Another one at Save = look again. */
const fingerprint = (file: StartFile, base: MatchResult) =>
  createHash('sha256').update(JSON.stringify([file.month, file.month_now, base.people, base.seats, base.stops, base.shown])).digest('hex');

const planOf = (ctx: RouteContext, file: StartFile, m: MatchResult, studentsN: number, importId?: string) => ({
  ...(importId ? { import_id: importId } : {}), students_n: studentsN, month: file.schedule.length ? file.month : null, file_name: fileName(ctx), publish: ctx.body?.publish === true, people: m.people, seats: m.seats,
});

async function compare(ctx: RouteContext) {
  const answers = readAnswers(ctx.body?.answers);   // refused before the file is read or anything is tried
  const [file, known] = await Promise.all([readFile(ctx), startDeps.rpc<Known>('excel_people', { p_actor: ctx.actor.id })]);
  const base = matchFile(file, known);
  return { file, n: known.students.length, m: Object.keys(answers).length ? matchFile(file, known, answers) : base, print: fingerprint(file, base) };
}

/** The save itself, tried and rolled back: what the database would refuse, by name. */
async function tryOut(ctx: RouteContext, file: StartFile, m: MatchResult, n: number): Promise<{ stops: FileNote[]; notes: FileNote[] }> {
  if (m.stops.length) return { stops: [], notes: [] };
  const r = await startDeps.rpc<{ errors: FileNote[]; notes: FileNote[] }>('excel_start_save', { p_actor: ctx.actor.id, p_plan: planOf(ctx, file, m, n), p_dry: true });
  const said = ({ name, text }: FileNote): FileNote => ({ name, text: name ? `${name}: ${text}` : text });
  return { stops: (r.errors || []).map(said), notes: (r.notes || []).map(said) };
}

/** A coach account for a name: role Coach, a free username, no password shown. */
async function makeCoach(actor: Actor, name: string): Promise<string> {
  const base = (normName(name).toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '') || 'coach').slice(0, 26);
  for (let n = 1; ; n++) {
    try {
      return await startDeps.newCoach(actor, `${base.length < 3 ? `coach.${base}` : base}${n > 1 ? n : ''}`, name.slice(0, 120));
    } catch (e: any) {
      if (!(e instanceof HttpError && e.status === 409) || n >= 50) throw e;       // taken: the next number
    }
  }
}

/** Runs `work`; when it fails, the accounts made for it go again. `landed`: was it saved after all, its answer lost on the way? */
async function withAccounts<T>(actor: Actor, work: (made: string[]) => Promise<T>, landed: () => Promise<boolean>): Promise<T> {
  const made: string[] = [];
  try {
    return await work(made);
  } catch (e: any) {
    // a refusal (4xx) saved nothing; after any other failure the database is asked. No answer = the accounts stay: they may be in use
    if (!(e instanceof HttpError && e.status < 500) && made.length && (await landed().catch(() => true))) {
      throw new HttpError(502, 'The answer of the database got lost, so this may be saved already. Look at the Action Center and at Coaches before you try again.', 'unclear');
    }
    let removed = 0;
    for (const id of made) await startDeps.removeAccount(id).then(() => { removed++; }).catch((err: any) => console.error('[excel-start] account not removed:', id, err?.message));
    if (made.length) await startDeps.audit(actor.id, 'excel_start.accounts_undone', 'profile', null, { accounts: made.length, removed, source: 'excel_start' });
    throw e;
  }
}
const importExists = (actor: Actor, id: string) => startDeps.rpc('excel_seats_ready', { p_actor: actor.id, p_import: id }).then(() => true, (e: any) => {
  if (e instanceof HttpError && e.status === 404) return false;
  throw e;
});

/** Put every class whose people are clear into the month; a published month is brought up to date by the re-sync worker. */
async function placeSeats(actor: Actor, importId: string): Promise<PlaceResult> {
  const r = await startDeps.rpc<any>('excel_seats_ready', { p_actor: actor.id, p_import: importId });
  const out: PlaceResult = { month: r.month || null, placed: 0, left: Number(r.total) || 0, published: false, message: null };
  if (!r.month || !r.seats.length) return out;
  const e = await startDeps.schedulerFetch('/api/excel-start/schedule', {
    method: 'POST', actor, timeoutMs: 120_000,
    body: { month: r.month, mode: r.started ? 'add' : 'new', import_id: importId, file_name: r.file_name, user: actor.username || 'Admin', seats: r.seats.map(({ n: _n, ...s }: any) => s) },
  });
  if (e.status >= 400) throw new HttpError(409, typeof e.json?.detail === 'string' ? e.json.detail : 'The engine did not take the classes.', 'engine_refused');
  out.placed = r.seats.length;
  out.left = (await startDeps.rpc<any>('excel_seats_placed', { p_actor: actor.id, p_import: importId, p_numbers: r.seats.map((s: any) => s.n) })).left;
  if (e.json?.locked) {
    await startDeps.queueResync([r.month], 'Classes added from the Excel upload', actor.id);
    out.published = true;
  } else if (r.publish && !r.started) {
    try {
      await startDeps.publishNow(actor, r.month);
      out.published = true;
    } catch (err: any) {
      out.message = `The classes are in the schedule, but ${r.month} is not published yet: ${err.message} Press Publish on Schedule → Month plans.`;
    }
  }
  return out;
}

/** After a save: a schedule that did not get through is a card, not an error (the people are saved). */
async function placeOrSay(actor: Actor, importId: string, month: string | null): Promise<PlaceResult> {
  try {
    return await placeSeats(actor, importId);
  } catch (e: any) {
    console.error('[excel-start] classes not placed:', e?.message);
    return { month, placed: 0, left: 1, published: false, message: `The people are saved, but the classes are not in the schedule yet: ${e.message} Press “Try again” in the Action Center.` };
  }
}

const importId = (ctx: RouteContext) => {
  const id = String(ctx.params.id || '');
  if (!UUID.test(id)) throw new HttpError(400, 'Not a valid upload.');
  return id;
};

export const excelStartRoutes: RouteDef[] = [
  {
    method: 'POST',
    path: '/api/excel-start/check',
    auth: 'staff',
    page: 'settings',
    summary: 'One Excel (students, coaches, schedule): what Save would do, tried and rolled back; nothing is saved',
    handler: async (ctx) => {
      const { file, m, n, print } = await compare(ctx);
      const ids = (kind: string) => [...new Set(m.questions.filter((q) => q.kind === kind).flatMap((q) => q.candidates))];
      const who = async (kind: string): Promise<Who[]> => (ids(kind).length ? startDeps.rpc<Who[]>('excel_people_details', { p_actor: ctx.actor.id, p_kind: kind, p_ids: ids(kind) }) : []);
      const [tried, students, coaches] = await Promise.all([tryOut(ctx, file, m, n), who('student'), who('coach')]);
      const people = new Map([...students, ...coaches].map((w) => [w.id, w]));
      const check: StartCheck = {
        file_name: fileName(ctx), month: file.month, month_now: file.month_now, fingerprint: print,
        stops: [...m.stops, ...tried.stops], notes: [...m.notes, ...tried.notes], people: m.shown,
        questions: m.questions.map((q) => ({ ...q, candidates: q.candidates.map((id) => people.get(id)).filter((w): w is Who => Boolean(w)) })),
        classes: m.classes, seats: m.seats.length, not_in_file: m.not_in_file,
      };
      return ok({ success: true, check });
    },
  },
  {
    method: 'POST',
    path: '/api/excel-start/save',
    auth: 'staff',
    page: 'settings',
    summary: 'Save the checked Excel: people and questions in one transaction, new coach accounts (role Coach, no login given), then the schedule; audited',
    handler: async (ctx) => {
      const { file, m, n: studentsN, print } = await compare(ctx);
      if (print !== String(ctx.body?.fingerprint || '')) throw new HttpError(409, 'The file or the academy changed since the check. Nothing was saved. Look at the new check, then press Save.', 'recheck');
      const stops = [...m.stops, ...(await tryOut(ctx, file, m, studentsN)).stops];
      if (stops.length) throw new HttpError(422, `Nothing was saved. ${stops.slice(0, 5).map((s) => s.text).join(' ')}`, 'stopped');
      const id = randomUUID();
      const saved = await withAccounts(ctx.actor, async (made) => {
        for (const p of m.people) {
          if (p.kind !== 'coach' || p.action !== 'new') continue;
          p.id = await makeCoach(ctx.actor, String(p.person.name));
          made.push(p.id);
        }
        const r = await startDeps.rpc<any>('excel_start_save', { p_actor: ctx.actor.id, p_plan: planOf(ctx, file, m, studentsN, id), p_dry: false });
        if (!r.clean) throw new HttpError(422, `Nothing was saved. ${(r.errors || []).slice(0, 5).map((e: FileNote) => `${e.name}: ${e.text}`).join(' ')}`, 'stopped');
        return r;
      }, () => importExists(ctx.actor, id));
      const place = await placeOrSay(ctx.actor, saved.import_id, file.month);
      const n = (kind: string, action: string) => m.people.filter((p) => p.kind === kind && p.action === action).length;
      return ok({ success: true, students_new: n('student', 'new'), students_same: n('student', 'same'), coaches_new: n('coach', 'new'), coaches_same: n('coach', 'same'), questions: saved.questions, place });
    },
  },
  {
    method: 'GET',
    path: '/api/excel-start/questions',
    auth: 'staff',
    summary: 'Question cards of an uploaded Excel ("is this the same person?") and classes still waiting for the schedule; no dates of birth',
    handler: async (ctx) => ok({ success: true, ...(await startDeps.rpc('excel_questions_list', { p_actor: ctx.actor.id })) }),
  },
  {
    method: 'POST',
    path: '/api/excel-start/questions/:id',
    auth: 'staff',
    pageIf: { page: 'settings', when: (ctx) => ctx.body?.new_coach === true, note: 'an answer that makes a new coach account' },
    summary: 'Answer a question card: same person / new person / leave out; their classes go into the month (audited)',
    handler: async (ctx) => {
      const id = importId(ctx);
      const answer = String(ctx.body?.answer || '');
      if (!['same', 'new', 'left_out'].includes(answer)) throw new HttpError(400, 'Choose who this is.');
      const q = ((await startDeps.rpc<any>('excel_questions_list', { p_actor: ctx.actor.id })).questions || []).find((x: any) => x.id === id);
      if (!q) throw new HttpError(409, 'This card was already answered.', 'conflict');
      const account = q.kind === 'coach' && answer === 'new';
      // the account is made behind the Settings PIN only: the router checked it for new_coach, so it must be said
      if (account !== (ctx.body?.new_coach === true)) throw new HttpError(400, 'Refresh the page and answer the card again.');
      const person = String(ctx.body?.person_id || '');
      const r = await withAccounts(ctx.actor, async (made) => {
        if (account) made.push(await makeCoach(ctx.actor, q.name));
        return startDeps.rpc<any>('excel_question_answer', { p_actor: ctx.actor.id, p_id: id, p_answer: answer, p_person: account ? made[0] : answer === 'same' && UUID.test(person) ? person : null });
      }, async () => !((await startDeps.rpc<any>('excel_questions_list', { p_actor: ctx.actor.id })).questions || []).some((x: any) => x.id === id));
      return ok({ success: true, notes: r.notes || [], place: await placeOrSay(ctx.actor, r.import_id, r.month || null) });
    },
  },
  {
    method: 'POST',
    path: '/api/excel-start/:id/retry',
    auth: 'staff',
    summary: 'Put the waiting classes of an uploaded Excel into the schedule again',
    handler: async (ctx) => {
      const place = await placeSeats(ctx.actor, importId(ctx));
      // the card is there because people are clear, so nothing to place = one of them is not active any more
      if (!place.placed && place.left) place.message = 'Nothing was added: a coach or student of these classes is not active any more. Bring them back in the app, or give these classes up.';
      return ok({ success: true, place });
    },
  },
  {
    method: 'POST',
    path: '/api/excel-start/:id/close',
    auth: 'staff',
    summary: 'Give up what is still open of an uploaded Excel (audited); saved people and classes stay',
    handler: async (ctx) => {
      await startDeps.rpc('excel_import_close', { p_actor: ctx.actor.id, p_import: importId(ctx) });
      return ok({ success: true });
    },
  },
];
