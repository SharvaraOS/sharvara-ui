// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';
import { Monitor } from 'lucide-react';
import { ConfirmActionPanel } from '@/components/ConfirmActionPanel';
import { OperationProgress } from '@/components/OperationProgress';
import { useConfirmAction } from '@/hooks/useConfirmAction';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { t } from '@/lib/i18n';
import type { GPUCard, VFIOSetResponse } from '@/lib/types';

const btn = 'rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800 disabled:opacity-40';

/** The state of one card in words. */
export function cardState(c: GPUCard): { text: string; color: string } {
  if (c.reserved && c.ready) return { text: t('Reserved for virtual machines'), color: 'text-emerald-400' };
  if (c.reserved && c.present && !c.active) return { text: t('Reserved after the next restart'), color: 'text-amber-400' };
  if (c.reserved) return { text: t('Reserved, but not usable'), color: 'text-amber-400' };
  if (c.active) return { text: t('Released after the next restart'), color: 'text-amber-400' };
  return { text: t('Used by the NAS and its apps'), color: 'text-slate-400' };
}

/**
 * System → GPU: which graphics cards are reserved for virtual machines. Choosing changes nothing until
 * the preview is confirmed and the NAS is restarted.
 */
export function GpuPassthrough() {
  const { data, error, refresh } = usePolling(api.getPassthrough, 30_000, [], { slow: true });
  // null = no change made by the user yet: show what is reserved now
  const [picked, setPicked] = useState<string[] | null>(null);
  const reservedNow = (data?.cards ?? []).filter((c) => c.reserved).map((c) => c.address);
  const chosen = picked ?? reservedNow;
  const dirty = picked !== null && [...picked].sort().join() !== [...reservedNow].sort().join();
  const { state, preview, confirm, reset } = useConfirmAction<VFIOSetResponse>((dryRun, token) => api.setPassthrough(chosen, dryRun, token));
  const locked = state.kind !== 'idle' && state.kind !== 'error';
  const reboot = useConfirmAction<Record<string, never>>((dry, token) => api.systemReboot(dry, token));

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/40 p-4">
      <h2 className="flex items-center gap-2 text-sm font-medium text-slate-200">
        <Monitor size={15} /> {t('Graphics cards for virtual machines')}
      </h2>
      <p className="mt-1 text-xs text-slate-400">
        {t('Reserve a graphics card for a virtual machine (GPU passthrough). After the NAS restarts, the card is detached from the host and dedicated to the VM, so the NAS and its apps can no longer use it. A card that cannot be reserved shows the reason.')}
      </p>
      {error && !data && <p className="mt-2 text-xs text-amber-300">{t('Cannot read the graphics cards ({message}). This needs the admin channel.', { message: error.message })}</p>}
      {data && !data.iommu && (
        <p className="mt-2 rounded-lg border border-amber-900/50 bg-amber-950/30 px-3 py-2 text-xs text-amber-300">
          {t('The IOMMU is not active. Sharvara turns it on at boot once you reserve a card; VT-d (Intel) or AMD-Vi (AMD) must also be enabled in the BIOS.')}
        </p>
      )}
      {data && data.cards.length === 0 && <p className="mt-2 text-xs text-slate-500">{t('No graphics card found in this machine.')}</p>}
      <ul className="mt-3 space-y-2">
        {data?.cards.map((c) => {
          const s = cardState(c);
          // a card that cannot be reserved can still be released
          const disabled = locked || (!c.reserved && c.problem !== '');
          return (
            <li key={c.address} className="rounded-lg border border-slate-800 p-3">
              <label className="flex items-start gap-2 text-sm text-slate-200">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={chosen.includes(c.address)}
                  disabled={disabled}
                  onChange={(e) => setPicked(e.target.checked ? [...chosen, c.address] : chosen.filter((a) => a !== c.address))}
                />
                <span className="min-w-0">
                  <span className="block break-words">{c.name || c.id}</span>
                  <span className="block font-mono text-xs text-slate-500">
                    {c.address} · {c.id}
                    {c.iommu_group >= 0 && ` · IOMMU ${c.iommu_group}`}
                    {c.driver && ` · ${c.driver}`}
                  </span>
                  <span className={`block text-xs ${s.color}`}>{s.text}</span>
                  {c.vms.length > 0 && <span className="block text-xs text-slate-400">{t('Belongs to VM: {names}', { names: c.vms.join(', ') })}</span>}
                  {c.boot_vga && <span className="block text-xs text-amber-300">{t('This card provides the local video output of this machine. Once it is reserved, the NAS has no local display output.')}</span>}
                  {c.problem && <span className="block break-words text-xs text-amber-300">{c.problem}</span>}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      {data?.restart_needed && !dirty && (
        <div className="mt-3">
          <p className="text-xs text-amber-300">{t('Restart the NAS to apply the change. First wait until the operation above, if any, has finished.')}</p>
          {reboot.state.kind === 'idle' && <button className={`${btn} mt-2`} onClick={() => void reboot.preview()}>{t('Show preview: restart')}</button>}
          <ConfirmActionPanel
            state={reboot.state}
            onConfirm={(p) => void reboot.confirm(p)}
            onReset={reboot.reset}
            confirmButtonLabel={t('Confirm restart')}
            renderResult={() => <p className="text-emerald-400">{t('The NAS is restarting.')}</p>}
          />
        </div>
      )}
      {dirty && (state.kind === 'idle' || state.kind === 'error') && (
        <div className="mt-3 flex gap-2">
          <button className={btn} onClick={() => { setPicked(null); reset(); }}>{t('Cancel')}</button>
          <button onClick={() => void preview()} className="rounded-lg bg-cyan-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-cyan-400">{t('Show preview')}</button>
        </div>
      )}
      <ConfirmActionPanel
        state={state}
        onConfirm={(p) => void confirm(p)}
        onReset={() => { reset(); setPicked(null); void refresh(); }}
        confirmButtonLabel={t('Apply')}
        renderResult={(res) => <OperationProgress unitName={res.unit_name} onDone={() => void refresh()} />}
      />
    </section>
  );
}
