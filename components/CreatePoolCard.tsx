// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ConfirmActionPanel } from '@/components/ConfirmActionPanel';
import { OperationModal } from '@/components/OperationModal';
import { useConfirmAction } from '@/hooks/useConfirmAction';
import * as api from '@/lib/api';
import { formatBytes } from '@/lib/format';
import { L, t, tp } from '@/lib/i18n';
import { PoolCandidate, PoolCreateDisk, PoolCreateResponse } from '@/lib/types';
import { Help } from '@/components/Help';
import { canWipe, WipeDisks } from '@/components/WipeDisks';
import { ExtraPoolWizardStep } from '@/components/ExtraPools';

type Role = 'none' | 'data' | 'parity' | 'cache';

const ROLE_LABEL: Record<Role, string> = { none: L('Do not use'), data: L('Data'), parity: L('Parity'), cache: L('Cache') };

/** Suggestion: the largest empty disk becomes parity, the rest data. */
function suggest(usable: PoolCandidate[]): Record<string, Role> {
  const out: Record<string, Role> = {};
  if (usable.length === 0) return out;
  const biggest = usable.reduce((a, b) => (b.size_bytes > a.size_bytes ? b : a));
  for (const c of usable) out[c.device] = usable.length > 1 && c.device === biggest.device ? 'parity' : 'data';
  return out;
}

/** Validation as the backend does it, so you see at once what is not right yet. */
function problems(chosen: { c: PoolCandidate; role: Role }[]): string[] {
  const out: string[] = [];
  const data = chosen.filter((x) => x.role === 'data');
  const parity = chosen.filter((x) => x.role === 'parity');
  if (data.length === 0) out.push(t('Choose at least one data disk.'));
  if (parity.length === 0) out.push(t('Choose at least one parity disk (without parity SnapRAID cannot restore anything).'));
  if (parity.length > 4) out.push(t('At most 4 parity disks.'));
  if (parity.length > 0 && data.length > 0 && data.length < parity.length) out.push(t('With {n} parity disks you need at least {n} data disks (SnapRAID keeps one content file per parity disk plus one).', { n: parity.length }));
  if (chosen.filter((x) => x.role === 'cache').length > 6) out.push(t('A cache can have at most 6 disks.'));
  const maxData = Math.max(0, ...data.map((x) => x.c.size_bytes));
  for (const p of parity) {
    if (p.c.size_bytes < maxData) out.push(t('Parity disk {disk} ({size}) is smaller than the biggest data disk ({max}).', { disk: p.c.device, size: formatBytes(p.c.size_bytes), max: formatBytes(maxData) }));
  }
  return out;
}

/** What the chosen cache disks become together: one disk = no redundancy, two or more = mirrored (raid1). */
function cacheNote(chosen: { c: PoolCandidate; role: Role }[]): { text: string; warn: boolean } | null {
  const sizes = chosen.filter((x) => x.role === 'cache').map((x) => x.c.size_bytes);
  if (sizes.length === 0) return null;
  if (sizes.length === 1) {
    return { warn: true, text: t('One cache disk: no redundancy. If it fails before the Mover has copied the files, they are gone. Choose two or more disks for a mirrored cache.') };
  }
  const sum = sizes.reduce((a, b) => a + b, 0);
  const usable = Math.min(sum / 2, sum - Math.max(...sizes));
  return { warn: false, text: t('{n} cache disks together form one mirrored cache (Btrfs raid1): everything is on two disks. About {size} usable.', { n: sizes.length, size: formatBytes(usable) }) };
}

