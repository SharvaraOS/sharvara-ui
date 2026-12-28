// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { FormEvent, useState } from 'react';
import { ConfirmActionPanel } from '@/components/ConfirmActionPanel';
import { Help } from '@/components/Help';
import { OperationProgress } from '@/components/OperationProgress';
import { useConfirmAction } from '@/hooks/useConfirmAction';
import * as api from '@/lib/api';
import { formatBytes } from '@/lib/format';
import { t } from '@/lib/i18n';
import type { PoolImportDiskResponse, PoolInfoResponse } from '@/lib/types';

/**
 * Storage → Disks: a disk that already holds files (from another Linux NAS) becomes a data disk without being
 * formatted. Shown only when such a disk, or one that cannot be imported, is connected.
 */
export function ImportDiskCard({ info, onDone }: { info: PoolInfoResponse; onDone: () => void }) {
  const importable = info.candidates.filter((c) => c.eligible && c.import_device);
  const refused = info.candidates.filter((c) => c.eligible && c.import_reason);
  const [device, setDevice] = useState('');
  const chosen = importable.find((c) => c.device === device);
  const { state, preview, confirm, reset } = useConfirmAction<PoolImportDiskResponse>((dryRun, token) =>
    api.importPoolDisk({ device, serial: chosen?.serial ?? '', size_bytes: chosen?.size_bytes ?? 0, uuid: chosen?.import_uuid ?? '' }, dryRun, token)
  );
  const locked = state.kind !== 'idle' && state.kind !== 'error';
  // an old Btrfs disk is converted first; the server says so in the preview
  const converting = state.kind === 'preview' && state.preview.description.startsWith('Step 1 of 2');
  // the result stays on screen after the disk has left the list
  if (importable.length === 0 && refused.length === 0 && state.kind === 'idle') return null;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (chosen) void preview();
  }

  return (
    <div className="rounded-2xl border border-cyan-900/50 bg-slate-900/50 p-5">
      <h2 className="mb-1 text-sm font-medium text-slate-200">{t('Import a disk with files')}</h2>
      <Help className="mb-4 text-xs text-slate-500">
        {t('For a disk that already holds files: an XFS or Btrfs disk becomes a data disk without being formatted. Add parity disks afterwards; a parity disk is always formatted. Not tested with disks from other NAS systems.')}
      </Help>
      {importable.length > 0 && (
        <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
          <label className="min-w-64 flex-1 text-xs font-medium text-slate-400">
            {t('Disk')}
            <select
              value={device}
              onChange={(e) => setDevice(e.target.value)}
              disabled={locked}
              required
              className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-cyan-500 disabled:opacity-50"
            >
              <option value="">{t('— choose a disk —')}</option>
              {importable.map((c) => (
                <option key={c.device} value={c.device}>
                  {[c.device, formatBytes(c.size_bytes), c.import_fs === 'xfs' ? 'XFS' : 'Btrfs', c.model, c.serial && `#${c.serial}`].filter(Boolean).join(' — ')}
                </option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            disabled={locked || !chosen}
            className="rounded-lg bg-cyan-500 px-4 py-2 text-sm font-medium text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {t('Show preview')}
          </button>
        </form>
      )}
      {refused.length > 0 && (
        <ul className="mt-3 space-y-1 text-xs text-slate-500">
          {refused.map((c) => (
            <li key={c.device}>
              <span className="font-mono text-slate-400">{c.device}</span> — {t('cannot be imported: {reason}', { reason: c.import_reason ?? '' })}
            </li>
          ))}
        </ul>
      )}
      {state.kind === 'confirming' && (
        <p className="mt-3 text-xs text-amber-300">{t('Mounting a large disk can take a minute or two. Do not restart or switch off the NAS.')}</p>
      )}
      <ConfirmActionPanel
        state={state}
        onConfirm={(p) => void confirm(p).then(onDone)}
        onReset={() => {
          reset();
          setDevice('');
          onDone();
        }}
        confirmButtonLabel={converting ? t('Convert now') : t('Import without formatting')}
        renderResult={(res) =>
          res.unit_name ? (
            <div className="mt-1 space-y-2">
              <p className="text-amber-300">{t('The disk is being converted. When this has finished, close this, show the preview of the disk again and import it. Do not restart or switch off the NAS.')}</p>
              <OperationProgress unitName={res.unit_name} onDone={onDone} />
            </div>
          ) : (
            <div className="mt-1">
              <p className="mb-1 text-emerald-400">{t('Imported as {slot}.', { slot: res.slot })}</p>
              <pre className="max-h-48 overflow-y-auto rounded bg-slate-900 p-2 text-[11px] leading-relaxed text-slate-400">{res.output}</pre>
            </div>
          )
        }
      />
    </div>
  );
}
