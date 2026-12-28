// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { ChevronRight, Globe, Menu } from 'lucide-react';
import { CommandSearch } from '@/components/CommandSearch';
import { HelpToggle } from '@/components/Help';
import { JobCenter } from '@/components/JobCenter';
import { NotificationBell } from '@/components/NotificationBell';
import { PowerMenu } from '@/components/PowerMenu';
import { LangSwitch } from '@/components/LangSwitch';
import { t } from '@/lib/i18n';
import { crumbs } from '@/lib/nav';
import { StatusBadge } from './StatusBadge';
import { useSystemHealth } from '@/hooks/useSystemHealth';

export function Header({ menuOpen, onMenu }: { menuOpen: boolean; onMenu: () => void }) {
  const { level, detail } = useSystemHealth();
  const pathname = usePathname();
  const trail = crumbs(pathname);
  // The browser is already talking to Caddy via whatever hostname or LAN
  // IP the operator used — reusing that (instead of adding a backend
  // endpoint just to report it back) is both simpler and always accurate.
  const [host, setHost] = useState('');
  useEffect(() => setHost(window.location.hostname), []);

  return (
    <header className="sticky top-0 z-10 flex h-16 items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/80 px-3 backdrop-blur sm:px-6">
      <button
        type="button"
        onClick={onMenu}
        aria-label={t('Menu')}
        aria-expanded={menuOpen}
        aria-controls="sidebar"
        className="-ml-1 shrink-0 rounded-md p-1.5 text-slate-300 hover:bg-slate-900 lg:hidden"
      >
        <Menu size={20} />
      </button>
      <h1 className="flex min-w-0 flex-1 items-center gap-1.5 text-base font-semibold text-slate-100">
        {trail.map((part, i) => (
          // a phone shows only the page itself, not the section above it
          <span key={`${part}-${i}`} className={`flex min-w-0 items-center gap-1.5 ${i < trail.length - 1 ? 'max-sm:hidden' : ''}`}>
            {i > 0 && <ChevronRight size={14} className="shrink-0 text-slate-600 max-sm:hidden" />}
            <span className={i < trail.length - 1 ? 'truncate font-normal text-slate-500' : 'truncate'}>{part}</span>
          </span>
        ))}
      </h1>
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
        <CommandSearch />
        <JobCenter />
        <NotificationBell />
        <LangSwitch className="max-sm:hidden" />
        <HelpToggle />
        <div className="hidden items-center gap-1.5 text-xs text-slate-500 lg:flex">
          <Globe size={13} />
          {host || '—'}
        </div>
        <div title={detail}>
          <StatusBadge level={level} compact />
        </div>
        <PowerMenu />
      </div>
    </header>
  );
}
