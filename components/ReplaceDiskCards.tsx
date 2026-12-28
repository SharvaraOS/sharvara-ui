// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { ConfirmActionPanel } from '@/components/ConfirmActionPanel';
import { useConfirmAction } from '@/hooks/useConfirmAction';
import { usePolling } from '@/hooks/usePolling';
import { WipeDisks } from '@/components/WipeDisks';
import * as api from '@/lib/api';
import { formatBytes } from '@/lib/format';
import { L, t, tp } from '@/lib/i18n';
import { PoolCandidate, PoolReplaceControlResponse, PoolReplacePhase, PoolReplaceStartResponse } from '@/lib/types';
import { Help } from '@/components/Help';

const PHASE_LABEL: Record<PoolReplacePhase, string> = {
  preparing: L('Preparing the new disk'),
  copying: L('Copying (the pool stays usable)'),
  freezing: L('Last copy (Docker and shares stopped briefly)'),
  swapping: L('Swapping the disks'),
  verifying: L('Checking with SnapRAID'),
  attention: L('Attention needed'),
  rebuilding: L('Rebuilding from the parity (pool read-only, Docker and shares off)'),
  checking: L('Checking the restored files and updating the parity'),
  done: L('Done'),
  failed: L('Failed — the old disk is unchanged and back in use'),
  aborted: L('Cancelled — the old disk is unchanged and back in use'),
};

function label(c: PoolCandidate): string {
  return [c.device, formatBytes(c.size_bytes), c.model, c.serial && `#${c.serial}`].filter(Boolean).join(' — ');
}

