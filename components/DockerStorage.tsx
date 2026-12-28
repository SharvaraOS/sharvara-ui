// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

// Docker-opslag (Docker → Docker-opslag): where Docker keeps its images and containers.
// On fast storage (cache, SSD pool) rather than on the boot disk.

import { AlertTriangle, CheckCircle2, HardDrive, Loader2, Zap } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ConfirmActionPanel } from '@/components/ConfirmActionPanel';
import { Help } from '@/components/Help';
import { OperationModal } from '@/components/OperationModal';
import { OperationProgress } from '@/components/OperationProgress';
import { useConfirmAction } from '@/hooks/useConfirmAction';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { t } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';
import type { DockerStorageLocation, DockerStorageStarted } from '@/lib/types';

const btn = 'flex items-center gap-1.5 rounded-md border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:border-cyan-500 hover:text-cyan-400 disabled:cursor-not-allowed disabled:opacity-40';

const MEDIA: Record<string, { label: string; cls: string }> = {
  nvme: { label: 'NVMe', cls: 'bg-emerald-500/10 text-emerald-300' },
  ssd: { label: 'SSD', cls: 'bg-cyan-500/10 text-cyan-300' },
  hdd: { label: 'HDD', cls: 'bg-slate-800 text-slate-400' },
};

function gb(n: number): string {
  return n >= 1e12 ? `${(n / 1e12).toFixed(1)} TB` : `${(n / 1e9).toFixed(n >= 1e11 ? 0 : 1)} GB`;
}

