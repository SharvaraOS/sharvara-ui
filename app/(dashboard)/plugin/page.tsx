// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { AdminChannelGate } from '@/components/AdminChannelGate';
import { PluginPageView } from '@/components/PluginPageView';
import { t } from '@/lib/i18n';

// One address for every plugin page (/plugin/?id=<id>): the dashboard is a static export, so a page for an id that does not exist
// yet cannot be built. The id is read in the browser and checked by the API; it can only name an installed plugin that has a page.
export default function PluginPage() {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    const read = () => setId(new URLSearchParams(window.location.search).get('id') ?? '');
    read();
    window.addEventListener('popstate', read);
    return () => window.removeEventListener('popstate', read);
  }, []);

  return (
    <AdminChannelGate>
      <div className="space-y-4">
        <Link href="/plugins/" className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-cyan-400">
          <ArrowLeft size={12} /> {t('All plugins')}
        </Link>
        {id === null ? null : id === '' ? <p className="text-sm text-slate-500">{t('No plugin chosen.')}</p> : <PluginPageView id={id} />}
      </div>
    </AdminChannelGate>
  );
}
