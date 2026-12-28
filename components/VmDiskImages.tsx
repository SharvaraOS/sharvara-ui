// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { HardDriveDownload } from 'lucide-react';
import { formatBytes } from '@/lib/format';
import { t } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';
import { VMInfoResponse } from '@/lib/types';
import { Help } from '@/components/Help';

const btn = 'rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-medium text-slate-950 hover:bg-cyan-400 disabled:opacity-40';

/** Disk images (.qcow2) in the ISO folder, each with a button that opens the VM wizard with that image chosen as the disk. */
export function DiskImagesCard({ info, disabled, onImport }: { info: VMInfoResponse; disabled: boolean; onImport: (name: string) => void }) {
  const disks = info.disks ?? [];
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
      <h2 className="flex items-center gap-2 text-sm font-medium text-slate-200"><HardDriveDownload size={15} className="text-cyan-400" /> {t('Disk images')}</h2>
      <Help className="mt-2 text-xs text-slate-500">
        {tx('Disk images of other machines (.qcow2, for example a VM saved from another system). They cannot be uploaded here: copy them into {dir} through a share. An image becomes the disk of a new VM; the file itself is not changed.', { dir: <code className="rounded bg-slate-800 px-1">{info.iso_dir}</code> })}
      </Help>
      {disks.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">{t('No disk images yet.')}</p>
      ) : (
        <div className="mt-2">
          {disks.map((d) => (
            <div key={d.name} className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/70 py-2.5 first:border-t-0">
              <div className="min-w-0 text-sm text-slate-100"><span className="break-all">{d.name}</span> <span className="ml-2 text-xs text-slate-500">{formatBytes(d.size_bytes)}</span></div>
              <button className={btn} disabled={disabled} onClick={() => onImport(d.name)}>{t('Import as VM')}</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
