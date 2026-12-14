/**
 * Build step (optimisation pass 2026-12-14, hotspot #8): writes a brotli (`.br`) and a gzip (`.gz`) copy next to every
 * text file in dist/, so the server sends compressed files without spending CPU on each request
 * (server/lib/staticFiles.ts). Runs after `vite build`, so the PWA's precache list never contains these copies.
 * Files under 1 KB, and copies that would not be smaller, are skipped. Re-running replaces the copies.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { COMPRESSIBLE } from '../server/lib/staticFiles';

const MIN_BYTES = 1024;
const dist = path.resolve(process.argv[2] || 'dist');

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? files(full) : [full];
  });
}

if (!fs.existsSync(dist)) {
  console.error(`[precompress] ${dist} does not exist; run vite build first.`);
  process.exit(1);
}

let count = 0;
let before = 0;
let afterBr = 0;
for (const file of files(dist)) {
  if (!COMPRESSIBLE.has(path.extname(file).toLowerCase())) continue;
  for (const old of [`${file}.br`, `${file}.gz`]) fs.rmSync(old, { force: true });
  const data = fs.readFileSync(file);
  if (data.length < MIN_BYTES) continue;
  const br = zlib.brotliCompressSync(data, {
    params: {
      [zlib.constants.BROTLI_PARAM_QUALITY]: zlib.constants.BROTLI_MAX_QUALITY,
      [zlib.constants.BROTLI_PARAM_SIZE_HINT]: data.length,
    },
  });
  const gz = zlib.gzipSync(data, { level: 9 });
  if (br.length < data.length) fs.writeFileSync(`${file}.br`, br);
  if (gz.length < data.length) fs.writeFileSync(`${file}.gz`, gz);
  count++;
  before += data.length;
  afterBr += Math.min(br.length, data.length);
}
const kb = (n: number) => `${Math.round(n / 1024)} KB`;
console.log(`[precompress] ${count} files: ${kb(before)} → ${kb(afterBr)} (brotli)`);
