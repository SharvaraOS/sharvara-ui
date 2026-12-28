// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { t } from '@/lib/i18n';
import { Field, Hint, fieldInput } from '@/components/Field';
import type { VMHardware } from '@/lib/types';

// CPUs and memory of a VM, shared by the wizard and the edit panel: sockets, cores and threads, the CPU
// mode, and fixed or balloon memory. The server stores the total number of CPUs; the sockets follow from it.

export interface CpuMem {
  sockets: number;
  cores: number;
  threads: number;
  memory: number; // MiB; with a balloon this is the maximum
  balloon: boolean;
  min: number; // MiB, only with a balloon
}

/** The form values of a VM: from the total number of CPUs and what the VM's record says about topology and balloon. */
export function cpuMemOf(cpus: number, memoryMiB: number, hw: VMHardware = {}): CpuMem {
  const cores = hw.cpu_cores || 1;
  const threads = hw.cpu_threads || 1;
  const start = hw.memory_start_mib ?? 0;
  return { sockets: Math.max(1, Math.floor(cpus / (cores * threads))), cores, threads, memory: memoryMiB, balloon: start > 0, min: start };
}

/** What to send. An emptied field is sent as an invalid value, so the server says what is wrong instead of picking a default. */
export function cpuMemSpec(c: CpuMem) {
  const total = c.sockets * c.cores * c.threads;
  return {
    cpus: total || -1,
    cpu_cores: c.cores,
    cpu_threads: c.threads,
    memory_mib: c.memory,
    memory_start_mib: c.balloon ? c.min || 1 : 0,
  };
}

const num = (v: string) => (v === '' ? 0 : Math.max(0, parseInt(v, 10) || 0));

export function VmCpuMemory({
  v,
  onChange,
  mode,
  cpuSet,
  onMode,
  onCpuSet,
  disabled,
  windows,
  gpu,
  hostCpus,
  hostMemMiB,
  hostOnline,
}: {
  v: CpuMem;
  onChange: (v: CpuMem) => void;
  mode: string;
  cpuSet: string;
  onMode: (mode: string) => void;
  onCpuSet: (set: string) => void;
  disabled: boolean;
  windows: boolean;
  /** the VM has a graphics card: the memory is then fixed */
  gpu: boolean;
  hostCpus: number;
  hostMemMiB: number;
  hostOnline: string;
}) {
  const set = <K extends keyof CpuMem>(k: K, val: CpuMem[K]) => onChange({ ...v, [k]: val });
  const total = v.sockets * v.cores * v.threads;
  const count = (k: 'sockets' | 'cores' | 'threads', title: string) => (
    <Field label={title}>
      <input className={fieldInput('w-24')} type="number" min={1} max={hostCpus || undefined} value={v[k] || ''} disabled={disabled} onChange={(e) => set(k, num(e.target.value))} />
    </Field>
  );
  // half of the maximum, in steps of 256 MiB, as a starting point when the balloon is chosen
  const halfOf = (max: number) => Math.max(256, Math.floor(max / 512) * 256);

  return (
    <fieldset className="min-w-0 space-y-3 rounded-lg border border-slate-800 bg-slate-900/30 p-3">
      <legend className="px-1 text-sm font-medium text-slate-200">{t('CPUs and memory')}</legend>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
        {count('sockets', t('Virtual CPUs'))}
        {count('cores', t('Cores'))}
        {count('threads', t('Threads'))}
        <p className={`pb-2.5 text-xs ${hostCpus && total > hostCpus ? 'text-amber-400' : 'text-slate-400'}`}>
          {t('Total for this VM: {total} (the NAS has {n}).', { total, n: hostCpus })}
        </p>
      </div>
      <Hint>
        {t('Number of processors (sockets) the VM sees. Windows Home uses only 1, Windows Pro at most 2.')} {t('Cores per virtual CPU.')} {t('Threads per core.')}
      </Hint>
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <Field
          label={t('CPU mode')}
          className="w-72 max-w-full"
          hint={mode === 'host-model'
            ? t('A standard processor model close to that of the NAS: easier to move to other hardware.')
            : t('The VM sees the processor of the NAS itself, with all its features: fastest.')}
        >
          <select className={fieldInput()} value={mode} disabled={disabled} onChange={(e) => onMode(e.target.value)}>
            <option value="host-passthrough">{t('Host Passthrough')}</option>
            <option value="host-model">{t('Host Model')}</option>
          </select>
        </Field>
        <Field
          label={t('CPU set (optional, for example 0-3,8-11)')}
          className="w-72 max-w-full"
          hint={t('Available: {cores}. Keeps the VM off other cores; the NAS itself and other VMs can still use the chosen cores.', { cores: hostOnline || t('unknown') })}
        >
          <input className={`${fieldInput()} font-mono`} value={cpuSet} disabled={disabled} onChange={(e) => onCpuSet(e.target.value.trim())} />
        </Field>
      </div>
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <Field label={t('Memory type')} className="w-56 max-w-full">
          <select
            className={fieldInput()}
            value={v.balloon ? 'balloon' : 'fixed'}
            disabled={disabled || (gpu && !v.balloon)}
            onChange={(e) => onChange(e.target.value === 'balloon' ? { ...v, balloon: true, min: v.min || halfOf(v.memory) } : { ...v, balloon: false })}
          >
            <option value="fixed">{t('Fixed')}</option>
            <option value="balloon">{t('Balloon (dynamic)')}</option>
          </select>
        </Field>
        {v.balloon && (
          <Field label={t('Minimum memory (MiB)')} className="w-44 max-w-full">
            <input className={fieldInput()} type="number" min={256} max={v.memory || undefined} step={256} value={v.min || ''} disabled={disabled} onChange={(e) => set('min', num(e.target.value))} />
          </Field>
        )}
        <Field label={v.balloon ? t('Maximum memory (MiB, host has {n})', { n: hostMemMiB }) : t('Memory (MiB, host has {n})', { n: hostMemMiB })} className="w-56 max-w-full">
          <input className={fieldInput()} type="number" min={256} max={hostMemMiB || undefined} step={256} value={v.memory || ''} disabled={disabled} onChange={(e) => set('memory', num(e.target.value))} />
        </Field>
      </div>
      {gpu && !v.balloon && <p className="text-xs text-slate-400">{t('A VM with a graphics card has fixed memory.')}</p>}
      <Hint>
        {v.balloon
          ? t('The VM starts with the minimum and takes more, up to the maximum, only when it is about to run out. It does not give that memory back by itself. The system in the VM needs the balloon driver.')
          : t('The VM always has all of this memory.')}
      </Hint>
      {v.balloon && windows && <p className="text-xs text-amber-400">{t('With Windows (driver on the drivers ISO) this has not been tested: it may stay at the minimum. Choose Fixed if you are not sure.')}</p>}
    </fieldset>
  );
}
