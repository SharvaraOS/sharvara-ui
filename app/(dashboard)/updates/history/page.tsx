// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import Link from 'next/link';
import { Fragment } from 'react';
import { Loader2 } from 'lucide-react';
import { AdminChannelGate } from '@/components/AdminChannelGate';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { t } from '@/lib/i18n';

/** What changed in the Debian, Docker and Caddy packages, and when. It used to sit at the bottom of the Updates page. */
export default function UpdateHistoryPage() {
  const { data, loading, error } = usePolling(api.getUpdates, 60_000, [], { slow: true });
  const history = data?.history ?? [];

  return (
    <AdminChannelGate>
      <div className="space-y-4">
        <Link href="/updates/" className="text-xs text-slate-500 hover:text-slate-300">
          ← {t('Back to updates')}
        </Link>
        <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
          <h2 className="mb-3 text-sm font-medium text-slate-200">{t('Update history')}</h2>
          {loading && !data && (
            <div className="flex items-center gap-2 text-sm text-cyan-400">
              <Loader2 size={15} className="animate-spin" /> {t('Loading…')}
            </div>
          )}
          {error && !data && <p className="text-sm text-red-300">{t('Cannot fetch the update status: {message}', { message: error.message })}</p>}
          {data && history.length === 0 && <p className="text-sm text-slate-500">{t('No package changes yet.')}</p>}
          {data && history.length > 0 && (
            <table className="w-full text-left text-xs">
              <thead className="text-slate-500">
                <tr>
                  <th className="py-1.5 pr-3 font-medium">{t('Time')}</th>
                  <th className="py-1.5 pr-3 font-medium">{t('Command')}</th>
                  <th className="py-1.5 font-medium">{t('Changes')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {history.map((h, i) => (
                  <Fragment key={i}>
                    <tr>
                      <td className="whitespace-nowrap py-1.5 pr-3 font-mono text-slate-400">{h.start}</td>
                      <td className="py-1.5 pr-3 font-mono text-slate-500">{h.command}</td>
                      <td className="py-1.5 text-slate-400">
                        {(h.upgraded ?? []).length > 0 && <span>{t('upgraded:')} {(h.upgraded ?? []).slice(0, 8).join(', ')}{(h.upgraded ?? []).length > 8 ? ` +${(h.upgraded ?? []).length - 8}` : ''} </span>}
                        {(h.installed ?? []).length > 0 && <span className="text-emerald-400/80">{t('installed:')} {(h.installed ?? []).slice(0, 5).join(', ')}{(h.installed ?? []).length > 5 ? ` +${(h.installed ?? []).length - 5}` : ''} </span>}
                        {(h.removed ?? []).length > 0 && <span className="text-red-400/80">{t('removed:')} {(h.removed ?? []).slice(0, 5).join(', ')}</span>}
                      </td>
                    </tr>
                  </Fragment>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </AdminChannelGate>
  );
}
