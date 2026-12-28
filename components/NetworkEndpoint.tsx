// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { t } from '@/lib/i18n';
import { NetEndpointSpec } from '@/lib/types';

// The setting of one network device (a card, a bond or a VLAN): how it gets its address, and whether a bridge for virtual machines
// sits on it. Shared by the three, so that they look and behave the same.

export type EpMode = 'none' | 'dhcp' | 'static' | 'manual';
export interface EpDraft {
  mode: EpMode;
  address: string;
  gateway: string;
  mtu: string;
  bridge: boolean; // a bridge for virtual machines
}

export const input = 'mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-sm text-slate-100 outline-none focus:border-cyan-500 disabled:opacity-50';
const IPV4 = /^(\d{1,3}\.){3}\d{1,3}$/;
const CIDR = /^(\d{1,3}\.){3}\d{1,3}\/\d{1,2}$/;

export function newEp(mode: EpMode = 'dhcp'): EpDraft {
  return { mode, address: '', gateway: '', mtu: '', bridge: false };
}

/** A problem with the setting of one device, or '' (the backend decides for real). */
export function epProblem(name: string, i: EpDraft): string {
  if (i.mode !== 'static') return '';
  if (!CIDR.test(i.address)) return t('{name}: enter an address with prefix, for example 192.168.1.10/24', { name });
  if (i.gateway && !IPV4.test(i.gateway)) return t('{name}: the gateway is not an IPv4 address', { name });
  if (i.mtu && !/^\d{3,4}$/.test(i.mtu)) return t('{name}: invalid MTU', { name });
  return '';
}

/** The setting as the request has it; the bridge name is chosen by the caller. */
export function epSpec(d: EpDraft, bridge: string): NetEndpointSpec {
  if (d.mode === 'dhcp') return { mode: 'dhcp', address: '', gateway: '', mtu: 0, bridge };
  if (d.mode === 'manual') return { mode: 'manual', address: '', gateway: '', mtu: d.mtu ? Number(d.mtu) : 0, bridge };
  return { mode: 'static', address: d.address.trim(), gateway: d.gateway.trim(), mtu: d.mtu ? Number(d.mtu) : 0, bridge };
}

export function EndpointForm({
  id,
  d,
  onChange,
  allowNone,
  allowManual,
  noneDisabled,
}: {
  id: string;
  d: EpDraft;
  onChange: (p: Partial<EpDraft>) => void;
  /** a card can be left unconfigured; a bond or VLAN is removed instead */
  allowNone?: boolean;
  /** "no address" is for a device that only carries VLANs or a bridge */
  allowManual?: boolean;
  noneDisabled?: boolean;
}) {
  const modes: EpMode[] = ['dhcp', 'static', ...(allowManual || d.mode === 'manual' ? (['manual'] as EpMode[]) : []), ...(allowNone ? (['none'] as EpMode[]) : [])];
  const label = (m: EpMode) => (m === 'dhcp' ? 'DHCP' : m === 'static' ? t('Fixed address') : m === 'manual' ? t('No address (only for VLANs or a bridge)') : t('Do not configure'));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-4 text-sm text-slate-200">
        {modes.map((m) => (
          <label key={m} className="flex items-center gap-2">
            <input type="radio" name={`mode-${id}`} checked={d.mode === m} disabled={m === 'none' && noneDisabled} onChange={() => onChange({ mode: m })} />
            {label(m)}
          </label>
        ))}
      </div>
      {d.mode !== 'none' && (
        <label className="flex items-start gap-2 text-sm text-slate-200">
          <input type="checkbox" className="mt-1" checked={d.bridge} onChange={(e) => onChange({ bridge: e.target.checked })} />
          <span>
            {t('Bridge for virtual machines')}
            <span className="block text-xs text-slate-500">
              {t('Virtual machines then get their own IP address on your network, next to that of the NAS. The IP address of the NAS moves to the bridge and the card itself no longer has one. Not possible on wireless cards. In Hyper-V the card of this VM must have MAC address spoofing on, otherwise the traffic of the virtual machines does not get through.')}
            </span>
          </span>
        </label>
      )}
      {d.mode === 'static' && (
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-xs text-slate-400">
            {t('IP address with prefix')}
            <input className={input} placeholder="192.168.1.10/24" value={d.address} onChange={(e) => onChange({ address: e.target.value })} />
          </label>
          <label className="text-xs text-slate-400">
            {t('Gateway (optional)')}
            <input className={input} placeholder="192.168.1.1" value={d.gateway} onChange={(e) => onChange({ gateway: e.target.value })} />
          </label>
          <label className="text-xs text-slate-400">
            {t('MTU (optional)')}
            <input className={input} placeholder="1500" value={d.mtu} onChange={(e) => onChange({ mtu: e.target.value })} />
          </label>
          <p className="text-xs text-slate-500 sm:col-span-3">{t('With a fixed address there is no automatic IPv6 address any more.')}</p>
        </div>
      )}
    </div>
  );
}
