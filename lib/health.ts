// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

// ONE place that turns the storage data into a verdict, used by the header badge (hooks/useSystemHealth) AND by the
// health cards of the dashboard, so the two can never disagree.
import type { HealthLevel } from '@/components/StatusBadge';
import type { DiskStatus, StorageDisksResponse } from '@/lib/types';
import { L, t, tp } from '@/lib/i18n';

export interface DiskSummary {
  /** Physical disks: a multi-disk filesystem counts per member, not once. */
  physical: number;
  ok: number;
  warn: number;
  critical: number;
  /** SMART gives no data (a virtual disk, some USB bridges). NOT the same as "no alerts". */
  unavailable: number;
  /** In standby: its SMART value is the last known one, the disk was not woken for it. */
  standby: number;
  hottest: number | null;
  coolest: number | null;
  average: number | null;
}

export function summarizeDisks(disks: DiskStatus[]): DiskSummary {
  const s: DiskSummary = { physical: 0, ok: 0, warn: 0, critical: 0, unavailable: 0, standby: 0, hottest: null, coolest: null, average: null };
  const temps: number[] = [];
  for (const d of disks) {
    const parts = d.members && d.members.length > 0 ? d.members.map((m) => ({ health: m.health, standby: m.standby })) : [{ health: d.health, standby: d.standby }];
    for (const p of parts) {
      s.physical++;
      if (p.standby) s.standby++;
      const h = p.health;
      if (!h || !h.available || h.level === 'unknown') s.unavailable++;
      else if (h.level === 'critical') s.critical++;
      else if (h.level === 'warn') s.warn++;
      else s.ok++;
      if (h && typeof h.temp_c === 'number') temps.push(h.temp_c);
    }
  }
  if (temps.length > 0) {
    s.hottest = Math.max(...temps);
    s.coolest = Math.min(...temps);
    s.average = temps.reduce((a, b) => a + b, 0) / temps.length;
  }
  return s;
}

/**
 * The verdict on the disks themselves. A disk counts on the SMART verdict of the backend (diskhealth) or when Btrfs reports
 * errors. `btrfs_clean` is absent for disks without Btrfs (boot, parity on xfs): that is "not checked", not "unhealthy", so
 * only an explicit false counts. "unknown" (no SMART, e.g. a virtual disk) is not a fault either: it would put a healthy
 * installation on Warning for good.
 */
export function diskVerdict(disks: DiskStatus[]): { level: HealthLevel; critical: number; attention: number; btrfsErrors: number } {
  const critical = disks.filter((d) => d.health?.level === 'critical').length;
  const btrfsErrors = disks.filter((d) => d.btrfs_clean === false).length;
  const attention = disks.filter((d) => d.btrfs_clean === false || d.health?.level === 'warn').length;
  const level: HealthLevel = critical > 0 ? 'critical' : attention > 0 ? 'warn' : 'ok';
  return { level, critical, attention, btrfsErrors };
}

/** The verdict of the whole storage: the pool must be mounted, and the disks must be fine. */
export function storageVerdict(data: StorageDisksResponse): { level: HealthLevel; detail: string } {
  if (!data.pool.mounted) return { level: 'critical', detail: t('Storage pool not mounted') };
  const v = diskVerdict(data.disks);
  if (v.critical > 0) return { level: 'critical', detail: tp('{n} disk in bad condition (SMART)', '{n} disks in bad condition (SMART)', v.critical) };
  if (v.attention > 0) return { level: 'warn', detail: tp('{n} disk needs attention', '{n} disks need attention', v.attention) };
  return { level: 'ok', detail: t('All systems operational') };
}

/** The labels for the badge on the cards (the header badge keeps its own wording). L() keys: translate where they are shown. */
export const LEVEL_LABEL: Record<HealthLevel, string> = { ok: L('Healthy'), warn: L('Needs attention'), critical: L('Critical'), unknown: L('Unknown') };