/** Progress of a running (or just finished) disk replacement, with abort/roll back/finish. */
export function ReplaceStatusCard({ onChanged }: { onChanged: () => void }) {
  const { data, refresh } = usePolling(api.getPoolReplace, 5_000, []);
  const [action, setAction] = useState<'abort' | 'rollback' | 'accept' | 'resume' | ''>('');
  const [dismissed, setDismissed] = useState(() => {
    try { return localStorage.getItem('replace-dismissed') ?? ''; } catch { return ''; }
  });
  const s = data?.status;
  if (!s) return null;
  const blocking = data?.active ?? false;
  // A finished replacement stays in the status (the result is visible); the card may go once you have seen it.
  const doneKey = s.finished ?? s.updated ?? s.started;
  if (!blocking && doneKey === dismissed) return null;
  const running = data?.running ?? false;
  const attention = s.phase === 'attention';
  const rebuild = s.method === 'rebuild';
  return (
    <div className={`rounded-2xl border p-5 ${attention ? 'border-amber-800/60 bg-amber-950/10' : 'border-slate-800 bg-slate-900/50'}`}>
      <h2 className="text-sm font-medium text-slate-200">{rebuild ? t('Rebuild {slot} from the parity', { slot: s.slot }) : t('Disk replacement {slot}', { slot: s.slot })}</h2>
      <p className="mt-1 text-sm text-slate-300">
        {blocking && s.phase !== 'attention' && <Loader2 size={14} className="mr-1 inline animate-spin text-cyan-400" />}
        {/* i18n-dynamic */}
        {t(PHASE_LABEL[s.phase] ?? s.phase)}
        {s.pass ? ` (${t('round {n}', { n: s.pass })})` : ''}
      </p>
      {s.message && <p className="mt-1 text-xs text-slate-400">{s.message}</p>}
      {s.error && <p className="mt-1 text-xs text-red-400">{s.error}</p>}
      {rebuild && s.phase === 'rebuilding' ? (
        <div className="mt-3 max-w-md">
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
            <div className="h-full bg-cyan-500" style={{ width: `${Math.min(s.percent ?? 0, 100)}%` }} />
          </div>
          <span className="text-xs text-slate-500">{s.percent ?? 0}%</span>
        </div>
      ) : null}
      {rebuild && (s.recovered || s.unrecoverable) ? (
        <p className="mt-2 text-xs text-slate-300">
          {t('{n} files restored', { n: s.recovered ?? 0 })}
          {s.unrecoverable ? <span className="text-red-400"> — {t('{n} files will NOT come back', { n: s.unrecoverable })}</span> : null}
          {s.log_path ? <span className="text-slate-500"> ({t('full list: {path}', { path: s.log_path })})</span> : null}
        </p>
      ) : null}
      {s.total_bytes && !rebuild && blocking ? (
        <div className="mt-3 max-w-md">
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
            <div className="h-full bg-cyan-500" style={{ width: `${Math.min(s.percent ?? 0, 100)}%` }} />
          </div>
          <span className="text-xs text-slate-500">
            {t('{done} of {total} ({pct}%)', { done: formatBytes(s.copied_bytes ?? 0), total: formatBytes(s.total_bytes), pct: s.percent ?? 0 })}
          </span>
        </div>
      ) : null}
      {s.warnings?.map((w) => (
        <p key={w} className="mt-1 text-xs text-amber-400">{w}</p>
      ))}
      {blocking && (
        <p className="mt-3 text-xs text-slate-500">
          {t('SnapRAID syncs, scrubs, the Mover and adding or removing disks are blocked until this is done.')}
          {rebuild && ` ${t('The whole pool is read-only in the meantime and Docker, Samba and NFS stay off; that stays so until you finish.')}`}
        </p>
      )}
      {blocking && !action && !rebuild && (
        <div className="mt-3 flex flex-wrap gap-2">
          {!attention && <button onClick={() => setAction('abort')} className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800">{t('Cancel')}</button>}
          {attention && <button onClick={() => setAction('accept')} className="rounded-lg border border-emerald-700 px-3 py-1.5 text-xs text-emerald-300 hover:bg-emerald-900/30">{t('Finish with the new disk')}</button>}
          {attention && <button onClick={() => setAction('rollback')} className="rounded-lg border border-amber-700 px-3 py-1.5 text-xs text-amber-300 hover:bg-amber-900/30">{t('Roll back to the old disk')}</button>}
        </div>
      )}
      {/* Rebuild: there is no way back. Resume if it is no longer running, finish if it is done but not everything came back. */}
      {blocking && !action && rebuild && !running && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button onClick={() => setAction('resume')} className="rounded-lg border border-cyan-700 px-3 py-1.5 text-xs text-cyan-300 hover:bg-cyan-900/30">{t('Resume the rebuild')}</button>
          {attention && !s.error && <button onClick={() => setAction('accept')} className="rounded-lg border border-amber-700 px-3 py-1.5 text-xs text-amber-300 hover:bg-amber-900/30">{s.unrecoverable ? t('Finish and accept {n} lost files', { n: s.unrecoverable }) : t('Finish')}</button>}
        </div>
      )}
      {!blocking && (
        <button
          onClick={() => {
            try { localStorage.setItem('replace-dismissed', doneKey); } catch { /* no storage: the card stays gone until reload */ }
            setDismissed(doneKey);
          }}
          className="mt-3 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
        >
          {t('Hide')}
        </button>
      )}
      {action && <ControlPanel key={action} action={action} onClose={() => { setAction(''); void refresh(); onChanged(); }} />}
    </div>
  );
}

function ControlPanel({ action, onClose }: { action: 'abort' | 'rollback' | 'accept' | 'resume'; onClose: () => void }) {
  const { state, preview, confirm, reset } = useConfirmAction<PoolReplaceControlResponse>((dryRun, token) =>
    api.controlPoolReplace(action, dryRun, token),
  );
  const names = { abort: t('Cancel'), rollback: t('Roll back'), accept: t('Finish'), resume: t('Resume') };
  return (
    <div className="mt-3">
      {state.kind === 'idle' && (
        <button onClick={() => void preview()} className="rounded-lg border border-slate-600 px-4 py-2 text-sm text-slate-200 hover:bg-slate-800">
          {t('Show preview: {action}', { action: names[action].toLowerCase() })}
        </button>
      )}
      <ConfirmActionPanel
        state={state}
        onConfirm={(p) => void confirm(p)}
        onReset={() => { reset(); onClose(); }}
        confirmButtonLabel={names[action]}
        renderResult={(res) => <p className="mt-1 text-emerald-400">{res.message}</p>}
      />
    </div>
  );
}

