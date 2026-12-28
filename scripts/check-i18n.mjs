// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

// Keeps the English text in the code and the Dutch catalogue (lib/locales/nl.ts) in step. Part of `npm run build`; also:
//   node --experimental-strip-types --no-warnings scripts/check-i18n.mjs --status     how far the migration is
//
// Fails on: a t()/tp()/L() whose text is not a literal (add `// i18n-dynamic` on that line when it is on purpose and every
// possible value is itself marked with L()), a key without a Dutch entry, a Dutch entry that belongs to no key (an English text
// that was reworded), placeholders that differ between the English key and the Dutch text, and, in the files listed in
// scripts/i18n-migrated.txt, text that is written straight into the page (JSX text, title, aria-label, placeholder, alt).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['lib/i18n.ts', 'lib/i18n-react.tsx', 'lib/locales/nl.ts']);
const CALLS = new Set(['t', 'tp', 'L', 'tx']);
const ATTRS = new Set(['title', 'aria-label', 'placeholder', 'alt']);
// words that are the same in every language and need no key
const KEEP = /^(?:(?:Sharvara|NAS|OS|Docker|GPU|CPU|UPS|SMART|SMB|NFS|RAID|SSD|HDD|TOTP|IPv4|IPv6|MAC|DNS|DHCP|VNC|ISO|API|RAM|MiB|GiB|TB|GB|MB|KB|appdata|Btrfs|SnapRAID|Docker|Mover|Endpoint|Bucket|URL|Nextcloud|ownCloud|S3|WebDAV|SFTP|SSH|Samba|Wasabi|MinIO|eu-central-003|rsync|rclone|media|alice|MTU|lan|nas1|Admin|Ctrl\+Alt\+Del|xfs|btrfs|Package|PASSED|FAILED|sharvara-gpu-detect|nvidia-smi|VRAM|Active|Directory|Administrator|SnapRAID Action Panel|2FA|lego|Caddy|ok|Kill|security|unattended-upgrades|ntfy|Discord|Telegram|Webhook|STARTTLS|SMTP|nut-server|nut-client|JSON|CSV|IP|DNS|URL|HTTP|HTTPS|TLS|SSL|LDAP|AD|CA|PEM|UTC|Firmware|UEFI|TPM|BIOS|virtiofs|2\.0|defaults,nofail|0)(?:\s+|$))+$|^[^A-Za-z]*$|^Ctrl\+\S$/;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name === 'node_modules' || name === 'out' || name === '.next') continue;
      walk(p, out);
    } else if (/\.(ts|tsx)$/.test(name) && !name.endsWith('.d.ts')) out.push(p);
  }
  return out;
}

const files = ['app', 'components', 'hooks', 'lib'].flatMap((d) => walk(join(root, d))).filter((f) => !SKIP.has(relative(root, f)));
const migrated = new Set(
  readFileSync(join(root, 'scripts/i18n-migrated.txt'), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')),
);
const { nl } = await import(pathToFileURL(join(root, 'lib/locales/nl.ts')).href);

const problems = [];
const keys = new Map(); // key -> "file:line"
let hard = 0;
const phs = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

for (const file of files) {
  const rel = relative(root, file);
  const text = readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const lines = text.split('\n');
  const at = (n) => `${rel}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`;
  const lineOf = (n) => sf.getLineAndCharacterOfPosition(n.getStart()).line;
  const dynamicOk = (n) => /i18n-dynamic/.test(lines[lineOf(n)] ?? '') || /i18n-dynamic/.test(lines[lineOf(n) - 1] ?? '');
  const literal = (a) => (a && (ts.isStringLiteral(a) || ts.isNoSubstitutionTemplateLiteral(a)) ? a.text : null);
  const useKey = (k, n) => {
    if (!keys.has(k)) keys.set(k, at(n));
  };
  const ignorable = (s) => KEEP.test(s.trim()) || /^-{3,}[A-Z ]+-{3,}$/.test(s.trim()) || /^\.\S*$/.test(s.trim()) || /^[\w.:/@*~=+-]*[.:/@*~=][\w.:/@*~=+-]*$/.test(s.trim()) || /^(ssh|sudo|snapraid|docker|btrfs|rclone|mount)[- ]\S*( \S+)*$/.test(s.trim()) || /^[\/~][^\s]*$/.test(s.trim()) || !/[A-Za-z]{2,}/.test(s);

  (function visit(n) {
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && CALLS.has(n.expression.text)) {
      const fn = n.expression.text;
      const need = fn === 'tp' ? [0, 1] : [0];
      for (const i of need) {
        const k = literal(n.arguments[i]);
        if (k === null) {
          if (!dynamicOk(n)) problems.push(`${at(n)}: ${fn}() needs a literal text as argument ${i + 1} (or // i18n-dynamic)`);
        } else useKey(k, n);
      }
    }
    if (migrated.has(rel)) {
      if (ts.isJsxText(n)) {
        const s = n.getText().replace(/\s+/g, ' ').trim();
        if (s && !ignorable(s)) {
          hard++;
          problems.push(`${at(n)}: text written straight into the page: "${s.slice(0, 60)}"`);
        }
      }
      if (ts.isJsxAttribute(n) && ATTRS.has(n.name.getText()) && n.initializer && ts.isStringLiteral(n.initializer) && !ignorable(n.initializer.text)) {
        hard++;
        problems.push(`${at(n)}: ${n.name.getText()}="${n.initializer.text.slice(0, 50)}" is not translated`);
      }
    }
    ts.forEachChild(n, visit);
  })(sf);
}

for (const [k, where] of keys) {
  if (!(k in nl)) problems.push(`${where}: no Dutch text for "${k}"`);
  else if (phs(k) !== phs(nl[k])) problems.push(`${where}: placeholders differ between "${k}" and its Dutch text`);
}
for (const k of Object.keys(nl)) if (!keys.has(k)) problems.push(`lib/locales/nl.ts: "${k}" belongs to no t()/tp()/L() any more`);

if (process.argv.includes('--status')) {
  const all = files.filter((f) => /\.tsx$/.test(f) || /lib\//.test(f)).length;
  console.log(`files marked as migrated: ${migrated.size} of ${all} (.tsx and lib); ${keys.size} keys, ${Object.keys(nl).length} Dutch texts`);
}
if (problems.length) {
  console.error(problems.slice(0, 80).join('\n'));
  if (problems.length > 80) console.error(`… and ${problems.length - 80} more`);
  console.error(`\ncheck-i18n: ${problems.length} problem(s)`);
  process.exit(1);
}
console.log(`check-i18n: ok (${keys.size} keys, ${migrated.size} migrated files)`);
