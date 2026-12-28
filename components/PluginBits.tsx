// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { getLang, L, t } from '@/lib/i18n';
import type { PluginRisk, PluginText } from '@/lib/types';

// The rights are a closed list of the backend, which names them in English; the dashboard has its own text for each.
const CAPABILITY: Record<string, { label: string; hint?: string }> = {
  'ui.page': { label: L('Add a page to the dashboard') },
  'notify.emit': { label: L('Send notifications through the notification channels') },
  'storage.read': { label: L('Read files in the pool'), hint: L('path under /mnt/storage, for example /mnt/storage/Media') },
  'network.outbound': { label: L('Connect to the internet or other systems') },
  'network.listen': { label: L('Open a port on the NAS'), hint: L('protocol and port, for example tcp/8765') },
  'storage.write': { label: L('Write or delete files in the pool'), hint: L('path under /mnt/storage, for example /mnt/storage/Media') },
  docker: { label: L('Manage Docker containers') },
  'systemd.unit': { label: L('Install and start own system services (sharvara-plugin-*)') },
  'network.admin': {
    label: L('Control the network of this NAS: create a network interface and change addresses, routes and firewall rules'),
    hint: L('the name of the interface the plugin creates, for example tailscale0'),
  },
  'host.root': { label: L('Full permissions on the system (root)') },
};

/** The name of a right in the language of the dashboard; a right this dashboard does not know keeps the text it came with. */
export function capabilityLabel(id: string, fallback?: string): string {
  const c = CAPABILITY[id];
  return c ? t(c.label) : (fallback ?? id); // i18n-dynamic
}

export function capabilityHint(id: string, fallback?: string): string {
  const c = CAPABILITY[id];
  return c?.hint ? t(c.hint) : (fallback ?? ''); // i18n-dynamic
}

/** A text of a plugin's manifest: Dutch when the dashboard is Dutch and the plugin has it, else English. */
export function manifestText(en: string, nl?: string): string {
  return getLang() === 'nl' && nl ? nl : en;
}

export const pluginBtn = 'rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 transition hover:border-cyan-500 hover:text-cyan-400 disabled:opacity-40';
export const pluginCard = 'rounded-2xl border border-slate-800 bg-slate-900/50 p-5';

const RISK_LABEL: Record<PluginRisk, string> = { low: L('Low risk'), medium: L('Medium risk'), high: L('High risk') };
const RISK_TONE: Record<PluginRisk, string> = {
  low: 'border-emerald-900/50 bg-emerald-950/20 text-emerald-300',
  medium: 'border-amber-900/50 bg-amber-950/20 text-amber-300',
  high: 'border-red-900/50 bg-red-950/20 text-red-300',
};

export function RiskBadge({ risk }: { risk: PluginRisk }) {
  return <span className={`rounded-full border px-2 py-0.5 text-[11px] ${RISK_TONE[risk]}`}>{/* i18n-dynamic */}
  {t(RISK_LABEL[risk])}</span>;
}

/** A text of a plugin page in the language of the dashboard; English when it has none in that language. */
export function pluginText(m: PluginText | undefined): string {
  if (!m) return '';
  return m[getLang()] ?? m['en'] ?? '';
}