export function DockerStorage({ onChanged }: { onChanged: () => void }) {
  const info = usePolling(api.getDockerStorage, 10_000, []);
  const [target, setTarget] = useState<DockerStorageLocation | null>(null);
  const [unit, setUnit] = useState<string | null>(null);
  const [modalUnit, setModalUnit] = useState<string | null>(null);
  const closedUnits = useRef(new Set<string>());
  const [cleaning, setCleaning] = useState(false);
  const move = useConfirmAction<DockerStorageStarted>((dry, tok) => api.moveDockerStorage(target?.path ?? '', dry, tok));
  const clean = useConfirmAction<DockerStorageStarted>((dry, tok) => api.cleanupDockerStorage(dry, tok));

  const d = info.data;
  // A move or cleanup that is already running (the page was reloaded, or someone else started it): follow it too.
  const activeUnit = unit ?? (d?.moving || null);
  // The pop-up opens for every move or cleanup (also one that is already running when the page is opened), unless it was closed.
  // It then stays until it is closed, also after the operation has ended, so the result is seen.
  useEffect(() => {
    if (activeUnit && !closedUnits.current.has(activeUnit)) setModalUnit(activeUnit);
  }, [activeUnit]);
  if (!d) return null;
  const current = d.locations.find((l) => l.current);
  const recommended = d.locations.find((l) => l.path === d.recommend);
  const bootLow = current?.kind === 'boot' && current.total_bytes > 0 && current.free_bytes / current.total_bytes < 0.2;
  const last = d.last;
  const canClean = !d.busy && d.running && !activeUnit;
  const canMove = canClean && !d.blocked;

  function finished() {
    setUnit(null);
    setTarget(null);
    setCleaning(false);
    move.reset();
    clean.reset();
    info.refresh();
    onChanged();
  }

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
      <h2 className="flex items-center gap-2 text-sm font-medium text-slate-200">
        <HardDrive size={15} /> {t('Docker storage')}
      </h2>
      <Help className="mt-1 text-xs text-slate-500">
        {t('This is where Docker keeps its images and containers. On a fast disk (NVMe or SSD) containers start faster and your boot disk stays free. Your app data and media stay where they are.')}
      </Help>

      {current && (
        <p className="mt-3 text-sm text-slate-300">
          {tx('Now on {name}', { name: <strong>{current.label}</strong> })}
          {MEDIA[current.media] && <span className={`ml-2 rounded-full px-2 py-0.5 text-[11px] ${MEDIA[current.media]?.cls}`}>{MEDIA[current.media]?.label}</span>}
          <span className="ml-2 text-xs text-slate-500">
            {t('{used} in use · {free} free', { used: gb(d.used_bytes), free: gb(current.free_bytes) })}
          </span>
        </p>
      )}

      {bootLow && (
        <p className="mt-2 flex items-start gap-2 rounded-lg border border-amber-900/50 bg-amber-950/20 px-3 py-2 text-xs text-amber-300">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" /> {t('The boot disk is filling up ({free} free). Move Docker to another disk or clean up images.', { free: gb(current?.free_bytes ?? 0) })}
        </p>
      )}
      {recommended && !activeUnit && !target && (
        <p className="mt-2 flex items-start gap-2 rounded-lg border border-cyan-900/50 bg-cyan-950/20 px-3 py-2 text-xs text-cyan-200">
          <Zap size={14} className="mt-0.5 shrink-0" /> {t('Recommended: move Docker to {name} ({media}, {free} free).', { name: recommended.label, media: MEDIA[recommended.media]?.label ?? '', free: gb(recommended.free_bytes) })} {current?.kind === 'boot' ? t('That is faster and spares your boot disk.') : t('That is faster than where Docker is now ({media}).', { media: MEDIA[current?.media ?? '']?.label ?? t('slower') })}
        </p>
      )}
      {d.busy && <p className="mt-2 text-xs text-slate-500">{t('Moving is not possible right now: {reason}.', { reason: d.busy })}</p>}
      {!d.busy && d.blocked && <p className="mt-2 text-xs text-slate-500">{t('You can only move again once you have removed the old storage.')}</p>}

      {!activeUnit && !target && !cleaning && (
        <ul className="mt-3 divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-950/30">
          {d.locations.map((l) => (
            <li key={l.path} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1 basis-48">
                <span className="text-sm text-slate-200">{l.label}</span>
                {MEDIA[l.media] && <span className={`ml-2 rounded-full px-2 py-0.5 text-[11px] ${MEDIA[l.media]?.cls}`}>{MEDIA[l.media]?.label}</span>}
                <p className="font-mono text-[11px] text-slate-600">{t('{path} · {free} free of {total}', { path: l.path, free: gb(l.free_bytes), total: gb(l.total_bytes) })}</p>
                {!l.usable && <p className="text-[11px] text-amber-400">{l.reason}</p>}
              </div>
              {l.current ? (
                <span className="flex items-center gap-1.5 text-xs text-emerald-400"><CheckCircle2 size={14} /> {t('Current location')}</span>
              ) : (
                <button className={btn} disabled={!canMove || !l.usable} onClick={() => { setTarget(l); move.reset(); }}>
                  {t('Move here')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {target && !activeUnit && (
        <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950/30 p-4">
          <p className="text-sm text-slate-200">{t('Move Docker to {name}', { name: target.label })}</p>
          {move.state.kind === 'idle' && (
            <div className="mt-3 flex gap-2">
              <button className={btn} onClick={() => void move.preview()}>{t('What will happen?')}</button>
              <button className={btn} onClick={() => setTarget(null)}>{t('Cancel')}</button>
            </div>
          )}
          <ConfirmActionPanel
            state={move.state}
            onConfirm={(p) => void move.confirm(p)}
            onReset={() => { move.reset(); setTarget(null); }}
            confirmButtonLabel={t('Move')}
            renderResult={(r) => {
              if (!unit) setTimeout(() => setUnit(r.unit_name), 0);
              return <p className="mt-1 text-sm text-emerald-400">{r.message}</p>;
            }}
          />
        </div>
      )}

      {cleaning && !activeUnit && (
        <div className="mt-3 rounded-xl border border-red-900/40 bg-red-950/10 p-4">
          <p className="text-sm text-slate-200">{t('Remove the old Docker storage')}</p>
          {clean.state.kind === 'idle' && (
            <div className="mt-3 flex gap-2">
              <button className={btn} onClick={() => void clean.preview()}>{t('What will happen?')}</button>
              <button className={btn} onClick={() => setCleaning(false)}>{t('Cancel')}</button>
            </div>
          )}
          <ConfirmActionPanel
            state={clean.state}
            onConfirm={(p) => void clean.confirm(p)}
            onReset={() => { clean.reset(); setCleaning(false); }}
            confirmButtonLabel={t('Remove')}
            renderResult={(r) => {
              if (!unit) setTimeout(() => setUnit(r.unit_name), 0);
              return <p className="mt-1 text-sm text-emerald-400">{r.message}</p>;
            }}
          />
        </div>
      )}

      {/* The pop-up with the bar; when it was closed, a line says that it is still running (the task list in the header follows it). */}
      {modalUnit && (
        <OperationModal
          title={t('Docker storage')}
          unitName={modalUnit}
          note={t('Your apps are temporarily unreachable. Copying can take a while; you can close this window, the move continues.')}
          onClose={() => {
            closedUnits.current.add(modalUnit);
            setModalUnit(null);
          }}
          onDone={finished}
        />
      )}
      {activeUnit && !modalUnit && (
        <div className="mt-3 flex items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-sm text-cyan-400"><Loader2 size={14} className="animate-spin" /> {t('Docker is being moved or cleaned up… your apps are temporarily unreachable. The progress is in the task list at the top.')}</p>
          <button onClick={() => { closedUnits.current.delete(activeUnit); setModalUnit(activeUnit); }} className="shrink-0 text-xs text-cyan-300 hover:text-cyan-200">{t('Show progress')}</button>
        </div>
      )}

      {last && !activeUnit && !target && !cleaning && (
        <div className="mt-3 text-xs">
          <p className={last.ok ? 'text-slate-400' : 'text-red-300'}>{last.message}</p>
          {last.ok && last.old_path && !last.old_cleaned && (
            <div className="mt-2 flex items-center gap-3">
              <span className="text-slate-500">{t('The old storage ({path}) is still there.', { path: last.old_path })}</span>
              <button className={btn} disabled={!canClean} onClick={() => { setCleaning(true); clean.reset(); }}>{t('Remove old storage')}</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
