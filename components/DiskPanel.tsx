// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

// Everything about one physical disk in a window: what it is, its health, its self-test and (for administrators) its
// settings. A disk name anywhere on the dashboard opens it (DiskLink). New per-disk options belong here.

import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { DiskSelfTest } from '@/components/DiskSelfTest';
import { useAuth } from '@/hooks/useAuth';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { formatBytes } from '@/lib/format';
import { L, locale, t } from '@/lib/i18n';
import type { DiskHealthLevel, DiskStatus, SpindownDisk } from '@/lib/types';

const btn = 'rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40';
const input = 'rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 outline-none focus:border-cyan-500';

// From this many wake-ups in 24 hours on, stopping the disk does more harm (wear) than good.
const TOO_MANY_WAKES = 24;

export const LEVEL: Record<DiskHealthLevel, { label: string; classes: string }> = {
  ok: { label: L('Healthy'), classes: 'text-emerald-400' },
  warn: { label: L('Attention'), classes: 'text-amber-400' },
  critical: { label: L('Critical'), classes: 'text-red-400' },
  unknown: { label: L('SMART unknown'), classes: 'text-slate-500' },
};

function errText(e: unknown): string {
  return e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error');
}

/** sda1 and /dev/sda1 are on disk sda, nvme0n1p2 is on nvme0n1. */
export function wholeDisk(device: string): string {
  const name = device.replace('/dev/', '');
  const nvme = /^(nvme\d+n\d+)(p\d+)?$/.exec(name);
  if (nvme) return nvme[1]!;
  return /^([sv]d[a-z]+)\d*$/.exec(name)?.[1] ?? name;
}

const holds = (fs: DiskStatus, dev: string) => (fs.devices?.length ? fs.devices.includes(dev) : wholeDisk(fs.device) === dev);

export function waitLabel(minutes: number): string {
  if (minutes === 0) return t('Never');
  if (minutes < 60) return t('After {count} minutes', { count: minutes });
  return minutes === 60 ? t('After 1 hour') : t('After {count} hours', { count: minutes / 60 });
}

function reasonText(reason: string): string {
  switch (reason) {
    case 'sas':
      return t('This disk cannot be put to sleep: it is connected through a SAS controller.');
    case 'ssd':
      return t('An SSD has nothing to spin down.');
    case 'apps':
      return t('This disk cannot be put to sleep: apps are using it.');
    case 'system':
      return t('This disk cannot be put to sleep: it is the system disk.');
    case 'serial':
      return t('This disk cannot be put to sleep: it has no serial number.');
    default:
      return t('Only SATA disks can be put to sleep.');
  }
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1 text-sm">
      <dt className="text-slate-400">{label}</dt>
      <dd className="break-all text-right text-slate-200">{children}</dd>
    </div>
  );
}

function Spindown({ disk, onChanged }: { disk: SpindownDisk; onChanged: () => void }) {
  const { data } = usePolling(api.getSpindown, 60_000, []);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function run(change: () => Promise<unknown>, saves = false) {
    setBusy(true);
    setMsg(null);
    setSaved(false);
    try {
      await change();
      setSaved(saves);
      onChanged();
    } catch (e) {
      setMsg(errText(e));
    } finally {
      setBusy(false);
    }
  }

  if (disk.reason) return <p className="text-xs text-slate-500">{reasonText(disk.reason)}</p>;
  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-500">
        {t('A disk that is not used for the chosen time stops turning. The first access afterwards takes a few seconds. The disks are woken around the self-tests at night.')}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <select
          className={input}
          aria-label={t('Spin down')}
          value={disk.wait_minutes}
          disabled={busy}
          onChange={(e) => void run(() => api.setSpindownWait(disk.serial, Number(e.target.value)), true)}
        >
          {(data?.waits ?? [disk.wait_minutes]).map((w) => (
            <option key={w} value={w}>
              {waitLabel(w)}
            </option>
          ))}
        </select>
        <button type="button" className={btn} disabled={busy || disk.asleep} onClick={() => void run(() => api.sleepDisk(disk.serial))}>
          {t('Sleep now')}
        </button>
        {saved && (
          <span role="status" className="text-sm text-emerald-400">
            {t('Saved')}
          </span>
        )}
      </div>
      <p className="text-xs text-slate-500">{t('Sleep now stops the disk at once; your setting does not change.')}</p>
      {disk.wait_minutes > 0 && <p className="text-xs text-slate-500">{t('woken {count} times in 24 hours', { count: disk.wakes_24h })}</p>}
      {disk.wait_minutes > 0 && disk.unasked_24h > 0 && (
        <p className="text-xs text-slate-500">{t('{count} of those without any read or write', { count: disk.unasked_24h })}</p>
      )}
      {disk.wait_minutes > 0 && disk.left_alone && (
        <p className="text-xs text-amber-300">{t('This disk keeps starting by itself. Sharvara leaves it turning for now, to spare it.')}</p>
      )}
      {disk.wakes_24h >= TOO_MANY_WAKES && <p className="text-xs text-amber-300">{t('This disk wakes often, which wears it. Choose a longer time or Never.')}</p>}
      {msg && <p className="text-sm text-red-300">{msg}</p>}
    </div>
  );
}

