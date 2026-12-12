/**
 * "My notes" (owner request 2026-12-12): GET / PUT /api/notes/me — the signed-in person's own private note, whatever
 * their role. The note is read and saved AS its writer (server/core/supabase.ts userClient: their own sign-in, RLS
 * user_id = auth.uid()); the server's secret key cannot even read the table. No user id ever comes from the browser.
 *  - never audited and never logged: no note text in any audit row or log line;
 *  - a stale version is not an error (it would be logged as a refused request): 200 with conflict + the stored text;
 *  - 60 saves a minute per person.
 */
import { HttpError, ok } from '../core/http';
import type { RouteContext, RouteDef } from '../core/router';
import { userClient, userRpc } from '../core/supabase';
import { rateLimit } from '../security';
import { cleanNote, NOTE_MAX_CHARS, NOTE_SAVES_PER_MINUTE, noteLength, NoteState } from '../../shared/privateNotes';

/** I/O behind the routes (replaced in server/lib/privateNotesRoutes.test.ts). */
export const noteDeps = {
  async load(ctx: RouteContext): Promise<NoteState | null> {
    const { data, error } = await userClient(ctx.req.authorization).from('private_notes').select('body, version, updated_at').maybeSingle();
    if (error) {
      console.error('[notes] load failed:', (error as any).code || 'unknown');
      throw new HttpError(500, 'Your note could not be loaded. Try again.');
    }
    return (data as NoteState) || null;
  },
  save: (ctx: RouteContext, body: string, expected: number) => userRpc(ctx.req.authorization, 'note_save', { p_body: body, p_expected_version: expected }),
  clear: (ctx: RouteContext) => userRpc(ctx.req.authorization, 'note_clear'),
};

export const noteRoutes: RouteDef[] = [
  {
    method: 'GET',
    path: '/api/notes/me',
    auth: 'user',
    summary: 'My notes: the signed-in person\'s own private note (read as them; nobody else\'s, whatever the role)',
    handler: async (ctx) => {
      const n = await noteDeps.load(ctx);
      return ok({ success: true, body: n?.body ?? '', version: n?.version ?? 0, updated_at: n?.updated_at ?? null });
    },
  },
  {
    method: 'PUT',
    path: '/api/notes/me',
    auth: 'user',
    summary: 'My notes: autosave or clear the signed-in person\'s own note (optimistic version; 60 saves a minute)',
    handler: async (ctx) => {
      const wait = rateLimit(`notes:${ctx.actor.id}`, NOTE_SAVES_PER_MINUTE, 60_000);
      if (wait > 0) throw new HttpError(429, `Too many saves. Trying again in ${wait} seconds.`, 'rate_limited');
      const b = ctx.body || {};
      if (b.clear === true) {
        const r = await noteDeps.clear(ctx);
        return ok({ success: true, conflict: false, body: '', version: r.version, updated_at: r.updated_at ?? null });
      }
      if (typeof b.body !== 'string') throw new HttpError(400, 'The note must be text.');
      if (!Number.isInteger(b.version) || b.version < 0) throw new HttpError(400, 'The note version is missing.');
      const body = cleanNote(b.body);
      if (noteLength(body) > NOTE_MAX_CHARS) throw new HttpError(400, `A note can hold at most ${NOTE_MAX_CHARS.toLocaleString('en-US')} characters.`, 'too_long');
      const r = await noteDeps.save(ctx, body, b.version);
      if (r.conflict) return ok({ success: true, conflict: true, body: r.body, version: r.version, updated_at: r.updated_at ?? null });
      return ok({ success: true, conflict: false, unchanged: Boolean(r.unchanged), version: r.version, updated_at: r.updated_at ?? null });
    },
  },
];
