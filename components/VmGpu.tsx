// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import Link from 'next/link';
import { cardState } from '@/components/GpuPassthrough';
import { t } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';
import type { GPUCard, VMGPU } from '@/lib/types';

const label = 'flex items-start gap-2 text-sm text-slate-200';
const hint = 'mt-1 block text-xs font-normal text-slate-500';

/**
 * The GPU block of a VM, shared by the wizard and the edit panel: which of the reserved cards the VM
 * gets, "Hide from MSR" and "Ensure Display Device". Only the address is sent; the server reads the rest from the
 * hardware.
 */
export function VmGpu({
  cards,
  chosen,
  onChosen,
  hideKvm,
  noDisplay,
  onHideKvm,
  onNoDisplay,
  disabled,
}: {
  cards: GPUCard[];
  chosen: VMGPU[];
  onChosen: (g: VMGPU[]) => void;
  hideKvm: boolean;
  noDisplay: boolean;
  onHideKvm: (v: boolean) => void;
  onNoDisplay: (v: boolean) => void;
  disabled: boolean;
}) {
  const has = (address: string) => chosen.some((g) => g.address === address);
  // a card the VM has but that is no longer reserved stays in the list, so it can be removed
  const gone = chosen.filter((g) => !cards.some((c) => c.address === g.address));
  const toggle = (address: string, on: boolean) => onChosen(on ? [...chosen, { address }] : chosen.filter((g) => g.address !== address));

  return (
    <div className="min-w-0 space-y-3">
      <div>
        <div className="text-xs font-medium text-slate-400">{t('GPUs')}</div>
        {cards.length === 0 && gone.length === 0 && (
          <p className="mt-1 text-xs text-slate-500">
            {tx('No graphics card is reserved for virtual machines. Do that first under {link}.', { link: <Link href="/gpu/" className="text-cyan-400 hover:underline">{t('System → GPU')}</Link> })}
          </p>
        )}
        {cards.map((c) => (
          <label key={c.address} className={`mt-2 ${label}`}>
            <input type="checkbox" className="mt-1" checked={has(c.address)} disabled={disabled || (!c.ready && !has(c.address))} onChange={(e) => toggle(c.address, e.target.checked)} />
            <span className="min-w-0">
              <span className="block break-words">{c.name || c.id}</span>
              <span className="block font-mono text-xs text-slate-500">{c.address}</span>
              {!c.ready && <span className={`block text-xs ${cardState(c).color}`}>{c.problem || cardState(c).text}</span>}
              {c.vms.length > 0 && <span className="block text-xs text-slate-400">{t('Belongs to VM: {names}', { names: c.vms.join(', ') })}</span>}
            </span>
          </label>
        ))}
        {gone.map((g) => (
          <label key={g.address} className={`mt-2 ${label}`}>
            <input type="checkbox" className="mt-1" checked disabled={disabled} onChange={() => toggle(g.address, false)} />
            <span className="min-w-0">
              <span className="block font-mono text-xs">{g.address}</span>
              <span className="block text-xs text-amber-300">{t('This card is no longer reserved. The VM does not start with it.')}</span>
            </span>
          </label>
        ))}
      </div>
      <label className={label}>
        <input type="checkbox" className="mt-1" checked={hideKvm} disabled={disabled} onChange={(e) => onHideKvm(e.target.checked)} />
        <span>
          {t('Hide from MSR')}
          <span className={hint}>{t('The VM cannot see that it runs on KVM. Only needed for drivers that refuse to work in a virtual machine; current NVIDIA drivers do not need it.')}</span>
        </span>
      </label>
      <label className={label}>
        <input type="checkbox" className="mt-1" checked={chosen.length === 0 || !noDisplay} disabled={disabled || chosen.length === 0} onChange={(e) => onNoDisplay(!e.target.checked)} />
        <span>
          {t('Ensure Display Device')}
          <span className={hint}>{t('On: the VM also has a virtual screen, which the browser console shows. Off: only a monitor on the graphics card shows a picture.')}</span>
        </span>
      </label>
    </div>
  );
}
