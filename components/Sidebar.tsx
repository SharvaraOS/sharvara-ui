// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { HardDrive, LogOut } from 'lucide-react';
import { LangSwitch } from '@/components/LangSwitch';
import { UpdateDot } from '@/components/UpdateDot';
import { useAuth } from '@/hooks/useAuth';
import { t } from '@/lib/i18n';
import { entryHref, locate, visibleSections } from '@/lib/nav';

// The menu: a short list of sections (lib/nav.ts). A section with several pages shows them as tabs at the top of its pages
// (components/SectionTabs), so the sidebar itself stays calm.
export function Sidebar({ open: shown, onClose }: { open: boolean; onClose: () => void }) {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const isAdmin = user?.role === 'admin';
  const open = locate(pathname)?.section.id;

  return (
    // closed on a narrow screen it is also invisible, so the keyboard does not walk through a menu that is not there
    <aside
      id="sidebar"
      className={`fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r border-slate-800 bg-slate-950 transition-[transform,visibility] duration-200 lg:z-20 lg:bg-slate-950/95 ${shown ? 'translate-x-0' : 'max-lg:invisible max-lg:-translate-x-full'}`}
    >
      <div className="flex h-16 items-center gap-2.5 border-b border-slate-800 px-5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/10 text-cyan-400 ring-1 ring-cyan-500/30">
          <HardDrive size={18} />
        </div>
        <span className="text-sm font-semibold tracking-tight text-slate-100">Sharvara NAS OS</span>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {visibleSections(isAdmin).map((section) => {
          const active = section.id === open;
          const Icon = section.icon;
          return (
            <Link
              key={section.id}
              href={entryHref(section, isAdmin)}
              onClick={onClose}
              aria-current={active ? 'page' : undefined}
              className={[
                'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors',
                active ? 'bg-cyan-500/10 font-medium text-cyan-400 ring-1 ring-cyan-500/20' : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200',
              ].join(' ')}
            >
              <Icon size={18} strokeWidth={active ? 2.25 : 1.9} />
              {/* i18n-dynamic: the labels of the menu are L() keys in lib/nav.ts */}
              {t(section.label)}
              {isAdmin && section.id === 'systeem' && <UpdateDot />}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-slate-800 p-3">
        {/* on a phone the header has no room for the language */}
        <LangSwitch className="mb-2 px-2 sm:hidden" />
        <div className="mb-2 flex items-center gap-2.5 rounded-lg px-2 py-1.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-800 text-xs font-medium text-slate-300">
            {(user?.username ?? '?').slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm text-slate-200">{user?.username}</p>
            <p className="truncate text-xs capitalize text-slate-500">{user?.role}</p>
          </div>
        </div>
        <button
          onClick={() => void logout()}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-400 transition-colors hover:bg-slate-900 hover:text-red-400"
        >
          <LogOut size={17} strokeWidth={1.9} />
          {t('Sign out')}
        </button>
      </div>
    </aside>
  );
}
