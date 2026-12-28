// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import Link from 'next/link';
import { Database } from 'lucide-react';
import { StatusBadge } from '@/components/StatusBadge';
import { useAuth } from '@/hooks/useAuth';
import { usePolling } from '@/hooks/usePolling';
import { getPoolIntegrity } from '@/lib/api';
import { useAdminAccess } from '@/lib/adminChannel';
import { diskVerdict, LEVEL_LABEL, storageVerdict } from '@/lib/health';
import type { DiskIntegrity, StorageDisksResponse } from '@/lib/types';
import { t, tp } from '@/lib/i18n';

function Row({ label, value, tone }: { label: string; value: React.ReactNode; tone?: 'warn' | 'bad' }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <dt className="text-slate-400">{label}</dt>
      <dd className={`text-right ${tone === 'bad' ? 'font-medium text-red-400' : tone === 'warn' ? 'font-medium text-amber-400' : 'text-slate-200'}`}>{value}</dd>
    </div>
  );
}

/**
 * The scrub of the Btrfs disks. Only for an admin who can use the admin routes (the same conditions as AdminChannelGate): the
 * integrity route asks agentd to run commands as root on every call, so it is not asked by anyone who would only get a 403,
 * and then only every 5 minutes. Its own component, so the polling hook does not exist for everybody else.
 */
function ScrubRow() {
  const { data } = usePolling(getPoolIntegrity, 300_000, [], { refreshOnChange: false, slow: true });
  if (!data) return null;
  const mounted = data.disks.filter((d) => d.mounted);
  if (mounted.length === 0) return null;
  if (data.scrub_running) return <Row label={t('Scrub')} value={t('running…')} />;
  const done = mounted.filter((d: DiskIntegrity) => d.scrub.status !== 'never' && d.scrub.status !== 'running');
  if (done.length === 0) return <Row label={t('Scrub')} value={t('never yet')} />;
  const latest = [...done].sort((a, b) => (Date.parse(b.scrub.started) || 0) - (Date.parse(a.scrub.started) || 0))[0];
  if (!latest) return null;
  const errors = mounted.reduce((n, d) => n + (d.errors || 0), 0);
  const aborted = done.some((d) => d.scrub.status === 'aborted');
  return (
    <>
      <Row label={t('Last scrub')} value={`${latest.scrub.started}${latest.scrub.duration ? ` (${latest.scrub.duration})` : ''}`} tone={aborted ? 'warn' : undefined} />
      <Row label={t('Scrub errors')} value={errors === 0 ? t('none') : errors} tone={errors > 0 ? 'bad' : undefined} />
    </>
  );
}

/** The state of the pool and of Btrfs. */
export function StorageHealthCard({ data }: { data: StorageDisksResponse | null | undefined }) {
  const access = useAdminAccess();
  const { user } = useAuth();
  const canScrub = access === 'allowed' && user?.role === 'admin' && user.totp_enabled === true;
  const verdict = data ? storageVerdict(data) : null;
  const btrfs = data ? data.disks.filter((d) => d.btrfs_clean !== undefined) : [];
  const btrfsBad = data ? diskVerdict(data.disks).btrfsErrors : 0;
  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/50 p-4" aria-label={t('Storage health')}>
      <header className="mb-2 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-medium text-slate-300">
          <Database size={15} className="text-cyan-400" />
          {t('Storage health')}
        </h2>
        {verdict && <StatusBadge level={verdict.level} label={t(LEVEL_LABEL[verdict.level])} /> /* i18n-dynamic */}
      </header>
      {!data ? (
        <p className="text-sm text-slate-500">{t('Loading…')}</p>
      ) : (
        <>
          <dl className="divide-y divide-slate-800/70">
            <Row label={t('Pool')} value={data.pool.mounted ? t('mounted') : t('not mounted')} tone={data.pool.mounted ? undefined : 'bad'} />
            <Row
              label={t('Btrfs check')}
              value={btrfs.length === 0 ? t('not applicable') : btrfsBad === 0 ? tp('{n} disk clean', '{n} disks clean', btrfs.length) : t('{n} with errors', { n: btrfsBad })}
              tone={btrfsBad > 0 ? 'bad' : undefined}
            />
            {canScrub && <ScrubRow />}
          </dl>
          <p className="mt-2 text-xs text-slate-500">{verdict?.detail}</p>
          <Link href="/storage/" className="mt-2 inline-block text-xs text-cyan-400 hover:text-cyan-300">
            {t('View storage')}
          </Link>
        </>
      )}
    </section>
  );
}
