// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';
import { Loader2, PlayCircle, RefreshCcw, ScanSearch } from 'lucide-react';
import { StorageGroups } from '@/components/StorageGroups';
import { GuardrailPanel } from '@/components/GuardrailPanel';
import { OperationProgress } from '@/components/OperationProgress';
import { SyncApprove } from '@/components/SyncApprove';
import { SyncRestore } from '@/components/SyncRestore';
import { useAuth } from '@/hooks/useAuth';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { t } from '@/lib/i18n';
import { SafetyDecision } from '@/lib/types';

type OperationState =
  | { kind: 'idle' }
  | { kind: 'running'; op: 'sync' | 'scrub' | 'fix'; unitName: string }
  // 'done' keeps the OperationProgress panel visible with its final
  // status/log tail (OperationProgress renders the success/failure state
  // itself), while 'running' -> button-disable logic no longer applies
  // (separate from 'idle' so the last result stays on screen until the
  // next Start Sync/Scrub, not just re-enabling buttons).
  | { kind: 'done'; op: 'sync' | 'scrub' | 'fix'; unitName: string }
  | { kind: 'error'; message: string };

/** The status half of Opslag, for every user: the SnapRAID panel (sync, scrub, approve, restore) and the state of every disk and pool. */
export function StorageOverview() {
  const { data: storage, loading: storageLoading, refresh: refreshStorage } = usePolling(
    api.getStorageDisks,
    20_000,
    []
  );
  const { data: diffPreview, refresh: refreshDiff } = usePolling(api.getSnapraidDiff, 30_000, [], { slow: true });

  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [op, setOp] = useState<OperationState>({ kind: 'idle' });

  async function handleSync(approved: boolean) {
    setOp({ kind: 'idle' });
    try {
      const res = await api.startSnapraidSync(approved);
      setOp({ kind: 'running', op: 'sync', unitName: res.unit_name });
    } catch (err) {
      if (err instanceof ApiError && (err.code === 'quarantine' || err.code === 'warn_unconfirmed')) {
        // Surface it via a refreshed diff preview + inline message rather
        // than a generic error — this IS the Safety Engine doing its job.
        refreshDiff();
        setOp({ kind: 'error', message: err.detail ?? err.code });
      } else {
        setOp({ kind: 'error', message: err instanceof Error ? err.message : t('Unknown error') });
      }
    }
  }

  async function handleScrub() {
    setOp({ kind: 'idle' });
    try {
      const res = await api.startSnapraidScrub();
      setOp({ kind: 'running', op: 'scrub', unitName: res.unit_name });
    } catch (err) {
      setOp({ kind: 'error', message: err instanceof Error ? err.message : t('Unknown error') });
    }
  }

  function handleOperationDone() {
    // Refresh the disk/diff views once the live stream reports the unit
    // finished — a sync changes what "disks" and "diff" report, a scrub
    // doesn't change diff but might as well refresh both uniformly.
    refreshStorage();
    refreshDiff();
    setOp((prev) => (prev.kind === 'running' ? { kind: 'done', op: prev.op, unitName: prev.unitName } : prev));
  }

  const decision: SafetyDecision | undefined = diffPreview?.decision;
  const blocked = decision?.verdict === 'quarantine';
  const needsApproval = decision?.verdict === 'warn';

  return (
    <div className="space-y-8">
      {/* ── SnapRAID Action Panel ──────────────────────────────────────── */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-medium text-slate-300">SnapRAID Action Panel</h2>
          <button
            onClick={() => {
              refreshStorage();
              refreshDiff();
            }}
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          >
            <RefreshCcw size={13} />
            {t('Refresh')}
          </button>
        </div>

        {decision && <div className="mb-4"><GuardrailPanel decision={decision} /></div>}

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={() => handleSync(needsApproval)}
            disabled={op.kind === 'running' || blocked}
            className="flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-sm font-medium text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
            title={blocked ? t('Blocked by the Safety Engine — see above') : undefined}
          >
            <PlayCircle size={16} />
            {needsApproval ? t('Confirm sync despite warning') : t('Start Sync')}
          </button>
          <button
            onClick={handleScrub}
            disabled={op.kind === 'running'}
            className="flex items-center gap-2 rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium text-slate-200 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ScanSearch size={16} />
            {t('Start Scrub')}
          </button>

          {blocked && isAdmin && diffPreview && op.kind !== 'running' && (
            <SyncApprove
              diff={diffPreview}
              onStarted={(unitName) => {
                setOp({ kind: 'running', op: 'sync', unitName });
                refreshDiff();
              }}
            />
          )}
          {blocked && isAdmin && diffPreview && op.kind !== 'running' && (
            <SyncRestore
              diff={diffPreview}
              onStarted={(unitName) => {
                setOp({ kind: 'running', op: 'fix', unitName });
                refreshDiff();
              }}
            />
          )}
          {blocked && !isAdmin && (
            <p className="text-xs text-slate-500">{t('Only an administrator can approve a blocked sync.')}</p>
          )}

          {op.kind === 'running' && (
            <div className="flex items-center gap-2 text-sm text-cyan-400">
              <Loader2 size={15} className="animate-spin" />
              {t('{op} is running…', { op: op.op === 'sync' ? t('Sync') : op.op === 'fix' ? t('Repair') : t('Scrub') })}
            </div>
          )}
        </div>

        {(op.kind === 'running' || op.kind === 'done') && (
          <OperationProgress unitName={op.unitName} onDone={handleOperationDone} />
        )}

        {op.kind === 'error' && (
          <p className="mt-3 rounded-lg border border-red-900/50 bg-red-950/30 px-3 py-2 text-sm text-red-300">
            {op.message}
          </p>
        )}
      </section>

      {/* ── Disks ──────────────────────────────────────────────────────── */}
      {storageLoading && !storage && (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Loader2 size={15} className="animate-spin" />
          {t('Loading disks…')}
        </div>
      )}

      {storage && <StorageGroups disks={storage.disks} pool={storage.pool} />}
    </div>
  );
}
