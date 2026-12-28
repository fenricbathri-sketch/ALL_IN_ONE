/**
 * Pictures of the academy achievements (docs/features/16_family_app.md §6).
 *   - checkJpeg: the server trusts nothing the browser says. Only a real JPEG passes, by its own bytes; its size in pixels is
 *     read from the file; every block that is not needed to draw it (place, camera, thumbnails, comments) is cut out.
 *   - signed addresses: an <img> cannot send a sign-in token, so the address carries the device's sign-in, the child, the
 *     post and the file, signed with the server's pepper. The database checks all of them again on every request.
 *   - pictureStore: the private bucket. Only the server's key reads or writes it.
 */
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { getAdmin } from '../core/supabase';
import { HttpError } from '../core/http';
import { familyConfig, familyHash } from './core';

export const PICTURE_BUCKET = 'academy-achievements';
export const PICTURE_MAX_SIDE = 2400;

/** The largest picture after the browser made it smaller. 700 KB is what fits the 1 MB request limit as base64. */
export function pictureMaxBytes(): number {
  const kb = Number.parseInt(process.env.ACHIEVEMENT_IMAGE_MAX_KB || '', 10);
  return (Number.isFinite(kb) ? Math.min(700, Math.max(50, kb)) : 600) * 1024;
}

export const newPictureKey = () => randomBytes(16).toString('base64url');   // 22 characters

const bad = (text: string) => new HttpError(400, text, 'invalid');

/** Base64 (or a data: address) → a JPEG without its extra blocks. Throws an HttpError with words for the screen. */
export function checkJpeg(input: unknown): { data: Buffer; width: number; height: number } {
  if (typeof input !== 'string' || !input) throw bad('Choose a picture first.');
  const max = pictureMaxBytes();
  const base64 = input.replace(/^data:image\/jpeg;base64,/, '');
  if (base64.length > Math.ceil(max / 3) * 4 + 4) throw bad(`The picture is larger than ${Math.round(max / 1024)} KB. Choose a smaller one.`);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) throw bad('The picture could not be read. Choose it again.');
  const b = Buffer.from(base64, 'base64');
  if (b.length > max) throw bad(`The picture is larger than ${Math.round(max / 1024)} KB. Choose a smaller one.`);
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) throw bad('Use a JPEG picture.');

  const keep: Buffer[] = [b.subarray(0, 2)];
  let i = 2, width = 0, height = 0;
  for (;;) {
    if (i + 4 > b.length || b[i] !== 0xff) throw bad('The picture is damaged. Choose it again.');
    const marker = b[i + 1];
    if (marker === 0xff) { i += 1; continue; }                       // fill byte
    const length = b.readUInt16BE(i + 2);
    const end = i + 2 + length;
    if (length < 2 || end > b.length) throw bad('The picture is damaged. Choose it again.');
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (length < 8) throw bad('The picture is damaged. Choose it again.');
      height = b.readUInt16BE(i + 5);
      width = b.readUInt16BE(i + 7);
    }
    // APP1–APP15 and comments go (EXIF with the place, XMP, thumbnails); APP0 (JFIF) and APP14 (how the colours are stored) stay
    const extra = marker === 0xfe || (marker >= 0xe1 && marker <= 0xef && marker !== 0xee);
    if (!extra) keep.push(b.subarray(i, end));
    i = end;
    if (marker === 0xda) break;                                      // the drawing itself follows
  }
  // Up to the end mark only: bytes hidden behind it are dropped
  const stop = b.lastIndexOf(Buffer.from([0xff, 0xd9]));
  if (stop < i) throw bad('The picture is damaged. Choose it again.');
  keep.push(b.subarray(i, stop + 2));
  if (!width || !height) throw bad('The picture is damaged. Choose it again.');
  if (width > PICTURE_MAX_SIDE || height > PICTURE_MAX_SIDE) throw bad(`The picture is larger than ${PICTURE_MAX_SIDE} pixels. Choose a smaller one.`);
  if (width < 200 || height < 120) throw bad('The picture is too small to look good. Use one of at least 200 × 120 pixels.');
  return { data: Buffer.concat(keep), width, height };
}

// ── signed addresses ────────────────────────────────────────────────────────────────────────────────────────────────
const HALF_DAY = 12 * 3600_000;
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const TOKEN = new RegExp(`^([0-9a-z]{1,8})\\.(${UUID})\\.(${UUID})\\.(${UUID})\\.([A-Za-z0-9_-]{22})\\.([0-9a-f]{64})$`);

export interface PictureClaim { session: string; child: string; post: string; key: string }

/** Works for 12 to 24 hours and stays the same for up to 12, so the phone loads each picture once, not at every refresh. */
export function pictureUrl(c: PictureClaim, now = Date.now()): string {
  const until = (Math.floor(now / HALF_DAY) + 2).toString(36);
  const body = `${until}.${c.session}.${c.child}.${c.post}.${c.key}`;
  return `${familyConfig().publicUrl}/api/family/v1/pictures/${body}.${familyHash('picture', body)}`;
}

/** What a signed address names, or null: changed, made up or too old. */
export function readPictureToken(token: string, now = Date.now()): PictureClaim | null {
  const m = TOKEN.exec(token);
  if (!m) return null;
  const body = token.slice(0, token.lastIndexOf('.'));
  if (!timingSafeEqual(Buffer.from(familyHash('picture', body)), Buffer.from(m[6]))) return null;
  if (Number.parseInt(m[1], 36) * HALF_DAY <= now) return null;
  return { session: m[2], child: m[3], post: m[4], key: m[5] };
}

/** The posts of a family answer: the file's key becomes a signed address and never leaves the server. */
export function withPostPictures(items: unknown, session: unknown, child: string): Record<string, unknown>[] {
  return (Array.isArray(items) ? items : []).map(({ image_key, ...p }: Record<string, any>) => ({
    ...p, image_url: image_key && session ? pictureUrl({ session: String(session), child: child.toLowerCase(), post: String(p.post_id), key: String(image_key) }) : null,
  }));
}

// ── the private bucket ──────────────────────────────────────────────────────────────────────────────────────────────
const store = () => getAdmin().storage.from(PICTURE_BUCKET);
export const pictureStore = {
  async put(path: string, data: Buffer): Promise<void> {
    const { error } = await store().upload(path, data, { contentType: 'image/jpeg', upsert: false, cacheControl: '0' });
    if (error) {
      console.error('[achievements] the picture could not be stored:', error.message);
      throw new HttpError(503, 'The picture could not be saved just now. Nothing was changed. Please try again.', 'storage');
    }
  },
  async get(path: string): Promise<Uint8Array | null> {
    const { data, error } = await store().download(path);
    if (error || !data) return null;
    return new Uint8Array(await data.arrayBuffer());
  },
  async remove(paths: string[]): Promise<void> {
    const { error } = await store().remove(paths);
    if (error) throw new Error(error.message);
  },
  /** For the staff's screen: addresses that work for five minutes, as for the Contacts photos. */
  async sign(paths: string[]): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    if (!paths.length) return out;
    const { data } = await store().createSignedUrls(paths, 300);
    for (const d of data || []) if (d.path && d.signedUrl) out.set(d.path, d.signedUrl);
    return out;
  },
};
