// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { Sidebar } from '@/components/Sidebar';
import { SectionTabs } from '@/components/SectionTabs';
import { Header } from '@/components/Header';
import { useAuth } from '@/hooks/useAuth';
import { useSSE } from '@/hooks/useSSE';
import { notifyChanged } from '@/lib/events';
import { t } from '@/lib/i18n';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  // Below the lg breakpoint (phones, small tablets) the menu is off the screen until it is asked for.
  const [menu, setMenu] = useState(false);
  useEffect(() => setMenu(false), [pathname]);
  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menu]);

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login/');
    }
  }, [loading, user, router]);

  // Live updates: the server announces every successful change, from any tab, device or account. Every page on
  // screen fetches again at once and keeps a close eye on it for a while (lib/events.ts).
  useSSE('/api/v1/events/stream', { changed: () => notifyChanged({ burstMs: 20_000 }) }, { enabled: !!user });

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950">
        <Loader2 className="animate-spin text-cyan-500" size={28} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950">
      <Sidebar open={menu} onClose={() => setMenu(false)} />
      {menu && <button type="button" aria-label={t('Close menu')} onClick={() => setMenu(false)} className="fixed inset-0 z-30 bg-black/60 lg:hidden" />}
      <div className="min-w-0 lg:pl-60">
        <Header menuOpen={menu} onMenu={() => setMenu((v) => !v)} />
        <main className="p-3 sm:p-6">
          <SectionTabs />
          {children}
        </main>
      </div>
    </div>
  );
}
