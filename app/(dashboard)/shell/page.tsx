// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AdminChannelGate } from '@/components/AdminChannelGate';
import { WebTerminal } from '@/components/WebTerminal';
import * as api from '@/lib/api';
import { t } from '@/lib/i18n';
import { ShellStatus } from '@/lib/types';

export default function ShellPage() {
  const [st, setSt] = useState<ShellStatus | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    api.getShell().then(setSt, () => setFailed(true));
  }, []);

  return (
    <AdminChannelGate>
      <div className="max-w-5xl space-y-4">
        <h1 className="text-lg font-medium text-slate-100">{t('Terminal')}</h1>
        {failed ? (
          <p className="text-sm text-red-400">{t('Cannot fetch the web terminal settings.')}</p>
        ) : !st ? (
          <p className="text-sm text-slate-500">{t('Loading…')}</p>
        ) : !st.enabled ? (
          <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/50 p-4 text-sm text-slate-300">
            <p>{t('The web terminal is off.')}</p>
            <Link className="text-cyan-400 hover:underline" href="/settings/access/#afstand">
              {t('Turn it on under Settings > Access')}
            </Link>
          </div>
        ) : (
          <WebTerminal />
        )}
      </div>
    </AdminChannelGate>
  );
}
