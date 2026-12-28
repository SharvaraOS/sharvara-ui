// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { AdminChannelGate } from '@/components/AdminChannelGate';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { L, t } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';
import type { ServiceInfo } from '@/lib/types';
import { Help } from '@/components/Help';

function errMsg(e: unknown): string {
  if (e instanceof ApiError) return e.detail || e.code;
  return e instanceof Error ? e.message : t('Unknown error');
}

const ACTION_LABEL: Record<string, string> = {
  start: L('Start'),
  stop: L('Stop'),
  restart: L('Restart'),
  reload: L('Reload'),
};
const CONFIRM: Record<string, string> = {
  stop: L('stop {name}?'),
  disable: L('turn off {name} (also stops it now and no longer starts it at boot)?'),
  restart: L('restart {name}?'),
};
// The group names come from the backend (English); the Dutch ones are kept so an older backend still groups right.
const GROUPS: { ids: string[]; label: string }[] = [
  { ids: ['Opslag & delen', 'Storage & sharing'], label: L('Storage & sharing') },
  { ids: ['Containers'], label: L('Containers') },
  { ids: ['Netwerk & toegang', 'Network & access'], label: L('Network & access') },
  { ids: ['Web'], label: L('Web') },
  { ids: ['Sharvara-kern', 'Sharvara core'], label: L('Sharvara core') },
];

function ActivePill({ s }: { s: ServiceInfo }) {
  const cls =
    s.active === 'active'
      ? 'bg-emerald-500/10 text-emerald-400 ring-emerald-500/20'
      : s.active === 'failed'
        ? 'bg-red-500/10 text-red-400 ring-red-500/20'
        : s.active === 'activating' || s.active === 'deactivating'
          ? 'bg-amber-500/10 text-amber-400 ring-amber-500/20'
          : 'bg-slate-800 text-slate-400 ring-slate-700';
  return <span className={`rounded-full px-2.5 py-0.5 text-xs ring-1 ${cls}`}>{s.active}{s.sub && s.sub !== s.active ? ` (${s.sub})` : ''}</span>;
}

export default function ServicesPage() {
  const { data, loading, error, refresh } = usePolling(api.getServices, 10_000, []);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  async function run(s: ServiceInfo, action: string) {
    const what = CONFIRM[action];
    if (what && !window.confirm(t(what, { name: s.name }))) return; // i18n-dynamic
    setBusy(s.name);
    setNotice(null);
    try {
      const r = await api.serviceAction(s.name, action);
      setNotice({ ok: true, text: r.message });
    } catch (e) {
      setNotice({ ok: false, text: errMsg(e) });
    } finally {
      setBusy(null);
      refresh();
    }
  }

  const groups = GROUPS.map((g) => ({ g: g.label, items: (data?.services ?? []).filter((s) => g.ids.includes(s.group)) })).filter((x) => x.items.length > 0);
  const btn = 'rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 transition hover:border-cyan-500 hover:text-cyan-400 disabled:opacity-40';

  return (
    <AdminChannelGate>
      <div className="space-y-6">
        <div className="flex items-start justify-between gap-4">
          <Help className="text-sm text-slate-500">
            {t('Manage the system services of your NAS. Only this fixed list is manageable. Services that rely on the storage pool (smbd, nfs, docker) only start when the pool is healthy. The Sharvara core is read-only: stopping it would take the dashboard or the pool down.')}
          </Help>
          <button onClick={refresh} className={`${btn} flex shrink-0 items-center gap-1.5`}>
            <RefreshCw size={13} /> {t('Refresh')}
          </button>
        </div>

        {loading && !data && (
          <div className="flex items-center gap-2 text-sm text-cyan-400">
            <Loader2 size={15} className="animate-spin" /> {t('Loading…')}
          </div>
        )}
        {error && !data && (
          <div className="rounded-lg border border-red-900/50 bg-red-950/20 p-4 text-sm text-red-300">
            <p>{t('Cannot fetch the services: {message}', { message: error.message })}</p>
            {/totp/i.test(error.message) && (
              <p className="mt-2">
                {tx('Admin functions require two-step verification. {link}.', {
                  link: (
                    <Link href="/settings/" className="text-cyan-400 underline">
                      {t('Turn on 2FA in Settings')}
                    </Link>
                  ),
                })}
              </p>
            )}
          </div>
        )}
        {notice && (
          <p className={`rounded-lg border px-4 py-2 text-sm ${notice.ok ? 'border-emerald-900/50 bg-emerald-950/20 text-emerald-300' : 'border-red-900/50 bg-red-950/20 text-red-300'}`}>
            {notice.text}
          </p>
        )}

        {groups.map(({ g, items }) => (
          <div key={g} className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
            {/* i18n-dynamic */}
            <h2 className="mb-3 text-sm font-medium text-slate-200">{t(g)}</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-slate-500">
                  <tr>
                    <th className="py-1.5 pr-4 font-medium">{t('Service')}</th>
                    <th className="py-1.5 pr-4 font-medium">{t('Status')}</th>
                    <th className="py-1.5 pr-4 font-medium">{t('At boot')}</th>
                    <th className="py-1.5 font-medium">{t('Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {items.map((s) => {
                    const on = s.enabled === 'enabled';
                    const running = s.active === 'active' || s.active === 'activating';
                    const acts = s.actions.filter((a) => (running ? a === 'stop' || a === 'restart' || a === 'reload' : a === 'start'));
                    return (
                      <tr key={s.name}>
                        <td className="py-2 pr-4">
                          <div className="font-medium text-slate-200">{s.name}</div>
                          <div className="text-xs text-slate-500">{s.desc}</div>
                        </td>
                        <td className="py-2 pr-4"><ActivePill s={s} /></td>
                        <td className="py-2 pr-4 text-xs text-slate-400">{on ? t('on') : s.enabled === 'disabled' ? t('off') : s.enabled || '—'}</td>
                        <td className="py-2">
                          {s.actions.length === 0 ? (
                            <span className="text-xs text-slate-600">{t('read-only')}</span>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {busy === s.name ? (
                                <Loader2 size={15} className="animate-spin text-cyan-400" />
                              ) : (
                                <>
                                  {acts.map((a) => (
                                    <button key={a} className={btn} onClick={() => void run(s, a)}>
                                      {/* i18n-dynamic */}
                                      {t(ACTION_LABEL[a] ?? a)}
                                    </button>
                                  ))}
                                  {s.actions.includes('enable') && (
                                    <button className={btn} title={on ? t('Stops the service and no longer starts it at boot') : t('Starts the service at boot (does not start it now)')} onClick={() => void run(s, on ? 'disable' : 'enable')}>
                                      {on ? t('Turn off') : t('Turn on')}
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>
    </AdminChannelGate>
  );
}
