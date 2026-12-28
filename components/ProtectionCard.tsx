// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, Loader2, ShieldAlert } from 'lucide-react';
import { usePolling } from '@/hooks/usePolling';
import { getProtection } from '@/lib/api';
import { formatBytes } from '@/lib/format';
import { L, t, tp } from '@/lib/i18n';
import { ProtectionLevel } from '@/lib/types';

const LOOK: Record<ProtectionLevel, { label: string; box: string; text: string; Icon: typeof CheckCircle2 }> = {
  protected: { label: L('All covered'), box: 'border-emerald-900/50 bg-emerald-950/10', text: 'text-emerald-400', Icon: CheckCircle2 },
  attention: { label: L('Covered, waiting for a sync'), box: 'border-amber-900/50 bg-amber-950/10', text: 'text-amber-300', Icon: Info },
  at_risk: { label: L('Not everything is covered'), box: 'border-red-900/60 bg-red-950/20', text: 'text-red-300', Icon: ShieldAlert },
  unknown: { label: L('Being calculated…'), box: 'border-slate-800 bg-slate-900/50', text: 'text-slate-400', Icon: Loader2 },
  no_pool: { label: L('No pool yet'), box: 'border-slate-800 bg-slate-900/50', text: 'text-slate-400', Icon: Info },
};

function ago(iso: string): string {
  const h = (Date.now() - new Date(iso).getTime()) / 3_600_000;
  if (!Number.isFinite(h)) return '';
  if (h < 1) return t('less than an hour ago');
  if (h < 48) return tp('{n} hour ago', '{n} hours ago', Math.floor(h));
  return tp('{n} day ago', '{n} days ago', Math.floor(h / 24));
}

/** Which data would be lost if a disk failed right now? */
export function ProtectionCard() {
  // While the numbers are being recalculated (right after a sync) ask again every second or so instead of waiting for the
  // next normal tick, so the card shows the result of a sync as soon as it is there.
  const [fast, setFast] = useState(false);
  const { data } = usePolling(getProtection, fast ? 1_500 : 10_000, [], { refreshOnChange: true });
  const computing = !!data && (data.computing || data.level === 'unknown');
  useEffect(() => setFast(computing), [computing]);
  if (!data) return null;
  const look = LOOK[data.level] ?? LOOK.unknown;
  const Icon = look.Icon;
  const changed = data.added + data.updated;
  return (
    <div className={`rounded-xl border p-4 ${look.box}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className={`flex items-center gap-2 text-sm font-medium ${look.text}`}>
          <Icon size={16} className={data.level === 'unknown' ? 'animate-spin' : ''} /> {t('Protection: {state}', { state: t(look.label) /* i18n-dynamic */ })}
        </h2>
        {data.level !== 'no_pool' && <span className="text-xs text-slate-500">
          {data.last_sync_start ? t('Last successful sync: {when}', { when: ago(data.last_sync_start) }) : t('Last successful sync: unknown')}
          {data.sync_running ? ` · ${t('a sync is running')}` : ''}
          {data.extra_sync_every_h > 0 ? ` · ${t('extra sync every {n} hours', { n: data.extra_sync_every_h })}` : ''}
        </span>}
      </div>
      {(() => {
        const plain = data.reasons.filter((r) => r.group !== 'mirror');
        const mirror = data.reasons.filter((r) => r.group === 'mirror');
        const list = (rows: typeof data.reasons) => (
          <ul className="mt-3 space-y-1.5">
            {rows.map((r, i) => (
            <li key={i} className={`flex items-start gap-2 text-xs ${r.level === 'at_risk' ? 'text-red-300' : r.level === 'attention' ? 'text-amber-300' : r.level === 'unknown' ? 'text-slate-400' : 'text-slate-300'}`}>
              {r.level === 'at_risk' ? <AlertTriangle size={13} className="mt-0.5 shrink-0" /> : <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-current" />}
              <span>{r.text}</span>
            </li>
          ))}
          </ul>
        );
        return (
          <>
            {plain.length > 0 && list(plain)}
            {mirror.length > 0 && (
              <div className="mt-3">
                <p className="text-xs font-medium text-slate-400">{t('Protected by the mirrored cache only (not by SnapRAID):')}</p>
                {list(mirror)}
              </div>
            )}
          </>
        );
      })()}
      {/* Only the figures that are not zero: a row of "0 bestanden" is noise, and the reasons above already carry the story. */}
      {(() => {
        const rows: { k: string; v: string }[] = [];
        if (data.computing && !data.checked_at) rows.push({ k: t('On the array, not synced yet'), v: '…' });
        else if (changed > 0 || data.removed > 0) rows.push({ k: t('On the array, not synced yet'), v: `${tp('{n} file', '{n} files', changed)}, ${data.sampled ? t('at least {size}', { size: formatBytes(data.changed_bytes) }) : formatBytes(data.changed_bytes)}` });
        if (data.cache_present && data.cache_only_files > 0) rows.push({ k: t('Only on the cache'), v: `${tp('{n} file', '{n} files', data.cache_only_files)}, ${formatBytes(data.cache_only_bytes)} ${data.cache_mirrored ? t('(mirrored)') : t('(no mirror)')}` });
        if (data.pending_files > 0) rows.push({ k: t('Waiting for a sync'), v: `${tp('{n} file', '{n} files', data.pending_files)}, ${formatBytes(data.pending_bytes)}` });
        if (rows.length === 0) return null;
        return (
          <dl className="mt-3 grid gap-x-6 gap-y-1 text-xs sm:grid-cols-3">
            {rows.map((r) => (
              <div key={r.k} className="flex gap-2">
                <dt className="text-slate-500">{r.k}:</dt>
                <dd className="text-slate-300">{r.v}</dd>
              </div>
            ))}
          </dl>
        );
      })()}
    </div>
  );
}
