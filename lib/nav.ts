// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

// The navigation of the dashboard, in one place: the sidebar shows the sections, a section with more than one page shows them as
// tabs at the top of each of its pages (components/SectionTabs). The addresses of the pages never change: a section is only a
// way of grouping the pages that were already there, so bookmarks and links keep working.
import { L, t } from './i18n.ts';
import {
  Activity, Container, FolderOpen, HardDrive, LayoutDashboard, MonitorPlay, Settings, ShieldCheck, Users,
  type LucideIcon,
} from 'lucide-react';

// adminOnly: pages wrapped in AdminChannelGate work only for the admin role on the :9787 channel, so other roles are not shown a
// link they can never use. Display only; the backend enforces the real gate.
// aliases: old addresses that now lead to this page (a redirect page stays at them), so they still count as part of this section.
export type NavPage = { href: string; label: string; adminOnly?: boolean; aliases?: string[] };
export type NavSection = { id: string; label: string; icon: LucideIcon; pages: NavPage[] };

export const NAV: NavSection[] = [
  { id: 'overzicht', label: L('Overview'), icon: LayoutDashboard, pages: [{ href: '/', label: L('Overview') }] },
  {
    id: 'opslag', label: L('Storage'), icon: HardDrive,
    // one page with tabs of its own (Overzicht, Schijven & array, Extra pools, Cache & Mover, Integriteit & onderhoud)
    pages: [{ href: '/storage/', label: L('Storage'), aliases: ['/pool/'] }],
  },
  {
    id: 'shares', label: L('Shares'), icon: FolderOpen,
    pages: [
      { href: '/shares/', label: L('Shares'), adminOnly: true },
      { href: '/capacity/', label: L('Space & quota'), adminOnly: true },
      { href: '/shares/directory/', label: L('Active Directory'), adminOnly: true },
    ],
  },
  {
    id: 'bescherming', label: L('Data protection'), icon: ShieldCheck,
    pages: [
      { href: '/protection/', label: L('Overview'), adminOnly: true },
      { href: '/snapshots/', label: L('Snapshots'), adminOnly: true },
      { href: '/backups/replication/', label: L('Replication'), adminOnly: true },
      { href: '/backups/rsync/', label: L('Rsync'), adminOnly: true },
      { href: '/backups/cloud/', label: L('Cloud sync'), adminOnly: true },
    ],
  },
  { id: 'apps', label: L('Apps'), icon: Container, pages: [{ href: '/docker/', label: L('Docker stacks') }] },
  { id: 'vms', label: L('Virtual machines'), icon: MonitorPlay, pages: [{ href: '/vms/', label: L('Virtual machines'), adminOnly: true }] },
  { id: 'gebruikers', label: L('Users'), icon: Users, pages: [{ href: '/credentials/users/', label: L('Users'), adminOnly: true }] },
  { id: 'rapportage', label: L('Reporting'), icon: Activity, pages: [{ href: '/reporting/', label: L('Reporting') }] },
  {
    id: 'systeem', label: L('System'), icon: Settings,
    pages: [
      { href: '/settings/', label: L('Settings') },
      { href: '/services/', label: L('Services'), adminOnly: true },
      { href: '/shell/', label: L('Terminal'), adminOnly: true },
      { href: '/updates/', label: L('Updates'), adminOnly: true },
      { href: '/gpu/', label: L('GPU') },
      { href: '/ups/', label: L('UPS'), adminOnly: true },
      { href: '/plugins/', label: L('Plugins'), adminOnly: true, aliases: ['/plugin/'] },
      { href: '/logs/', label: L('Log'), adminOnly: true },
      { href: '/admin/', label: L('Admin'), adminOnly: true },
    ],
  },
];

// The pages under Instellingen: a second row of tabs while one of them is open.
export const SETTINGS_PAGES: NavPage[] = [
  { href: '/settings/', label: L('Account') },
  { href: '/settings/system/', label: L('System'), adminOnly: true },
  { href: '/settings/network/', label: L('Network'), adminOnly: true },
  { href: '/settings/access/', label: L('Access'), adminOnly: true },
  { href: '/settings/firewall/', label: L('Firewall'), adminOnly: true },
  { href: '/settings/api-keys/', label: L('API keys'), adminOnly: true },
  { href: '/settings/notifications/', label: L('Notifications'), adminOnly: true },
];

/** A path as it is compared: one trailing slash, no more (the static export serves /pool/). */
export function normalize(pathname: string): string {
  return pathname === '/' ? '/' : pathname.replace(/\/+$/, '') + '/';
}

function covers(page: NavPage, path: string): boolean {
  return [page.href, ...(page.aliases ?? [])].some((h) => (h === '/' ? path === '/' : path === h || path.startsWith(h)));
}

/** The section and page that a path belongs to (the longest matching address wins), or null for an unknown page. */
export function locate(pathname: string): { section: NavSection; page: NavPage } | null {
  const path = normalize(pathname);
  let best: { section: NavSection; page: NavPage } | null = null;
  for (const section of NAV) {
    for (const page of section.pages) {
      if (covers(page, path) && (!best || page.href.length > best.page.href.length)) best = { section, page };
    }
  }
  return best;
}

export function visiblePages(pages: NavPage[], isAdmin: boolean): NavPage[] {
  return pages.filter((p) => isAdmin || !p.adminOnly);
}

/** The sections that have something to show for this role. */
export function visibleSections(isAdmin: boolean): NavSection[] {
  return NAV.filter((s) => visiblePages(s.pages, isAdmin).length > 0);
}

/** Where a click on the section in the sidebar goes: its first page that this role may open. */
export function entryHref(section: NavSection, isAdmin: boolean): string {
  return visiblePages(section.pages, isAdmin)[0]?.href ?? '/';
}

// The deeper pages that have no menu entry of their own: the last part of the breadcrumb.
const SUBPAGES: Record<string, string> = {
  '/admin/disks/': L('Format disk'),
  '/admin/driver/': L('GPU driver profile'),
  '/admin/users/': L('Devices & client certificates'),
  '/updates/history/': L('Update history'),
};

/**
 * Where you are, as a breadcrumb: "Systeem › Instellingen › Netwerk". It replaces the long page titles: the section and the page say
 * it already. The first page of a section is not repeated ("Opslag", not "Opslag › Opslag").
 */
export function crumbs(pathname: string): string[] {
  const found = locate(pathname);
  if (!found) return ['Sharvara NAS OS'];
  const path = normalize(pathname);
  // the labels are L() keys of this file: translated here, when the crumbs are asked for, not when the module loads
  const out = [t(found.section.label)]; // i18n-dynamic
  if (found.page.label !== found.section.label) out.push(t(found.page.label)); // i18n-dynamic
  if (found.page.href === '/settings/') {
    const sub = SETTINGS_PAGES.filter((p) => p.href !== '/settings/' && (path === p.href || path.startsWith(p.href)))[0];
    if (sub) out.push(t(sub.label)); // i18n-dynamic
  }
  if (SUBPAGES[path]) out.push(t(SUBPAGES[path])); // i18n-dynamic
  return out;
}
