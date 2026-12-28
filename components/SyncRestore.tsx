// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

// "Restore to the last sync": the other way out of a Safety Engine QUARANTINE.
// While a sync is blocked the parity is untouched, so every file can be put back as it was at the last sync.

import { RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ConfirmActionPanel } from '@/components/ConfirmActionPanel';
import { useConfirmAction } from '@/hooks/useConfirmAction';
import * as api from '@/lib/api';
import { t } from '@/lib/i18n';
import type { SnapraidDiffResponse, SnapraidFixResponse } from '@/lib/types';

export function SyncRestore({ diff, onStarted }: { diff: SnapraidDiffResponse; onStarted: (unitName: string) => void }) {
  const [open, setOpen] = useState(false);
  const [only, setOnly] = useState(false);
  const r = useConfirmAction<SnapraidFixResponse>((dry, tok) => api.fixSnapraid(only, dry, tok));
  const started = r.state.kind !== 'idle' && r.state.kind !== 'error';

  // Another choice after the preview means another confirmation: back to the start.
  useEffect(() => {
    r.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [only]);

  // The confirmed call returns the unit of the restore that started: hand it to the page, once.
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
        className="flex items-center gap-2 rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 transition hover:border-cyan-500 hover:text-cyan-400"
      >
        <RotateCcw size={16} /> {t('Restore to the last sync…')}
      </button>
    );
  }

  return (
    <div className="w-full rounded-xl border border-slate-700 bg-slate-950/40 p-4">
      <p className="text-sm text-slate-200">{t('Put files back as at the last sync')}</p>
      <p className="mt-1 text-xs text-slate-400">
        {t('The parity is unchanged, so deleted and changed files can be retrieved from it ({removed} removed, {updated} changed). Has something disappeared that should be there, or do you suspect a virus? Choose this and do not synchronise afterwards. First check that all disks are connected.', { removed: diff.counts.removed, updated: diff.counts.updated })}
      </p>

      <div className="mt-3 space-y-2 text-sm text-slate-300">
        <label className="flex items-start gap-2">
          <input type="radio" name="fixmode" className="mt-1" checked={!only} disabled={started} onChange={() => setOnly(false)} />
          <span>
            {t('Put everything back to the last sync')}
            <span className="block text-xs text-slate-500">{t('Changed files also go back to their old version. Changes you made yourself since then are lost. New files stay.')}</span>
          </span>
        </label>
        <label className="flex items-start gap-2">
          <input type="radio" name="fixmode" className="mt-1" checked={only} disabled={started} onChange={() => setOnly(true)} />
          <span>
            {t('Only put back deleted files')}
            <span className="block text-xs text-slate-500">{t('Changed and new files stay as they are now.')}</span>
          </span>
        </label>
      </div>

      {r.state.kind === 'idle' && (
        <div className="mt-3 flex gap-2">
          <button type="button" onClick={() => void r.preview()} className="rounded-md border border-slate-700 px-3 py-1.5 text-sm text-slate-200 hover:border-cyan-500 hover:text-cyan-400">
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
        confirmButtonLabel={only ? t('Put back deleted files') : t('Put everything back')}
        renderResult={() => <p className="mt-1 text-sm text-emerald-400">{t('The restore has started.')}</p>}
      />
    </div>
  );
}
