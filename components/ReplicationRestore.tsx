// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

// Restoring from the second NAS: a snapshot that the second NAS holds from this NAS is placed as a copy next to the
// current data (Snapshots > manual-…). Nothing is overwritten; you restore files afterwards via Snapshots.

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { ConfirmActionPanel } from '@/components/ConfirmActionPanel';
import { OperationProgress } from '@/components/OperationProgress';
import { useConfirmAction } from '@/hooks/useConfirmAction';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { formatBytes } from '@/lib/format';
import { locale, t } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';
import type { ReplicationInfo, ReplicationRemote, SnapshotUnitResponse } from '@/lib/types';

const btn = 'rounded-md border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:border-cyan-500 hover:text-cyan-400 disabled:cursor-not-allowed disabled:opacity-40';

function snapTime(name: string): string {
  // 2026-11-16T15-00-55Z
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2})-(\d{2})-(\d{2})Z$/.exec(name);
  if (!m) return name;
  const n = m.slice(1).map(Number);
  const d = new Date(Date.UTC(n[0] ?? 0, (n[1] ?? 1) - 1, n[2] ?? 1, n[3] ?? 0, n[4] ?? 0, n[5] ?? 0));
  return d.toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' });
}

export function ReplicationRestore({ info, onChanged }: { info: ReplicationInfo; onChanged: () => void }) {
  const [remote, setRemote] = useState<ReplicationRemote | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [target, setTarget] = useState<{ label: string; snapshot: string } | null>(null);
  const [more, setMore] = useState<Record<string, boolean>>({});

  async function load() {
    setBusy(true);
    setErr('');
    try {
      setRemote(await api.getReplicationRemote());
    } catch (e) {
      setErr(e instanceof ApiError ? e.detail || e.code : e instanceof Error ? e.message : t('Unknown error'));
    } finally {
      setBusy(false);
    }
  }

  const lp = info.last_pull;
  const labels = remote ? Object.keys(remote.snapshots).sort() : [];

  return (
    <div className="mt-4 border-t border-slate-800 pt-4">
      <h3 className="flex items-center gap-2 text-sm font-medium text-slate-200"><Download size={14} /> {t('Restore from the second NAS')}</h3>
      <p className="mt-1 text-xs text-slate-500">
        {tx('Is a disk broken or data lost? Fetch a snapshot back from the second NAS. It comes as a copy next to your current data (nothing is overwritten); then you browse under {link} and put back the files or folders you need. The disk it goes to must already exist here.', { link: <Link href="/snapshots/" className="text-cyan-400 underline">{t('Snapshots')}</Link> })}
      </p>
      <button className={`${btn} mt-3`} disabled={busy || info.running} onClick={() => void load()}>
        {remote ? t('Refresh the list') : t('See what the second NAS has')}
      </button>
      {(busy || info.running) && <Loader2 size={14} className="ml-2 inline animate-spin text-cyan-400" />}
      {info.running && <span className="ml-2 text-xs text-cyan-400">{t('A replication or fetch is running.')}</span>}
      {err && <p className="mt-2 text-xs text-red-300">{err}</p>}

      {remote && labels.length === 0 && <p className="mt-3 text-xs text-slate-400">{t('The second NAS has no snapshots of this NAS yet.')}</p>}
      {remote && labels.map((label) => {
        const all = [...(remote.snapshots[label] ?? [])].sort().reverse();
        const shown = more[label] ? all : all.slice(0, 5);
        const here = remote.labels.includes(label);
        const restored = new Set(remote.restored[label] ?? []);
        return (
          <div key={label} className="mt-3">
            <p className="text-xs font-medium text-slate-300">
              <span className="font-mono">{label}</span>
              {!here && <span className="ml-2 font-normal text-amber-300">{t('does not exist here as a Btrfs disk: create it first')}</span>}
            </p>
            <ul className="mt-1 space-y-1 text-xs">
              {shown.map((s) => {
                const isTarget = target?.label === label && target.snapshot === s;
                const have = restored.has('manual-' + s);
                return (
                  <li key={s}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-slate-300">{snapTime(s)}</span>
                      {have ? (
                        <span className="text-emerald-400">{t('already fetched (under Snapshots)')}</span>
                      ) : (
                        <button className={`${btn} px-2 py-0.5 text-xs`} disabled={!here || info.running || !!target} onClick={() => setTarget({ label, snapshot: s })}>
                          {t('Fetch…')}
                        </button>
                      )}
                    </div>
                    {isTarget && <PullPanel label={label} snapshot={s} onClose={() => { setTarget(null); void load(); onChanged(); }} />}
                  </li>
                );
              })}
            </ul>
            {all.length > 5 && (
              <button className="mt-1 text-xs text-cyan-400 underline" onClick={() => setMore({ ...more, [label]: !more[label] })}>
                {more[label] ? t('show less') : t('show all {n}', { n: all.length })}
              </button>
            )}
          </div>
        );
      })}

      {lp && (
        <p className={`mt-3 text-xs ${lp.ok ? 'text-slate-400' : 'text-red-300'}`}>
          {t('Last fetch: {label} {time} —', { label: lp.label, time: snapTime(lp.snapshot) })}{' '}
          {lp.ok ? t('succeeded ({size}, {seconds}s)', { size: formatBytes(lp.bytes), seconds: lp.seconds }) : `${t('failed')}: ${lp.error ?? ''}`.slice(0, 200)}
        </p>
      )}
    </div>
  );
}

function PullPanel({ label, snapshot, onClose }: { label: string; snapshot: string; onClose: () => void }) {
  const { state, preview, confirm, reset } = useConfirmAction<SnapshotUnitResponse>((dry, token) => api.pullReplication(label, snapshot, dry, token));
  // The preview is asked for once, when the panel opens.
  useEffect(() => {
    void preview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="mt-2 rounded-lg border border-slate-800 bg-slate-950/50 p-3">
      <ConfirmActionPanel
        state={state}
        onConfirm={(p) => void confirm(p)}
        onReset={() => { reset(); onClose(); }}
        confirmButtonLabel={t('Fetch snapshot')}
        renderResult={(r) => (
          <div className="mt-2">
            <OperationProgress unitName={r.unit_name} />
            <button className={`${btn} mt-2`} onClick={onClose}>{t('Done')}</button>
          </div>
        )}
      />
      {state.kind === 'error' && <button className={`${btn} mt-2`} onClick={() => { reset(); onClose(); }}>{t('Close')}</button>}
    </div>
  );
}
