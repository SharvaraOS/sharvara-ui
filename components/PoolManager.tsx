// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { DiskArea, DiskLink } from '@/components/DiskPanel';
import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeftRight, Database, HardDrive, Layers, Loader2, ShieldCheck, Trash2 } from 'lucide-react';
import { ConfirmActionPanel } from '@/components/ConfirmActionPanel';
import { CreatePoolCard } from '@/components/CreatePoolCard';
import { ExtraPools } from '@/components/ExtraPools';
import { ImportDiskCard } from '@/components/ImportDiskCard';
import { WipeDisks } from '@/components/WipeDisks';
import { CacheCard } from '@/components/CacheCard';
import { MaintenanceCard } from '@/components/MaintenanceCard';
import { ParityAdvice } from '@/components/ParityAdvice';
import { SafetyThresholdsCard } from '@/components/SafetyThresholdsCard';
import { ReplaceDiskCard, ReplaceStatusCard } from '@/components/ReplaceDiskCards';
import { OperationProgress } from '@/components/OperationProgress';
import { StatCard } from '@/components/StatCard';
import { useConfirmAction } from '@/hooks/useConfirmAction';
import { useCacheAttention } from '@/hooks/useCacheAttention';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { formatBytes, formatPercent } from '@/lib/format';
import { L, t, tp } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';
import { ApiError } from '@/lib/api';
import { CacheMemberInfo, PoolAddDiskResponse, PoolCandidate, PoolInfoResponse, PoolMessage, PoolRemoveDiskResponse, PoolSlotInfo } from '@/lib/types';
import { Help } from '@/components/Help';

const STATE_STYLE: Record<string, string> = {
  HEALTHY: 'text-emerald-400',
  DEGRADED: 'text-amber-400',
  FAILED: 'text-red-400',
};

function candidateLabel(c: PoolCandidate): string {
  const bits = [c.device, formatBytes(c.size_bytes)];
  if (c.model) bits.push(c.model);
  if (c.serial) bits.push(`#${c.serial}`);
  return bits.join(' — ');
}

// The disks of a mirrored cache slot: one filesystem over several disks, but `findmnt` names only the first one. The device
// of each disk comes from the cache status (by serial); without it the line still names the disk, only its device is unknown.
type SlotDisk = { serial: string; model: string; device: string; present: boolean };
function slotDisks(s: PoolSlotInfo, status?: CacheMemberInfo[]): SlotDisk[] | null {
  if (s.role !== 'cache' || (s.members?.length ?? 0) < 2) return null;
  const by = new Map((status ?? []).map((m) => [m.serial, m]));
  return (s.members ?? []).map((m) => {
    const st = by.get(m.serial);
    return { serial: m.serial, model: m.model ?? '', device: st?.device ?? '', present: st ? st.present : true };
  });
}

