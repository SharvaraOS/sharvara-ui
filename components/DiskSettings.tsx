// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

// Storage -> Disk settings: every physical disk in one list, with the way into its window in plain sight. The window itself
// (DiskPanel) is where things are changed; this page only shows what is set.

import { SlidersHorizontal } from 'lucide-react';
import { DiskArea, DiskLink, LEVEL, waitLabel, wholeDisk } from '@/components/DiskPanel';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { formatBytes } from '@/lib/format';
import { t } from '@/lib/i18n';
import type { DiskStatus, SpindownDisk } from '@/lib/types';

/** The filesystem on a disk and the health of that disk (per disk for a filesystem over several). */
function onDisk(disks: DiskStatus[], dev: string) {
  const fs = disks.find((d) => (d.devices?.length ? d.devices.includes(dev) : wholeDisk(d.device) === dev));
  const member = fs?.members?.find((m) => m.device === dev);
  const health = member ? member.health : (fs?.devices?.length ?? 1) > 1 ? undefined : fs?.health;
  // The same rule as the window: the spin down state where this disk can be stopped, else what the health check saw.
  const standby = Boolean(member ? member.standby : fs?.standby);
  return { fs, health, standby };
}

export function DiskSettings() {
  const spin = usePolling(api.getSpindown, 10_000, []);
  const storage = usePolling(api.getStorageDisks, 15_000, []);

  if (spin.error && !spin.data) return <p className="text-sm text-red-300">{spin.error.message}</p>;
  if (!spin.data) return <p className="text-sm text-slate-500">{t('Loading…')}</p>;

  const rows = spin.data.disks
    .map((disk: SpindownDisk) => {
      const dev = wholeDisk(disk.device);
      const { fs, health, standby } = onDisk(storage.data?.disks ?? [], dev);
      return { disk, dev, health, asleep: disk.reason ? standby : disk.asleep, name: fs?.name ?? dev };
    })
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
      <h2 className="text-sm font-medium text-slate-200">{t('Disk settings')}</h2>
      <p className="mb-3 mt-1 text-xs text-slate-500">{t('Choose a disk for its details, health, self-test and spin down.')}</p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-slate-500">
            <tr>
              <th className="py-1.5 pr-4 font-medium">{t('Disk')}</th>
              <th className="py-1.5 pr-4 font-medium">{t('Model')}</th>
              <th className="py-1.5 pr-4 font-medium">{t('Size')}</th>
              <th className="py-1.5 pr-4 font-medium">{t('Health')}</th>
              <th className="py-1.5 pr-4 font-medium">{t('Spin down')}</th>
              <th className="py-1.5 font-medium" />
            </tr>
          </thead>
          <tbody className="text-slate-300">
            {rows.map(({ disk, dev, health, asleep, name }) => (
              <DiskArea as="tr" key={dev} device={dev} name={name} className="border-t border-slate-800">
                <td className="py-2 pr-4 font-mono text-cyan-400">
                  <DiskLink device={dev} name={name}>
                    {name}
                  </DiskLink>
                  {name !== dev && <span className="ml-2 text-xs text-slate-500">{dev}</span>}
                </td>
                <td className="py-2 pr-4 text-xs text-slate-400">{disk.model || '—'}</td>
                <td className="py-2 pr-4">{formatBytes(disk.size)}</td>
                <td className="py-2 pr-4 text-xs">
                  {asleep ? (
                    <span className="text-slate-400">{t('asleep')}</span>
                  ) : health && health.level !== 'unknown' ? (
                    <span className={LEVEL[health.level].classes}>
                      {/* i18n-dynamic */}
                      {t(LEVEL[health.level].label)}
                      {health.temp_c !== undefined ? ` · ${Math.round(health.temp_c)}°C` : ''}
                    </span>
                  ) : (
                    '—'
                  )}
                </td>
                <td className="py-2 pr-4 text-xs">{disk.reason ? <span className="text-slate-500">{t('Not possible')}</span> : waitLabel(disk.wait_minutes)}</td>
                <td className="py-2 text-right">
                  <DiskLink device={dev} name={name}>
                    <span className="inline-flex items-center gap-1 text-xs">
                      <SlidersHorizontal size={13} />
                      {t('Settings')}
                    </span>
                  </DiskLink>
                </td>
              </DiskArea>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
