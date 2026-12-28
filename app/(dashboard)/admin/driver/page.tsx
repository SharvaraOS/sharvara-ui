// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { FormEvent, useState } from 'react';
import { AdminChannelGate } from '@/components/AdminChannelGate';
import { ConfirmActionPanel } from '@/components/ConfirmActionPanel';
import { NvidiaSecureBoot } from '@/components/NvidiaSecureBoot';
import { OperationProgress } from '@/components/OperationProgress';
import { useConfirmAction } from '@/hooks/useConfirmAction';
import { Help } from '@/components/Help';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { L, t } from '@/lib/i18n';
import { DriverProfile, DriverProfileSwitchResponse } from '@/lib/types';

// What each profile installs (setup-gpu-drivers.sh, resolve_nvidia_package): the package names are not fixed,
// because Debian drops legacy branches once they no longer build against the current kernel.
const PROFILES: { value: DriverProfile; label: string; help: string }[] = [
  {
    value: 'auto',
    label: L('Automatic'),
    help: L('Lets nvidia-detect decide which driver package belongs to the detected card. If no card is recognised, it falls back to the standard package (nvidia-driver). This is the safe choice if you are not sure.'),
  },
  {
    value: 'current',
    label: L('Current (newest stable)'),
    help: L('The standard Debian package nvidia-driver, without looking at the card. For recent GeForce and RTX cards.'),
  },
  {
    value: 'tesla',
    label: L('Tesla (datacenter)'),
    help: L('A nvidia-tesla-<version> driver, for datacenter cards (Tesla, A and H series). If the detected card does not fit, the newest available Tesla version is chosen.'),
  },
  {
    value: 'legacy',
    label: L('Legacy'),
    help: L('For old cards that the current Debian driver is too old for, such as Maxwell, Pascal and Volta cards (for example the GTX 1060). First a Debian nvidia-legacy-<version>xx package if one fits the card; otherwise driver branch 580 from the Sharvara repository, the last branch for those cards and needed for Ollama and other CUDA software (driver 570 or newer). Cards that branch 580 does not support (Fermi, Kepler) get a message and the current driver stays. Automatic never chooses this.'),
  },
];

export default function AdminDriverPage() {
  const { data: status, refresh: refreshStatus } = usePolling(api.getDriverProfileStatus, 30_000, [], { slow: true });
  const [profile, setProfile] = useState<DriverProfile>('auto');

  const { state, preview, confirm, reset } = useConfirmAction<DriverProfileSwitchResponse>((dryRun, confirmToken) =>
    api.switchDriverProfile(profile, dryRun, confirmToken)
  );

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    preview();
  }

  const locked = state.kind !== 'idle';

  return (
    <AdminChannelGate>
      <div className="max-w-xl space-y-6">
        <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
          <h2 className="mb-3 text-sm font-medium text-slate-300">{t('Current status')}</h2>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-slate-500">{t('NVIDIA module loaded')}</dt>
              <dd className="text-slate-200">{status?.nvidia_loaded ? t('Yes') : t('No')}</dd>
            </div>
            {status?.nvidia_module_version && (
              <div className="flex justify-between">
                <dt className="text-slate-500">{t('Module version')}</dt>
                <dd className="font-mono text-xs text-slate-200">{status.nvidia_module_version}</dd>
              </div>
            )}
            {status?.nvidia_package && (
              <div className="flex justify-between">
                <dt className="text-slate-500">Package</dt>
                <dd className="font-mono text-xs text-slate-200">{status.nvidia_package}</dd>
              </div>
            )}
          </dl>
        </section>

        <NvidiaSecureBoot />

        <form onSubmit={handleSubmit} className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
          <p className="mb-4 text-sm text-slate-500">
            {t('Switches the active NVIDIA driver profile: a different driver package is installed and the driver stack restarted, so containers that use the GPU are interrupted. A restart of the NAS is needed afterwards. Nothing happens before you have looked at the preview and confirmed.')}
          </p>
          <div className="mb-5">
            <label htmlFor="profile" className="mb-1.5 block text-xs font-medium text-slate-400">
              {t('Profile')}
            </label>
            <select
              id="profile"
              value={profile}
              onChange={(e) => setProfile(e.target.value as DriverProfile)}
              disabled={locked}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none ring-cyan-500/50 focus:border-cyan-500 focus:ring-2 disabled:opacity-50"
            >
              {PROFILES.map((p) => (
                <option key={p.value} value={p.value}>
                  {/* i18n-dynamic */}
                  {t(p.label)}
                </option>
              ))}
            </select>
            {/* i18n-dynamic */}
            <Help className="mt-2 text-xs text-slate-500">{t(PROFILES.find((p) => p.value === profile)?.help ?? '')}</Help>
          </div>
          <button
            type="submit"
            disabled={locked}
            className="rounded-lg bg-cyan-500 px-4 py-2 text-sm font-medium text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {t('Show preview')}
          </button>
        </form>

        <ConfirmActionPanel
          state={state}
          onConfirm={confirm}
          onReset={reset}
          confirmButtonLabel={t('Confirm driver switch')}
          renderResult={(res) => <OperationProgress unitName={res.unit_name} onDone={refreshStatus} />}
        />
      </div>
    </AdminChannelGate>
  );
}