function SlotTable({ title, hint, slots, empty, onRemove, onReplace, cacheMembers }: { title: string; hint: string; slots: PoolSlotInfo[]; empty: string; onRemove: (slot: string) => void; onReplace?: (slot: string) => void; cacheMembers?: CacheMemberInfo[] }) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="text-sm font-medium text-slate-200">{title}</h2>
        <span className="text-xs text-slate-500">{hint}</span>
      </div>
      {slots.length === 0 ? (
        <p className="text-sm text-slate-500">{empty}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-slate-500">
              <tr>
                <th className="py-1.5 pr-4 font-medium">{t('Slot')}</th>
                <th className="py-1.5 pr-4 font-medium">{t('Device')}</th>
                <th className="py-1.5 pr-4 font-medium">{t('Disk')}</th>
                <th className="py-1.5 pr-4 font-medium">{t('Size')}</th>
                <th className="py-1.5 pr-4 font-medium">{t('Usage')}</th>
                <th className="py-1.5 pr-4 font-medium">{t('Status')}</th>
                <th className="py-1.5 font-medium"></th>
              </tr>
            </thead>
            <tbody className="text-slate-300">
              {slots.map((s) => {
                const pct = s.total_bytes > 0 ? (s.used_bytes / s.total_bytes) * 100 : 0;
                const disks = slotDisks(s, cacheMembers);
                return (
                  <DiskArea as="tr" key={s.name} device={disks ? '' : s.device} name={disks || !s.device ? undefined : s.name} className="border-t border-slate-800">
                    <td className="py-2 pr-4 font-mono text-cyan-400">
                      {disks || !s.device ? s.name : <DiskLink device={s.device} name={s.name}>{s.name}</DiskLink>}
                      {s.fs === 'xfs' && <span className="ml-1.5 rounded bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-300">{'XFS'}</span>}
                      {disks && <span className="ml-1.5 rounded bg-cyan-500/10 px-1.5 py-0.5 text-[10px] text-cyan-300">{t('Mirror (RAID1)')}</span>}
                    </td>
                    <td className="py-2 pr-4 font-mono text-xs">
                      {disks ? (
                        disks.map((d) => (
                          <div key={d.serial}>
                            {d.device ? <DiskLink device={d.device}>{d.device}</DiskLink> : '—'}
                            {!d.present && <span className="ml-1.5 font-sans text-red-400">{t('missing')}</span>}
                          </div>
                        ))
                      ) : (
                        s.device || '—'
                      )}
                    </td>
                    <td className="py-2 pr-4 text-xs text-slate-400">
                      {disks ? (
                        disks.map((d) => (
                          <div key={d.serial}>
                            {d.model || '—'}
                            {d.serial ? ` · ${d.serial}` : ''}
                          </div>
                        ))
                      ) : (
                        <>
                          {s.model || '—'}
                          {s.serial ? ` · ${s.serial}` : ''}
                        </>
                      )}
                    </td>
                    <td className="py-2 pr-4">{formatBytes(s.size_bytes)}</td>
                    <td className="py-2 pr-4">
                      {s.mounted ? (
                        <div className="w-32">
                          <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                            <div className="h-full bg-cyan-500" style={{ width: `${Math.min(pct, 100)}%` }} />
                          </div>
                          <span className="text-xs text-slate-500">
                            {formatBytes(s.used_bytes)} ({formatPercent(pct, 0)})
                          </span>
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-2 pr-4">
                      {s.mounted ? (
                        <span className="text-emerald-400">{t('mounted')}</span>
                      ) : (
                        <span className="text-red-400">{t('not mounted')}</span>
                      )}
                    </td>
                    <td className="py-2 text-right">
                      {onReplace && (
                        <button
                          onClick={() => onReplace(s.name)}
                          title={t('Replace {slot} with a new disk', { slot: s.name })}
                          aria-label={t('Replace {slot}', { slot: s.name })}
                          className="mr-3 text-slate-500 hover:text-cyan-400"
                        >
                          <ArrowLeftRight size={15} />
                        </button>
                      )}
                      <button
                        onClick={() => onRemove(s.name)}
                        title={t('Take {slot} out of the pool', { slot: s.name })}
                        aria-label={t('Remove {slot}', { slot: s.name })}
                        className="text-slate-500 hover:text-red-400"
                      >
                        <Trash2 size={15} />
                      </button>
                    </td>
                  </DiskArea>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {slots.some((s) => s.fs === 'xfs') && (
        <p className="mt-3 text-xs text-amber-300">{t('XFS (imported): parity only. No checksums of the file system, no scrub, no snapshots or Previous Versions, no replication. Replacing the disk turns it into Btrfs.')}</p>
      )}
    </div>
  );
}

function AddDiskCard({
  role,
  title,
  explain,
  info,
  onDone,
}: {
  role: 'data' | 'parity' | 'cache';
  title: string;
  explain: string;
  info: PoolInfoResponse;
  onDone: () => void;
}) {
  const eligible = info.candidates.filter((c) => c.eligible);
  const freeSlots = (role === 'data' ? info.free_data_slots : role === 'parity' ? info.free_parity_slots : info.free_cache_slots) ?? [];
  const [device, setDevice] = useState('');
  const [slot, setSlot] = useState('');

  const chosen = eligible.find((c) => c.device === device);
  const { state, preview, confirm, reset } = useConfirmAction<PoolAddDiskResponse>((dryRun, token) =>
    api.addPoolDisk(
      { role, device, serial: chosen?.serial ?? '', size_bytes: chosen?.size_bytes ?? 0, slot },
      dryRun,
      token
    )
  );
  const locked = state.kind !== 'idle' && state.kind !== 'error';

  function submit(e: FormEvent) {
    e.preventDefault();
    if (chosen) void preview();
  }

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
      <h2 className="mb-1 text-sm font-medium text-slate-200">{title}</h2>
      <Help className="mb-4 text-xs text-slate-500">{explain}</Help>
      {freeSlots.length === 0 ? (
        <p className="text-sm text-slate-500">{t('All slots are in use.')}</p>
      ) : eligible.length === 0 ? (
        <p className="text-sm text-slate-500">{t('No free disks found. Connect an empty disk and refresh.')}</p>
      ) : (
        <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
          <label className="min-w-64 flex-1 text-xs font-medium text-slate-400">
            {t('Disk')}
            <select
              value={device}
              onChange={(e) => setDevice(e.target.value)}
              disabled={locked}
              required
              className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-cyan-500 disabled:opacity-50"
            >
              <option value="">{t('— choose a disk —')}</option>
              {eligible.map((c) => (
                <option key={c.device} value={c.device}>
                  {candidateLabel(c)}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-400">
            {t('Slot')}
            <select
              value={slot}
              onChange={(e) => setSlot(e.target.value)}
              disabled={locked}
              className="mt-1.5 block rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-cyan-500 disabled:opacity-50"
            >
              <option value="">{t('automatic ({slot})', { slot: freeSlots[0] ?? '' })}</option>
              {freeSlots.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            disabled={locked || !chosen}
            className="rounded-lg bg-cyan-500 px-4 py-2 text-sm font-medium text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {t('Show preview')}
          </button>
        </form>
      )}
      <ConfirmActionPanel
        state={state}
        onConfirm={(p) => void confirm(p).then(onDone)}
        onReset={() => {
          reset();
          setDevice('');
          setSlot('');
          onDone();
        }}
        confirmButtonLabel={t('Add and format')}
        renderResult={(res) => (
          <div className="mt-1">
            <p className="mb-1 text-emerald-400">{t('Added as {slot}.', { slot: res.slot })}</p>
            <pre className="max-h-48 overflow-y-auto rounded bg-slate-900 p-2 text-[11px] leading-relaxed text-slate-400">{res.output}</pre>
          </div>
        )}
      />
    </div>
  );
}


function RemoveDiskCard({ slot, onClose, onDone }: { slot: string; onClose: () => void; onDone: () => void }) {
  const [typed, setTyped] = useState('');
  const { state, preview, confirm, reset } = useConfirmAction<PoolRemoveDiskResponse>((dryRun, token) =>
    api.removePoolDisk(slot, typed, dryRun, token)
  );
  const started = state.kind !== 'idle';
  return (
    <div className="rounded-2xl border border-amber-900/50 bg-amber-950/10 p-5">
      <div className="flex items-start justify-between">
        <h2 className="text-sm font-medium text-amber-300">{t('Take {slot} out of the pool', { slot })}</h2>
        <button onClick={() => { reset(); onClose(); }} className="text-xs text-slate-500 hover:text-slate-300">{t('close')}</button>
      </div>
      <p className="mt-1 text-xs text-slate-500">
        {t('The disk itself stays unchanged and is only unmounted. You see what will happen first; if the disk holds data, I ask for the slot name.')}
      </p>
      {!started && (
        <button onClick={() => void preview()} className="mt-3 rounded-lg border border-amber-700 px-4 py-2 text-sm text-amber-300 hover:bg-amber-900/30">
          {t('Show preview')}
        </button>
      )}
      {state.kind === 'preview' && (
        <label className="mt-3 block text-xs text-slate-400">
          {tx('Type {slot} to confirm (required if the disk holds data)', { slot: <span className="font-mono text-slate-200">{slot}</span> })}
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            className="mt-1 w-48 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 outline-none focus:border-cyan-500"
          />
        </label>
      )}
      <ConfirmActionPanel
        state={state}
        onConfirm={(p) => void confirm(p).then(onDone)}
        onReset={() => { reset(); setTyped(''); onClose(); }}
        confirmButtonLabel={t('Take out of the pool')}
        renderResult={(res) => <p className="mt-1 text-emerald-400">{t('{slot} has been taken out of the pool and unmounted.', { slot: res.slot })}</p>}
      />
    </div>
  );
}

function PoolControls({ info, onDone }: { info: PoolInfoResponse; onDone: () => void }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const { state, preview, confirm, reset } = useConfirmAction<PoolMessage>((dryRun, token) => api.unmountPool(dryRun, token));

  async function doMount() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api.mountPool();
      setMsg({ ok: true, text: r.message });
      onDone();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error') });
    } finally {
      setBusy(false);
    }
  }

  if (info.data_slots.length === 0) return null;
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-medium text-slate-200">{t('Mount / unmount pool')}</h2>
          <p className="text-xs text-slate-500">
            {info.mounted ? t('Unmounting stops SMB, NFS and Docker first; the disks stay mounted.') : t('The pool is not mounted — mounting also starts SMB, NFS and Docker again.')}
          </p>
        </div>
        {info.mounted ? (
          <button onClick={() => void preview()} disabled={state.kind !== 'idle'} className="rounded-lg border border-amber-700 px-4 py-2 text-sm text-amber-300 hover:bg-amber-900/30 disabled:opacity-40">
            {t('Unmount pool')}
          </button>
        ) : (
          <button onClick={() => void doMount()} disabled={busy} className="rounded-lg bg-cyan-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-cyan-400 disabled:opacity-40">
            {busy ? t('Working…') : t('Mount pool')}
          </button>
        )}
      </div>
      {msg && <p className={`mt-3 text-sm ${msg.ok ? 'text-emerald-400' : 'text-red-400'}`}>{msg.text}</p>}
      <ConfirmActionPanel
        state={state}
        onConfirm={(p) => void confirm(p).then(onDone)}
        onReset={() => { reset(); onDone(); }}
        confirmButtonLabel={t('Confirm unmounting')}
        renderResult={(res) => <p className="mt-1 text-emerald-400">{res.message}</p>}
      />
    </div>
  );
}

const COUNTER_LABEL: Record<string, string> = {
  write_io_errs: L('write errors'),
  read_io_errs: L('read errors'),
  flush_io_errs: L('flush errors'),
  corruption_errs: L('corruption'),
  generation_errs: L('generation errors'),
};

function IntegrityCard({ info }: { info: PoolInfoResponse }) {
  const { data, error, refresh } = usePolling(api.getPoolIntegrity, 15_000, [], { slow: true });
  const [unit, setUnit] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function act(fn: () => Promise<unknown>, after?: (r: unknown) => void) {
    setMsg(null);
    try {
      const r = await fn();
      after?.(r);
      refresh();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error') });
    }
  }
  if (info.data_slots.length === 0) return null;
  const btn = 'rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:border-cyan-500 hover:text-cyan-400 disabled:opacity-40';
  const scrubBusy = data?.scrub_running || !!unit;

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-medium text-slate-200">{t('Data integrity (Btrfs)')}</h2>
        <div className="flex gap-2">
          <button className={btn} disabled={scrubBusy} onClick={() => void act(() => api.startScrub(''), (r) => setUnit((r as { unit_name: string }).unit_name))}>
            {t('Scrub all disks')}
          </button>
          {data?.scrub_running && (
            <button className={`${btn} hover:!border-red-500 hover:!text-red-400`} onClick={() => void act(() => api.cancelScrub(), () => setUnit(''))}>
              {t('Cancel scrub')}
            </button>
          )}
        </div>
      </div>
      <Help className="mb-3 text-xs text-slate-500">
        {t('A scrub reads all data and checks the checksums, at idle priority so SMB and Docker do not notice. Errors that Btrfs cannot repair itself (the data is on the disk only once) you repair through SnapRAID.')}
      </Help>
      {error && !data && <p className="text-sm text-red-300">{t('Cannot fetch the integrity: {message}', { message: error.message })}</p>}
      {msg && <p className={`mb-2 text-sm ${msg.ok ? 'text-emerald-400' : 'text-red-400'}`}>{msg.text}</p>}
      {unit && <OperationProgress unitName={unit} onDone={() => { setUnit(''); refresh(); }} />}
      {data && (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-slate-500">
              <tr>
                <th className="py-1.5 pr-3 font-medium">{t('Slot')}</th>
                <th className="py-1.5 pr-3 font-medium">{t('Last scrub')}</th>
                <th className="py-1.5 pr-3 font-medium">{t('Result')}</th>
                <th className="py-1.5 pr-3 font-medium">{t('Device errors')}</th>
                <th className="py-1.5 font-medium"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-slate-300">
              {data.disks.map((d) => (
                <DiskArea as="tr" key={d.slot} name={d.mounted ? d.slot : undefined}>
                  <td className="py-1.5 pr-3 font-mono text-cyan-400">{d.mounted ? <DiskLink name={d.slot}>{d.slot}</DiskLink> : d.slot}</td>
                  <td className="py-1.5 pr-3">
                    {!d.mounted ? t('not mounted') : d.fs === 'xfs' ? t('XFS: nothing to scrub') : d.scrub.status === 'never' ? t('never yet') : `${d.scrub.started} (${d.scrub.status}${d.scrub.duration ? `, ${d.scrub.duration}` : ''})`}
                  </td>
                  <td className={`py-1.5 pr-3 ${d.scrub.summary && !/no errors/.test(d.scrub.summary) ? 'text-red-400' : 'text-slate-400'}`}>{d.scrub.summary || '—'}</td>
                  <td className="py-1.5 pr-3">
                    {d.fs === 'xfs' ? (
                      <span className="text-slate-500">—</span>
                    ) : d.errors === 0 ? (
                      <span className="text-emerald-400">{t('none')}</span>
                    ) : (
                      <span className="text-red-400">
                        {/* i18n-dynamic */}
                        {Object.entries(d.counters).filter(([, n]) => n > 0).map(([k, n]) => `${COUNTER_LABEL[k] ? t(COUNTER_LABEL[k]) : k}: ${n}`).join(', ')}
                      </span>
                    )}
                  </td>
                  <td className="space-x-1.5 py-1.5 text-right">
                    {d.fs !== 'xfs' && (
                    <button className={btn} disabled={!d.mounted || scrubBusy} onClick={() => void act(() => api.startScrub(d.slot), (r) => setUnit((r as { unit_name: string }).unit_name))}>
                      {t('Scrub')}
                    </button>
                    )}
                    {d.errors > 0 && (
                      <button
                        className={btn}
                        title={t('Set the error counters to zero (after repair or replacement)')}
                        onClick={() => { if (window.confirm(t('Reset the error counters of {slot} to zero?', { slot: d.slot }))) void act(() => api.resetDiskStats(d.slot)); }}
                      >
                        {t('Reset counters')}
                      </button>
                    )}
                  </td>
                </DiskArea>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** The tabs of Opslag that manage the pool; the page (app/(dashboard)/storage) owns the tab bar and passes the open one. */
export type PoolTab = 'schijven' | 'extra' | 'cache' | 'onderhoud';

/** Disks, extra pools, cache and maintenance of the pool: the admin half of the Opslag page, shown inside AdminChannelGate. */
export function PoolManager({ tab, setTab }: { tab: PoolTab; setTab: (tab: PoolTab) => void }) {
  const { data: info, loading, error, refresh } = usePolling(api.getPoolInfo, 10_000, []);
  const [removing, setRemoving] = useState('');
  const [replacing, setReplacing] = useState('');
  // The create wizard stays open after the pool exists, so its optional second step (a separate pool) can follow.
  const [wizard, setWizard] = useState(false);
  const noPoolYet = !!info && info.state === 'NONE' && info.data_slots.length === 0 && info.parity_slots.length === 0;
  useEffect(() => {
    if (noPoolYet) setWizard(true);
  }, [noPoolYet]);
  // A hint that does not depend on the wizard's own state: once the main pool exists and there is no extra pool yet, while
  // empty disks are left, offer to make one (until the owner says "not now").
  const { data: extra } = usePolling(api.getExtraPools, 15_000, []);
  // only for the device names of a mirrored cache (the pool info names the first disk only); the cache tab shows it
  const { data: cacheStatus } = usePolling(api.getCacheStatus, 15_000, []);
  const [hintDismissed, setHintDismissed] = useState(true); // hidden until localStorage has been read (no flash)
  useEffect(() => {
    try {
      setHintDismissed(localStorage.getItem('sharvara.extrapool-hint') === '1');
    } catch {
      setHintDismissed(false);
    }
  }, []);
  const freeDisks = (extra?.candidates ?? []).filter((c) => c.eligible && c.warnings.length === 0).length;
  const showExtraHint = !!info && info.state !== 'NONE' && !!extra && extra.pools.length === 0 && freeDisks > 0 && !hintDismissed;
  const { cache, bad: cacheBad } = useCacheAttention();

  return (
      <div className="space-y-6">
        {tab === 'schijven' && (
        <Help className="text-sm text-slate-500">
          {tx('Add disks to the pool. {data} (Btrfs) are merged into one storage space at {path}; disks of different sizes are fine. {parity} (XFS) protect against the failure of 1 to 4 data disks (one per parity disk) through SnapRAID and must be at least as big as the biggest data disk.', {
            data: <strong className="text-slate-300">{t('Data disks')}</strong>,
            path: <code className="rounded bg-slate-800 px-1 text-xs">/mnt/storage</code>,
            parity: <strong className="text-slate-300">{t('Parity disks')}</strong>,
          })}
        </Help>
        )}

        {loading && !info && (
          <div className="flex items-center gap-2 text-sm text-cyan-400">
            <Loader2 size={15} className="animate-spin" /> {t('Loading…')}
          </div>
        )}
        {error && !info && (
          <div className="rounded-lg border border-red-900/50 bg-red-950/20 p-4 text-sm text-red-300">
            <p>{t('Cannot fetch the pool: {message}', { message: error.message })}</p>
            {/totp/i.test(error.message) && (
              <p className="mt-2">
                {tx('Admin functions require two-step verification. {link}.', {
                  link: (
                    <Link href="/settings/" className="text-cyan-400 underline">
                      {t('Turn on 2FA in Settings')}
                    </Link>
                  ),
                })}
              </p>
            )}
          </div>
        )}

        {info && (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <StatCard
                icon={Layers}
                label={t('Pool')}
                value={info.state === 'NONE' ? t('Not created yet') : info.state}
                subtext={info.mounted ? t('/mnt/storage is mounted') : info.state === 'NONE' ? t('Add a data disk to get started') : t('/mnt/storage is not mounted')}
                accent={info.state === 'HEALTHY' ? 'emerald' : info.state === 'NONE' ? 'blue' : 'amber'}
              />
              <StatCard
                icon={Database}
                label={t('Data disks')}
                value={String(info.data_slots.length)}
                subtext={t('{size} total', { size: formatBytes(info.data_slots.reduce((n, s) => n + s.size_bytes, 0)) })}
                accent="cyan"
              />
              <StatCard
                icon={ShieldCheck}
                label={t('Parity disks')}
                value={String(info.parity_slots.length)}
                subtext={info.parity_slots.length === 0 ? t('No protection against disk failure') : t('SnapRAID — not real-time')}
                accent={info.parity_slots.length === 0 ? 'amber' : 'emerald'}
              />
            </div>
            {info.state !== 'NONE' && (
              <p className={`text-xs ${STATE_STYLE[info.state] ?? 'text-slate-500'}`}>
                {t('Pool status: {state}', { state: info.state })}
                {info.parity_slots.length > 0 && info.data_slots.length > 0
                  ? t(' — after adding disks: start a SnapRAID sync (Overview tab) to calculate the parity.')
                  : ''}
              </p>
            )}

            <ReplaceStatusCard onChanged={refresh} />
            {replacing && <ReplaceDiskCard key={replacing} slot={replacing} onClose={() => setReplacing('')} onDone={refresh} />}
            {removing && <RemoveDiskCard key={removing} slot={removing} onClose={() => setRemoving('')} onDone={refresh} />}
            {tab === 'schijven' && noPoolYet && <ImportDiskCard info={info} onDone={refresh} />}
            {(wizard || noPoolYet) && <CreatePoolCard candidates={info.candidates} onDone={refresh} onClose={() => setWizard(false)} />}
            <PoolControls info={info} onDone={refresh} />

            {cacheBad && (
              <div className="flex items-start gap-2 rounded-lg border border-red-900/60 bg-red-950/20 px-3 py-2 text-sm text-red-300">
                <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                <span>
                  {cache?.health === 'degraded' ? t('A cache disk is missing or unreachable: the cache runs on one copy.') : t('The cache is not fully mirrored.')}{' '}
                  <button type="button" className="underline" onClick={() => setTab('cache')}>{t('Go to Cache & Mover')}</button>
                </span>
              </div>
            )}

            {showExtraHint && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-cyan-900/50 bg-cyan-950/10 px-4 py-3 text-sm">
                <p className="text-slate-300">
                  <span className="font-medium text-cyan-300">{t('Optional: a separate pool.')}</span> {tp('There is 1 empty disk left, for example for fast SSDs for VMs and Docker.', 'There are {n} empty disks left, for example for fast SSDs for VMs and Docker.', freeDisks, { n: freeDisks })}
                </p>
                <span className="flex shrink-0 gap-2">
                  <button type="button" className="rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-medium text-slate-950 hover:bg-cyan-400" onClick={() => setTab('extra')}>
                    {t('Create a separate pool')}
                  </button>
                  <button
                    type="button"
                    className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
                    onClick={() => {
                      setHintDismissed(true);
                      try {
                        localStorage.setItem('sharvara.extrapool-hint', '1');
                      } catch {
                        /* a hint that comes back is no harm */
                      }
                    }}
                  >
                    {t('Not now')}
                  </button>
                </span>
              </div>
            )}

            {tab === 'schijven' && (
              <div className="space-y-6">
                <SlotTable
                  title={t('Data disks')}
                  hint="/mnt/disk{N}"
                  slots={info.data_slots}
                  empty={t('No data disks yet. Add your first disk below — that creates the pool.')}
                  onRemove={setRemoving}
                  onReplace={setReplacing}
                />
                <AddDiskCard
                  role="data"
                  title={t('Add data disk')}
                  explain={t('Is formatted as Btrfs (zstd-friendly, checksums) and becomes part of /mnt/storage at once. Existing data on the disk is erased.')}
                  info={info}
                  onDone={refresh}
                />
                {!noPoolYet && <ImportDiskCard info={info} onDone={refresh} />}
                {/* what is left of an old RAID, LVM or swap cannot be added as it is; with a pool the wizard is gone, so it is wiped here */}
                {!noPoolYet && <WipeDisks candidates={info.candidates.filter((c) => c.wipeable)} onDone={refresh} />}

                <SlotTable
                  title={t('Parity disks')}
                  hint="/mnt/parity{1..4}"
                  slots={info.parity_slots}
                  empty={t('No parity disk yet. Without parity SnapRAID cannot run.')}
                  onRemove={setRemoving}
                />
                <ParityAdvice data={info.data_slots.length} parity={info.parity_slots.length} />
                <AddDiskCard
                  role="parity"
                  title={t('Add parity disk')}
                  explain={t('Is formatted as XFS. Must be at least as big as the biggest data disk. Each parity disk protects against one extra simultaneous failure (up to 4). You need at least as many data disks as parity disks.')}
                  info={info}
                  onDone={refresh}
                />

                {info.candidates.some((c) => !c.eligible) && (
                  <details className="rounded-2xl border border-slate-800 bg-slate-900/30 p-4 text-sm">
                    <summary className="flex cursor-pointer items-center gap-2 text-slate-400">
                      <HardDrive size={14} /> {t('Disks that are not available')}
                    </summary>
                    <ul className="mt-3 space-y-1 text-xs text-slate-500">
                      {info.candidates
                        .filter((c) => !c.eligible)
                        .map((c) => (
                          <li key={c.device}>
                            <span className="font-mono text-slate-400">{candidateLabel(c)}</span> — {c.reason}
                          </li>
                        ))}
                    </ul>
                  </details>
                )}
              </div>
            )}

            {tab === 'cache' && (
              <div className="space-y-6">
                {info.data_slots.length > 0 && (
                  <>
                    <SlotTable
                      title={t('Cache disk (write cache)')}
                      hint={t('/mnt/cache1 — outside SnapRAID')}
                      slots={info.cache_slots ?? []}
                      empty={t('No cache disk. An SSD as cache makes writing fast; the Mover moves the files to the data disks later.')}
                      onRemove={setRemoving}
                      cacheMembers={cacheStatus?.members}
                    />
                    {(info.cache_slots?.length ?? 0) === 0 && (
                    <AddDiskCard
                      role="cache"
                      title={t('Add cache disk')}
                      explain={t('Is formatted as Btrfs. All new files land on this disk first and are moved to the data disks by the Mover at night. Note: files on the cache are only protected (SnapRAID) after they have been moved and a sync has run afterwards.')}
                      info={info}
                      onDone={refresh}
                    />
                    )}
                    <CacheCard info={info} onChanged={refresh} />
                  </>
                )}
                {info.data_slots.length === 0 && (
                  <p className="text-sm text-slate-500">{t('Add a data disk first (Disks & array tab): the cache moves its files to the data disks.')}</p>
                )}

              </div>
            )}

            {tab === 'extra' && <ExtraPools />}

            {tab === 'onderhoud' && (
              <div className="space-y-6">
                <IntegrityCard info={info} />

                <MaintenanceCard />

                <SafetyThresholdsCard />

              </div>
            )}

          </>
        )}
      </div>
  );
}
