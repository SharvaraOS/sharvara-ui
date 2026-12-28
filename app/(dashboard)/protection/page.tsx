// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import Link from 'next/link';
import { Archive, Cloud, DatabaseBackup, History, Layers, Plus, Send, ShieldCheck, type LucideIcon } from 'lucide-react';
import { AdminChannelGate } from '@/components/AdminChannelGate';
import { SnapraidAdvice } from '@/components/SnapraidAdvice';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { ago } from '@/lib/format';
import { L, t, tp } from '@/lib/i18n';
import type { ProtectionLevel } from '@/lib/types';

type Tone = 'ok' | 'warn' | 'bad' | 'off';
const TONE: Record<Tone, string> = {
  ok: 'bg-emerald-500/10 text-emerald-300 ring-emerald-500/30',
  warn: 'bg-amber-500/10 text-amber-300 ring-amber-500/30',
  bad: 'bg-red-500/10 text-red-300 ring-red-500/30',
  off: 'bg-slate-800 text-slate-400 ring-slate-700',
};

/** One way of protecting data: what it is for, how it is doing, and where to manage it. */
function Card({
  icon: Icon, title, status, tone, why, lines, actions,
}: {
  icon: LucideIcon;
  title: string;
  status: string;
  tone: Tone;
  why: string;
  lines: string[];
  actions: { href: string; label: string; primary?: boolean; icon?: LucideIcon }[];
}) {
  return (
    <section className="flex flex-col rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
      <div className="flex items-start justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-medium text-slate-100">
          {/* i18n-dynamic */}
          <Icon size={16} className="text-cyan-400" /> {t(title)}
        </h2>
        {/* i18n-dynamic */}
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs ring-1 ${TONE[tone]}`}>{t(status)}</span>
      </div>
      {/* i18n-dynamic */}
      <p className="mt-3 text-sm text-slate-400">{t(why)}</p>
      <ul className="mt-3 min-h-[3.5rem] flex-1 space-y-1 text-xs text-slate-300">
        {lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap gap-2 pt-1">
        {actions.map((a) => (
          <Link
            key={a.href + a.label}
            href={a.href}
            className={
              a.primary
                ? 'flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-medium text-slate-950 hover:bg-cyan-400'
                : 'flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:border-cyan-500 hover:text-cyan-300'
            }
          >
            {a.icon && <a.icon size={13} />}
            {/* i18n-dynamic */}
            {t(a.label)}
          </Link>
        ))}
      </div>
    </section>
  );
}

const LEVEL: Record<ProtectionLevel, { status: string; tone: Tone }> = {
  protected: { status: L('Covered'), tone: 'ok' },
  attention: { status: L('Attention'), tone: 'warn' },
  at_risk: { status: L('At risk'), tone: 'bad' },
  unknown: { status: L('Unknown'), tone: 'off' },
  no_pool: { status: L('No pool yet'), tone: 'off' },
};

function Parity() {
  const { data } = usePolling(api.getProtection, 30_000, [], { slow: true });
  const lv = data ? LEVEL[data.level] : { status: L('Loading…'), tone: 'off' as Tone };
  const lines: string[] = [];
  if (data && data.level === 'no_pool') {
    lines.push(t('There is no storage pool yet.'));
  } else if (data) {
    if (data.last_sync_start) lines.push(t('Last sync: {time}', { time: ago(data.last_sync_start) }));
    else lines.push(t('No sync has run yet.'));
    const waiting = data.added + data.updated + data.removed;
    if (waiting > 0) lines.push(tp('{n} change is waiting for the next sync.', '{n} changes are waiting for the next sync.', waiting, { n: waiting }));
    if (data.cache_only_files > 0) lines.push(tp('{n} file is only on the cache.', '{n} files are only on the cache.', data.cache_only_files, { n: data.cache_only_files }));
  }
  return (
    <Card
      icon={Layers} title={L('Parity (SnapRAID)')} status={lv.status} tone={lv.tone}
      why={L('Protects all your data against a disk failing: the parity disk can recalculate a broken data disk. New and changed files are only covered after a sync.')}
      lines={lines}
      actions={[{ href: '/storage/', label: L('To Storage'), primary: true }]}
    />
  );
}

function Snapshots() {
  const { data } = usePolling(api.getSnapshots, 30_000, [], { slow: true });
  const on = !!data?.config.enabled;
  const newest = data?.sets[0];
  const lines: string[] = [];
  if (data) {
    lines.push(newest ? tp('{n} snapshot available, the newest {time}.', '{n} snapshots available, the newest {time}.', data.sets.length, { n: data.sets.length, time: ago(newest.time) }) : tp('{n} snapshot available.', '{n} snapshots available.', data.sets.length, { n: data.sets.length }));
    if (data.last && !data.last.ok) lines.push(t('The last attempt failed: {message}', { message: data.last.message }));
  }
  const failed = !!data?.last && !data.last.ok;
  return (
    <Card
      icon={History} title={L('Snapshots')} status={!data ? L('Loading…') : failed ? L('Attention') : on ? L('Active') : L('Off')} tone={!data ? 'off' : failed ? 'warn' : on ? 'ok' : 'off'}
      why={L('Moment-in-time copies of your shares, on a schedule. Deleted or overwritten by accident? Or ransomware? Put files back from an earlier moment. Stored on the same disks: does not protect against losing the NAS itself.')}
      lines={lines}
      actions={[{ href: '/snapshots/', label: L('Manage'), primary: true }]}
    />
  );
}

function Replication() {
  const { data } = usePolling(api.getReplication, 30_000, [], { slow: true });
  const on = !!data?.config.enabled;
  const lines: string[] = [];
  if (data && on) {
    lines.push(t('To {host}.', { host: data.config.host }));
    if (data.last) lines.push(data.last.ok ? t('Last time succeeded: {time}.', { time: ago(data.last.time) }) : t('Last time failed: {time}.', { time: ago(data.last.time) }));
    else lines.push(t('Not run yet.'));
  }
  const failed = on && !!data?.last && !data.last.ok;
  return (
    <Card
      icon={Send} title={L('Replication to a second NAS')} status={!data ? L('Loading…') : failed ? L('Failed') : on ? L('Active') : L('Not set up')} tone={!data ? 'off' : failed ? 'bad' : on ? 'ok' : 'off'}
      why={L('Sends your snapshots to a second NAS: a real second copy in another place. Also protects against fire, theft or the loss of this whole machine.')}
      lines={lines}
      actions={[{ href: '/backups/replication/', label: on ? L('Manage') : L('Set up'), primary: !on }]}
    />
  );
}

function Rsync() {
  const { data } = usePolling(api.getRsyncTasks, 30_000, [], { slow: true });
  const tasks = data?.tasks ?? [];
  const failing = tasks.filter((x) => x.last && !x.last.ok).length;
  const lines: string[] = [];
  if (data) {
    lines.push(tasks.length === 0 ? t('No tasks yet.') : t('{n} of {total} active.', { n: tasks.filter((x) => x.enabled).length, total: tasks.length }));
    if (failing > 0) lines.push(tp('{n} task failed the last time.', '{n} tasks failed the last time.', failing, { n: failing }));
  }
  return (
    <Card
      icon={DatabaseBackup} title={L('Rsync tasks')} status={!data ? L('Loading…') : failing > 0 ? L('Attention') : tasks.length === 0 ? L('Not set up') : L('Active')} tone={!data ? 'off' : failing > 0 ? 'warn' : tasks.length === 0 ? 'off' : 'ok'}
      why={L('Copies a folder on a schedule to another machine or disk, for example an old NAS or an external disk. Works with any system that has SSH and rsync.')}
      lines={lines}
      actions={[{ href: '/backups/rsync/', label: L('Manage'), primary: tasks.length > 0 }, { href: '/backups/rsync/', label: L('Add task'), icon: Plus }]}
    />
  );
}

function CloudSync() {
  const { data } = usePolling(api.getCloudTasks, 30_000, [], { slow: true });
  const tasks = data?.tasks ?? [];
  const failing = tasks.filter((x) => x.last && !x.last.ok).length;
  const lines: string[] = [];
  if (data) {
    lines.push(tasks.length === 0 ? t('No tasks yet.') : t('{n} of {total} active.', { n: tasks.filter((x) => x.enabled).length, total: tasks.length }));
    if (failing > 0) lines.push(tp('{n} task failed the last time.', '{n} tasks failed the last time.', failing, { n: failing }));
  }
  return (
    <Card
      icon={Cloud} title={L('Cloud sync')} status={!data ? L('Loading…') : failing > 0 ? L('Attention') : tasks.length === 0 ? L('Not set up') : L('Active')} tone={!data ? 'off' : failing > 0 ? 'warn' : tasks.length === 0 ? 'off' : 'ok'}
      why={L('Synchronises a folder with a cloud storage such as S3-compatible storage, WebDAV or SFTP, encrypted if you wish. A copy outside your house, without a second machine.')}
      lines={lines}
      actions={[{ href: '/backups/cloud/', label: L('Manage'), primary: tasks.length > 0 }, { href: '/backups/cloud/', label: L('Add task'), icon: Plus }]}
    />
  );
}

function ConfigBackup() {
  return (
    <Card
      icon={Archive} title={L('Backup of the settings')} status={L('Manual')} tone="off"
      why={L('Keeps your settings (users, shares, schedules, stacks) in one encrypted file, with a password only you know. After a broken boot disk you put them back on a new installation.')}
      lines={[t('Keep the file outside this NAS.')]}
      actions={[{ href: '/settings/system/', label: L('Export or restore'), primary: true }]}
    />
  );
}

// What to use for what: the question people actually have.
const GUIDE: { q: string; a: string }[] = [
  { q: L('A disk breaks'), a: L('Parity (SnapRAID)') },
  { q: L('A file deleted by accident or encrypted by ransomware'), a: L('Snapshots') },
  { q: L('The whole NAS is gone (fire, theft, defect)'), a: L('Replication, Rsync or Cloud sync') },
  { q: L('The boot disk is broken'), a: L('Backup of the settings') },
];

export default function ProtectionPage() {
  return (
    <AdminChannelGate>
      <div className="space-y-6">
        <section className="rounded-2xl border border-slate-800 bg-slate-900/30 p-5">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-medium text-slate-200">
            <ShieldCheck size={16} className="text-cyan-400" /> {t('What do I use for what?')}
          </h2>
          <dl className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
            {GUIDE.map((g) => (
              <div key={g.q} className="flex flex-col">
                {/* i18n-dynamic */}
                <dt className="text-slate-400">{t(g.q)}</dt>
                {/* i18n-dynamic */}
                <dd className="text-cyan-300">→ {t(g.a)}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs text-slate-500">{t('None of these replaces the other: parity is not a backup. A good setup has snapshots and a copy outside the NAS.')}</p>
        </section>

        <SnapraidAdvice />

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Parity />
          <Snapshots />
          <Replication />
          <Rsync />
          <CloudSync />
          <ConfigBackup />
        </div>
      </div>
    </AdminChannelGate>
  );
}
