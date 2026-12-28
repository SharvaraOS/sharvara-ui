// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

import { AlertTriangle, CheckCircle2, HardDrive, Thermometer, XCircle } from 'lucide-react';
import { DiskArea, DiskLink } from '@/components/DiskPanel';
import { L, locale, t } from '@/lib/i18n';
import { DiskHealthLevel, DiskMemberHealth, DiskStatus } from '@/lib/types';

// smartctl -j's schema (smart_status.passed, temperature.current) is the
// documented smartmontools JSON convention, but unlike this project's own
// backend endpoints it was never verified against a real device in this
// sandbox (no physical disks to run smartctl against) — read
// defensively, fall back to "—" rather than assume the shape.
function readSmartPassed(smart: unknown): boolean | null {
  if (typeof smart !== 'object' || smart === null) return null;
  const status = (smart as Record<string, unknown>)['smart_status'];
  if (typeof status !== 'object' || status === null) return null;
  const passed = (status as Record<string, unknown>)['passed'];
  return typeof passed === 'boolean' ? passed : null;
}

function readTemperature(smart: unknown): number | null {
  if (typeof smart !== 'object' || smart === null) return null;
  const temp = (smart as Record<string, unknown>)['temperature'];
  if (typeof temp !== 'object' || temp === null) return null;
  const current = (temp as Record<string, unknown>)['current'];
  return typeof current === 'number' ? current : null;
}

const HEALTH_BADGE: Record<DiskHealthLevel, { label: string; classes: string }> = {
  ok: { label: L('Healthy'), classes: 'bg-emerald-500/10 text-emerald-400' },
  warn: { label: L('Attention'), classes: 'bg-amber-500/10 text-amber-400' },
  critical: { label: L('Critical'), classes: 'bg-red-500/10 text-red-400' },
  unknown: { label: L('SMART unknown'), classes: 'bg-slate-800 text-slate-500' },
};

