// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { ConfirmActionPanel } from '@/components/ConfirmActionPanel';
import { ConfirmState, useConfirmAction } from '@/hooks/useConfirmAction';
import * as api from '@/lib/api';
import { formatBytes } from '@/lib/format';
import { CacheOpResponse, CachePinInfo, CacheStatusResponse } from '@/lib/types';
import { Help } from '@/components/Help';
import { t } from '@/lib/i18n';

const btn = 'rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:border-cyan-500 hover:text-cyan-400 disabled:cursor-not-allowed disabled:opacity-40';

function useUnitOnDone(state: ConfirmState<CacheOpResponse>, onUnit: (u: string) => void) {
  const sent = useRef(false);
  useEffect(() => {
    if (state.kind === 'done' && !sent.current) {
      sent.current = true;
      onUnit(state.response.unit_name);
    }
    if (state.kind !== 'done') sent.current = false;
  }, [state, onUnit]);
}

function PinRow({ pin, mirrored, busy, onUnit }: { pin: CachePinInfo; mirrored: boolean; busy: boolean; onUnit: (u: string) => void }) {
  const [open, setOpen] = useState(false);
  const [accept, setAccept] = useState(false);
  const { state, preview, confirm, reset } = useConfirmAction<CacheOpResponse>((d, tok) => api.pinCacheFolder(pin.folder, accept, d, tok));
  useUnitOnDone(state, onUnit);
  const needsAccept = pin.folder === 'appdata' && !mirrored;
  const blocked = pin.folder === 'domains' && !mirrored;
  const placed = pin.pinned && pin.excluded && pin.array_bytes === 0;
  return (
    <div className="border-t border-slate-800/70 py-2 first:border-t-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-48 flex-1">
          <div className="text-sm text-slate-200">{pin.label}</div>
          <div className="text-xs text-slate-500">
            {placed
              ? t('Is on the cache ({size}); outside SnapRAID.', { size: formatBytes(pin.cache_bytes) })
              : t('{array} on the data disks{note}, {cache} on the cache.', { array: formatBytes(pin.array_bytes), note: pin.excluded ? ` (${t('outside SnapRAID: no parity and no mirror')})` : '', cache: formatBytes(pin.cache_bytes) })}
          </div>
        </div>
        {!placed && (
          <button className={btn} disabled={busy || blocked} title={blocked ? t('Only possible with a mirrored cache (two or more cache disks)') : ''} onClick={() => { setOpen(true); reset(); }}>
            {pin.array_bytes > 0 ? t('Move to the cache') : t('Pin to the cache')}
          </button>
        )}
      </div>
      {open && (
        <div className="mt-2 rounded-lg border border-slate-800 bg-slate-950/40 p-3">
          <p className="text-xs text-slate-400">
            {pin.folder === 'domains' ? t('All VMs must be off.') : t('The containers that use appdata must be stopped.')} {t('The files are copied, checked with checksums and then erased from the data disks.')}
          </p>
          {needsAccept && (
            <label className="mt-2 flex items-start gap-2 text-xs text-amber-300">
              <input type="checkbox" className="mt-0.5" checked={accept} onChange={(e) => setAccept(e.target.checked)} />
              {t('The cache has one disk: if it fails, the container data is gone. I understand that.')}
            </label>
          )}
          {(state.kind === 'idle' || state.kind === 'error') && (
            <div className="mt-2 flex gap-2">
              <button className={btn} disabled={needsAccept && !accept} onClick={() => void preview()}>{t('Show preview')}</button>
              <button className={btn} onClick={() => setOpen(false)}>{t('Cancel')}</button>
            </div>
          )}
          <ConfirmActionPanel
            state={state}
            onConfirm={(p) => void confirm(p)}
            onReset={() => { reset(); setOpen(false); }}
            confirmButtonLabel={t('Move')}
            renderResult={() => <p className="text-emerald-400">{t('Started. Progress below; afterwards one limited sync updates SnapRAID.')}</p>}
          />
        </div>
      )}
    </div>
  );
}

/** Folders that cannot be protected by SnapRAID (they change while in use) and belong on the (mirrored) cache. */
export function CachePins({ data, onUnit }: { data: CacheStatusResponse; onUnit: (u: string) => void }) {
  const pins = data.pins ?? [];
  const mirrored = data.profile === 'raid1';
  const busy = !!data.member_op_unit || data.running;
  if (pins.length === 0) return null;
  const pct = data.total_bytes > 0 ? (data.used_bytes / data.total_bytes) * 100 : 0;
  const domains = pins.find((p) => p.folder === 'domains');
  return (
    <div className="mb-4 rounded-lg border border-slate-800 bg-slate-950/30 p-3">
      <h3 className="text-xs font-medium text-slate-300">{t('Pinned folders on the cache')}</h3>
      <Help className="mt-1 text-xs text-slate-500">
        {t('VM disks and container data change while they are in use; SnapRAID cannot protect them and a sync fails as long as such a file changes. Here they are on the mirrored cache: protected by the mirror instead of by parity.')}
      </Help>
      {domains?.pinned && pct >= 90 && (
        <div className="mt-2 flex items-start gap-2 rounded-lg border border-amber-900/50 bg-amber-950/20 px-3 py-2 text-xs text-amber-300">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span>{t('The cache is {pct}% full. If it fills up, a growing vdisk may end up on a data disk, without parity and without mirror.', { pct: pct.toFixed(0) })}</span>
        </div>
      )}
      <div className="mt-2">
        {pins.map((p) => <PinRow key={p.folder} pin={p} mirrored={mirrored} busy={busy} onUnit={onUnit} />)}
      </div>
      {data.last_pin && (
        <p className={`mt-2 text-xs ${data.last_pin.ok ? 'text-emerald-400' : 'text-amber-300'}`}>
          {t('Last move ({folder}, {time}): {message}', { folder: data.last_pin.folder, time: data.last_pin.finished.replace('T', ' ').slice(0, 16), message: data.last_pin.message })}
        </p>
      )}
    </div>
  );
}
