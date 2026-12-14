import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { acceptedEncodings, cacheControlFor, IMMUTABLE, missingAsset, precompressedStatic, scanPrecompressed, staticCacheHeaders } from './staticFiles';

test('accepted encodings honour q=0', () => {
  assert.deepEqual([...acceptedEncodings('gzip, deflate, br')], ['gzip', 'deflate', 'br']);
  assert.deepEqual([...acceptedEncodings('br;q=0, gzip;q=0.8')], ['gzip']);
  assert.equal(acceptedEncodings(undefined).size, 0);
});

test('only hashed /assets/ files get the year-long cache', () => {
  assert.equal(cacheControlFor('/assets/index-abc.js'), IMMUTABLE);
  for (const p of ['/sw.js', '/registerSW.js', '/index.html', '/manifest.webmanifest', '/icon.svg', '/workbox-1.js']) {
    assert.equal(cacheControlFor(p), null, p);
  }
});

async function withServer(fn: (base: string, dist: string) => Promise<void>) {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-static-'));
  fs.mkdirSync(path.join(dist, 'assets'));
  const js = 'console.log("hello");'.repeat(200);
  fs.writeFileSync(path.join(dist, 'assets', 'app-1.js'), js);
  fs.writeFileSync(path.join(dist, 'assets', 'app-1.js.br'), zlib.brotliCompressSync(js));
  fs.writeFileSync(path.join(dist, 'assets', 'app-1.js.gz'), zlib.gzipSync(js));
  fs.writeFileSync(path.join(dist, 'sw.js'), js);
  fs.writeFileSync(path.join(dist, 'sw.js.gz'), zlib.gzipSync(js));
  fs.writeFileSync(path.join(dist, 'assets', 'font.woff2'), 'x');
  const app = express();
  app.use(precompressedStatic(dist));
  app.use(express.static(dist, { index: false, dotfiles: 'deny', setHeaders: (res, f) => staticCacheHeaders(res, f, dist) }));
  app.use('/assets', missingAsset);
  app.get(/^(?!\/api).*$/, (_req, res) => res.type('html').send('<html>app</html>'));
  const server = app.listen(0);
  try {
    await fn(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, dist);
  } finally {
    server.close();
    fs.rmSync(dist, { recursive: true, force: true });
  }
}

/** fetch() would unpack the body; read the raw answer instead. */
async function raw(url: string, acceptEncoding: string) {
  const http = await import('node:http');
  return new Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: Buffer }>((resolve, reject) => {
    http.get(url, { headers: { 'accept-encoding': acceptEncoding } }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode || 0, headers: res.headers, body: Buffer.concat(chunks) }));
    }).on('error', reject);
  });
}

test('serves the brotli or gzip copy with the original type, and the plain file otherwise', async () => {
  await withServer(async (base) => {
    const br = await raw(`${base}/assets/app-1.js`, 'gzip, br');
    assert.equal(br.status, 200);
    assert.equal(br.headers['content-encoding'], 'br');
    assert.match(String(br.headers['content-type']), /^text\/javascript/);
    assert.equal(br.headers['cache-control'], IMMUTABLE);
    assert.match(String(br.headers['vary']), /Accept-Encoding/);
    assert.equal(zlib.brotliDecompressSync(br.body).toString(), 'console.log("hello");'.repeat(200));

    const gz = await raw(`${base}/assets/app-1.js`, 'gzip');
    assert.equal(gz.headers['content-encoding'], 'gzip');
    assert.equal(zlib.gunzipSync(gz.body).toString().length, 'console.log("hello");'.length * 200);

    const plain = await raw(`${base}/assets/app-1.js`, '');
    assert.equal(plain.headers['content-encoding'], undefined);
    assert.equal(plain.headers['cache-control'], IMMUTABLE);
    assert.equal(plain.body.toString().length, 'console.log("hello");'.length * 200);
  });
});

test('sw.js is compressed but never cached for long (an installed app must see new versions)', async () => {
  await withServer(async (base) => {
    const sw = await raw(`${base}/sw.js`, 'gzip, br');
    assert.equal(sw.headers['content-encoding'], 'gzip');
    assert.equal(sw.headers['cache-control'], 'public, max-age=0');
  });
});

test('a missing /assets/ file is a 404, not the app page', async () => {
  await withServer(async (base) => {
    const r = await raw(`${base}/assets/old-chunk-xyz.js`, 'gzip');
    assert.equal(r.status, 404);
    assert.doesNotMatch(r.body.toString(), /<html>/);
    const page = await raw(`${base}/students`, 'gzip');
    assert.equal(page.status, 200);
    assert.match(page.body.toString(), /<html>app/);
  });
});

test('the scan lists only text files that have copies', async () => {
  await withServer(async (_base, dist) => {
    const known = scanPrecompressed(dist);
    assert.deepEqual([...known.keys()].sort(), ['/assets/app-1.js', '/sw.js']);
    assert.deepEqual(known.get('/sw.js'), { br: false, gz: true });
  });
});
