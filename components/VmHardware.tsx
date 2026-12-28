// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import type { ReactNode } from 'react';
import { t } from '@/lib/i18n';
import { Field, fieldGrid, fieldInput } from '@/components/Field';
import { Help } from '@/components/Help';
import { Section } from '@/components/Section';
import type { VMHardware, VMTemplate } from '@/lib/types';

// Hardware settings of a VM, shared by the wizard and the edit panel. The form always holds the EFFECTIVE value
// of every setting (what the VM gets), never an empty "default": the server folds values equal to the template's back to
// "default", so there is nothing ambiguous to send and "back to default" is just picking the default again.

export type HW = Required<Pick<VMHardware, 'cpu_mode' | 'cpu_set' | 'machine' | 'firmware' | 'secure_boot' | 'tpm' | 'video' | 'disk_bus' | 'disk_cache' | 'no_discard' | 'hide_kvm' | 'no_display' | 'copy_on_write'>>;

/** What a template gives when nothing is overridden. */
export function hwDefaults(tpl: VMTemplate): HW {
  return {
    cpu_mode: 'host-passthrough',
    cpu_set: '',
    machine: tpl.machine,
    firmware: tpl.uefi ? 'uefi' : 'bios',
    secure_boot: false,
    tpm: tpl.tpm ? 'on' : 'off',
    video: tpl.windows ? 'vga' : 'virtio',
    disk_bus: 'virtio',
    disk_cache: 'writeback',
    no_discard: false,
    hide_kvm: false,
    no_display: false,
    copy_on_write: 'auto',
  };
}

/** The effective values of an existing VM: the template's defaults with its own overrides on top. */
export function hwOf(tpl: VMTemplate, sp: VMHardware): HW {
  const d = hwDefaults(tpl);
  return {
    cpu_mode: sp.cpu_mode || d.cpu_mode,
    cpu_set: sp.cpu_set ?? '',
    machine: sp.machine || d.machine,
    firmware: sp.firmware || d.firmware,
    secure_boot: sp.secure_boot ?? false,
    tpm: sp.tpm || d.tpm,
    video: sp.video || d.video,
    disk_bus: sp.disk_bus || d.disk_bus,
    disk_cache: sp.disk_cache || d.disk_cache,
    no_discard: sp.no_discard ?? false,
    hide_kvm: sp.hide_kvm ?? false,
    no_display: sp.no_display ?? false,
    copy_on_write: sp.copy_on_write || d.copy_on_write,
  };
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</div>
      <div className={`mt-1 ${fieldGrid}`}>{children}</div>
    </div>
  );
}

