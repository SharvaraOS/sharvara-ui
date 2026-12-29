// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

import { L } from './i18n.ts';

// Notifications (the history of what the system told the owner): how severe, and where to look. The classes are those of
// internal/notify (notify.Classes).

/** The page that belongs to a notification class: "Go to…". */
const CLASS_LINK: Record<string, { href: string; label: string }> = {
  pool_state: { href: '/storage/', label: L('Storage') },
  extra_pool: { href: '/storage/#extra', label: L('Extra pools') },
  mergerfs_failure: { href: '/storage/', label: L('Storage') },
  maintenance: { href: '/storage/#onderhoud', label: L('Maintenance') },
  maintenance_ok: { href: '/storage/#onderhoud', label: L('Maintenance') },
  mover: { href: '/storage/#cache', label: L('Cache & Mover') },
  cache_pending: { href: '/storage/#cache', label: L('Cache & Mover') },
  cache_full: { href: '/storage/#cache', label: L('Cache & Mover') },
  cache_drain: { href: '/storage/#cache', label: L('Cache & Mover') },
  backup: { href: '/backups/rsync/', label: L('Rsync') },
  disk_health: { href: '/storage/', label: L('Storage') },
  controller_health: { href: '/plugin/?id=controllers', label: L('Controllers') },
  pool_space: { href: '/storage/', label: L('Storage') },
  quota: { href: '/capacity/', label: L('Space & quota') },
  ups: { href: '/ups/', label: L('UPS') },
  updates: { href: '/updates/', label: L('Updates') },
  app_updates: { href: '/docker/#updates', label: L('Docker') },
  test: { href: '/settings/notifications/', label: L('Notifications') },
};

export function alertLink(cls: string): { href: string; label: string } | null {
  return CLASS_LINK[cls] ?? null;
}

export type AlertSeverity = 'info' | 'warning' | 'critical';

const RANK: Record<string, number> = { info: 0, warning: 1, critical: 2 };
const rank = (s: string): number => RANK[s] ?? -1;

/** The most severe of a list (null for an empty one). */
export function worst(severities: string[]): AlertSeverity | null {
  let best: AlertSeverity | null = null;
  for (const s of severities) {
    if (rank(s) < 0) continue;
    if (best === null || rank(s) > rank(best)) best = s as AlertSeverity;
  }
  return best;
}

export const SEVERITY_LABEL: Record<AlertSeverity, string> = { info: L('Info'), warning: L('Warning'), critical: L('Critical') };
