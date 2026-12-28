// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Loader2, RefreshCw, Trash2 } from 'lucide-react';
import { AdminChannelGate } from '@/components/AdminChannelGate';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { formatBytes } from '@/lib/format';
import { L, locale, t } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';
import type { CapacityLevel, CapacityReading, CapacityResponse } from '@/lib/types';
import { Help } from '@/components/Help';

function errMsg(e: unknown): string {
  if (e instanceof ApiError) return e.detail || e.code;
  return e instanceof Error ? e.message : t('Unknown error');
}

const btn = 'rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 transition hover:border-cyan-500 hover:text-cyan-400 disabled:opacity-40';
const card = 'rounded-2xl border border-slate-800 bg-slate-900/50 p-5';
const input = 'w-24 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-slate-200 focus:border-cyan-500 focus:outline-none';
const GIB = 1024 ** 3;

const BAR: Record<CapacityLevel, string> = { ok: 'bg-emerald-500', warn: 'bg-amber-500', critical: 'bg-red-500' };
const TXT: Record<CapacityLevel, string> = { ok: 'text-slate-300', warn: 'text-amber-400', critical: 'text-red-400' };
const LABEL: Record<CapacityLevel, string> = { ok: L('fine'), warn: L('filling up'), critical: L('full') };

function fmtTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' });
}

function Notice({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <p className={`rounded-lg border px-4 py-2 text-sm ${ok ? 'border-emerald-900/50 bg-emerald-950/20 text-emerald-300' : 'border-red-900/50 bg-red-950/20 text-red-300'}`}>
      {children}
    </p>
  );
}

