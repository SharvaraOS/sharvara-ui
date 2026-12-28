// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useState } from 'react';
import { ConfirmActionPanel } from '@/components/ConfirmActionPanel';
import { useConfirmAction } from '@/hooks/useConfirmAction';
import * as api from '@/lib/api';
import { formatBytes } from '@/lib/format';
import { t } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';
import { DiskWipeResponse, PoolCandidate } from '@/lib/types';

/** What the owner types after the preview: the serial number, or the device name of a disk without one (the agent checks it). */
const confirmWord = (c: PoolCandidate) => c.serial || c.device.replace('/dev/', '');

function WipeCard({ disk, onClose, onDone }: { disk: PoolCandidate; onClose: () => void; onDone: () => void }) {
  const [typed, setTyped] = useState('');
  const { state, preview, confirm, reset } = useConfirmAction<DiskWipeResponse>((dryRun, token) => api.wipeDisk(disk, typed, dryRun, token));
  // choosing the disk shows at once what is on it; nothing is changed by looking
  useEffect(() => {
    void preview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="mt-3 rounded-lg border border-red-900/50 bg-red-950/10 p-3">
      <div className="flex items-start justify-between">
        <h3 className="text-sm font-medium text-red-300">{t('Wipe {disk}', { disk: disk.device })}</h3>
        <button onClick={() => { reset(); onClose(); }} className="text-xs text-slate-500 hover:text-slate-300">{t('close')}</button>
      </div>
      {state.kind === 'preview' && (
        <label className="mt-2 block text-xs text-slate-400">
          {tx('Type {word} to confirm', { word: <span className="font-mono text-slate-200">{confirmWord(disk)}</span> })}
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            className="mt-1 block w-64 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 outline-none focus:border-cyan-500"
          />
        </label>
      )}
      <ConfirmActionPanel
        state={state}
        onConfirm={(p) => void confirm(p).then(onDone)}
        onReset={() => { reset(); setTyped(''); onClose(); }}
        confirmButtonLabel={t('Wipe disk')}
        renderResult={() => <p className="mt-1 text-emerald-400">{t('{disk} has been wiped and can be used now.', { disk: disk.device })}</p>}
      />
    </div>
  );
}

/** The disks that can be wiped: free apart from their old contents, or holding only an old RAID, LVM or swap. */
export const canWipe = (c: PoolCandidate) => c.wipeable === true || (c.eligible && c.warnings.length > 0);

/**
 * The disks that are free apart from their old contents: the pool wizards refuse them until the owner has wiped them here, on
 * purpose. Disks that are in use are never listed.
 */
export function WipeDisks({ candidates, onDone }: { candidates: PoolCandidate[]; onDone: () => void }) {
  const disks = candidates.filter(canWipe);
  const [chosen, setChosen] = useState<PoolCandidate | null>(null); // kept while the card is open, also once it has left the list
  if (disks.length === 0 && !chosen) return null;
  return (
    <div className="mt-3 rounded-lg border border-slate-800 px-3 py-2">
      {disks.length > 0 && <p className="text-xs text-slate-400">{t('These disks still hold old data. Wipe a disk to use it here.')}</p>}
      {disks.map((c) => (
        <div key={c.device} className="mt-1.5 flex flex-wrap items-center gap-3 text-sm">
          <span className="font-mono text-xs text-slate-200">{c.device}</span>
          <span className="text-slate-300">{formatBytes(c.size_bytes)}</span>
          <span className="text-xs text-slate-500">{[c.model, c.serial && `#${c.serial}`].filter(Boolean).join(' · ')}</span>
          {c.wipeable && <span className="rounded border border-amber-900/60 px-1.5 py-0.5 text-[11px] text-amber-300">{t('old RAID, LVM or swap')}</span>}
          <button type="button" onClick={() => setChosen(c)} className="ml-auto rounded-lg border border-red-900/60 px-2.5 py-1 text-xs text-red-300 hover:bg-red-950/30">
            {t('Wipe disk')}
          </button>
        </div>
      ))}
      {chosen && <WipeCard key={chosen.device} disk={chosen} onClose={() => setChosen(null)} onDone={onDone} />}
    </div>
  );
}
