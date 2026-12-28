// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';
import { Loader2, MonitorPlay } from 'lucide-react';
import { AdminChannelGate } from '@/components/AdminChannelGate';
import { ConfirmActionPanel } from '@/components/ConfirmActionPanel';
import { StatCard } from '@/components/StatCard';
import { IsoUploadCard } from '@/components/IsoUpload';
import { VmEditPanel } from '@/components/VmEdit';
import { VmWizard } from '@/components/VmWizard';
import { VmImports } from '@/components/VmImports';
import { DiskImagesCard } from '@/components/VmDiskImages';
import { useConfirmAction } from '@/hooks/useConfirmAction';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { formatBytes } from '@/lib/format';
import { ApiError } from '@/lib/api';
import { t } from '@/lib/i18n';
import { VMControlResponse, VMInfo, VMInfoResponse } from '@/lib/types';
import { AlertTriangle } from 'lucide-react';
import { Help } from '@/components/Help';

const btn = 'rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-40';

function StateDot({ state }: { state: string }) {
  const on = state === 'running';
  const color = on ? 'bg-emerald-500' : state === 'paused' ? 'bg-amber-500' : 'bg-red-600';
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-slate-300">
      <span className={`h-2 w-2 rounded-full ${color}`} />
      {on ? t('running') : state === 'shut off' ? t('off') : state || t('unknown')}
    </span>
  );
}

function ForceStop({ vm, onClose }: { vm: VMInfo; onClose: () => void }) {
  const { state, preview, confirm, reset } = useConfirmAction<VMControlResponse>((d, tok) => api.controlVM(vm.slug, 'destroy', d, tok));
  return (
    <div className="mt-2 rounded-lg border border-amber-900/50 bg-amber-950/10 p-3">
      {state.kind === 'idle' && <button className={btn} onClick={() => void preview()}>{t('Show preview: force stop')}</button>}
      <ConfirmActionPanel state={state} onConfirm={(p) => void confirm(p)} onReset={() => { reset(); onClose(); }} confirmButtonLabel={t('Force stop')} renderResult={() => <p className="text-emerald-400">{t('VM stopped.')}</p>} />
    </div>
  );
}

function DeleteVm({ vm, onClose }: { vm: VMInfo; onClose: () => void }) {
  const [disks, setDisks] = useState(false);
  const [typed, setTyped] = useState('');
  const { state, preview, confirm, reset } = useConfirmAction<VMControlResponse>((d, tok) => api.deleteVM(vm.slug, disks, typed, d, tok));
  const started = state.kind !== 'idle' && state.kind !== 'error';
  return (
    <div className="mt-2 rounded-lg border border-red-900/50 bg-red-950/10 p-3">
      <label className="flex items-center gap-2 text-xs text-slate-300">
        <input type="checkbox" checked={disks} disabled={started} onChange={(e) => setDisks(e.target.checked)} />
        {t('Also erase the vdisks (irreversible)')}
      </label>
      {disks && (
        <label className="mt-2 block text-xs text-slate-400">
          {t('Type the name of the VM ({name}) to confirm', { name: vm.name })}
          <input value={typed} onChange={(e) => setTyped(e.target.value)} className="mt-1 block w-64 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100" />
        </label>
      )}
      {state.kind === 'idle' && <button className={`${btn} mt-2`} onClick={() => void preview()}>{t('Show preview: remove')}</button>}
      <ConfirmActionPanel state={state} onConfirm={(p) => void confirm(p)} onReset={() => { reset(); onClose(); }} confirmButtonLabel={t('Remove')} renderResult={(r) => <p className="text-emerald-400">{r.message}</p>} />
    </div>
  );
}

