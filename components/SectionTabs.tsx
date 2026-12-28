// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { UpdateDot } from '@/components/UpdateDot';
import { useAuth } from '@/hooks/useAuth';
import { t } from '@/lib/i18n';
import { locate, normalize, SETTINGS_PAGES, visiblePages, type NavPage } from '@/lib/nav';

function Row({ pages, path, small, admin }: { pages: NavPage[]; path: string; small?: boolean; admin?: boolean }) {
  return (
    <div role="tablist" className={`inline-flex max-w-full flex-wrap gap-1 rounded-xl bg-slate-900/70 p-1 ring-1 ring-slate-800 ${small ? 'text-xs' : 'text-sm'}`}>
      {pages.map((p) => {
        // the longest address that matches is the open one (/settings/ must not also light up on /settings/network/)
        const here = pages.filter((q) => [q.href, ...(q.aliases ?? [])].some((h) => path === h || (h !== '/' && path.startsWith(h)))).sort((a, b) => b.href.length - a.href.length)[0]?.href === p.href;
        return (
          <Link
            key={p.href}
            href={p.href}
            aria-current={here ? 'page' : undefined}
            className={[
              'rounded-lg px-3.5 py-1.5 transition-colors',
              here ? 'bg-cyan-500/15 font-medium text-cyan-300 ring-1 ring-cyan-500/30' : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200',
            ].join(' ')}
          >
            {/* i18n-dynamic: the labels of the menu are L() keys in lib/nav.ts */}
            {t(p.label)}
            {admin && p.href === '/updates/' && <span className="ml-2 inline-flex align-middle"><UpdateDot /></span>}
          </Link>
        );
      })}
    </div>
  );
}

/**
 * The pages of the open section as tabs above the page, so the sidebar can stay short: Opslag = Status | Pool & schijven, and so on.
 * Under Systeem > Instellingen a second, smaller row shows the settings pages. Nothing is shown for a section with one page.
 */
export function SectionTabs() {
  const pathname = usePathname();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const found = locate(pathname);
  if (!found) return null;
  const path = normalize(pathname);
  const pages = visiblePages(found.section.pages, isAdmin);
  const settings = found.page.href === '/settings/' ? visiblePages(SETTINGS_PAGES, isAdmin) : [];
  if (pages.length <= 1 && settings.length <= 1) return null;
  return (
    <div className="mb-5 space-y-2">
      {pages.length > 1 && <Row pages={pages} path={path} admin={isAdmin} />}
      {settings.length > 1 && <div><Row pages={settings} path={path} small /></div>}
    </div>
  );
}
