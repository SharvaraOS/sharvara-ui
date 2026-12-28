// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';
import { ConfirmActionPanel } from '@/components/ConfirmActionPanel';
import { useConfirmAction } from '@/hooks/useConfirmAction';
import * as api from '@/lib/api';
import { formatBytes } from '@/lib/format';
import { t, tp } from '@/lib/i18n';
import { fieldGrid, Hint } from '@/components/Field';
import { Section } from '@/components/Section';
import { tx } from '@/lib/i18n-react';
import { HW, VmHardware, hwDefaults } from '@/components/VmHardware';
import { VmShares } from '@/components/VmShares';
import { VmGpu } from '@/components/VmGpu';
import { VmCpuMemory, cpuMemOf, cpuMemSpec } from '@/components/VmCpuMemory';
import { VMCreateResponse, VMGPU, VMShare, VMInfoResponse, VMSpec, VMTemplate } from '@/lib/types';

const input = 'mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-cyan-500 disabled:opacity-50';
const label = 'block text-xs font-medium text-slate-400';

/** Create a VM: first pick a template (fills in safe defaults), then the details, one preview, one confirmation. */
export function VmWizard({ info, initialImport = '', onClose, onDone }: { info: VMInfoResponse; initialImport?: string; onClose: () => void; onDone: () => void }) {
  const [tpl, setTpl] = useState<VMTemplate | null>(null);
  return (
    <div id="vm-wizard" className="rounded-2xl border border-cyan-900/50 bg-cyan-950/10 p-5">
      <div className="flex items-start justify-between">
        <h2 className="text-sm font-medium text-cyan-300">{tpl ? t('Create VM: {name}', { name: tpl.label }) : t('Create VM: choose a type')}</h2>
        <button onClick={onClose} className="text-xs text-slate-500 hover:text-slate-300">{t('close')}</button>
      </div>
      {!tpl && initialImport && <p className="mt-2 text-xs text-slate-400">{t('Import of {name}: choose the type of the new VM. It sets the defaults for CPU, memory and firmware; you can change them on the next screen.', { name: initialImport })}</p>}
      {!tpl ? (
        <div className="mt-3 flex flex-wrap gap-3">
          {info.templates.map((x) => (
            <button key={x.id} onClick={() => setTpl(x)} className="w-44 rounded-xl border border-slate-700 bg-slate-900/60 p-3 text-left hover:border-cyan-600">
              <div className="text-sm font-medium text-slate-100">{x.label}</div>
              <div className="mt-1 text-xs text-slate-500">
                {`${x.cpus} CPU, ${x.memory_mib / 1024} GiB, ${x.disk_gib} GiB${x.tpm ? ', TPM 2.0' : ''}${x.uefi ? ', UEFI' : ', BIOS'}`}
              </div>
            </button>
          ))}
        </div>
      ) : (
        <WizardForm key={tpl.id} tpl={tpl} info={info} initialImport={initialImport} onBack={() => setTpl(null)} onDone={onDone} onClose={onClose} />
      )}
    </div>
  );
}