function Bar({ r }: { r: CapacityReading }) {
  const pct = Math.max(0, Math.min(100, r.pct));
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-slate-200">{r.label}</span>
        <span className={`text-xs ${TXT[r.level]}`}>
          {t('{pct}% · {used} of {total}', { pct: r.pct.toFixed(0), used: formatBytes(r.used), total: formatBytes(r.total) })}
          {/* i18n-dynamic */}
          {r.level !== 'ok' && <span className="ml-2 font-medium">({t(LABEL[r.level])})</span>}
        </span>
      </div>
      <div className="relative h-2 overflow-hidden rounded-full bg-slate-800" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full ${BAR[r.level]}`} style={{ width: `${pct}%` }} />
        {/* thresholds */}
        <span className="absolute top-0 h-full w-px bg-slate-500/70" style={{ left: `${r.warn_pct}%` }} />
        <span className="absolute top-0 h-full w-px bg-slate-400/90" style={{ left: `${Math.min(r.crit_pct, 100)}%` }} />
      </div>
    </div>
  );
}

function Thresholds({ data, onSaved }: { data: CapacityResponse; onSaved: (d: CapacityResponse) => void }) {
  const [warn, setWarn] = useState(data.config.warn_pct);
  const [crit, setCrit] = useState(data.config.crit_pct);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    setWarn(data.config.warn_pct);
    setCrit(data.config.crit_pct);
  }, [data.config.warn_pct, data.config.crit_pct]);
  const dirty = warn !== data.config.warn_pct || crit !== data.config.crit_pct;
  const valid = warn >= 50 && crit <= 99 && warn < crit;

  async function save() {
    setBusy(true);
    setNotice(null);
    try {
      onSaved(await api.setCapacityThresholds(warn, crit));
      setNotice({ ok: true, text: t('Saved.') });
    } catch (e) {
      setNotice({ ok: false, text: errMsg(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={card}>
      <h2 className="mb-1 text-sm font-medium text-slate-200">{t('When to warn?')}</h2>
      <Help className="mb-4 text-xs text-slate-500">
        {t('For the pool and every data disk. You get one notification per crossing (no repeat every few minutes) and a notification when it is fine again. A full disk makes snapshots, the Mover and the SnapRAID sync slower or makes them fail.')}
      </Help>
      <div className="flex flex-wrap items-end gap-4">
        <label className="text-xs text-slate-400">
          <span className="mb-1 block">{t('Warning at (%)')}</span>
          <input type="number" min={50} max={98} className={input} value={warn} onChange={(e) => setWarn(Number.parseInt(e.target.value, 10) || 0)} />
        </label>
        <label className="text-xs text-slate-400">
          <span className="mb-1 block">{t('Critical at (%)')}</span>
          <input type="number" min={51} max={99} className={input} value={crit} onChange={(e) => setCrit(Number.parseInt(e.target.value, 10) || 0)} />
        </label>
        <button onClick={save} disabled={busy || !dirty || !valid} className={btn}>
          {busy ? t('Saving…') : t('Save')}
        </button>
      </div>
      {!valid && <p className="mt-2 text-xs text-amber-400">{t('Warning must be at least 50, critical at most 99, and warning lower than critical.')}</p>}
      {notice && <div className="mt-3"><Notice ok={notice.ok}>{notice.text}</Notice></div>}
    </div>
  );
}

function Quotas({ data, onChanged }: { data: CapacityResponse; onChanged: (d: CapacityResponse) => void }) {
  const [share, setShare] = useState('');
  const [gb, setGb] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const status = new Map((data.status?.quotas ?? []).map((q) => [q.share, q]));
  const free = data.shares.filter((s) => !data.config.quotas.some((q) => q.share === s.name));
  const chosen = share || free[0]?.name || '';
  const limit = Number.parseFloat(gb.replace(',', '.'));
  const ok = chosen !== '' && Number.isFinite(limit) && limit >= 1 / 1024;

  async function set(name: string, bytes: number) {
    setBusy(true);
    setNotice(null);
    try {
      onChanged(await api.setQuota(name, bytes));
      setNotice({ ok: true, text: bytes > 0 ? t('Quota for {name} set. The first measurement can take a while.', { name }) : t('Quota of {name} removed.', { name }) });
      setGb('');
      setShare('');
    } catch (e) {
      setNotice({ ok: false, text: errMsg(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={card}>
      <h2 className="mb-1 text-sm font-medium text-slate-200">{t('Quota per share')}</h2>
      <Help className="mb-4 text-xs text-slate-500">
        {tx('A quota here is a {soft}: the pool consists of separate disks that together form one folder, and then no filesystem can refuse writing per share. That is why Sharvara measures the size of the share, warns at 80% and at 100%, and lets Windows and Mac see the share as a disk of that size (free space = quota minus usage). Nothing is ever blocked or deleted. The size is measured again every half hour.', { soft: <strong>{t('soft limit')}</strong> })}
      </Help>

      {data.config.quotas.length === 0 ? (
        <p className="mb-4 text-sm text-slate-500">{t('No quotas set yet.')}</p>
      ) : (
        <div className="mb-5 space-y-4">
          {data.config.quotas.map((q) => {
            const st = status.get(q.share);
            return (
              <div key={q.share} className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  {st && !st.missing && st.measured ? (
                    <Bar r={{ ...st, label: t('{share} (limit {size})', { share: q.share, size: formatBytes(q.limit_bytes) }) }} />
                  ) : (
                    <p className="text-sm text-slate-300">
                      {q.share} <span className="text-xs text-slate-500">{t('limit {size}', { size: formatBytes(q.limit_bytes) })} ·{' '}
                        {st?.missing ? <span className="text-amber-400">{t('this share no longer exists')}</span> : t('being measured…')}</span>
                    </p>
                  )}
                  {st?.measured && <p className="mt-1 text-[11px] text-slate-600">{t('Measured at {time}', { time: fmtTime(st.measured) })}</p>}
                </div>
                <button onClick={() => set(q.share, 0)} disabled={busy} className={`${btn} hover:border-red-500 hover:text-red-400`} title={t('Remove quota (the data stays)')}>
                  <Trash2 size={12} className="mr-1 inline" />
                  {t('Remove')}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {free.length === 0 && data.shares.length === 0 ? (
        <p className="text-xs text-slate-500">
          {tx('There are no SMB shares yet. Create one on the {link}.', { link: <Link href="/shares/" className="text-cyan-400 underline">{t('Shares page')}</Link> })}
        </p>
      ) : free.length > 0 ? (
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs text-slate-400">
            <span className="mb-1 block">{t('Share')}</span>
            <select className={`${input} w-44`} value={chosen} onChange={(e) => setShare(e.target.value)}>
              {free.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
            </select>
          </label>
          <label className="text-xs text-slate-400">
            <span className="mb-1 block">{t('Limit (GB)')}</span>
            <input className={input} inputMode="decimal" placeholder={t('e.g. 500')} value={gb} onChange={(e) => setGb(e.target.value)} />
          </label>
          <button onClick={() => set(chosen, Math.round(limit * GIB))} disabled={busy || !ok} className={btn}>
            {busy ? t('Working…') : t('Set quota')}
          </button>
        </div>
      ) : (
        <p className="text-xs text-slate-500">{t('Every SMB share already has a quota.')}</p>
      )}
      {notice && <div className="mt-3"><Notice ok={notice.ok}>{notice.text}</Notice></div>}
    </div>
  );
}

export default function CapacityPage() {
  const { data, loading, error, refresh } = usePolling(api.getCapacity, 15_000, [], { slow: true });
  const [local, setLocal] = useState<CapacityResponse | null>(null);
  // After a change we show the server's answer straight away; the next poll takes over again.
  useEffect(() => setLocal(null), [data]);
  const view = local ?? data;
  const st = view?.status;

  return (
    <AdminChannelGate>
      <div className="space-y-6">
        <div className="flex items-start justify-between gap-4">
          <Help className="text-sm text-slate-500">
            {t('How full the pool and your disks are, and how much each share uses. Sharvara reports it in time, before it goes wrong.')}
          </Help>
          <button onClick={refresh} className={`${btn} flex shrink-0 items-center gap-1.5`}>
            <RefreshCw size={13} /> {t('Refresh')}
          </button>
        </div>

        {loading && !view && <div className="flex items-center gap-2 text-sm text-cyan-400"><Loader2 size={15} className="animate-spin" /> {t('Loading…')}</div>}
        {error && !view && (
          <div className="rounded-lg border border-red-900/50 bg-red-950/20 p-4 text-sm text-red-300">
            <p>{t('Cannot fetch the data: {message}', { message: error.message })}</p>
            {/totp/i.test(error.message) && (
              <p className="mt-2">
                {tx('Admin functions require two-step verification. {link}.', { link: <Link href="/settings/" className="text-cyan-400 underline">{t('Turn on 2FA in Settings')}</Link> })}
              </p>
            )}
          </div>
        )}

        {view && (
          <>
            <div className={`${card} space-y-4`}>
              <h2 className="text-sm font-medium text-slate-200">{t('Fill level')}</h2>
              {!st || (!st.pool && st.disks.length === 0) ? (
                <p className="text-sm text-slate-500">{t('No measurement yet. The check runs every 5 minutes and only when the pool is mounted.')}</p>
              ) : (
                <>
                  {st.pool && <Bar r={st.pool} />}
                  {st.disks.map((d) => <Bar key={d.key} r={d} />)}
                  <p className="text-[11px] text-slate-600">
                    {t('Measured at {time}. Ticks: warning ({warn}%) and critical ({crit}%). Parity and cache do not count here: the Mover keeps the cache empty.', { time: fmtTime(st.time), warn: st.warn_pct, crit: st.crit_pct })}
                  </p>
                </>
              )}
            </div>
            <Thresholds data={view} onSaved={setLocal} />
            <Quotas data={view} onChanged={setLocal} />
          </>
        )}
      </div>
    </AdminChannelGate>
  );
}
