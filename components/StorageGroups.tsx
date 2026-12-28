// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

// Storage page overview: one card per group (system, main pool, cache, each extra pool) in the same compact
// layout, then the per-disk detail cards folded away underneath.

import { TabLink } from '@/components/TabLink';
import { DiskCard } from '@/components/DiskCard';
import { extraPoolStatus, redundancyText, useExtraPools } from '@/components/ExtraPoolsSummary';
import { disksTone, PoolRow, StoragePoolCard, Tone } from '@/components/StoragePoolCard';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { L, t } from '@/lib/i18n';
import { DiskStatus, PoolStatus } from '@/lib/types';

const TONE_LABEL: Record<Tone, string> = { ok: L('Healthy'), warn: L('Attention'), bad: L('Problem') };

/** One row per physical disk under a filesystem; a multi-disk filesystem (the mirrored cache) has one per member. */
function rowsOf(d: DiskStatus, tag?: string): PoolRow[] {
  const devs = d.devices ?? [];
  if (devs.length > 1 && d.members && d.members.length > 0) {
    return devs.map((dev) => {
      const m = d.members?.find((x) => x.device === dev);
      return { key: `${d.name}-${dev}`, name: dev, device: dev, tag, health: m?.health, standby: m?.standby, fsBad: d.btrfs_clean === false };
    });
  }
  return [{ key: d.name, name: d.name === 'boot' || d.role === 'cache' ? (devs[0] ?? d.name) : d.name, device: devs.length > 1 ? undefined : (devs[0] ?? d.device), tag, size: d.total_bytes, health: d.health, standby: d.standby, fsBad: d.btrfs_clean === false }];
}

function usageOf(ds: DiskStatus[]) {
  const total = ds.reduce((a, d) => a + (d.total_bytes ?? 0), 0);
  const used = ds.reduce((a, d) => a + (d.used_bytes ?? 0), 0);
  return { used, total };
}

export function StorageGroups({ disks, pool }: { disks: DiskStatus[]; pool: PoolStatus }) {
  const { data: cache } = usePolling(api.getCacheStatus, 20_000, []);
  const { pools: extra, loaded: extraLoaded } = useExtraPools();

  const boot = disks.filter((d) => d.role === 'boot');
  const data = disks.filter((d) => d.role === 'data');
  const parity = disks.filter((d) => d.role === 'parity');
  const cacheDisks = disks.filter((d) => d.role === 'cache');

  const bootRows = boot.flatMap((d) => rowsOf(d));
  const mainRows = [...data.flatMap((d) => rowsOf(d, 'data')), ...parity.flatMap((d) => rowsOf(d, t('parity')))];
  const mainTone = disksTone(mainRows);
  const parityText =
    parity.length === 0
      ? t('no parity yet: files are not protected against a failed disk')
      : parity.length === 1
        ? t('SnapRAID parity: one disk may fail')
        : t('SnapRAID parity: {n} disks may fail at the same time', { n: parity.length });

  const cacheRows = cacheDisks.flatMap((d) => rowsOf(d));
  let cacheStatus: { label: string; tone: Tone } = { label: t(TONE_LABEL[disksTone(cacheRows)]), tone: disksTone(cacheRows) }; // i18n-dynamic
  let cacheNote: string | undefined;
  if (cache?.has_cache) {
    const mirrored = cache.profile === 'raid1';
    cacheNote = mirrored ? t('mirrored: one disk may fail') : t('one disk: no redundancy, files stay here until the Mover moves them');
    if (cache.health === 'degraded') cacheStatus = { label: t('Degraded'), tone: 'bad' };
    else if (cache.health === 'unmirrored') cacheStatus = { label: t('Not mirrored'), tone: 'warn' };
    else if (cacheStatus.tone === 'ok' && !mirrored) cacheStatus = { label: t('Healthy · no redundancy'), tone: 'ok' };
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {boot.length > 0 && (
          /* i18n-dynamic */
          <StoragePoolCard title={t('System')} kind={boot[0]?.fs_type || 'xfs'} status={{ label: t(TONE_LABEL[disksTone(bootRows)]), tone: disksTone(bootRows) }} mountPoint="/" usage={usageOf(boot)} rows={bootRows} />
        )}
        <StoragePoolCard
          title={t('Main pool')}
          kind="MergerFS + SnapRAID"
          status={!pool.mounted ? { label: t('Not mounted'), tone: 'bad' } : { label: t(TONE_LABEL[mainTone]), tone: mainTone }} // i18n-dynamic
          mountPoint={pool.mount_point}
          usage={pool.mounted && (pool.total_bytes ?? 0) > 0 ? { used: (pool.total_bytes ?? 0) - (pool.free_bytes ?? 0), total: pool.total_bytes ?? 0 } : null}
          note={data.length > 0 ? parityText : t('No pool yet: create it under Disks & array.')}
          rows={mainRows}
          href="/storage/#schijven"
        />
        {cacheDisks.length > 0 && (
          <StoragePoolCard
            title={t('Cache')}
            kind={cache?.profile ?? 'btrfs'}
            status={cacheStatus}
            mountPoint={cacheDisks[0]?.mount_point}
            usage={usageOf(cacheDisks)}
            note={cacheNote}
            rows={cacheRows}
            href="/storage/#cache"
          />
        )}
        {extra.map((p) => (
          <StoragePoolCard
            key={p.name}
            title={p.name}
            kind={t('extra pool · {profile}', { profile: p.profile })}
            status={extraPoolStatus(p)}
            mountPoint={p.mount_point}
            usage={p.mounted ? { used: p.used_bytes, total: p.total_bytes } : null}
            note={redundancyText(p)}
            rows={p.devs.map((dv) => {
              const name = dv.path.replace('/dev/', '');
              const m = disks.find((d) => d.role === 'pool' && d.name === p.name)?.members?.find((x) => x.device === name);
              return { key: `${p.name}-${dv.devid}`, name: dv.missing ? t('missing') : name, device: name, size: dv.size_bytes, missing: dv.missing, health: m?.health, standby: m?.standby };
            })}
            href="/storage/#extra"
          />
        ))}
      </div>
      {extraLoaded && extra.length === 0 && (
        <div className="rounded-xl border border-dashed border-slate-800 p-4 text-sm text-slate-500">
          {t('No extra pool yet. Create a separate pool for fast SSD storage—ideal for VMs and Docker.')}{' '}
          <TabLink href="/storage/#extra" className="text-cyan-400 hover:text-cyan-300">{t('Add pool →')}</TabLink>
        </div>
      )}

      <details className="rounded-xl border border-slate-800 bg-slate-900/30 p-4">
        <summary className="cursor-pointer text-sm text-slate-400">{t('Details per disk (SMART, hours, wear)')}</summary>
        <p className="mt-3 text-xs text-slate-500">
          {t('Standard self-test schedule: a short test every night at 02:00, a long test once a month, one disk per day.')}
        </p>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {disks.map((d) => (
            <DiskCard key={d.mount_point} disk={d} />
          ))}
        </div>
      </details>
    </div>
  );
}
