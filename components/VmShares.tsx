// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';
import { FolderPlus, Trash2 } from 'lucide-react';
import { FolderPicker } from '@/components/FolderPicker';
import { t } from '@/lib/i18n';
import { Help } from '@/components/Help';
import { tx } from '@/lib/i18n-react';
import type { VMShare, VMStorage } from '@/lib/types';

// Folders of the pool that a VM sees as a file system (virtiofs). A VM reads only, unless it is allowed to write.

const input = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-slate-100 outline-none focus:border-cyan-500 disabled:opacity-50';
const MAX = 8;

/** A tag the guest can mount: the folder's name, cleaned up, and unique in the list. */
export function tagFor(path: string, taken: string[]): string {
  const base = (path.split('/').filter(Boolean).pop() ?? 'map').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 30) || 'map';
  const low = taken.map((x) => x.toLowerCase());
  let tag = base;
  for (let i = 2; low.includes(tag.toLowerCase()); i++) tag = `${base}-${i}`;
  return tag;
}

export function VmShares({ shares, onChange, disabled, storages }: { shares: VMShare[]; onChange: (s: VMShare[]) => void; disabled: boolean; storages: VMStorage[] }) {
  const [picking, setPicking] = useState(false);
  const upd = (i: number, patch: Partial<VMShare>) => onChange(shares.map((s, k) => (k === i ? { ...s, ...patch } : s)));
  const tagOk = (s: VMShare, i: number) => /^[A-Za-z0-9_-]{1,36}$/.test(s.tag) && shares.findIndex((o) => o.tag.toLowerCase() === s.tag.toLowerCase()) === i;
  const anyWrite = shares.some((s) => s.write);
  return (
    <div>
      <Help className="text-xs text-slate-500">
        {t('A folder of the pool appears in the VM as an ordinary folder, without network and without a password (virtiofs). Most suitable for Linux VMs: media, Docker data or backups. A VM can only read by default.')}
      </Help>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={disabled || shares.length >= MAX}
          onClick={() => setPicking(true)}
          className="flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:border-cyan-500 hover:text-cyan-400 disabled:opacity-40"
        >
          <FolderPlus size={13} /> {t('Add folder')}
        </button>
      </div>

      {shares.length === 0 && <p className="mt-2 text-xs text-slate-500">{t('No shared folders.')}</p>}
      <ul className="mt-2 space-y-3">
        {shares.map((s, i) => (
          <li key={s.path + i} className="rounded-md border border-slate-800 p-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-slate-300" title={s.path}>
                {s.path}
              </span>
              <label className="flex items-center gap-1.5 text-xs text-slate-300">
                {t('Name in the VM')}
                <input
                  className={`${input} w-40 font-mono ${tagOk(s, i) ? '' : 'border-red-500'}`}
                  value={s.tag}
                  disabled={disabled}
                  aria-invalid={!tagOk(s, i)}
                  onChange={(e) => upd(i, { tag: e.target.value })}
                />
              </label>
              <label className="flex items-center gap-1.5 text-xs text-slate-300">
                <input type="checkbox" checked={s.write} disabled={disabled} onChange={(e) => upd(i, { write: e.target.checked })} />
                {t('Allow writing')}
              </label>
              <button type="button" disabled={disabled} onClick={() => onChange(shares.filter((_, k) => k !== i))} className="rounded p-1 text-slate-500 hover:text-red-400 disabled:opacity-40" aria-label={t('Remove folder {tag}', { tag: s.tag })}>
                <Trash2 size={14} />
              </button>
            </div>
            {tagOk(s, i) ? (
              <div className="mt-2 space-y-0.5 font-mono text-[11px] text-slate-500">
                <div>mount -t virtiofs {s.tag} /mnt/{s.tag}</div>
                <div>
                  {s.tag} /mnt/{s.tag} virtiofs defaults,nofail 0 0 <span className="font-sans text-slate-600">({t('in /etc/fstab')})</span>
                </div>
              </div>
            ) : (
              <p className="mt-2 text-xs text-red-300">{t('The name must consist of 1 to 36 letters, digits, - or _ and be unique.')}</p>
            )}
          </li>
        ))}
      </ul>

      {shares.length > 0 && (
        <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-slate-500">
          <li>{t('Only a real folder in the pool is possible; a folder with a symbolic link is refused.')}</li>
          {anyWrite && <li className="text-amber-300/90">{t('With writing on, root in the VM can read and change everything in that folder, under any owner. Only share folders you trust that VM with.')}</li>}
          <li>{t('The VM gets shared memory: pausing to disk or a memory snapshot is not reliable. The VM is shut down cleanly when the NAS shuts down.')}</li>
          <li>{t('Windows needs the virtiofs driver from the virtio-win ISO plus WinFsp. Use an SMB share there instead.')}</li>
        </ul>
      )}

      {picking && (
        <FolderPicker
          root="/mnt/storage"
          extraRoots={storages.filter((x) => x.name).map((x) => ({ name: x.name, path: `/mnt/pools/${x.name}` }))}
          onClose={() => setPicking(false)}
          onSelect={(p) => {
            if (!shares.some((s) => s.path === p)) onChange([...shares, { path: p, tag: tagFor(p, shares.map((s) => s.tag)), write: false }]);
            setPicking(false);
          }}
        />
      )}
    </div>
  );
}
