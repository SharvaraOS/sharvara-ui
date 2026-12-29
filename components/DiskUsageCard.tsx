// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

import { DiskArea, DiskLink } from '@/components/DiskPanel';
import { HardDrive } from 'lucide-react';
import { formatBytes, formatPercent } from '@/lib/format';
import { DiskRole, DiskStatus } from '@/lib/types';
import { L, t } from '@/lib/i18n';

const ROLE_LABEL: Record<DiskRole, string> = { boot: L('System'), data: L('Data'), parity: L('Parity'), cache: L('Cache'), pool: L('Extra pool') };
const ROLE_ORDER: Record<DiskRole, number> = { boot: 0, cache: 1, data: 2, parity: 3, pool: 4 };

function barColor(pct: number): string {
  if (pct >= 90) return 'bg-red-500';
  if (pct >= 75) return 'bg-amber-500';
  return 'bg-cyan-500';
}

/** Used and available space per physical disk (boot, cache, data, parity). */
export function DiskUsageCard({ disks }: { disks: DiskStatus[] }) {
  const sorted = [...disks].sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.name.localeCompare(b.name, undefined, { numeric: true }));
  return (
    <div className="min-w-0 rounded-xl border border-slate-800 bg-slate-900/50 p-4">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-medium text-slate-300">
        <HardDrive size={15} className="text-cyan-400" />
        {t('Disk space per disk')}
      </h2>
      {sorted.length === 0 && <p className="text-sm text-slate-500">{t('No disks found.')}</p>}
      <div className="-mx-1 max-h-[36rem] space-y-3 overflow-y-auto px-1">
        {sorted.map((d) => {
          const total = d.total_bytes ?? 0;
          const used = d.used_bytes ?? 0;
          const pct = total > 0 ? (used / total) * 100 : 0;
          return (
            <DiskArea key={d.name} device={d.devices && d.devices.length > 1 ? '' : (d.devices?.[0] ?? d.device)} name={d.devices && d.devices.length > 1 ? undefined : d.name} className="-mx-1 rounded px-1 text-sm">
              <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3">
                <span>
                  <span className="font-mono text-slate-200">
                    {d.devices && d.devices.length > 1 ? d.name : <DiskLink device={d.devices?.[0] ?? d.device} name={d.name}>{d.name}</DiskLink>}
                  </span>
                  <span className="ml-2 rounded bg-slate-800 px-1.5 py-0.5 text-[11px] uppercase tracking-wide text-slate-400">{/* i18n-dynamic: ROLE_LABEL holds L() keys */}
                  {t(ROLE_LABEL[d.role])}</span>
                  {d.devices && d.devices.length > 0 && <span className="ml-2 font-mono text-[11px] text-slate-500">{d.devices.length > 1 ? d.devices.map((dev, i) => <span key={dev}>{i > 0 && ' + '}<DiskLink device={dev}>{dev}</DiskLink></span>) : d.devices[0]}</span>}
                </span>
                <span className="text-xs text-slate-400">
                  {total > 0 ? <><span className="font-medium text-slate-200">{formatPercent(pct, 0)}</span> · {t('{used} used · {free} free · {total}', { used: formatBytes(used), free: formatBytes(d.free_bytes ?? 0), total: formatBytes(total) })}</> : '—'}
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-slate-800" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={t('{name} used', { name: d.name })}>
                <div className={`h-full ${barColor(pct)}`} style={{ width: `${Math.min(pct, 100)}%` }} />
              </div>
            </DiskArea>
          );
        })}
      </div>
    </div>
  );
}