function VmRow({ vm, info, onChanged }: { vm: VMInfo; info: VMInfoResponse; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [panel, setPanel] = useState<'' | 'force' | 'delete' | 'edit'>('');
  const running = vm.state === 'running';

  async function act(action: api.VMAction) {
    setBusy(true);
    setMsg('');
    try {
      const r = await api.controlVM(vm.slug, action);
      setMsg('message' in r ? r.message : '');
    } catch (err) {
      setMsg(err instanceof ApiError ? err.detail || err.code : t('Failed'));
    } finally {
      setBusy(false);
      onChanged();
    }
  }

  // The token is valid for 60 s and the console opens in its own tab. The tab must be opened before the
  // await, otherwise the browser blocks the pop-up.
  async function openConsole() {
    setMsg('');
    const w = window.open('', '_blank');
    try {
      const r = await api.getVMConsole(vm.slug);
      const url = `/console/?token=${r.token}&name=${encodeURIComponent(vm.name)}`;
      if (w) w.location.href = url;
      else setMsg(t('The browser blocked the new tab. Allow pop-ups for this address.'));
    } catch (err) {
      w?.close();
      setMsg(err instanceof ApiError ? err.detail || err.code : t('Opening the console failed'));
    }
  }

  return (
    <div className="border-t border-slate-800/70 py-3 first:border-t-0">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <div className="min-w-48 flex-1">
          <div className="text-sm font-medium text-slate-100">{vm.name}</div>
          <StateDot state={vm.state} />
        </div>
        <div className="text-xs text-slate-400">{`${vm.cpus} CPU · ${vm.memory_mib} MiB`}</div>
        <label className="flex items-center gap-1.5 text-xs text-slate-400">
          <input type="checkbox" checked={vm.autostart} disabled={busy} onChange={(e) => void act(e.target.checked ? 'autostart_on' : 'autostart_off')} />
          {t('autostart')}
        </label>
        <div className="flex flex-wrap gap-1.5">
          {!running && <button className={btn} disabled={busy} onClick={() => void act('start')}>{t('Start')}</button>}
          {running && <button className={btn} onClick={() => void openConsole()}>{t('Console')}</button>}
          {running && <button className={btn} disabled={busy} onClick={() => void act('shutdown')}>{t('Shut down')}</button>}
          {running && <button className={btn} disabled={busy} onClick={() => void act('reboot')}>{t('Restart')}</button>}
          {running && <button className={btn} disabled={busy} onClick={() => setPanel(panel === 'force' ? '' : 'force')}>{t('Force stop')}</button>}
          <button
            className={btn}
            disabled={busy || running || !vm.editable}
            title={!vm.editable ? t('This VM was not created by Sharvara and cannot be changed here') : running ? t('Shut the VM down first: hardware can only be changed while it is off') : ''}
            onClick={() => setPanel(panel === 'edit' ? '' : 'edit')}
          >
            {t('Edit')}
          </button>
          <button className={btn} disabled={busy} onClick={() => setPanel(panel === 'delete' ? '' : 'delete')}>{t('Remove')}</button>
        </div>
      </div>
      {msg && <p className="mt-1 text-xs text-slate-400">{msg}</p>}
      {panel === 'force' && <ForceStop vm={vm} onClose={() => { setPanel(''); onChanged(); }} />}
      {panel === 'edit' && vm.spec && <VmEditPanel key={vm.slug} vm={vm} info={info} onClose={() => setPanel('')} onDone={onChanged} />}
      {panel === 'delete' && <DeleteVm key={vm.slug} vm={vm} onClose={() => { setPanel(''); onChanged(); }} />}
    </div>
  );
}

export default function VmsPage() {
  const { data: info, loading, error, refresh } = usePolling(api.getVMs, 5_000, []);
  const [adding, setAdding] = useState(false);
  const [importFile, setImportFile] = useState('');
  // Where do the vdisks live? On the data disks they have no mirror and make every SnapRAID sync fail while a VM runs.
  const { data: cache } = usePolling(api.getCacheStatus, 30_000, []);
  const vdisks = cache?.pins?.find((p) => p.folder === 'domains');
  const running = info?.vms.filter((v) => v.state === 'running').length ?? 0;

  return (
    <AdminChannelGate>
      <div className="space-y-6">
        <Help className="text-sm text-slate-500">
          {t('Virtual machines run on the NAS itself (KVM). Choose a type, adjust CPU, memory and disk and start the VM. The vdisks are on the pool; the Mover never moves a running VM.')}
        </Help>
        {loading && !info && (
          <div className="flex items-center gap-2 text-sm text-cyan-400"><Loader2 size={15} className="animate-spin" /> {t('Loading…')}</div>
        )}
        {error && !info && <div className="rounded-lg border border-red-900/50 bg-red-950/20 p-4 text-sm text-red-300">{t('Cannot fetch the VMs: {message}', { message: error.message })}</div>}
        {info && (
          <>
            {!info.available && <div className="rounded-lg border border-amber-900/50 bg-amber-950/20 p-4 text-sm text-amber-300">{info.problem}</div>}
            {vdisks && vdisks.array_bytes > 0 && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-900/50 bg-amber-950/20 p-3 text-xs text-amber-300">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                <span>
                  {t('{size} of VM disks is on the data disks: without mirror', { size: formatBytes(vdisks.array_bytes) })}
                  {vdisks.excluded ? ` ${t('and without parity (excluded from SnapRAID)')}` : `, ${t('and a running VM makes every SnapRAID sync fail')}`}. {t('Pin them to a mirrored cache under Storage.')}
                </span>
              </div>
            )}
            <VmImports jobs={info.imports ?? []} onChanged={refresh} />
            {adding && <VmWizard key={importFile} info={info} initialImport={importFile} onClose={() => { setAdding(false); setImportFile(''); }} onDone={refresh} />}
            <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
              <div className="space-y-6">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <StatCard icon={MonitorPlay} label={t('Virtual machines')} value={String(info.vms.length)} subtext={t('{n} running', { n: running })} accent="cyan" />
                <StatCard icon={MonitorPlay} label={t('Host')} value={`${info.host_cpus} CPU`} subtext={t('{n} GiB memory', { n: Math.round(info.host_mem_mib / 1024 * 10) / 10 })} accent="blue" />
                <StatCard icon={MonitorPlay} label={t('Storage')} value={info.pool_ready ? t('Pool mounted') : t('Pool not mounted')} subtext={info.domains_dir} accent={info.pool_ready ? 'emerald' : 'amber'} />
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
                <div className="mb-2 flex items-center justify-between">
                  <h2 className="text-sm font-medium text-slate-200">{t('Virtual machines')}</h2>
                  <button disabled={!info.available || !info.pool_ready || adding} onClick={() => { setImportFile(''); setAdding(true); }} className="rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-medium text-slate-950 hover:bg-cyan-400 disabled:opacity-40">
                    {t('Add VM')}
                  </button>
                </div>
                {info.vms.length === 0 ? (
                  <p className="text-sm text-slate-500">{t('No virtual machines yet.')}</p>
                ) : (
                  info.vms.map((v) => <VmRow key={v.slug} vm={v} info={info} onChanged={refresh} />)
                )}
              </div>
              </div>
              <div className="space-y-6">
            <IsoUploadCard info={info} onChanged={refresh} />
            <DiskImagesCard info={info} disabled={!info.available || !info.pool_ready} onImport={(name) => { setImportFile(name); setAdding(true); setTimeout(() => document.getElementById('vm-wizard')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150); }} />
              </div>
            </div>
          </>
        )}
      </div>
    </AdminChannelGate>
  );
}
