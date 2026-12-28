// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

// Checks that every page of the dashboard belongs to a section of the menu (lib/nav.ts): a page that is not in the menu cannot be
// reached by clicking. Run it after adding a page:  npm run check-nav
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { crumbs, locate, NAV } from '../lib/nav.ts';
import { setLang, t } from '../lib/i18n.ts';
import { search, searchIndex } from '../lib/search.ts';
import { alertLink, worst } from '../lib/alerts.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'app', '(dashboard)');
const routes = execSync(`cd "${root}" && find . -name page.tsx`)
  .toString().trim().split('\n')
  .map((p) => p.replace(/^\.\//, '').replace(/\/?page\.tsx$/, ''))
  .map((r) => (r === '' ? '/' : `/${r}/`));

const lost = routes.filter((r) => !locate(r));
const hrefs = NAV.flatMap((s) => s.pages.map((p) => p.href));
const aliases = NAV.flatMap((s) => s.pages.flatMap((p) => p.aliases ?? []));
const dup = hrefs.filter((h, i) => hrefs.indexOf(h) !== i);
const dead = [...hrefs, ...aliases].filter((h) => !routes.includes(h));

if (lost.length) console.error('Pages that are not in the menu:', lost.join(', '));
if (dup.length) console.error('Addresses listed twice in the menu:', dup.join(', '));
if (dead.length) console.error('Menu items without a page:', dead.join(', '));
// the search: every entry leads to a page of the menu, and the usual words find the right page first
const problems = [];
for (const admin of [true, false]) {
  for (const e of searchIndex(admin)) {
    if (!locate(e.href.split('#')[0])) problems.push(`search result ${e.label} (${e.href}) leads nowhere`);
  }
}
// The search, in both languages: the words people type, and the label that has to come first. Whatever language is on, the words
// of the other one find the page too.
const queries = {
  en: [['password', 'Account'], ['cache', 'Cache & Mover'], ['ntfy', 'Notifications'], ['snap', 'Snapshots'], ['vm', 'Virtual machines'], ['quota', 'Space & quota'], ['timezone', 'System'], ['transcoding', 'GPU'], ['rsync', 'Rsync'], ['logs', 'Log'], ['backup', 'Overview'], ['replication', 'Replication'], ['wachtwoord', 'Account']],
  nl: [['wachtwoord', 'Account'], ['cache', 'Cache & Mover'], ['ntfy', 'Notificaties'], ['snap', 'Snapshots'], ['vm', 'Virtuele machines'], ['quota', 'Ruimte & quota'], ['tijdzone', 'Systeem'], ['transcoding', 'GPU'], ['rsync', 'Rsync'], ['logs', 'Logboek'], ['backup', 'Overzicht'], ['replicatie', 'Replicatie'], ['password', 'Account']],
};
for (const lang of ['en', 'nl']) {
  setLang(lang);
  const first = (q) => search(searchIndex(true), q)[0]?.label;
  for (const [q, want] of queries[lang]) {
    if (first(q) !== want) problems.push(`[${lang}] searching for "${q}" gives "${first(q)}", expected "${want}"`);
  }
  if (search(searchIndex(true), 'zzzz').length) problems.push(`[${lang}] nonsense should find nothing`);
  const overview = t('Overview');
  if (searchIndex(false).some((e) => e.href.startsWith('/storage/#') && e.label !== overview)) problems.push(`[${lang}] an ordinary user sees admin tabs in the search results`);
}
setLang('en');
// the breadcrumb and the links of the notifications
const crumbCases = {
  en: { '/': 'Overview', '/storage/': 'Storage', '/settings/network/': 'System › Settings › Network', '/settings/': 'System › Settings', '/admin/disks/': 'System › Admin › Format disk', '/backups/rsync/': 'Data protection › Rsync', '/pool/': 'Storage' },
  nl: { '/': 'Overzicht', '/storage/': 'Opslag', '/settings/network/': 'Systeem › Instellingen › Netwerk', '/settings/': 'Systeem › Instellingen', '/admin/disks/': 'Systeem › Admin › Schijf formatteren', '/backups/rsync/': 'Gegevensbescherming › Rsync', '/pool/': 'Opslag' },
};
for (const lang of ['en', 'nl']) {
  setLang(lang);
  for (const [p, want] of Object.entries(crumbCases[lang])) if (crumbs(p).join(' › ') !== want) problems.push(`[${lang}] breadcrumb of ${p}: "${crumbs(p).join(' › ')}", expected "${want}"`);
}
setLang('en');
for (const cls of ['pool_state', 'extra_pool', 'mergerfs_failure', 'maintenance', 'maintenance_ok', 'mover', 'cache_pending', 'cache_full', 'cache_drain', 'backup', 'disk_health', 'pool_space', 'quota', 'ups', 'updates', 'test']) {
  const l = alertLink(cls);
  if (!l || !locate(l.href.split('#')[0])) problems.push(`notification ${cls} links nowhere`);
}
if (worst(['info', 'critical', 'warning']) !== 'critical' || worst([]) !== null) problems.push('worst() is wrong');
problems.forEach((p) => console.error(p));
if (problems.length) process.exit(1);
if (lost.length || dup.length || dead.length) process.exit(1);
console.log(`menu ok: ${routes.length} pages, ${NAV.length} sections`);