/** Create a whole pool in one go: assign a role to each disk, one preview, one confirmation. */
export function CreatePoolCard({ candidates, onDone, onClose }: { candidates: PoolCandidate[]; onDone: () => void; onClose?: () => void }) {
  // Disks with an existing filesystem or partitions cannot be selected: wipe them deliberately first (WipeDisks).
  const usable = useMemo(() => candidates.filter((c) => c.eligible && c.warnings.length === 0), [candidates]);
  const blocked = candidates.filter((c) => !usable.includes(c));
  const [roles, setRoles] = useState<Record<string, Role>>(() => suggest(usable));
  const roleOf = (c: PoolCandidate): Role => roles[c.device] ?? suggest(usable)[c.device] ?? 'none';

  const chosen = usable.map((c) => ({ c, role: roleOf(c) })).filter((x) => x.role !== 'none');
  const errs = problems(chosen);
  const cNote = cacheNote(chosen);
  const disks: PoolCreateDisk[] = chosen.map((x) => ({ role: x.role as PoolCreateDisk['role'], device: x.c.device, serial: x.c.serial, size_bytes: x.c.size_bytes }));
  const { state, preview, confirm, reset } = useConfirmAction<PoolCreateResponse>((dryRun, token) => api.createPool(disks, dryRun, token));
  const locked = state.kind !== 'idle' && state.kind !== 'error';
  // once the pool is being created the form makes way: what is left over is offered by the next step (a separate pool)
  const done = state.kind === 'done';

  return (
    <div className="rounded-2xl border border-cyan-900/50 bg-cyan-950/10 p-5">
      <h2 className="text-sm font-medium text-cyan-300">{t('Create pool')}</h2>
      <Help className="mt-1 text-xs text-slate-400">
        {t('Assign a role to all disks at once and start the pool. Data and cache become Btrfs, parity becomes XFS. All chosen disks are wiped. The parity disk must be at least as big as the biggest data disk.')}
      </Help>
      {done ? null : usable.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">{t('No empty disks found. Connect disks and refresh the page.')}</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-500">
                <th className="py-1.5 pr-3 font-medium">{t('Disk')}</th>
                <th className="py-1.5 pr-3 font-medium">{t('Size')}</th>
                <th className="py-1.5 pr-3 font-medium">{t('Model')}</th>
                <th className="py-1.5 font-medium">{t('Role')}</th>
              </tr>
            </thead>
            <tbody>
              {usable.map((c) => (
                <tr key={c.device} className="border-t border-slate-800/70">
                  <td className="py-1.5 pr-3 font-mono text-xs text-slate-200">{c.device}</td>
                  <td className="py-1.5 pr-3 text-slate-300">{formatBytes(c.size_bytes)}</td>
                  <td className="py-1.5 pr-3 text-xs text-slate-400">{[c.model, c.serial && `#${c.serial}`].filter(Boolean).join(' ')}</td>
                  <td className="py-1.5">
                    <select
                      value={roleOf(c)}
                      disabled={locked}
                      onChange={(e) => setRoles({ ...roles, [c.device]: e.target.value as Role })}
                      className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-slate-100 disabled:opacity-50"
                    >
                      {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
                        /* i18n-dynamic */
                        <option key={r} value={r}>{t(ROLE_LABEL[r])}</option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!done && blocked.length > 0 && (
        <p className="mt-3 text-xs text-slate-500">
          {t('Not selectable: {list}.', { list: blocked.map((c) => `${c.device}${canWipe(c) ? ` (${t('holds old data, see below')})` : c.reason ? ` (${c.reason})` : ''}`).join(', ') })}
        </p>
      )}
      {!done && <WipeDisks candidates={candidates} onDone={onDone} />}
      {!done && usable.length > 0 && errs.map((m) => <p key={m} className="mt-2 text-xs text-amber-400">{m}</p>)}
      {!done && usable.length > 0 && cNote && <p className={`mt-2 text-xs ${cNote.warn ? 'text-amber-400' : 'text-emerald-400'}`}>{cNote.text}</p>}
      {state.kind === 'idle' || state.kind === 'error' ? (
        <button
          disabled={errs.length > 0 || locked}
          onClick={() => void preview()}
          className="mt-4 rounded-lg bg-cyan-500 px-4 py-2 text-sm font-medium text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {t('Show preview')}
        </button>
      ) : null}
      {state.kind !== 'done' && (
        <ConfirmActionPanel
          state={state}
          onConfirm={(p) => void confirm(p).then(onDone)}
          onReset={() => { reset(); onDone(); onClose?.(); }}
          confirmButtonLabel={t('Create pool and format')}
        />
      )}
      {state.kind === 'done' && (
        <PoolCreateProgress
          res={state.response}
          onClose={() => { reset(); onDone(); onClose?.(); }}
          onDone={onDone}
        />
      )}
    </div>
  );
}

// The creation runs as an operation (formatting several disks takes minutes): a pop-up with the bar, and below it what came out of it.
function PoolCreateProgress({ res, onClose, onDone }: { res: PoolCreateResponse; onClose: () => void; onDone: () => void }) {
  const [modal, setModal] = useState(true);
  const [outcome, setOutcome] = useState<'running' | 'ok' | 'failed'>(res.unit_name ? 'running' : 'ok');
  return (
    <div className="mt-4 rounded-lg border border-slate-800 bg-slate-950/40 p-4">
      {outcome === 'running' && (
        <div className="flex items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-sm text-cyan-300">
            <Loader2 size={14} className="animate-spin" /> {t('The pool is being created: {slots}. The disks are being formatted, that takes a while.', { slots: res.slots.join(', ') })}
          </p>
          {!modal && <button onClick={() => setModal(true)} className="shrink-0 text-xs text-cyan-300 hover:text-cyan-200">{t('Show progress')}</button>}
        </div>
      )}
      {outcome === 'ok' && (
        <div className="text-emerald-400">
          <p className="flex items-center gap-2 text-sm font-medium"><CheckCircle2 size={15} /> {t('The pool has been created: {slots}.', { slots: res.slots.join(', ') })}</p>
          <p className="mt-1 text-sm text-slate-300">{t('Then start a SnapRAID sync to calculate the parity.')}</p>
        </div>
      )}
      {outcome === 'failed' && (
        <div className="text-red-300">
          <p className="flex items-center gap-2 text-sm font-medium"><XCircle size={15} /> {t('Creating the pool failed.')}</p>
          <p className="mt-1 text-sm text-slate-400">{t('The disks that had already been added have been put back. The reason is in the task list at the top.')}</p>
          <button onClick={onClose} className="mt-3 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800">{t('Close')}</button>
        </div>
      )}
      {res.unit_name && modal && (
        <OperationModal
          title={t('Create pool')}
          unitName={res.unit_name}
          note={t('The disks are wiped and formatted. You can close this window, the creation continues.')}
          onClose={() => setModal(false)}
          onDone={(s) => {
            setOutcome(s.result === 'success' ? 'ok' : 'failed');
            onDone();
          }}
        />
      )}
      {outcome === 'ok' && <ExtraPoolWizardStep onFinish={onClose} />}
    </div>
  );
}
