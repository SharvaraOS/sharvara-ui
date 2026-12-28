// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';
import { ConfirmActionPanel } from '@/components/ConfirmActionPanel';
import { useConfirmAction } from '@/hooks/useConfirmAction';
import * as api from '@/lib/api';
import { formatBytes } from '@/lib/format';
import { fieldGrid, Hint } from '@/components/Field';
import { Section } from '@/components/Section';
import { t, tp } from '@/lib/i18n';
import { HW, VmHardware, hwOf } from '@/components/VmHardware';
import { VmShares } from '@/components/VmShares';
import { VmGpu } from '@/components/VmGpu';
import { VmCpuMemory, cpuMemOf, cpuMemSpec } from '@/components/VmCpuMemory';
import { VMGPU, VMShare, VMEdit, VMEditResponse, VMInfo, VMInfoResponse } from '@/lib/types';

// The most vdisks a VM can have, the first included: keep equal to MaxDisks in backend/internal/vm/vm.go.
const MAX_VDISKS = 16;
const input = 'mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-cyan-500 disabled:opacity-50';
const label = 'block text-xs font-medium text-slate-400';

/** Change the hardware of a powered-off VM: one form, one preview, one confirmation. */
export function VmEditPanel({ vm, info, onClose, onDone }: { vm: VMInfo; info: VMInfoResponse; onClose: () => void; onDone: () => void }) {
  const sp = vm.spec!;
  const windows = info.templates.find((x) => x.id === vm.template)?.drivers_iso ?? false;
  const [ed, setEd] = useState<VMEdit>({
    name: sp.name,
    cpus: sp.cpus,
    memory_mib: sp.memory_mib,
    iso: sp.iso,
    drivers_iso: sp.drivers_iso,
    disk_gib: vm.disk_gib,
    net_model: sp.net_model || 'virtio',
    mac: sp.mac ?? '',
    network: sp.network || 'nat',
    shares: [],
    add_disks: [],
    remove_disks: [],
    delete_removed: false,
  });
  const tplOf = info.templates.find((x) => x.id === vm.template);
  const [hw, setHw] = useState<HW | null>(() => (tplOf ? hwOf(tplOf, sp) : null));
  const setH = <K extends keyof HW>(k: K, v: HW[K]) => setHw((s) => (s ? { ...s, [k]: v } : s));
  const [shares, setShares] = useState<VMShare[]>(() => sp.shares ?? []);
  const [cm, setCm] = useState(() => cpuMemOf(sp.cpus, sp.memory_mib, sp));
  const [gpus, setGpus] = useState<VMGPU[]>(() => sp.gpus ?? []);
  // a graphics card needs fixed memory
  const chooseGpus = (g: VMGPU[]) => { setGpus(g); if (g.length > 0) setCm((c) => ({ ...c, balloon: false })); };
  const [newDisk, setNewDisk] = useState('');
  const [typed, setTyped] = useState('');
  const set = <K extends keyof VMEdit>(k: K, v: VMEdit[K]) => setEd((s) => ({ ...s, [k]: v }));
  const extras = sp.extra_disks ?? [];
  const { state, preview, confirm, reset } = useConfirmAction<VMEditResponse>((dryRun, token) => api.editVM(vm.slug, { ...ed, ...(hw ?? {}), ...cpuMemSpec(cm), no_display: gpus.length > 0 && !!hw?.no_display, gpus, shares }, typed, dryRun, token));
  const started = state.kind !== 'idle' && state.kind !== 'error';
  const num = (v: string) => (v === '' ? 0 : Math.max(0, parseInt(v, 10) || 0));
  const needName = ed.delete_removed && ed.remove_disks.length > 0;
  const diskCount = 1 + extras.length - ed.remove_disks.length + ed.add_disks.length;
  const isoOptions = (sel: string) => {
    const names = info.isos.map((i) => i.name);
    // an ISO that is currently inserted but is no longer in the folder stays visible, otherwise it looks like "none"
    return sel && !names.includes(sel) ? [...info.isos, { name: sel, size_bytes: 0 }] : info.isos;
  };

  return (
    <div className="mt-2 rounded-lg border border-cyan-900/50 bg-cyan-950/10 p-4">
      <div className={fieldGrid}>
        <label className={label}>
          {t('Name')}
          <input className={input} value={ed.name} disabled={started} onChange={(e) => set('name', e.target.value)} />
        </label>
        <label className={label}>
          {t('Vdisk 1 (GiB; can only be enlarged)')}
          <input className={input} type="number" min={vm.disk_gib} value={ed.disk_gib || ''} disabled={started} onChange={(e) => set('disk_gib', num(e.target.value))} />
        </label>
        <label className={label}>
          {t('Installation ISO')}
          <select className={input} value={ed.iso} disabled={started} onChange={(e) => set('iso', e.target.value)}>
            <option value="">{t('— none (ejected) —')}</option>
            {isoOptions(ed.iso).map((i) => (
              <option key={i.name} value={i.name}>{i.name}{i.size_bytes ? ` (${formatBytes(i.size_bytes)})` : ''}</option>
            ))}
          </select>
        </label>
        {windows && (
          <label className={label}>
            {t('VirtIO drivers ISO')}
            <select className={input} value={ed.drivers_iso} disabled={started} onChange={(e) => set('drivers_iso', e.target.value)}>
              <option value="">{t('— none —')}</option>
              {isoOptions(ed.drivers_iso).map((i) => (
                <option key={i.name} value={i.name}>{i.name}</option>
              ))}
            </select>
          </label>
        )}
        <label className={label}>
          {t('Network card')}
          <select className={input} value={ed.net_model} disabled={started} onChange={(e) => set('net_model', e.target.value)}>
            <option value="virtio">{t('virtio (fast; Windows needs the drivers ISO)')}</option>
            <option value="e1000e">{t('e1000e (works without extra drivers)')}</option>
            <option value="rtl8139">{t('rtl8139 (old systems)')}</option>
          </select>
        </label>
        <div>
        <label className={label}>
          {t('Network')}
          <select className={input} value={ed.network} disabled={started} onChange={(e) => set('network', e.target.value)}>
            <option value="nat">{t('NAT (the VM reaches the network, but is not directly reachable from it)')}</option>
            {(info.bridges ?? []).map((b) => (
              <option key={b} value={`bridge:${b}`}>{t('Bridge {name} (own IP address on the network of the NAS)', { name: b })}</option>
            ))}
          </select>
        </label>
        {(info.bridges ?? []).length === 0 && <Hint>{t('For its own IP address: turn on the bridge for virtual machines under Settings → Network.')}</Hint>}
        </div>
        <label className={label}>
          {t('MAC address (52:54:00:xx:xx:xx)')}
          <input className={`${input} font-mono`} value={ed.mac} disabled={started} onChange={(e) => set('mac', e.target.value)} />
        </label>
      </div>

      {tplOf && hw && (
        <div className="mt-4">
          <VmCpuMemory v={cm} onChange={setCm} mode={hw.cpu_mode} cpuSet={hw.cpu_set} onMode={(m) => setH('cpu_mode', m)} onCpuSet={(c) => setH('cpu_set', c)} disabled={started} windows={tplOf.windows} gpu={gpus.length > 0} hostCpus={info.host_cpus} hostMemMiB={info.host_mem_mib} hostOnline={info.host_online_cpus ?? ''} />
        </div>
      )}

      {hw && (
        <div className="mt-4">
          <Section title="GPU" summary={gpus.length ? t('{n} selected', { n: gpus.length }) : t('none')} defaultOpen={gpus.length > 0}>
            <VmGpu cards={info.gpus ?? []} chosen={gpus} onChosen={chooseGpus} hideKvm={hw.hide_kvm} noDisplay={hw.no_display} onHideKvm={(v) => setH('hide_kvm', v)} onNoDisplay={(v) => setH('no_display', v)} disabled={started} />
          </Section>
        </div>
      )}

      <div className="mt-4">
          <Section title={t('Shared folders')} summary={shares.length ? String(shares.length) : t('none')} defaultOpen={shares.length > 0}>
          <VmShares shares={shares} onChange={setShares} disabled={started} storages={info.storages ?? []} />
          </Section>
      </div>
      {tplOf && hw && (
        <div className="mt-4">
          <VmHardware tpl={tplOf} v={hw} set={setH} disabled={started} editing />
        </div>
      )}

      <div className="mt-4">
        <div className="text-xs font-medium text-slate-400">{t('Extra vdisks')}</div>
        {extras.length === 0 && ed.add_disks.length === 0 && <p className="mt-1 text-xs text-slate-500">{t('No extra vdisks.')}</p>}
        {extras.map((d) => {
          const gone = ed.remove_disks.includes(d.n);
          return (
            <label key={d.n} className="mt-1 flex items-center gap-2 text-sm text-slate-300">
              <input type="checkbox" disabled={started} checked={gone} onChange={(e) => set('remove_disks', e.target.checked ? [...ed.remove_disks, d.n] : ed.remove_disks.filter((x) => x !== d.n))} />
              <span className={gone ? 'line-through text-slate-500' : ''}>{t('vdisk {n}: {size} GiB', { n: d.n, size: d.gib })}</span>
              {gone && <span className="text-xs text-amber-400">{t('will be detached')}</span>}
            </label>
          );
        })}
        {ed.add_disks.map((g, i) => (
          <div key={i} className="mt-1 flex items-center gap-2 text-sm text-emerald-300">
            {t('new: {n} GiB', { n: g })}
            <button disabled={started} className="text-xs text-slate-500 hover:text-slate-300" onClick={() => set('add_disks', ed.add_disks.filter((_, j) => j !== i))}>{t('remove')}</button>
          </div>
        ))}
        <div className="mt-2 flex items-center gap-2">
          <input className="w-28 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100" type="number" min={1} placeholder={t('GiB')} value={newDisk} disabled={started} onChange={(e) => setNewDisk(e.target.value)} />
          <button
            disabled={started || !num(newDisk) || diskCount >= MAX_VDISKS}
            onClick={() => { set('add_disks', [...ed.add_disks, num(newDisk)]); setNewDisk(''); }}
            className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-40"
          >
            {t('Add vdisk')}
          </button>
          {diskCount >= MAX_VDISKS && <span className="text-xs text-slate-500">{t('at most {n} vdisks', { n: MAX_VDISKS })}</span>}
        </div>
        {ed.remove_disks.length > 0 && (
          <div className="mt-3">
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input type="checkbox" checked={ed.delete_removed} disabled={started} onChange={(e) => set('delete_removed', e.target.checked)} />
              {t('Also erase the files of detached vdisks (irreversible)')}
            </label>
            {needName && (
              <label className="mt-2 block text-xs text-slate-400">
                {t('Type the name of the VM ({name}) to confirm', { name: vm.name })}
                <input value={typed} disabled={started} onChange={(e) => setTyped(e.target.value)} className="mt-1 block w-64 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100" />
              </label>
            )}
          </div>
        )}
      </div>

      {(state.kind === 'idle' || state.kind === 'error') && (
        <div className="mt-4 flex gap-2">
          <button onClick={onClose} className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800">{t('Cancel')}</button>
          <button onClick={() => void preview()} className="rounded-lg bg-cyan-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-cyan-400">{t('Show preview')}</button>
        </div>
      )}
      <ConfirmActionPanel
        state={state}
        onConfirm={(p) => void confirm(p).then(onDone)}
        onReset={() => { reset(); onClose(); onDone(); }}
        confirmButtonLabel={t('Apply changes')}
        renderResult={(res) => (
          <div className="mt-1 text-emerald-400">
            <p>{res.message}.</p>
            {res.changes.length > 0 && (
              <ul className="mt-1 list-disc pl-5 text-xs text-slate-400">
                {res.changes.map((c) => <li key={c}>{c}</li>)}
              </ul>
            )}
          </div>
        )}
      />
    </div>
  );
}