/** Card to replace a data disk with a new disk (copying). */
export function ReplaceDiskCard({ slot, onClose, onDone }: { slot: string; onClose: () => void; onDone: () => void }) {
  const { data, refresh: refreshDisks } = usePolling(api.getPoolReplace, 15_000, []);
  const options = (data?.candidates ?? []).filter((c) => c.eligible);
  // a disk that still has partitions is wiped first, here on the card
  const partitioned = options.filter((c) => (c.partitions ?? 0) > 0);
  const [device, setDevice] = useState('');
  const chosen = options.find((c) => c.device === device);
  // An unmounted data disk is dead: it cannot be copied, only rebuilt from parity.
  const rebuild = data?.missing?.includes(slot) ?? false;
  const { state, preview, confirm, reset } = useConfirmAction<PoolReplaceStartResponse>((dryRun, token) =>
    api.startPoolReplace(slot, chosen?.device ?? '', chosen?.serial ?? '', chosen?.size_bytes ?? 0, dryRun, token, rebuild ? 'rebuild' : 'copy'),
  );
  return (
    <div className="rounded-2xl border border-cyan-900/50 bg-cyan-950/10 p-5">
      <div className="flex items-start justify-between">
        <h2 className="text-sm font-medium text-cyan-300">{rebuild ? t('Rebuild {slot} on a new disk', { slot }) : t('Replace {slot} with a new disk', { slot })}</h2>
        <button onClick={() => { reset(); onClose(); }} className="text-xs text-slate-500 hover:text-slate-300">{t('close')}</button>
      </div>
      {rebuild ? (
        <p className="mt-1 text-xs text-amber-300/90">
          {t('{slot} is not present. The files are restored from the SnapRAID parity onto the new disk. Only what was in the parity at the last sync can come back; files changed on the other disks since may be lost. During the rebuild (hours) the pool is read-only and Docker, Samba and NFS are off. The new disk must be at least as big as the old one, and not bigger than the parity disk.', { slot })}
        </p>
      ) : (
        <Help className="mt-1 text-xs text-slate-500">
          {t('For a disk that still works: everything is copied to the new disk while the pool stays in use. The old disk is not erased and stays your fallback. The new disk must be at least as big as the old one, and not bigger than the parity disk.')}
        </Help>
      )}
      {state.kind === 'idle' && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <select
            value={device}
            onChange={(e) => setDevice(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
          >
            <option value="">{t('Choose the new disk…')}</option>
            {options.map((c) => (
              <option key={c.device} value={c.device} disabled={(c.partitions ?? 0) > 0}>
                {(c.partitions ?? 0) > 0 ? t('{disk} (wipe first)', { disk: label(c) }) : label(c)}
              </option>
            ))}
          </select>
          <button
            disabled={!chosen}
            onClick={() => void preview()}
            className="rounded-lg border border-cyan-700 px-4 py-2 text-sm text-cyan-300 hover:bg-cyan-900/30 disabled:opacity-40"
          >
            {t('Show preview')}
          </button>
          {options.length === 0 && <span className="text-xs text-slate-500">{t('No free disk available.')}</span>}
        </div>
      )}
      {state.kind === 'idle' && <WipeDisks candidates={partitioned} onDone={() => void refreshDisks()} />}
      <ConfirmActionPanel
        state={state}
        onConfirm={(p) => void confirm(p).then(onDone)}
        onReset={() => { reset(); onClose(); }}
        confirmButtonLabel={rebuild ? t('Start rebuild') : t('Start replacement')}
        renderResult={() => <p className="mt-1 text-emerald-400">{rebuild ? t('The rebuild has started; the progress is shown above.') : t('The replacement has started; the progress is shown above.')}</p>}
      />
    </div>
  );
}
