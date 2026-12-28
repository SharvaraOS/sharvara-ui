// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

// One card per storage group on the Storage page: system, main pool, cache, each extra pool. The same
// compact layout for all: name, kind, status, one usage bar, what may fail, and the disks with their SMART state.
// Per-disk detail (hours, wear, advice) lives in the DiskCard grid below, one click deeper.

import { DiskArea, DiskLink } from '@/components/DiskPanel';
import { TabLink } from '@/components/TabLink';
import { HardDrive } from 'lucide-react';
import { formatBytes, formatPercent } from '@/lib/format';
import { L, t } from '@/lib/i18n';
import { DiskHealth, DiskHealthLevel } from '@/lib/types';

export type Tone = 'ok' | 'warn' | 'bad';
export const TONE_CLASS: Record<Tone, string> = {
  ok: 'bg-emerald-500/10 text-emerald-400',
  warn: 'bg-amber-500/10 text-amber-400',
  bad: 'bg-red-500/10 text-red-400',
};
const HEALTH_CLASS: Record<DiskHealthLevel, string> = {
  ok: 'bg-emerald-500/10 text-emerald-400',
  warn: 'bg-amber-500/10 text-amber-400',
  critical: 'bg-red-500/10 text-red-400',
  unknown: 'bg-slate-800 text-slate-500',
};
const HEALTH_LABEL: Record<DiskHealthLevel, string> = { ok: L('Healthy'), warn: L('Attention'), critical: L('Critical'), unknown: L('SMART unknown') };

export interface PoolRow {
  key: string;
  name: string; // kernel name, or "ontbreekt"
  tag?: string; // data / pariteit
  size?: number;
  missing?: boolean;
  health?: DiskHealth;
  standby?: boolean;
  /** kernel name of the physical disk; the row name opens it */
  device?: string;
  fsBad?: boolean; // Btrfs reports errors
}

export interface PoolCardProps {
  title: string;
  kind: string; // short label next to the title (xfs, raid1, MergerFS + SnapRAID)
  status: { label: string; tone: Tone };
  mountPoint?: string;
  usage?: { used: number; total: number } | null;
  note?: string;
  rows: PoolRow[];
  href?: string;
}

const TONE_RANK: Record<Tone, number> = { ok: 0, warn: 1, bad: 2 };
export function worstTone(a: Tone, b: Tone): Tone {
  return TONE_RANK[b] > TONE_RANK[a] ? b : a;
}

/** Verdict from the SMART/Btrfs state of a set of disks. */
export function disksTone(rows: PoolRow[]): Tone {
  let t: Tone = 'ok';
  for (const r of rows) {
    if (r.missing || r.fsBad || r.health?.level === 'critical') t = worstTone(t, 'bad');
    else if (r.health?.level === 'warn') t = worstTone(t, 'warn');
  }
  return t;
}

function barColor(pct: number): string {
  if (pct >= 90) return 'bg-red-500';
  if (pct >= 75) return 'bg-amber-500';
  return 'bg-cyan-500';
}

export function StoragePoolCard({ title, kind, status, mountPoint, usage, note, rows, href }: PoolCardProps) {
  const pct = usage && usage.total > 0 ? (usage.used / usage.total) * 100 : 0;
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2">
          <HardDrive size={15} className="text-slate-500" />
          <span className="text-sm text-slate-200">{title}</span>
          <span className="rounded-md bg-slate-800 px-1.5 py-0.5 text-[11px] uppercase tracking-wide text-slate-400">{kind}</span>
        </span>
        <span className={`rounded-full px-2 py-0.5 text-xs ${TONE_CLASS[status.tone]}`}>{status.label}</span>
      </div>
      {mountPoint && <p className="mb-2 truncate font-mono text-xs text-slate-500" title={mountPoint}>{mountPoint}</p>}
      {usage && usage.total > 0 ? (
        <>
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-800" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={t('{name} used', { name: title })}>
            <div className={`h-full ${barColor(pct)}`} style={{ width: `${Math.min(pct, 100)}%` }} />
          </div>
          <p className="mt-1 text-xs text-slate-400">
            {t('{pct} · {used} used · {free} free · {total}', { pct: formatPercent(pct, 0), used: formatBytes(usage.used), free: formatBytes(Math.max(usage.total - usage.used, 0)), total: formatBytes(usage.total) })}
          </p>
        </>
      ) : (
        <p className="text-xs text-slate-500">{t('No space data (not mounted?)')}</p>
      )}
      {note && <p className="mt-1 text-xs text-slate-500">{note}</p>}
      {rows.length > 0 && (
        <ul className="mt-3 space-y-1 border-t border-slate-800 pt-2 text-xs">
          {rows.map((r) => (
            <DiskArea as="li" key={r.key} device={r.missing ? '' : r.device} name={r.missing || !r.device ? undefined : r.name} className="-mx-1 flex flex-wrap items-center justify-between gap-2 rounded px-1">
              <span className="font-mono text-slate-300">
                {r.device && !r.missing ? (
                  <DiskLink device={r.device} name={r.name}>
                    {r.name}
                  </DiskLink>
                ) : (
                  r.name
                )}
                {r.size !== undefined && r.size > 0 && <span className="ml-2 text-slate-500">{formatBytes(r.size)}</span>}
                {r.tag && <span className="ml-2 rounded bg-slate-800 px-1.5 py-0.5 font-sans text-[11px] uppercase tracking-wide text-slate-400">{r.tag}</span>}
              </span>
              <span className="flex flex-wrap items-center gap-1">
                {r.missing && <span className="rounded-full bg-red-500/10 px-2 py-0.5 text-red-300">{t('Missing')}</span>}
                {r.fsBad && <span className="rounded-full bg-red-500/10 px-2 py-0.5 text-red-300">{t('Btrfs errors')}</span>}
                {!r.missing && r.health && (
                  <span className={`rounded-full px-2 py-0.5 ${HEALTH_CLASS[r.standby && r.health.level === 'ok' ? 'unknown' : r.health.level]}`} title={r.health.reasons[0]?.message}>
                    {/* i18n-dynamic: a sleeping disk has no temperature of now, and "unknown" is not a finding then */}
                    {r.standby ? [r.health.level === 'warn' || r.health.level === 'critical' ? t(HEALTH_LABEL[r.health.level]) : '', t('asleep')].filter(Boolean).join(' · ') : `${t(HEALTH_LABEL[r.health.level])}${r.health.temp_c !== undefined ? ` · ${Math.round(r.health.temp_c)}°C` : ''}`}
                  </span>
                )}
              </span>
            </DiskArea>
          ))}
        </ul>
      )}
      {href && (
        <div className="mt-3 text-right text-xs">
          <TabLink href={href} className="text-cyan-400 hover:text-cyan-300">{t('Manage →')}</TabLink>
        </div>
      )}
    </div>
  );
}
