// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

import Link from 'next/link';
import { HardDrive } from 'lucide-react';
import { StatusBadge } from '@/components/StatusBadge';
import { diskVerdict, LEVEL_LABEL, summarizeDisks } from '@/lib/health';
import type { DiskStatus } from '@/lib/types';
import { t, tp } from '@/lib/i18n';

function Row({ label, value, tone }: { label: string; value: React.ReactNode; tone?: 'warn' | 'bad' }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <dt className="text-slate-400">{label}</dt>
      <dd className={`text-right tabular-nums ${tone === 'bad' ? 'font-medium text-red-400' : tone === 'warn' ? 'font-medium text-amber-400' : 'text-slate-200'}`}>{value}</dd>
    </div>
  );
}

const deg = (v: number | null) => (v === null ? '—' : `${Math.round(v)} °C`);

/** SMART per physical disk and the temperatures. */
export function DiskHealthCard({ disks }: { disks: DiskStatus[] | undefined }) {
  const loaded = disks !== undefined;
  const s = summarizeDisks(disks ?? []);
  const v = diskVerdict(disks ?? []);
  const noSmartAtAll = loaded && s.physical > 0 && s.unavailable === s.physical;
  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/50 p-4" aria-label={t('Disk health')}>
      <header className="mb-2 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-medium text-slate-300">
          <HardDrive size={15} className="text-cyan-400" />
          {t('Disk health')}
        </h2>
        {loaded && <StatusBadge level={v.level} label={noSmartAtAll && v.level === 'ok' ? t('No problems known') : t(LEVEL_LABEL[v.level])} /* i18n-dynamic */ />}
      </header>

      {!loaded ? (
        <p className="text-sm text-slate-500">{t('Loading…')}</p>
      ) : s.physical === 0 ? (
        <p className="text-sm text-slate-500">{t('No disks found.')}</p>
      ) : (
        <>
          <dl className="divide-y divide-slate-800/70">
            <Row label={t('Disks')} value={s.physical} />
            <Row label={t('SMART OK')} value={s.ok} />
            {s.warn > 0 && <Row label={t('Needs attention')} value={s.warn} tone="warn" />}
            {s.critical > 0 && <Row label={t('Critical')} value={s.critical} tone="bad" />}
            {s.unavailable > 0 && <Row label={t('SMART unavailable')} value={s.unavailable} />}
            <Row label={t('Highest temperature')} value={deg(s.hottest)} tone={s.hottest !== null && s.hottest >= 55 ? 'warn' : undefined} />
            <Row label={t('Lowest temperature')} value={deg(s.coolest)} />
            <Row label={t('Average temperature')} value={deg(s.average)} />
          </dl>
          {noSmartAtAll && (
            <p className="mt-2 text-xs text-slate-500">
              {t('No disk reports SMART data (normal for virtual disks). The condition of the disks cannot be judged then; “no problems known” only means that nothing has been reported.')}
            </p>
          )}
          {s.standby > 0 && <p className="mt-2 text-xs text-slate-500">{tp('{n} disk is in standby: its value is the last known one, it was not woken for it.', '{n} disks are in standby: their values are the last known ones, they were not woken for it.', s.standby)}</p>}
          <Link href="/storage/" className="mt-3 inline-block text-xs text-cyan-400 hover:text-cyan-300">
            {t('View disks')}
          </Link>
        </>
      )}
    </section>
  );
}
