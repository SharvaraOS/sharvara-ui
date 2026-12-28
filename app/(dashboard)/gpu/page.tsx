// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import Link from 'next/link';
import { AlertCircle, Cpu, Loader2, MemoryStick, Settings2, Thermometer } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { usePolling } from '@/hooks/usePolling';
import { getDriverProfileStatus, getGPUStatus } from '@/lib/api';
import { GPUInfo } from '@/lib/types';
import { Help } from '@/components/Help';
import { GpuPassthrough } from '@/components/GpuPassthrough';
import { t } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';

const VENDOR_LABEL: Record<GPUInfo['vendor'], string> = {
  intel: 'Intel',
  amd: 'AMD',
  nvidia: 'Nvidia',
};

const VENDOR_ACCENT: Record<GPUInfo['vendor'], string> = {
  intel: 'bg-blue-500/10 text-blue-400 ring-blue-500/20',
  amd: 'bg-red-500/10 text-red-400 ring-red-500/20',
  nvidia: 'bg-emerald-500/10 text-emerald-400 ring-emerald-500/20',
};

/**
 * The NVIDIA driver, for admins: what is loaded now, and the way to the profile switch (it lives under Admin because it
 * needs the admin channel). Shown only where it matters: with an NVIDIA GPU, including one that has no usable driver yet.
 */
function DriverCard() {
  const { data: status, error } = usePolling(getDriverProfileStatus, 60_000, [], { slow: true });
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/40 p-4">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-sm font-medium text-slate-200">
          <Settings2 size={15} /> {t('NVIDIA driver')}
        </h2>
        <p className="mt-1 text-xs text-slate-400">
          {status
            ? status.nvidia_loaded
              ? `${status.nvidia_module_version ? t('Loaded: version {version}', { version: status.nvidia_module_version }) : t('Loaded')}${status.nvidia_package ? ` (${status.nvidia_package})` : ''}.`
              : t('No NVIDIA driver is loaded.')
            : error
              ? t('The status can only be fetched on the admin channel.')
              : t('Fetching status…')}
        </p>
        {status && !status.nvidia_loaded && (
          <p className="mt-1 text-xs text-amber-300">
            {tx('Turn Secure Boot off, or enroll the key of the driver: {link}.', {
              link: <Link href="/admin/driver/" className="underline hover:text-cyan-400">{t('how to do that')}</Link>,
            })}
          </p>
        )}
      </div>
      <Link href="/admin/driver/" className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:border-cyan-500 hover:text-cyan-400">
        {t('Change driver profile')}
      </Link>
    </div>
  );
}

export default function GPUPage() {
  const { data, loading, error } = usePolling(getGPUStatus, 30_000, [], { slow: true });
  const { user } = useAuth();
  const hasNvidia = !!data && (data.gpus.some((g) => g.vendor === 'nvidia') || data.unavailable.some((g) => g.vendor === 'nvidia'));

  return (
    <div className="space-y-6">
      <Help className="text-sm text-slate-500">
        {tx('Physical GPU inventory via {detect}. VRAM usage is only reported for Nvidia (via {smi}).', { detect: <code className="rounded bg-slate-800 px-1 py-0.5 text-xs">sharvara-gpu-detect</code>, smi: <code className="rounded bg-slate-800 px-1 py-0.5 text-xs">nvidia-smi</code> })}
      </Help>

      {loading && !data && (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Loader2 size={15} className="animate-spin" />
          {t('Detecting GPUs…')}
        </div>
      )}

      {error && !data && (
        <p className="rounded-lg border border-amber-900/50 bg-amber-950/30 px-4 py-2.5 text-sm text-amber-300">
          {t('Cannot fetch the GPU status ({message}).', { message: error.message })}
        </p>
      )}

      {user?.role === 'admin' && hasNvidia && <DriverCard />}

      {user?.role === 'admin' && <GpuPassthrough />}

      {data && data.gpus.length === 0 && data.unavailable.length === 0 && (
        <p className="text-sm text-slate-500">{t('No GPUs detected on this system.')}</p>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {data?.gpus.map((gpu) => (
          <div key={gpu.id} className="rounded-xl border border-slate-800 bg-slate-900/40 p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className={`flex h-8 w-8 items-center justify-center rounded-lg ring-1 ${VENDOR_ACCENT[gpu.vendor]}`}>
                <Cpu size={16} />
              </div>
              <span className={`rounded-full px-2 py-0.5 text-[11px] ring-1 ${VENDOR_ACCENT[gpu.vendor]}`}>
                {VENDOR_LABEL[gpu.vendor]}
              </span>
            </div>
            <p className="mb-1 truncate text-sm font-medium text-slate-200" title={gpu.name}>
              {gpu.name}
            </p>
            <p className="mb-3 truncate font-mono text-xs text-slate-500">{gpu.device_path}</p>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span className="rounded-md bg-slate-800 px-1.5 py-0.5 uppercase tracking-wide">{gpu.type}</span>
              {gpu.memory_mb !== undefined && (
                <span className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-1.5 py-0.5">
                  <MemoryStick size={11} />
                  {(gpu.memory_mb / 1024).toFixed(1)} GB VRAM
                </span>
              )}
              {gpu.temperature_c !== null && (
                <span className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-1.5 py-0.5">
                  <Thermometer size={11} />
                  {gpu.temperature_c.toFixed(1)}°C
                </span>
              )}
              {gpu.driver_version && (
                <span className="rounded-md bg-slate-800 px-1.5 py-0.5">{t('driver {version}', { version: gpu.driver_version })}</span>
              )}
            </div>
          </div>
        ))}
      </div>

      {data && data.unavailable.length > 0 && (
        <div>
          <h2 className="mb-3 flex items-center gap-2 text-sm font-medium text-slate-300">
            <AlertCircle size={15} className="text-amber-400" />
            {t('Unusable GPUs')}
          </h2>
          <div className="space-y-2">
            {data.unavailable.map((g) => (
              <div
                key={g.id}
                className="rounded-lg border border-amber-900/40 bg-amber-950/20 px-3 py-2 text-xs text-amber-300"
              >
                <span className="font-mono">{g.pci_address}</span> ({g.vendor}) {g.reason && `— ${g.reason}`}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* with an NVIDIA card in the machine the driver card above leads there; without one this is the only way to find it */}
      {user?.role === 'admin' && data && !hasNvidia && (
        <p className="text-xs text-slate-500">
          {tx('Using an NVIDIA card for containers? Set up its driver under {link}.', {
            link: <Link href="/admin/driver/" className="text-cyan-400 hover:underline">{t('System → Admin → GPU driver profile')}</Link>,
          })}
        </p>
      )}
    </div>
  );
}