function DiskPanel({ device, name, onClose }: { device: string; name: string; onClose: () => void }) {
  const { user } = useAuth();
  const admin = user?.role === 'admin';
  const storage = usePolling(api.getStorageDisks, 10_000, []);
  const spin = usePolling(() => (admin ? api.getSpindown() : Promise.resolve(null)), 10_000, [admin]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Without a device the panel was opened on a slot name (disk1): the disk is the one that slot is on.
  const slot = device ? undefined : storage.data?.disks.find((d) => d.name === name);
  const dev = wholeDisk(device || slot?.devices?.[0] || slot?.device || '');
  // A filesystem over several disks carries the figures per disk in members.
  const fs = dev ? storage.data?.disks.find((d) => holds(d, dev)) : undefined;
  const member = fs?.members?.find((m) => m.device === dev);
  const health = member ? member.health : (fs?.devices?.length ?? 1) > 1 ? undefined : fs?.health;
  const disk = spin.data?.disks.find((d) => wholeDisk(d.device) === dev);
  const asleep = disk && !disk.reason ? disk.asleep : Boolean(member ? member.standby : fs?.standby);
  const measured = fs?.smart_at ? new Date(fs.smart_at).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4" role="dialog" aria-modal="true" aria-label={name} onClick={onClose}>
      <div className="my-auto w-full max-w-lg space-y-4 rounded-2xl border border-slate-700 bg-slate-900 p-5 text-left font-sans shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-100">
            {name}
            {dev && name !== dev && <span className="ml-2 font-mono text-sm font-normal text-slate-500">{dev}</span>}
          </h2>
          <button type="button" onClick={onClose} aria-label={t('Close')} className="text-slate-500 hover:text-slate-200">
            <X size={18} />
          </button>
        </div>

        <dl>
          {disk?.model && <Row label={t('Model')}>{disk.model}</Row>}
          {disk?.serial && <Row label={t('Serial number')}>{disk.serial}</Row>}
          {disk && <Row label={t('Size')}>{formatBytes(disk.size)}</Row>}
          {fs?.used_bytes !== undefined && fs.total_bytes !== undefined && (
            <Row label={t('Used')}>
              {formatBytes(fs.used_bytes)} / {formatBytes(fs.total_bytes)}
            </Row>
          )}
          {asleep && <Row label={t('State')}>{t('asleep')}</Row>}
          {health && health.level !== 'unknown' && (
            <Row label={t('Health')}>
              {/* i18n-dynamic */}
              <span className={LEVEL[health.level].classes}>{t(LEVEL[health.level].label)}</span>
            </Row>
          )}
          {health?.temp_c !== undefined && (
            <Row label={t('Temperature')}>
              {Math.round(health.temp_c)} °C
              {asleep && measured && <span className="text-slate-500"> ({t('measured at {time}', { time: measured })})</span>}
            </Row>
          )}
          {health?.power_on_hours !== undefined && <Row label={t('Hours in operation')}>{health.power_on_hours.toLocaleString(locale())}</Row>}
          {health?.percentage_used !== undefined && <Row label={t('Wear of the NVMe disk')}>{health.percentage_used}%</Row>}
        </dl>
        {health?.links && health.links.length > 0 && (
          <section className="border-t border-slate-800 pt-3">
            <h3 className="mb-1 text-sm font-medium text-slate-200">{t('Connection (SAS)')}</h3>
            {health.links.map((link, i) => (
              <dl key={i} className={i > 0 ? 'mt-2 border-t border-slate-800/60 pt-2' : undefined}>
                <Row label={t('Speed')}>{link.speed ?? t('not connected')}</Row>
                <Row label={t('Invalid data words')}>{link.invalid_dwords.toLocaleString(locale())}</Row>
                <Row label={t('Synchronisation lost')}>{link.sync_lost.toLocaleString(locale())}</Row>
                <Row label={t('Disparity errors')}>{link.disparity_errors.toLocaleString(locale())}</Row>
                <Row label={t('Reset problems')}>{link.reset_problems.toLocaleString(locale())}</Row>
              </dl>
            ))}
            <p className="mt-1 text-xs text-slate-500">{t('The disk counts these itself and old errors stay in them. Numbers that keep rising point to a cable, a drive bay or the controller.')}</p>
          </section>
        )}
        {storage.error && !storage.data && <p className="text-sm text-red-300">{storage.error.message}</p>}

        {(health?.reasons ?? [])
          .filter((r) => r.level !== 'ok')
          .map((r) => (
            <div key={r.code} className="text-xs">
              <p className={r.level === 'critical' ? 'text-red-300' : r.level === 'warn' ? 'text-amber-300' : 'text-slate-400'}>{r.message}</p>
              {r.advice && <p className="mt-0.5 text-slate-500">{r.advice}</p>}
            </div>
          ))}

        {dev && <DiskSelfTest device={`/dev/${dev}`} health={health} />}

        {admin && (
          <section className="border-t border-slate-800 pt-3">
            <h3 className="mb-2 text-sm font-medium text-slate-200">{t('Spin down')}</h3>
            {disk && <Spindown disk={disk} onChanged={spin.refresh} />}
            {!disk && spin.error && <p className="text-xs text-red-300">{errText(spin.error)}</p>}
          </section>
        )}
      </div>
    </div>
  );
}

