/**
 * Static files of the built app (optimisation pass 2026-12-14, hotspot #8).
 *
 * Before: Express's static handler sent every file uncompressed (the 1.7 MB main script travelled raw on every first
 * load) and marked even the content-hashed files `max-age=0`, so browsers asked again on every visit.
 *
 * Now:
 *  - `npm run build` writes a `.br` and a `.gz` copy next to each text file (scripts/precompress.ts), once, at build
 *    time: no CPU per request. This middleware sends the best copy the browser accepts, with the original type.
 *  - Files under /assets/ have a content hash in their name (a new build gives new names), so they are cached for a
 *    year (`immutable`). Everything else keeps the old rules: index.html, the manifest, sw.js and registerSW.js must
 *    always be checked again, or an installed app would not see a new version.
 *  - A missing /assets/ file is a 404 (before, it fell through to the app page and came back as HTML with status 200,
 *    which a browser then failed to run as a script).
 */
import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';

export const IMMUTABLE = 'public, max-age=31536000, immutable';
/** Types of the files that get compressed copies (fonts and pictures are already compressed). */
export const COMPRESSIBLE = new Set(['.js', '.mjs', '.css', '.html', '.svg', '.json', '.webmanifest', '.txt', '.map']);
const TYPES: Record<string, string> = {
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

/** The encodings a browser accepts, honouring `q=0` ("not this one"). */
export function acceptedEncodings(header: string | string[] | undefined): Set<string> {
  const out = new Set<string>();
  const text = Array.isArray(header) ? header.join(',') : header || '';
  for (const part of text.split(',')) {
    const [name, ...params] = part.trim().toLowerCase().split(';');
    if (!name) continue;
    const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
    if (q && Number(q.slice(2)) === 0) continue;
    out.add(name);
  }
  return out;
}

/** Cache rule per URL path: a year for hashed /assets/ files, otherwise none set here (Express's default applies). */
export function cacheControlFor(urlPath: string): string | null {
  return urlPath.startsWith('/assets/') ? IMMUTABLE : null;
}

function walk(dir: string, base: string, out: Map<string, { br: boolean; gz: boolean }>) {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  const names = new Set(entries.map((e) => e.name));
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      walk(full, base, out);
      continue;
    }
    if (!COMPRESSIBLE.has(path.extname(e.name).toLowerCase())) continue;
    const br = names.has(`${e.name}.br`);
    const gz = names.has(`${e.name}.gz`);
    if (!br && !gz) continue;
    const url = '/' + path.relative(base, full).split(path.sep).join('/');
    out.set(url, { br, gz });
  }
}

/** URL path → which compressed copies exist. Read once at start-up (the files never change while the server runs). */
export function scanPrecompressed(distPath: string): Map<string, { br: boolean; gz: boolean }> {
  const out = new Map<string, { br: boolean; gz: boolean }>();
  walk(distPath, distPath, out);
  return out;
}

/** Sends `file.br` / `file.gz` when the browser accepts it; otherwise passes to the plain static handler. */
export function precompressedStatic(distPath: string, known = scanPrecompressed(distPath)) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    let urlPath: string;
    try {
      urlPath = decodeURIComponent(req.path);
    } catch {
      return next();
    }
    const has = known.get(urlPath);
    if (!has) return next();
    const accepts = acceptedEncodings(req.headers['accept-encoding']);
    const encoding = has.br && accepts.has('br') ? 'br' : has.gz && accepts.has('gzip') ? 'gzip' : null;
    res.setHeader('Vary', 'Accept-Encoding');
    if (!encoding) return next();
    const ext = path.extname(urlPath).toLowerCase();
    // `known` only holds paths found inside distPath at start-up, so this cannot leave the folder.
    const file = path.join(distPath, ...urlPath.split('/').filter(Boolean)) + (encoding === 'br' ? '.br' : '.gz');
    res.setHeader('Content-Encoding', encoding);
    res.setHeader('Content-Type', TYPES[ext] || 'application/octet-stream');
    const cache = cacheControlFor(urlPath);
    res.sendFile(file, { acceptRanges: false, cacheControl: !cache, dotfiles: 'deny', headers: cache ? { 'Cache-Control': cache } : undefined }, (err) => {
      if (!err) return;
      // the copy vanished (should not happen): send the plain file instead
      res.removeHeader('Content-Encoding');
      res.removeHeader('Content-Type');
      if (!res.headersSent) next();
    });
  };
}

/** For express.static: a year for /assets/ files. */
export function staticCacheHeaders(res: Response, filePath: string, distPath: string) {
  const url = '/' + path.relative(distPath, filePath).split(path.sep).join('/');
  const cache = cacheControlFor(url);
  if (cache) res.setHeader('Cache-Control', cache);
}

/** A file under /assets/ that does not exist: 404, never the app page. */
export function missingAsset(_req: Request, res: Response) {
  res.status(404).set('Cache-Control', 'no-store').type('text/plain').send('Not found');
}