function WizardForm({ tpl, info, initialImport, onBack, onDone, onClose }: { tpl: VMTemplate; info: VMInfoResponse; initialImport: string; onBack: () => void; onDone: () => void; onClose: () => void }) {
  const [spec, setSpec] = useState<VMSpec>({
    name: tpl.label,
    template: tpl.id,
    cpus: Math.min(tpl.cpus, info.host_cpus || tpl.cpus),
    memory_mib: Math.min(tpl.memory_mib, info.host_mem_mib || tpl.memory_mib),
    disk_gib: tpl.disk_gib,
    iso: '',
    import_disk: initialImport,
    drivers_iso: '',
    autostart: false,
    start_now: true,
    storage: '',
    network: 'nat',
  });
  const set = <K extends keyof VMSpec>(k: K, v: VMSpec[K]) => setSpec((s) => ({ ...s, [k]: v }));
  const [hw, setHw] = useState<HW>(() => (initialImport && tpl.windows ? { ...hwDefaults(tpl), disk_bus: 'sata' } : hwDefaults(tpl)));
  const setH = <K extends keyof HW>(k: K, v: HW[K]) => setHw((s) => ({ ...s, [k]: v }));
  // a new VM gets one virtual CPU with the template's number of cores: Windows Home uses only one socket
  const [cm, setCm] = useState(() => cpuMemOf(spec.cpus, spec.memory_mib, { cpu_cores: spec.cpus }));
  const [shares, setShares] = useState<VMShare[]>([]);
  const [gpus, setGpus] = useState<VMGPU[]>([]);
  // a graphics card needs fixed memory
  const chooseGpus = (g: VMGPU[]) => { setGpus(g); if (g.length > 0) setCm((c) => ({ ...c, balloon: false })); };
  const { state, preview, confirm, reset } = useConfirmAction<VMCreateResponse>((dryRun, token) => api.createVM({ ...spec, ...hw, ...cpuMemSpec(cm), no_display: gpus.length > 0 && hw.no_display, gpus, shares }, dryRun, token));
  const locked = state.kind !== 'idle' && state.kind !== 'error';
  const num = (v: string) => (v === '' ? 0 : Math.max(0, parseInt(v, 10) || 0));
  const virtio = info.isos.filter((i) => /virtio/i.test(i.name));
  const importing = !!spec.import_disk;
  // An imported disk is usually from a machine that has its own drivers and boot loader: Windows without VirtIO drivers only
  // starts on SATA, so that is the starting point; the disk bus can be changed below.
  const chooseDisk = (file: string) => {
    setSpec((s) => ({ ...s, import_disk: file, iso: file ? '' : s.iso }));
    setHw((h) => ({ ...h, disk_bus: file ? (tpl.windows ? 'sata' : h.disk_bus) : hwDefaults(tpl).disk_bus }));
  };

  return (
    <div className="mt-3 space-y-4">
      <div className={fieldGrid}>
        <label className={label}>
          {t('Name')}
          <input className={input} value={spec.name} disabled={locked} onChange={(e) => set('name', e.target.value)} />
        </label>
        <div>
        <label className={label}>
          {t('Disk')}
          <select className={input} value={spec.import_disk ?? ''} disabled={locked} onChange={(e) => chooseDisk(e.target.value)}>
            <option value="">{t('New empty disk')}</option>
            {(info.disks ?? []).map((d) => (
              <option key={d.name} value={d.name}>{t('Import {name} ({size})', { name: d.name, size: formatBytes(d.size_bytes) })}</option>
            ))}
          </select>
        </label>
          <Hint>
            {tx('To use a disk image from another machine (.qcow2), copy it into {dir} through a share; it then appears here. The file itself stays as it is.', { dir: <code className="rounded bg-slate-800 px-1">{info.iso_dir}</code> })}
          </Hint>
        </div>
        {!importing && (
          <label className={label}>
            {t('Vdisk (GiB, sparse: only takes space when the VM writes)')}
            <input className={input} type="number" min={1} value={spec.disk_gib || ''} disabled={locked} onChange={(e) => set('disk_gib', num(e.target.value))} />
          </label>
        )}
        <div>
        <label className={label}>
          {t('Network')}
          <select className={input} value={spec.network ?? 'nat'} disabled={locked} onChange={(e) => set('network', e.target.value)}>
            <option value="nat">{t('NAT (the VM reaches the network, but is not directly reachable from it)')}</option>
            {(info.bridges ?? []).map((b) => (
              <option key={b} value={`bridge:${b}`}>{t('Bridge {name} (own IP address on the network of the NAS)', { name: b })}</option>
            ))}
          </select>
        </label>
        {(info.bridges ?? []).length === 0 && <Hint>{t('For its own IP address: turn on the bridge for virtual machines under Settings → Network.')}</Hint>}
        </div>
        {(info.storages?.length ?? 0) > 1 && (
          <div>
          <label className={label}>
            {t('Storage of the vdisk')}
            <select className={input} value={spec.storage ?? ''} disabled={locked} onChange={(e) => set('storage', e.target.value)}>
              {info.storages!.map((st) => (
                <option key={st.name} value={st.name}>{t('{label} — {free} free', { label: st.label, free: formatBytes(st.free_bytes) })}</option>
              ))}
            </select>
          </label>
            <Hint>
              {spec.storage ? t('An extra pool falls outside SnapRAID: the vdisk is only protected by the redundancy of that pool (and snapshots). Fast SSDs are what it is meant for.') : t('On the main pool parity only protects the vdisk after a sync, and a VM changes its vdisk constantly. An extra pool (Btrfs, fast) is better suited: create one under Storage → Extra pools.')}
            </Hint>
          </div>
        )}
        {!importing && (
          <label className={label}>
            {t('Installation ISO')}
            <select className={input} value={spec.iso} disabled={locked} onChange={(e) => set('iso', e.target.value)}>
              <option value="">{t('— none —')}</option>
              {info.isos.map((i) => (
                <option key={i.name} value={i.name}>{i.name} ({formatBytes(i.size_bytes)})</option>
              ))}
            </select>
          </label>
        )}
        {tpl.drivers_iso && (
          <label className={label}>
            {t('VirtIO drivers ISO (otherwise Windows does not see the disk)')}
            <select className={input} value={spec.drivers_iso} disabled={locked} onChange={(e) => set('drivers_iso', e.target.value)}>
              <option value="">{t('— none —')}</option>
              {(virtio.length ? virtio : info.isos).map((i) => (
                <option key={i.name} value={i.name}>{i.name}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      {importing && (
        <div className="rounded-lg border border-amber-900/50 bg-amber-950/20 p-3 text-xs text-amber-200">
          <p>{t('The disk of the image is converted to a new vdisk of the same size. A few things do not come along:')}</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            <li>{t('The firmware settings (UEFI boot entries). If the VM drops to the UEFI shell, choose the same firmware as the old machine under hardware; a boot loader that was only registered in UEFI has to be started by hand once (in the shell: fs0: and then the path of the loader).')}</li>
            <li>{t('The network card gets a new MAC address: set a fixed IP address again.')}</li>
            {tpl.windows && <li>{t('Windows without VirtIO drivers only starts on the disk bus SATA (already chosen); install the drivers and switch to VirtIO later.')}</li>}
          </ul>
        </div>
      )}
      {!importing && info.isos.length === 0 && (
        <p className="text-xs text-slate-500">{tx('No ISOs found. Upload one with the “ISO files” card at the bottom of this page (it goes into {dir}) or put them there yourself via a share.', { dir: <code className="rounded bg-slate-800 px-1">{info.iso_dir}</code> })}</p>
      )}
      <VmCpuMemory v={cm} onChange={setCm} mode={hw.cpu_mode} cpuSet={hw.cpu_set} onMode={(m) => setH('cpu_mode', m)} onCpuSet={(c) => setH('cpu_set', c)} disabled={locked} windows={tpl.windows} gpu={gpus.length > 0} hostCpus={info.host_cpus} hostMemMiB={info.host_mem_mib} hostOnline={info.host_online_cpus ?? ''} />
      <Section title="GPU" summary={gpus.length ? t('{n} selected', { n: gpus.length }) : t('none')} defaultOpen={gpus.length > 0}>
        <VmGpu cards={info.gpus ?? []} chosen={gpus} onChosen={chooseGpus} hideKvm={hw.hide_kvm} noDisplay={hw.no_display} onHideKvm={(v) => setH('hide_kvm', v)} onNoDisplay={(v) => setH('no_display', v)} disabled={locked} />
      </Section>
      <Section title={t('Shared folders')} summary={shares.length ? String(shares.length) : t('none')} defaultOpen={shares.length > 0}>
        <VmShares shares={shares} onChange={setShares} disabled={locked} storages={info.storages ?? []} />
      </Section>
      <VmHardware tpl={tpl} v={hw} set={setH} disabled={locked} editing={false} />
      <div className="flex flex-wrap gap-5 text-sm text-slate-300">
        <label className="flex items-center gap-2"><input type="checkbox" checked={spec.autostart} disabled={locked} onChange={(e) => set('autostart', e.target.checked)} /> {t('Start automatically at boot')}</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={spec.start_now} disabled={locked} onChange={(e) => set('start_now', e.target.checked)} /> {t('Start after creation')}</label>
      </div>
      <p className="text-xs text-slate-500">
        {spec.network?.startsWith('bridge:') ? t('Network: the VM gets its own IP address from your router, just like the NAS itself.') : t('Network: NAT via libvirt (the VM reaches the network, but is not directly reachable from it).')}{' '}
        {spec.storage ? t('The vdisk is on extra pool {name}, in {path}.', { name: spec.storage, path: `/mnt/pools/${spec.storage}/domains` }) : t('The vdisk is on the pool, in {path}.', { path: info.domains_dir })}
      </p>
      {(state.kind === 'idle' || state.kind === 'error') && (
        <div className="flex gap-2">
          <button onClick={onBack} className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800">{t('Back')}</button>
          <button onClick={() => void preview()} className="rounded-lg bg-cyan-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-cyan-400">{t('Show preview')}</button>
        </div>
      )}
      <ConfirmActionPanel
        state={state}
        onConfirm={(p) => void confirm(p).then(onDone)}
        onReset={() => { reset(); onClose(); onDone(); }}
        confirmButtonLabel={importing ? t('Start import') : t('Create VM')}
        renderResult={(res) => res.import_id ? (
          <p className="mt-1 text-emerald-400">{t('The import has started. Follow the progress at the top of this page; the VM appears when the disk is ready.')}</p>
        ) : (
          <p className="mt-1 text-emerald-400">
            {res.started ? t('VM {slug} has been created and started.', { slug: res.slug }) : t('VM {slug} has been created.', { slug: res.slug })}
            {res.output.includes('starting failed') && <span className="text-amber-400"> {t('Starting failed: {reason}', { reason: res.output.split('starting failed:')[1]?.trim() ?? '' })}</span>}
          </p>
        )}
      />
    </div>
  );
}
