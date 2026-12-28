// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { Help } from '@/components/Help';
import { formatBytes } from '@/lib/format';
import { t } from '@/lib/i18n';
import type { SpindownDisk } from '@/lib/types';

const btn = 'rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40';
const input = 'rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 outline-none focus:border-cyan-500';

// From this many wake-ups in 24 hours on, stopping the disk does more harm (wear) than good.
const TOO_MANY_WAKES = 24;

function errText(e: unknown): string {
  return e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error');
}

const diskName = (d: SpindownDisk) => d.mounts?.find((m) => m.startsWith('/mnt/'))?.split('/').pop() ?? d.device.replace('/dev/', '');

function waitLabel(minutes: number): string {
  if (minutes === 0) return t('Never');
  if (minutes < 60) return t('After {count} minutes', { count: minutes });
  return minutes === 60 ? t('After 1 hour') : t('After {count} hours', { count: minutes / 60 });
}

function reasonText(reason: string): string {
  switch (reason) {
    case 'sas':
      return t('connected through a SAS controller');
    case 'ssd':
      return t('SSD');
    case 'apps':
      return t('in use by apps');
    case 'system':
      return t('system disk');
    case 'serial':
      return t('has no serial number');
    default:
      return t('not a SATA disk');
  }
}

/** Per spinning SATA disk: after how long without use it stops turning. */
export function SpindownCard() {
  const { data, error, refresh } = usePolling(api.getSpindown, 15_000, []);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function run(change: () => Promise<unknown>) {
    setBusy(true);
    setMsg(null);
    try {
      await change();
      refresh();
    } catch (e) {
      setMsg(errText(e));
    } finally {
      setBusy(false);
    }
  }

  const usable = data?.disks.filter((d) => !d.reason) ?? [];
  const other = data?.disks.filter((d) => d.reason) ?? [];

  return (
    <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/50 p-4">
      <div>
        <h2 className="text-sm font-medium text-slate-200">{t('Disk spindown')}</h2>
        <Help className="mt-1 text-xs text-slate-500">
          {t('A disk that is not used for the chosen time stops turning. That saves power and noise; the first access afterwards takes a few seconds. Disks that apps or the cache write to all the time do not come to rest. Sharvara wakes the disks around the self-tests at night.')}
        </Help>
      </div>

      {msg && <p className="text-sm text-red-300">{msg}</p>}
      {!data && error && <p className="text-sm text-red-300">{t('Cannot fetch the disks: {message}', { message: error.message })}</p>}
      {data && usable.length === 0 && <p className="text-xs text-slate-500">{t('This system has no spinning SATA disks that can be put to sleep.')}</p>}

      {usable.length > 0 && (
        <ul className="space-y-1.5">
          {usable.map((d) => (
            <li key={d.serial} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/50 px-3 py-2">
              <div>
                <p className="text-sm text-slate-200">
                  {diskName(d)}
                  <span className={`ml-2 rounded-full px-2 py-0.5 text-xs ${d.asleep ? 'bg-slate-500/10 text-slate-400' : 'bg-emerald-500/10 text-emerald-300'}`}>
                    {d.asleep ? t('asleep') : t('awake')}
                  </span>
                </p>
                <p className="text-xs text-slate-500">
                  {d.model} · {formatBytes(d.size)}
                  {d.wait_minutes > 0 && ` · ${t('woken {count} times in 24 hours', { count: d.wakes_24h })}`}
                </p>
                {d.wakes_24h >= TOO_MANY_WAKES && <p className="text-xs text-amber-300">{t('This disk wakes often, which wears it. Choose a longer time or Never.')}</p>}
              </div>
              <div className="flex items-center gap-2">
                <select
                  className={input}
                  aria-label={t('Stop the disk {name} after', { name: diskName(d) })}
                  value={d.wait_minutes}
                  disabled={busy}
                  onChange={(e) => void run(() => api.setSpindownWait(d.serial, Number(e.target.value)))}
                >
                  {data?.waits.map((w) => (
                    <option key={w} value={w}>
                      {waitLabel(w)}
                    </option>
                  ))}
                </select>
                <button type="button" className={btn} disabled={busy || d.asleep} onClick={() => void run(() => api.sleepDisk(d.serial))}>
                  {t('Sleep now')}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {other.length > 0 && (
        <p className="text-xs text-slate-500">
          {t('Not available for: {list}', { list: other.map((d) => `${diskName(d)} (${reasonText(d.reason ?? '')})`).join(', ') })}
        </p>
      )}
    </section>
  );
}