export function VmHardware({
  tpl,
  v,
  set,
  disabled,
  editing,
}: {
  tpl: VMTemplate;
  v: HW;
  set: <K extends keyof HW>(k: K, val: HW[K]) => void;
  disabled: boolean;
  /** an existing VM: machine, firmware and Secure Boot are fixed at creation */
  editing: boolean;
}) {
  const fixed = disabled || editing;
  const d = hwDefaults(tpl);
  // some settings are shown in their own blocks (VmCpuMemory, VmGpu), so they do not count here
  const elsewhere: (keyof HW)[] = ['cpu_mode', 'cpu_set', 'hide_kvm', 'no_display'];
  const changed = (Object.keys(d) as (keyof HW)[]).filter((k) => !elsewhere.includes(k) && v[k] !== d[k]).length;
  return (
    <Section title={t('Advanced hardware')} defaultOpen={changed > 0} summary={changed > 0 ? <span className="rounded-full bg-cyan-500/10 px-2 py-0.5 text-cyan-400">{t('{n} different from the template', { n: changed })}</span> : t('as in the template')}>
      <div className="space-y-4">
        <Group title={t('Booting and security')}>
          <Field label={t('Machine type')}>
            <select className={fieldInput()} value={v.machine} disabled={fixed} onChange={(e) => set('machine', e.target.value)}>
              <option value="q35">{t('q35 (modern, default for UEFI)')}</option>
              <option value="pc">{t('pc / i440fx (old, for older systems)')}</option>
            </select>
          </Field>
          <Field label="Firmware">
            <select className={fieldInput()} value={v.firmware} disabled={fixed} onChange={(e) => set('firmware', e.target.value)}>
              <option value="uefi">UEFI</option>
              <option value="bios">{t('BIOS (old)')}</option>
            </select>
          </Field>
          <Field label="TPM 2.0" hint={editing && v.tpm === 'off' && tpl.tpm ? t('Turning it off makes what is protected by the TPM (like BitLocker) unreadable without a recovery key.') : undefined}>
            <select className={fieldInput()} value={v.tpm} disabled={disabled} onChange={(e) => set('tpm', e.target.value)}>
              <option value="on">{t('On (software TPM; Windows 11 requires this)')}</option>
              <option value="off">{t('Off')}</option>
            </select>
          </Field>
          <div className="col-span-full">
            <label className="flex items-start gap-2 text-sm text-slate-200">
              <input type="checkbox" className="mt-1" checked={v.secure_boot} disabled={fixed || v.firmware !== 'uefi' || v.machine !== 'q35'} onChange={(e) => set('secure_boot', e.target.checked)} />
              {t('Secure Boot (with the Microsoft keys)')}
            </label>
            <Help className="ml-6 text-xs text-slate-500">{t('Only with UEFI and q35. Without this the firmware is ready for Secure Boot, but it is not enforced.')}</Help>
          </div>
          {editing && <p className="col-span-full text-xs text-slate-500">{t('Machine type, firmware and Secure Boot are fixed after creation: an installed system no longer boots with them if they change. Create a new VM for that.')}</p>}
        </Group>

        <Group title={t('Display')}>
          <Field label={t('Graphics card')}>
            <select className={fieldInput()} value={v.video} disabled={disabled} onChange={(e) => set('video', e.target.value)}>
              <option value="virtio">{t('virtio (fast; Windows needs the driver)')}</option>
              <option value="vga">{t('VGA (works everywhere)')}</option>
            </select>
          </Field>
        </Group>

        <Group title={t('Disks (all vdisks of this VM)')}>
          <Field label={t('Disk bus')} hint={editing ? t('An installed Windows does not boot if the bus changes without the right driver (INACCESSIBLE_BOOT_DEVICE).') : undefined}>
            <select className={fieldInput()} value={v.disk_bus} disabled={disabled} onChange={(e) => set('disk_bus', e.target.value)}>
              <option value="virtio">{t('virtio (fast; Windows needs the driver)')}</option>
              <option value="sata">{t('SATA (works without extra drivers, slower)')}</option>
            </select>
          </Field>
          <Field label={t('Cache')}>
            <select className={fieldInput()} value={v.disk_cache} disabled={disabled} onChange={(e) => set('disk_cache', e.target.value)}>
              <option value="writeback">{t('writeback (fast, default)')}</option>
              <option value="none">{t('none (bypasses the cache of the NAS)')}</option>
              <option value="writethrough">{t('writethrough (safer on power loss, slower)')}</option>
            </select>
          </Field>
          <Field
            label={t('Copy-on-write')}
            hint={editing ? t('Fixed after creation: the vdisk is already written the old way.') : v.copy_on_write === 'off' ? t('Without copy-on-write there are no checksums for this vdisk: on a mirror a scrub cannot tell which copy is right after a crash. Faster and no fragmentation.') : v.copy_on_write === 'on' ? t('With copy-on-write a damaged copy on a mirror is repaired from the other one, but a vdisk that is written a lot fragments and gets slower.') : undefined}
          >
            <select className={fieldInput()} value={v.copy_on_write} disabled={fixed} onChange={(e) => set('copy_on_write', e.target.value)}>
              <option value="auto">{t('Automatic (off, except on a mirror)')}</option>
              <option value="on">{t('On (checksums, can be repaired)')}</option>
              <option value="off">{t('Off (faster, no checksums)')}</option>
            </select>
          </Field>
          <div className="col-span-full">
            <label className="flex items-start gap-2 text-sm text-slate-200">
              <input type="checkbox" className="mt-1" checked={!v.no_discard} disabled={disabled} onChange={(e) => set('no_discard', !e.target.checked)} />
              {t('Pass on TRIM / discard')}
            </label>
            <Help className="ml-6 text-xs text-slate-500">{t('On: space the VM frees becomes free on the pool. Off: the vdisk keeps growing.')}</Help>
          </div>
        </Group>
      </div>
    </Section>
  );
}
