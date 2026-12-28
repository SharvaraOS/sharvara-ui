// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { t } from '@/lib/i18n';
import type { FirewallZone, ZoneService } from '@/lib/types';

// The choices for the interface of one plugin: used on the page of the plugin and, for a plugin without a page, on the
// Firewall page.

// the order the server keeps, so that switching something off and on again is not a change
export const ZONE_SERVICES: ZoneService[] = ['dashboard', 'ssh', 'smb', 'nfs', 'containers'];

export function serviceName(id: string): string {
  switch (id) {
    case 'ssh':
      return t('SSH');
    case 'smb':
      return t('File sharing (SMB)');
    case 'nfs':
      return t('NFS');
    case 'discovery':
      return t('Network discovery');
    case 'iscsi':
      return t('iSCSI');
    case 'nvmeof':
      return t('NVMe-oF');
    case 'containers':
      return t('Ports published by containers');
    case 'dashboard':
      return t('Dashboard');
    default:
      return id;
  }
}

export function ZoneChoices({ zone, on, disabled, onChange }: { zone: FirewallZone; on: ZoneService[]; disabled: boolean; onChange: (next: ZoneService[]) => void }) {
  const toggle = (s: ZoneService, yes: boolean) => onChange(ZONE_SERVICES.filter((x) => (x === s ? yes : on.includes(x))));
  return (
    <>
      <ul className="space-y-1.5">
        {ZONE_SERVICES.map((s) => (
          <li key={s} className="rounded-lg border border-slate-800 bg-slate-950/50 px-3 py-2">
            <label className="flex items-center gap-2 text-sm text-slate-200">
              <input type="checkbox" checked={on.includes(s)} disabled={disabled} onChange={(e) => toggle(s, e.target.checked)} />
              {serviceName(s)}
            </label>
          </li>
        ))}
      </ul>
      {on.includes('nfs') && <p className="text-xs text-amber-300">{t('An NFS share also has its own list of who may use it: add the addresses of this interface there as well.')}</p>}
      {zone.ranges.length > 0 && <p className="text-xs text-slate-500">{t('With the dashboard ticked the web server also accepts {list}.', { list: zone.ranges.join(', ') })}</p>}
      {on.includes('dashboard') && zone.ranges.length === 0 && (
        <p className="text-xs text-amber-300">{t('This plugin names no addresses: the web server only accepts the dashboard through this interface from the allowed networks.')}</p>
      )}
    </>
  );
}
