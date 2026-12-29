/**
 * Nothing behind a card may be seen (owner 2026-12-29): every box that opens above the screen uses the one shared layer,
 * src/components/ui/Overlay.tsx, whose backdrop is a full colour. This reads the source, so a new page cannot bring back a
 * see-through layer or the browser's own box unnoticed.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const SRC = path.resolve('src');
const SHARED = 'components/ui/Overlay.tsx';
/** A small pop-up that belongs to a button, with a full colour. Not a box above the screen. */
const SMALL_POPUPS = ['features/schedule/ClassMarkers.tsx'];

const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '');
const files = (fs.readdirSync(SRC, { recursive: true }) as string[])
  .map((f) => f.replace(/\\/g, '/'))
  .filter((f) => /\.(tsx?|css)$/.test(f))
  .map((name) => ({ name, text: code(fs.readFileSync(path.join(SRC, name), 'utf8')) }));
const using = (re: RegExp, except: string[] = []) => files.filter((f) => !except.includes(f.name) && re.test(f.text)).map((f) => f.name);

test('only the shared layer covers the screen or says it is a dialog', () => {
  assert.ok(files.length > 100, 'the source was read');
  assert.deepEqual(using(/\bfixed inset-0\b|\binset-0 fixed\b/, [SHARED]), [], 'use Modal, Drawer or Overlay');
  assert.deepEqual(using(/aria-modal|<dialog\b|role=["']alertdialog["']/, [SHARED]), []);
  assert.deepEqual(using(/role=["']dialog["']/, [SHARED, ...SMALL_POPUPS]), []);
  assert.deepEqual(using(/\bbg-backdrop\b/, [SHARED]), [], 'the backdrop belongs to the shared layer');
});

test('no see-through or blurred layer, and none of the browser\'s own boxes', () => {
  assert.deepEqual(using(/bg-overlay|--cm-overlay|backdrop-(blur|filter|opacity)/), []);
  assert.deepEqual(using(/window\.(confirm|alert|prompt)\s*\(/), [], 'use askConfirm: the browser box shows the page behind');
  const opened = files.filter((f) => f.text.split('\n').some((l) => /\bfixed\b/.test(l) && /\bbg-[\w-]+\/\d+/.test(l))).map((f) => f.name);
  assert.deepEqual(opened, [], 'what floats above the page has a full colour');
});

test('the shared layer: in <body>, a full backdrop, and the page behind locked', () => {
  const layer = files.find((f) => f.name === SHARED)!.text;
  assert.match(layer, /createPortal\([\s\S]*document\.body\s*\)/);
  assert.match(layer, /data-overlay-backdrop className="absolute [^"]*\bbg-backdrop\b(?!\/)[^"]*"/);
  assert.doesNotMatch(layer, /opacity|bg-[\w-]+\/\d+/);
  assert.match(layer, /useEffect\(lockPage, \[\]\)/);
  assert.match(files.find((f) => f.name === 'index.css')!.text, /html\.cm-locked \{[^}]*overflow: hidden/);
});

test('the backdrop and the cards are full colours in light, dark and every look', () => {
  const css = files.filter((f) => /^styles\/.*\.css$/.test(f.name)).map((f) => f.text).join('\n');
  const values = (name: string) => [...css.matchAll(new RegExp(`${name}:\\s*([^;]+);`, 'g'))].map((m) => m[1].trim());
  assert.ok(values('--cm-backdrop').length >= 2, 'light and dark');
  // follows var() to the colours behind it; each one must be a six-digit hex: no alpha is possible there
  const check = (name: string, seen: string[] = []) => {
    const all = values(name);
    assert.ok(all.length, `${name} is set`);
    for (const v of all) {
      const ref = /^var\((--[\w-]+)\)$/.exec(v);
      if (ref && !seen.includes(ref[1])) check(ref[1], [...seen, name]);
      else assert.match(v, /^#[0-9a-f]{6}$/i, `${name}: ${v}`);
    }
  };
  for (const name of ['--cm-backdrop', '--cm-surface', '--cm-surface-raised', '--cm-nav-bg']) check(name);
});