function useDiskWindow(device: string, name: string) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return {
    show: () => setOpen(true),
    window: open ? createPortal(<DiskPanel device={device} name={name} onClose={close} />, document.body) : null,
  };
}

/** A disk name that opens the window of that disk. device is the kernel name (sda), with or without /dev/ or a partition; with only a name, that is a slot (disk1). */
export function DiskLink({ device = '', name, children }: { device?: string; name?: string; children: React.ReactNode }) {
  const disk = useDiskWindow(device, name ?? wholeDisk(device));
  if (!device && !name) return <>{children}</>;
  return (
    <>
      <button
        type="button"
        className="underline decoration-slate-600 decoration-dotted underline-offset-4 hover:text-cyan-300 hover:decoration-cyan-400"
        onClick={disk.show}
        title={t('Show this disk and its settings')}
      >
        {children}
      </button>
      {disk.window}
    </>
  );
}

/**
 * The row or card of one disk: a click anywhere on it opens the window, except on its own buttons and fields. It takes
 * the same device and name as DiskLink; the name inside stays a DiskLink, which is the way in for the keyboard.
 */
export function DiskArea({
  as: Tag = 'div',
  device = '',
  name,
  className = '',
  children,
}: {
  as?: 'div' | 'li' | 'tr' | 'section';
  device?: string;
  name?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const disk = useDiskWindow(device, name ?? wholeDisk(device));
  if (!device && !name) return <Tag className={className}>{children}</Tag>;
  return (
    <Tag
      className={`${className} cursor-pointer transition-colors hover:bg-slate-800/50`}
      onClick={(e: React.MouseEvent) => {
        // The window is a portal: React hands its clicks to this element too, though they are not inside it.
        const target = e.target as Element;
        if (!e.currentTarget.contains(target) || target.closest('button, a, input, select, label') || window.getSelection()?.toString()) return;
        disk.show();
      }}
    >
      {children}
      {disk.window}
    </Tag>
  );
}
