/**
 * Academy achievements, the staff's side (docs/features/16_family_app.md §6): posts for the family app.
 * Admins and Super Admins; no lock (nothing here is contact data or evidence). The database decides
 * who may see and change which post, refuses an old version (409 changed) and audits each change. Families read the posts
 * through routes/family.ts. Not Records → Achievements (routes/records.ts), which is behind its own PIN.
 */
import { HttpError, ok } from '../core/http';
import type { RouteContext, RouteDef } from '../core/router';
import { rpc } from '../core/supabase';
import { checkJpeg, newPictureKey, pictureMaxBytes, pictureStore } from '../family/pictures';

/** I/O behind the routes (replaced by fakes in server/lib/academyAchievements.test.ts). */
export const achievementDeps = {
  rpc: <T = any>(fn: string, args: Record<string, unknown>) => rpc<T>(fn, args),
  store: pictureStore as Pick<typeof pictureStore, 'put' | 'get' | 'remove' | 'sign'>,
};

/** Removes the picture files no post uses any more. Never throws: what fails stays on the database's list for the next time. */
export async function removeUnusedPictures(): Promise<number> {
  try {
    const { paths } = await achievementDeps.rpc<{ paths: string[] }>('family_post_trash_due', { p_limit: 100 });
    if (!paths?.length) return 0;
    await achievementDeps.store.remove(paths);
    await achievementDeps.rpc('family_post_trash_done', { p_paths: paths });
    return paths.length;
  } catch (e) {
    console.error('[achievements] old pictures could not be removed yet:', (e as Error).message);
    return 0;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const id = (v: unknown): string => {
  if (typeof v !== 'string' || !UUID.test(v)) throw new HttpError(400, 'The achievement is missing.', 'invalid');
  return v.toLowerCase();
};
const version = (v: unknown): number => {
  if (!Number.isInteger(v) || (v as number) < 1 || (v as number) > 1e9) throw new HttpError(400, 'Load the achievement again.', 'invalid');
  return v as number;
};
const TEXT: Record<string, number> = { title: 400, summary: 800, details: 16000, category: 40, achieved_on: 10, audience: 10, image_focus: 10 };
const isTime = (v: string) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$/.test(v) && Number.isFinite(Date.parse(v));

/** Only the known fields, each of its own kind. The limits people see are the database's; these stop only abuse. */
export function postFields(body: any): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const wrong = (k: string) => new HttpError(400, `Check the field "${k}".`, 'invalid');
  for (const [k, v] of Object.entries(body && typeof body === 'object' ? body : {})) {
    if (k in TEXT) {
      if (typeof v !== 'string' || v.length > TEXT[k] || v.includes('\u0000')) throw wrong(k);
      out[k] = v;
    } else if (k === 'show_students' || k === 'pinned' || k === 'permission') {
      if (typeof v !== 'boolean') throw wrong(k);
      out[k] = v;
    } else if (k === 'publish_at' || k === 'expire_at') {
      if (v !== null && !(typeof v === 'string' && isTime(v))) throw wrong(k);
      out[k] = v;
    } else if (k === 'student_ids') {
      if (!Array.isArray(v) || v.length > 200 || !v.every((x) => typeof x === 'string' && UUID.test(x))) throw wrong(k);
      out[k] = v;
    }
  }
  return out;
}

/** The post(s) for the screen: a five-minute picture address instead of the storage path. */
async function forScreen(posts: any[]): Promise<any[]> {
  const urls = await achievementDeps.store.sign(posts.map((p) => p?.image_path).filter(Boolean));
  return posts.map((p) => {
    if (!p) return p;
    const { image_path, ...rest } = p;
    return { ...rest, has_image: Boolean(image_path), image_url: image_path ? urls.get(image_path) ?? null : null };
  });
}
const answer = async (r: { post: any }, status = 200) => ok({ success: true, post: (await forScreen([r.post]))[0] }, status);
const call = <T = any>(ctx: RouteContext, fn: string, args: Record<string, unknown>) => achievementDeps.rpc<T>(fn, { p_actor: ctx.actor.id, ...args });

const BASE = '/api/academy-achievements';
const STATES = ['draft', 'scheduled', 'live', 'expired', 'unpublished'];

export const academyAchievementRoutes: RouteDef[] = [
  {
    method: 'GET', path: BASE, auth: 'staff',
    summary: 'Academy achievements: the posts for the family app that you may see (30 a page)',
    handler: async (ctx) => {
      const state = ctx.query.get('state');
      const r = await call(ctx, 'family_posts_staff', { p_state: state && STATES.includes(state) ? state : null, p_cursor: ctx.query.get('cursor') });
      return ok({ success: true, items: await forScreen(r.items), next_cursor: r.next_cursor ?? null, can_academy: r.can_academy === true, image_max_bytes: pictureMaxBytes() });
    },
  },
  {
    method: 'GET', path: `${BASE}/:id`, auth: 'staff',
    summary: 'Academy achievements: one post with its full text',
    handler: async (ctx) => answer(await call(ctx, 'family_post_get', { p_id: id(ctx.params.id) })),
  },
  {
    method: 'POST', path: BASE, auth: 'staff',
    summary: 'Academy achievements: a new draft (the same id again is the same draft)',
    handler: async (ctx) => answer(await call(ctx, 'family_post_save', { p_id: id(ctx.body?.id), p_version: null, p_fields: postFields(ctx.body) }), 201),
  },
  {
    method: 'POST', path: `${BASE}/order`, auth: 'staff',
    summary: 'Academy achievements: the order of the posts, from top to bottom',
    handler: async (ctx) => {
      const ids = ctx.body?.ids;
      if (!Array.isArray(ids) || ids.length < 2 || ids.length > 100) throw new HttpError(400, 'Choose the order again.', 'invalid');
      const r = await call(ctx, 'family_posts_order', { p_ids: ids.map(id) });
      return ok({ success: true, moved: Number(r.moved) || 0 });
    },
  },
  {
    method: 'PATCH', path: `${BASE}/:id`, auth: 'staff',
    summary: 'Academy achievements: change a post (409 when somebody else changed it meanwhile)',
    handler: async (ctx) => {
      const fields = postFields(ctx.body);
      if (!Object.keys(fields).length) throw new HttpError(400, 'Nothing to save.', 'invalid');
      return answer(await call(ctx, 'family_post_save', { p_id: id(ctx.params.id), p_version: version(ctx.body?.version), p_fields: fields }));
    },
  },
  {
    method: 'POST', path: `${BASE}/:id/status`, auth: 'staff',
    summary: 'Academy achievements: publish a post, or take it down',
    handler: async (ctx) => {
      const action = ctx.body?.action;
      if (action !== 'publish' && action !== 'unpublish') throw new HttpError(400, 'Publish it or take it down.', 'invalid');
      return answer(await call(ctx, 'family_post_status', { p_id: id(ctx.params.id), p_version: version(ctx.body?.version),
        p_publish: action === 'publish', p_permission: ctx.body?.permission === true }));
    },
  },
  {
    method: 'PUT', path: `${BASE}/:id/image`, auth: 'staff',
    summary: 'Academy achievements: the picture of a post (JPEG, checked and cleaned on the server)',
    handler: async (ctx) => {
      const post = id(ctx.params.id);
      const v = version(ctx.body?.version);
      const picture = checkJpeg(ctx.body?.image);
      const key = newPictureKey();
      // the database first: may this person change this post? The file is noted for removal until a post uses it.
      const { path } = await call<{ path: string }>(ctx, 'family_post_image_start', { p_id: post, p_version: v, p_key: key });
      await achievementDeps.store.put(path, picture.data);
      const r = await call(ctx, 'family_post_image_set', { p_id: post, p_version: v, p_key: key, p_permission: ctx.body?.permission === true });
      void removeUnusedPictures();   // the picture before
      return answer(r);
    },
  },
  {
    method: 'DELETE', path: `${BASE}/:id/image`, auth: 'staff',
    summary: 'Academy achievements: take the picture off a post',
    handler: async (ctx) => {
      const r = await call(ctx, 'family_post_image_set', { p_id: id(ctx.params.id), p_version: version(ctx.body?.version), p_key: null, p_permission: false });
      void removeUnusedPictures();
      return answer(r);
    },
  },
  {
    method: 'DELETE', path: `${BASE}/:id`, auth: 'staff',
    summary: 'Academy achievements: delete a post and its picture',
    handler: async (ctx) => {
      await call(ctx, 'family_post_delete', { p_id: id(ctx.params.id), p_version: version(ctx.body?.version) });
      void removeUnusedPictures();
      return ok({ success: true });
    },
  },
];
