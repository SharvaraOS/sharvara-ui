// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

// "Approve and sync": the way out of a Safety Engine QUARANTINE.
// Administrators only. The preview shows the facts; the confirmation starts one sync.

import { ShieldAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ConfirmActionPanel } from '@/components/ConfirmActionPanel';
import { useConfirmAction } from '@/hooks/useConfirmAction';
import * as api from '@/lib/api';
import { t } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';
import type { SnapraidApproveResponse, SnapraidDiffResponse } from '@/lib/types';

export function SyncApprove({ diff, onStarted }: { diff: SnapraidDiffResponse; onStarted: (unitName: string) => void }) {
  const [open, setOpen] = useState(false);
  const [force, setForce] = useState(false);
  const r = useConfirmAction<SnapraidApproveResponse>((dry, tok) => api.approveSnapraidSync(force, dry, tok));
  const empty = diff.empty_disks ?? [];
  const started = r.state.kind !== 'idle' && r.state.kind !== 'error';

  // Another choice after the preview means another confirmation: back to the start.
  useEffect(() => {
    r.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [force]);

  // The confirmed call returns the unit of the sync that started: hand it to the page, once.
  const doneUnit = r.state.kind === 'done' ? r.state.response.unit_name : '';
  useEffect(() => {
    if (doneUnit) onStarted(doneUnit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doneUnit]);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 rounded-lg border border-red-900/60 px-4 py-2 text-sm text-red-300 transition hover:border-red-500 hover:text-red-200"
      >
        <ShieldAlert size={16} /> {t('Approve and synchronise…')}
      </button>
    );
  }

  return (
    <div className="w-full rounded-xl border border-red-900/50 bg-red-950/10 p-4">
      <p className="text-sm text-slate-200">{t('Do you really want to carry out these changes?')}</p>
      <p className="mt-1 text-xs text-slate-400">
        {tx('The Safety Engine blocked the sync because a lot has changed. If that is intended (you cleaned up or moved a lot yourself), you can approve it here once. The parity is then adjusted; deleted files can then no longer be retrieved with snapraid fix. If it is {not} intended, choose Cancel and first check that all disks are connected.', { not: <strong>{t('not')}</strong> })}
      </p>

      {diff.sample.length > 0 && (
        <details className="mt-3 text-xs text-slate-400">
          <summary className="cursor-pointer text-slate-300">{t('Example of the changes ({removed} removed, {updated} changed, {added} added)', { removed: diff.counts.removed, updated: diff.counts.updated, added: diff.counts.added })}</summary>
          <ul className="mt-1 max-h-48 overflow-auto font-mono">
            {diff.sample.map((s) => (
              <li key={s} className="break-all">{s}</li>
            ))}
          </ul>
        </details>
      )}

      {empty.length > 0 && (
        <label className="mt-3 flex items-start gap-2 rounded-lg border border-amber-900/50 bg-amber-950/20 p-3 text-xs text-amber-200">
          <input type="checkbox" className="mt-0.5" checked={force} disabled={started} onChange={(e) => setForce(e.target.checked)} />
          <span>
            <strong>{t('All files of disk {disk} are missing.', { disk: empty.join(', ') })}</strong> {t('That usually means the disk is not connected. Only tick this if you emptied that disk on purpose.')}
          </span>
        </label>
      )}

      {r.state.kind === 'idle' && (
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            disabled={empty.length > 0 && !force}
            onClick={() => void r.preview()}
            className="rounded-md border border-slate-700 px-3 py-1.5 text-sm text-slate-200 hover:border-cyan-500 hover:text-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {t('What will happen?')}
          </button>
          <button type="button" onClick={() => setOpen(false)} className="rounded-md border border-slate-700 px-3 py-1.5 text-sm text-slate-400 hover:text-slate-200">
            {t('Cancel')}
          </button>
        </div>
      )}

      <ConfirmActionPanel
        state={r.state}
        onConfirm={(p) => void r.confirm(p)}
        onReset={() => {
          r.reset();
          setOpen(false);
        }}
        confirmButtonLabel={t('Approve and synchronise')}
        renderResult={(res) => <p className="mt-1 text-sm text-emerald-400">{res.message}</p>}
      />
    </div>
  );
}
