// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

// Runs after `next build` (see package.json). The Next.js static export puts
// hydration data in inline <script> blocks (self.__next_f.push(...)), but
// the CSP of :443 is `script-src 'self'` without 'unsafe-inline':
// the browser refuses them, the page never starts ("keeps loading").
//
// Solution without weakening the CSP: every inline script becomes a separate
// file under /_next/inline/<hash>.js (identical scripts share one file)
// and the tag becomes <script src="..."></script>. External scripts without
// async/defer run in document order, so the order stays the same.
//
// The build fails if an executable inline script is still left afterwards.
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = new URL('../out', import.meta.url).pathname;
const INLINE_DIR = join(OUT, '_next', 'inline');

function* htmlFiles(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* htmlFiles(p);
    else if (name.endsWith('.html')) yield p;
  }
}

// <script ...>body</script> without src=. Data blocks (type="application/json" etc.) are not executed, so CSP ignores them.
const INLINE = /<script((?:\s[^>]*)?)>([\s\S]*?)<\/script>/g;
const isData = (attrs) => /\btype\s*=\s*["'](?!module|text\/javascript|application\/javascript)[^"']*["']/i.test(attrs);

mkdirSync(INLINE_DIR, { recursive: true });
let moved = 0;
const files = new Set();

for (const file of htmlFiles(OUT)) {
  const html = readFileSync(file, 'utf8');
  const next = html.replace(INLINE, (whole, attrs, body) => {
    if (/\bsrc\s*=/.test(attrs) || isData(attrs)) return whole;
    // Next 16.4 puts id="_R_" on the bundler's startup script. Only an id is safe to carry over.
    const keep = /^\s+id="[A-Za-z0-9_-]+"$/.test(attrs) ? attrs : '';
    if (attrs.trim() !== '' && keep === '') {
      throw new Error(`${file}: inline <script${attrs}> with attributes is not supported`);
    }
    const hash = createHash('sha256').update(body).digest('hex').slice(0, 16);
    const rel = `${hash}.js`;
    if (!files.has(rel)) {
      writeFileSync(join(INLINE_DIR, rel), body);
      files.add(rel);
    }
    moved++;
    return `<script${keep} src="/_next/inline/${rel}"></script>`;
  });
  if (next !== html) writeFileSync(file, next);
}

// Check: leave nothing executable inline.
let left = 0;
for (const file of htmlFiles(OUT)) {
  for (const m of readFileSync(file, 'utf8').matchAll(INLINE)) {
    if (!/\bsrc\s*=/.test(m[1]) && !isData(m[1])) left++;
  }
}
if (left > 0) throw new Error(`${left} inline script(s) are still there; the CSP would block the page`);
console.log(`externalize-inline-scripts: ${moved} inline scripts -> ${files.size} files in _next/inline/`);
