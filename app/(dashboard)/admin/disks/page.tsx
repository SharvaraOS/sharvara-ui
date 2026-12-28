// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { FormEvent, useState } from 'react';
import { AdminChannelGate } from '@/components/AdminChannelGate';
import { ConfirmActionPanel } from '@/components/ConfirmActionPanel';
import { useConfirmAction } from '@/hooks/useConfirmAction';
import * as api from '@/lib/api';
import { t } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';
import { DiskFormatResponse } from '@/lib/types';

export default function AdminDisksPage() {
  const [device, setDevice] = useState('');
  const [filesystem, setFilesystem] = useState<'xfs' | 'btrfs'>('xfs');
  const [label, setLabel] = useState('');

  const { state, preview, confirm, reset } = useConfirmAction<DiskFormatResponse>((dryRun, confirmToken) =>
    api.formatDisk({ device, filesystem, label }, dryRun, confirmToken)
  );

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    preview();
  }

  const locked = state.kind !== 'idle';

  return (
    <AdminChannelGate>
      <div className="max-w-xl space-y-6">
        <p className="text-sm text-slate-500">
          {tx('Formats a block device with a new filesystem. {irreversible} — all data on the device is lost. Requires a preview and explicit confirmation.', { irreversible: <strong className="text-slate-300">{t('Irreversible')}</strong> })}
        </p>

        <form onSubmit={handleSubmit} className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
          <div className="mb-4">
            <label htmlFor="device" className="mb-1.5 block text-xs font-medium text-slate-400">
              {t('Device')}
            </label>
            <input
              id="device"
              value={device}
              onChange={(e) => setDevice(e.target.value)}
              required
              placeholder="/dev/sdX"
              disabled={locked}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-slate-100 outline-none ring-cyan-500/50 placeholder:text-slate-600 focus:border-cyan-500 focus:ring-2 disabled:opacity-50"
            />
          </div>
          <div className="mb-4">
            <label htmlFor="filesystem" className="mb-1.5 block text-xs font-medium text-slate-400">
              {t('Filesystem')}
            </label>
            <select
              id="filesystem"
              value={filesystem}
              onChange={(e) => setFilesystem(e.target.value as 'xfs' | 'btrfs')}
              disabled={locked}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none ring-cyan-500/50 focus:border-cyan-500 focus:ring-2 disabled:opacity-50"
            >
              <option value="xfs">xfs</option>
              <option value="btrfs">btrfs</option>
            </select>
          </div>
          <div className="mb-5">
            <label htmlFor="label" className="mb-1.5 block text-xs font-medium text-slate-400">
              {t('Label')}
            </label>
            <input
              id="label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              required
              disabled={locked}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none ring-cyan-500/50 focus:border-cyan-500 focus:ring-2 disabled:opacity-50"
            />
          </div>
          <button
            type="submit"
            disabled={locked}
            className="rounded-lg bg-cyan-500 px-4 py-2 text-sm font-medium text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {t('Show preview')}
          </button>
        </form>

        <ConfirmActionPanel
          state={state}
          onConfirm={confirm}
          onReset={reset}
          confirmButtonLabel={t('Confirm formatting')}
          renderResult={(res) => (
            <pre className="mt-1 max-h-48 overflow-y-auto rounded bg-slate-900 p-2 text-[11px] leading-relaxed text-slate-400">
              {res.output}
            </pre>
          )}
        />
      </div>
    </AdminChannelGate>
  );
}
