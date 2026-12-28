// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

// App data of new apps (Docker → App data): where the configuration and database of a NEW app go by default.
// By default that is /mnt/storage/appdata: a folder in the pool, where new files first land on the SSD cache and which stays
// pinned there. You can also choose an extra pool; then every new app gets its own folder there.
// Existing apps stay where they are.

import { AlertTriangle, CheckCircle2, Database, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { Help } from '@/components/Help';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { t } from '@/lib/i18n';
import type { AppdataChoice } from '@/lib/types';

const btn = 'flex items-center gap-1.5 rounded-md border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:border-cyan-500 hover:text-cyan-400 disabled:cursor-not-allowed disabled:opacity-40';

const MEDIA: Record<string, { label: string; cls: string }> = {
  nvme: { label: 'NVMe', cls: 'bg-emerald-500/10 text-emerald-300' },
  ssd: { label: 'SSD', cls: 'bg-cyan-500/10 text-cyan-300' },
  hdd: { label: 'HDD', cls: 'bg-slate-800 text-slate-400' },
};

function gb(n: number): string {
  return n >= 1e12 ? `${(n / 1e12).toFixed(1)} TB` : `${(n / 1e9).toFixed(n >= 1e11 ? 0 : 1)} GB`;
}

function errMsg(e: unknown): string {
  if (e instanceof ApiError) return e.detail || e.code;
  return e instanceof Error ? e.message : t('Unknown error');
}

export function AppdataLocation({ onChanged }: { onChanged: () => void }) {
  const info = usePolling(api.getAppdataSettings, 15_000, []);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const d = info.data;
  if (!d) return null;

  async function choose(c: AppdataChoice) {
    setBusy(c.pool || 'default');
    setError('');
    try {
      await api.setAppdataPool(c.pool);
      info.refresh();
      onChanged();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
      <h2 className="flex items-center gap-2 text-sm font-medium text-slate-200">
        <Database size={15} /> {t('App data of new apps')}
      </h2>
      <Help className="mt-1 text-xs text-slate-500">
        {t('This is where the configuration and the database of an app you newly install go. The default is a folder in the pool: new files land on the SSD cache first and stay there, protected by the mirror. If you choose an extra pool, the app data of new apps lives entirely on that pool, with its own redundancy. Apps that are already there stay where they are. When installing you can still change the path per app.')}
      </Help>

      {d.fallback && (
        <p className="mt-3 flex items-start gap-2 rounded-lg border border-amber-900/50 bg-amber-950/20 px-3 py-2 text-xs text-amber-300">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" /> {d.fallback}.
        </p>
      )}
      {d.hint && (
        <p className="mt-3 flex items-start gap-2 rounded-lg border border-cyan-900/50 bg-cyan-950/20 px-3 py-2 text-xs text-cyan-200">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" /> {d.hint}
        </p>
      )}
      {error && <p className="mt-3 rounded-lg border border-red-900/50 bg-red-950/20 px-3 py-2 text-xs text-red-300">{error}</p>}

      <ul className="mt-3 divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-950/30">
        {d.choices.map((c) => (
          <li key={c.pool || 'default'} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1 basis-48">
              <span className="text-sm text-slate-200">{c.label}</span>
              {MEDIA[c.media] && <span className={`ml-2 rounded-full px-2 py-0.5 text-[11px] ${MEDIA[c.media]?.cls}`}>{MEDIA[c.media]?.label}</span>}
              <p className="font-mono text-[11px] text-slate-600">
                {c.path}
                {c.total_bytes > 0 && ` · ${t('{free} free of {total}', { free: gb(c.free_bytes), total: gb(c.total_bytes) })}`}
              </p>
              {!c.usable && <p className="text-[11px] text-amber-400">{c.reason}</p>}
            </div>
            {c.selected ? (
              <span className="flex items-center gap-1.5 text-xs text-emerald-400">
                <CheckCircle2 size={14} /> {t('In use now')}
              </span>
            ) : (
              <button className={btn} disabled={!c.usable || busy !== ''} onClick={() => void choose(c)}>
                {busy === (c.pool || 'default') && <Loader2 size={13} className="animate-spin" />}
                {t('Use for new apps')}
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
