// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { AlertTriangle, CheckCircle2, Database } from 'lucide-react';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { formatBytes } from '@/lib/format';
import { L, t } from '@/lib/i18n';
import type { CachePinInfo } from '@/lib/types';

/** What does not belong on SnapRAID, and where that data stands right now. */
const ITEMS: { folder: CachePinInfo['folder']; title: string; why: string }[] = [
  {
    folder: 'domains',
    title: L('VM disks'),
    why: L('A running VM writes all the time. A file that changes during a sync makes that sync fail, and the parity of such a file is never consistent.'),
  },
  {
    folder: 'appdata',
    title: L('Appdata and databases of containers'),
    why: L('Databases (MariaDB, PostgreSQL, SQLite) write continuously and do not restore cleanly from parity. Make a dump or backup of databases and protect that folder with snapshots or replication.'),
  },
];

export function SnapraidAdvice() {
  const { data: cache } = usePolling(api.getCacheStatus, 30_000, [], { slow: true });
  const pins = cache?.pins ?? [];
  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/30 p-5">
      <h2 className="mb-1 flex items-center gap-2 text-sm font-medium text-slate-200">
        <Database size={16} className="text-cyan-400" /> {t('What does not belong on SnapRAID?')}
      </h2>
      <p className="mb-3 text-xs text-slate-500">
        {t('SnapRAID is made for files that rarely change (media, documents, photos). Data that changes continuously you put on the mirrored cache or an extra pool and protect with snapshots, replication or a dump.')}
      </p>
      <ul className="space-y-3">
        {ITEMS.map((it) => {
          const pin = pins.find((p) => p.folder === it.folder);
          const onArray = pin?.array_bytes ?? 0;
          const state =
            !pin ? null
            : onArray > 0 ? { bad: true, text: `${t('{size} is on the data disks now', { size: formatBytes(onArray) })}${pin.excluded ? ` (${t('without parity and without mirror')})` : `: ${t('without mirror, and a sync may fail')}`}. ${t('Pin the folder to a mirrored cache under Storage.')}` }
            : pin.cache_bytes > 0 ? { bad: false, text: `${t('{size} is on the cache', { size: formatBytes(pin.cache_bytes) })}${pin.pinned ? ` ${t('and stays there')}` : ''}.` }
            : { bad: false, text: t('Nothing on the data disks.') };
          return (
            <li key={it.folder} className="text-sm">
              {/* i18n-dynamic */}
              <div className="text-slate-300">{t(it.title)}</div>
              {/* i18n-dynamic */}
              <p className="text-xs text-slate-400">{t(it.why)}</p>
              {state && (
                <p className={`mt-1 flex items-start gap-1.5 text-xs ${state.bad ? 'text-amber-300' : 'text-emerald-400'}`}>
                  {state.bad ? <AlertTriangle size={13} className="mt-0.5 shrink-0" /> : <CheckCircle2 size={13} className="mt-0.5 shrink-0" />}
                  <span>{state.text}</span>
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