export function DiskCard({ disk }: { disk: DiskStatus }) {
  const health = disk.health;
  const smartPassed = readSmartPassed(disk.smart);
  const temp = health?.temp_c ?? readTemperature(disk.smart);
  const findings = (health?.reasons ?? []).filter((r) => r.level === 'warn' || r.level === 'critical' || r.code === 'error_log_old');
  // A filesystem over several disks (the mirrored cache): the figures below belong to one disk each, so they are shown per disk.
  const members = disk.members ?? [];
  const multi = members.length > 1;

  return (
    <DiskArea device={multi ? '' : (disk.devices?.[0] ?? disk.device)} name={multi ? undefined : disk.name} className="rounded-xl border border-slate-800 bg-slate-900/40 p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <HardDrive size={15} className="text-slate-500" />
          <span className="font-mono text-sm text-slate-200">
            {multi ? disk.name : <DiskLink device={disk.devices?.[0] ?? disk.device} name={disk.name}>{disk.name}</DiskLink>}
          </span>
        </div>
        <span className="rounded-md bg-slate-800 px-1.5 py-0.5 text-[11px] uppercase tracking-wide text-slate-400">
          {disk.fs_type || 'unknown'}
        </span>
      </div>

      <p className="mb-3 truncate font-mono text-xs text-slate-500" title={disk.device}>
        {multi ? (disk.devices ?? members.map((m) => m.device)).join(' + ') : disk.device} → {disk.mount_point}
      </p>

      <div className="flex flex-wrap items-center gap-2">
        {disk.standby && health?.level === 'unknown' ? null : health ? (
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs ${HEALTH_BADGE[health.level].classes}`}
            title={health.level === 'unknown' ? health.reasons[0]?.message : undefined}
          >
            {health.level === 'ok' && <CheckCircle2 size={11} />}
            {(health.level === 'warn' || health.level === 'critical') && <AlertTriangle size={11} />}
            {/* i18n-dynamic */}
            {t(HEALTH_BADGE[health.level].label)}
          </span>
        ) : (
          <SmartBadge passed={smartPassed} error={disk.smart_error} />
        )}
        {disk.standby && (
          <span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs text-slate-400" title={`${t('Disk in standby; SMART is the last known state')}${disk.smart_at ? ` (${new Date(disk.smart_at).toLocaleTimeString(locale())})` : ''}. ${t('The disk was not woken for it.')}`}>
            {t('asleep')}
          </span>
        )}
        {!multi && health?.power_on_hours !== undefined && (
          <span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs text-slate-300" title={t('Hours in operation')}>
            {t('{n} days', { n: Math.round(health.power_on_hours / 24).toLocaleString(locale()) })}
          </span>
        )}
        {!multi && health?.percentage_used !== undefined && (
          <span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs text-slate-300" title={t('Wear of the NVMe disk')}>
            {t('{n}% worn', { n: health.percentage_used })}
          </span>
        )}
        {!multi && !disk.standby && temp !== null && (
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
            <Thermometer size={11} />
            {temp}°C
          </span>
        )}
        {disk.btrfs_clean !== undefined && (
          <span
            className={[
              'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs',
              disk.btrfs_clean ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400',
            ].join(' ')}
          >
            Btrfs {disk.btrfs_clean ? t('clean') : t('errors')}
          </span>
        )}
      </div>

      {!multi && <Findings reasons={findings} />}

      {multi && (
        <div className="mt-3 space-y-3 border-t border-slate-800 pt-3">
          {members.map((m) => (
            <MemberBlock key={m.device} member={m} />
          ))}
        </div>
      )}
    </DiskArea>
  );
}

function Findings({ reasons }: { reasons: { level: DiskHealthLevel; code: string; message: string; advice?: string }[] }) {
  if (reasons.length === 0) return null;
  return (
    <ul className="mt-3 space-y-2 border-t border-slate-800 pt-3">
      {reasons.map((r) => (
        <li key={r.code} className="text-xs">
          <p className={r.level === 'critical' ? 'text-red-300' : r.level === 'warn' ? 'text-amber-300' : 'text-slate-400'}>{r.message}</p>
          {r.advice && <p className="mt-0.5 text-slate-500">{r.advice}</p>}
        </li>
      ))}
    </ul>
  );
}

/** One physical disk under a multi-disk filesystem: its own name, verdict, hours, temperature and findings. */
function MemberBlock({ member }: { member: DiskMemberHealth }) {
  const h = member.health;
  const findings = (h?.reasons ?? []).filter((r) => r.level === 'warn' || r.level === 'critical' || r.code === 'error_log_old');
  return (
    <DiskArea device={member.device} className="rounded">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-xs text-slate-300">
          <DiskLink device={member.device}>/dev/{member.device}</DiskLink>
        </span>
        {h && (
          <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs ${HEALTH_BADGE[h.level].classes}`}>
            {h.level === 'ok' && <CheckCircle2 size={11} />}
            {(h.level === 'warn' || h.level === 'critical') && <AlertTriangle size={11} />}
            {/* i18n-dynamic */}
            {t(HEALTH_BADGE[h.level].label)}
          </span>
        )}
        {member.standby && <span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs text-slate-400">{t('asleep')}</span>}
        {h?.power_on_hours !== undefined && (
          <span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs text-slate-300" title={t('Hours in operation')}>
            {t('{n} days', { n: Math.round(h.power_on_hours / 24).toLocaleString(locale()) })}
          </span>
        )}
        {!member.standby && h?.temp_c !== undefined && (
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
            <Thermometer size={11} />
            {h.temp_c}°C
          </span>
        )}
      </div>
      <Findings reasons={findings} />
    </DiskArea>
  );
}

function SmartBadge({ passed, error }: { passed: boolean | null; error?: string }) {
  if (passed === null) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2 py-0.5 text-xs text-slate-500" title={error}>
        {t('SMART unknown')}
      </span>
    );
  }
  return passed ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs text-emerald-400">
      <CheckCircle2 size={11} />
      SMART PASSED
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full bg-red-500/10 px-2 py-0.5 text-xs text-red-400">
      <XCircle size={11} />
      SMART FAILED
    </span>
  );
}
