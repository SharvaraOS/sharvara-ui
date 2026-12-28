// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { FormEvent, useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { CacheMembers } from '@/components/CacheMembers';
import { CachePins } from '@/components/CachePins';
import { TabLink } from '@/components/TabLink';
import { OperationProgress } from '@/components/OperationProgress';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { formatBytes, formatPercent } from '@/lib/format';
import { L, t, tp } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';
import { CacheConfig, PoolInfoResponse } from '@/lib/types';
import { Help } from '@/components/Help';

const btn = 'rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:border-cyan-500 hover:text-cyan-400 disabled:cursor-not-allowed disabled:opacity-40';
const input = 'mt-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 outline-none focus:border-cyan-500 disabled:opacity-50';

function errText(e: unknown): string {
  return e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error');
}

/**
 * Write cache: usage, which folders live on it, the Mover schedule and the
 * manual "move now" controls. The disk itself is added/removed with the
 * slot cards above (role "cache"); this card only exists once one is added.
 */
const DRAIN_LABEL: Record<string, string> = {
  synced: L('succeeded'),
  blocked: L('blocked'),
  deferred: L('postponed (the system was busy)'),
  busy: L('busy (another task was running)'),
  nothing_eligible: L('nothing old enough to move'),
  error: L('failed'),
};

export function CacheCard({ info, onChanged }: { info: PoolInfoResponse; onChanged: () => void }) {
  const { data, error, refresh } = usePolling(api.getCacheStatus, 10_000, []);
  const [unit, setUnit] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [newOnly, setNewOnly] = useState('');

  // schedule form (edited locally, saved explicitly)
  const [auto, setAuto] = useState(true);
  const [time, setTime] = useState('01:00');
  const [minAge, setMinAge] = useState(60);
  const [minUsage, setMinUsage] = useState(0);
  // the watermarks: make room by itself above "high", warn at "warn" (0 = off)
  const [wmOn, setWmOn] = useState(true);
  const [high, setHigh] = useState(70);
  const [low, setLow] = useState(40);
  const [warnOn, setWarnOn] = useState(true);
  const [warn, setWarn] = useState(80);
  const [drainAge, setDrainAge] = useState(15);
  const [loadedFor, setLoadedFor] = useState('');
  useEffect(() => {
    if (!data?.has_cache) return;
    const key = JSON.stringify(data.config);
    if (key === loadedFor) return;
    setLoadedFor(key);
    setAuto(data.config.schedule !== '');
    setTime(data.config.schedule || '01:00');
    setMinAge(data.config.min_age_minutes);
    setMinUsage(data.config.min_usage_pct);
    setWmOn(data.config.high_watermark_pct > 0);
    setHigh(data.config.high_watermark_pct || 70);
    setLow(data.config.low_watermark_pct || 40);
    setWarnOn(data.config.warn_pct > 0);
    setWarn(data.config.warn_pct || 80);
    setDrainAge(data.config.drain_min_age_minutes || 15);
  }, [data, loadedFor]);

  if (!data?.has_cache) {
    return error && info.cache_slots?.length ? <p className="text-sm text-red-300">{t('Cannot fetch the cache status: {message}', { message: error.message })}</p> : null;
  }

  const cfg = data.config;
  const pct = data.total_bytes > 0 ? (data.used_bytes / data.total_bytes) * 100 : 0;
  const folders = data.folders ?? [];
  const running = data.running || !!unit;
  const poolOK = data.pool_state === 'HEALTHY';
  const pendingFiles = data.pending_files ?? 0;
  // The agent counts what the Mover still has to copy: not what stays on the cache for good (appdata, VM disks, "cache only").
  const cacheOnlyFiles = data.waiting_files ?? 0;
  const cacheOnlyBytes = data.waiting_bytes ?? 0;
  // 36 hours without a covering sync: the Mover raises the same warning as a notification.
  const pendingStale = !!data.pending_since && Date.now() - new Date(data.pending_since).getTime() > 36 * 3600 * 1000;

  async function act(fn: () => Promise<unknown>, after?: (r: unknown) => void) {
    setMsg(null);
    try {
      const r = await fn();
      after?.(r);
      refresh();
      onChanged();
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    }
  }
  const saveConfig = (next: CacheConfig, okText = t('Saved.')) =>
    act(() => api.configureCache(next), () => setMsg({ ok: true, text: okText }));

  function toggleOnly(path: string, on: boolean) {
    const only = on ? [...cfg.only, path] : cfg.only.filter((p) => p !== path);
    void saveConfig({ ...cfg, only });
  }
  function addOnly(e: FormEvent) {
    e.preventDefault();
    if (!newOnly.trim()) return;
    void saveConfig({ ...cfg, only: [...cfg.only, newOnly.trim()] }).then(() => setNewOnly(''));
  }
  function saveSchedule(e: FormEvent) {
    e.preventDefault();
    void saveConfig({ ...cfg, schedule: auto ? time : '', min_age_minutes: minAge, min_usage_pct: minUsage });
  }
  // low < high < warn <= 95 (the agent checks it too); an off part is not checked
  const wmProblem =
    wmOn && (low < 1 || low >= high)
      ? t('The lower limit must be below the upper limit.')
      : wmOn && warnOn && warn <= high
        ? t('The warning must be above the upper limit.')
        : warnOn && warn > 95
          ? t('The warning cannot be above 95%.')
          : drainAge < 1
            ? t('The minimum age is at least 1 minute.')
            : '';
  function saveWatermarks(e: FormEvent) {
    e.preventDefault();
    void saveConfig({ ...cfg, high_watermark_pct: wmOn ? high : 0, low_watermark_pct: low, warn_pct: warnOn ? warn : 0, drain_min_age_minutes: drainAge });
  }
  const warnLevel = cfg.warn_pct > 0 && pct >= cfg.warn_pct;

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-medium text-slate-200">{t('Write cache & Mover')}</h2>
        <div className="flex gap-2">
          <button
            className={btn}
            title={t('Copies the files to the data disks; the cache copy is erased after the next successful sync')}
            disabled={running || !poolOK || !data.mounted}
            onClick={() => void act(() => api.moveCache(false), (r) => setUnit((r as { unit_name: string }).unit_name))}
          >
            {t('Move now')}
          </button>
          <button
            className={btn}
            disabled={running || !poolOK || !data.mounted}
            title={t('Moves EVERYTHING, including the cache-only folders, and erases the cache copy at once (without waiting for a sync) — needed before you can remove the cache disk')}
            onClick={() => void act(() => api.moveCache(true), (r) => setUnit((r as { unit_name: string }).unit_name))}
          >
            {t('Move everything')}
          </button>
          {data.running && (
            <button className={`${btn} hover:!border-red-500 hover:!text-red-400`} onClick={() => void act(() => api.cancelCacheMove(), () => setUnit(''))}>
              {t('Stop the Mover')}
            </button>
          )}
        </div>
      </div>
      <Help className="mb-3 text-xs text-slate-500">
        {tx('New files in {path} land on the cache first (fast). The Mover then copies them to the data disks once they are old enough and no longer open. The copy on the cache stays until a SnapRAID sync has succeeded that began after the copying; only then is it erased. That way a file is always in two places, or under the parity. If the cache is full, the pool writes straight through to the data disks by itself.', { path: <code className="rounded bg-slate-800 px-1">/mnt/storage</code> })}
      </Help>

      <CacheMembers data={data} info={info} onChanged={() => { refresh(); onChanged(); }} onUnit={(u) => { setUnit(u); setTimeout(refresh, 1500); }} />

      <CachePins data={data} onUnit={(u) => { setUnit(u); setTimeout(refresh, 1500); }} />

      {cacheOnlyFiles > 0 && (
        <div className="mb-3 flex items-start gap-2 rounded-lg border border-amber-900/50 bg-amber-950/20 px-3 py-2 text-xs text-amber-300">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span>
            {tx('{n} file(s) ({size}) are only on the cache and are {not} covered by SnapRAID. They are only protected after the Mover has copied them and a sync has run afterwards.', { n: cacheOnlyFiles, size: formatBytes(cacheOnlyBytes), not: <strong>{t('not')}</strong> })}
          </span>
        </div>
      )}
      {pendingFiles > 0 && (
        <div
          className={`mb-3 flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
            pendingStale ? 'border-amber-900/50 bg-amber-950/20 text-amber-300' : 'border-slate-800 bg-slate-950/40 text-slate-300'
          }`}
        >
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span>
            {tx('{n} file(s) ({size}) are on the cache {and} on a data disk and are waiting for the next successful sync; then the cache copy disappears.', { n: pendingFiles, size: formatBytes(data.pending_bytes ?? 0), and: <strong>{t('and')}</strong> })}
            {pendingStale && (
              <>
                {' '}{t('They have been waiting since {time}. Check whether the sync is blocked (quarantine) or maintenance is off: as long as the cache does not empty, it fills up and the pool writes through to data disks without parity.', { time: (data.pending_since ?? '').replace('T', ' ').slice(0, 16) })}
              </>
            )}
            {data.last_sync_start ? ` ${t('Last successful sync began at {time}.', { time: data.last_sync_start.replace('T', ' ').slice(0, 16) })}` : ` ${t('No successful sync is known yet.')}`}
          </span>
        </div>
      )}
      {warnLevel && (
        <div className="mb-3 flex items-start gap-2 rounded-lg border border-amber-900/50 bg-amber-950/20 px-3 py-2 text-xs text-amber-300">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span>
            {tx('The cache is {pct} full. If it fills up, new files go {direct}: slower, and without parity or mirror until the next sync (the nightly one, or the extra sync in between under Maintenance). {extra}', {
              pct: formatPercent(pct, 0),
              direct: <strong>{t('straight to a data disk')}</strong>,
              extra: cfg.high_watermark_pct > 0 ? t('From {pct}% the system makes room by itself; if that does not work, see below why.', { pct: cfg.high_watermark_pct }) : t('Making room automatically is off: start the Mover and a sync, or turn it on below.'),
            })}
          </span>
        </div>
      )}
      {!poolOK && <p className="mb-3 text-xs text-amber-300">{t('The pool is {state}; the Mover only runs when the pool is HEALTHY.', { state: data.pool_state })}</p>}
      {!data.mounted && <p className="mb-3 text-xs text-red-400">{t('The cache disk is not mounted — new files now go straight to the data disks.')}</p>}

      <div className="mb-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
        <div>
          <p className="text-xs text-slate-500">{t('Usage')}</p>
          <div className="relative mt-1 h-1.5 rounded-full bg-slate-800" title={cfg.high_watermark_pct > 0 ? t('Make room from {high}%, down to about {low}%', { high: cfg.high_watermark_pct, low: cfg.low_watermark_pct }) : undefined}>
            <div className={`h-full rounded-full ${pct >= 95 ? 'bg-red-500' : warnLevel ? 'bg-amber-400' : 'bg-cyan-500'}`} style={{ width: `${Math.min(pct, 100)}%` }} />
            {cfg.high_watermark_pct > 0 && <span className="absolute -top-0.5 h-2.5 w-px bg-slate-400" style={{ left: `${cfg.low_watermark_pct}%` }} aria-hidden />}
            {cfg.high_watermark_pct > 0 && <span className="absolute -top-0.5 h-2.5 w-px bg-cyan-300" style={{ left: `${cfg.high_watermark_pct}%` }} aria-hidden />}
            {cfg.warn_pct > 0 && <span className="absolute -top-0.5 h-2.5 w-px bg-amber-300" style={{ left: `${cfg.warn_pct}%` }} aria-hidden />}
          </div>
          <p className="mt-1 text-xs text-slate-400">
            {t('{used} of {total} ({pct})', { used: formatBytes(data.used_bytes), total: formatBytes(data.total_bytes), pct: formatPercent(pct, 0) })}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500">{t('Next run')}</p>
          <p className="mt-1 text-slate-300">{data.timer_on && data.next_run ? data.next_run : t('off — manual only')}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">{t('Last run')}</p>
          <p className="mt-1 text-slate-300">
            {data.last
              ? `${data.last.finished.replace('T', ' ').slice(0, 16)} — ${data.last.flush ? t('{n} file(s) moved', { n: data.last.files }) : t('{n} file(s) copied', { n: data.last.files })}, ${formatBytes(data.last.bytes)}${data.last.errors ? `, ${t('{n} error(s)', { n: data.last.errors })}` : ''}`
              : t('not run yet')}
          </p>
          {data.last && (data.last.finalized_files ?? 0) > 0 && (
            <p className="text-xs text-slate-500">
              {t('{n} file(s) ({size}) erased from the cache after a successful sync.', { n: data.last.finalized_files ?? 0, size: formatBytes(data.last.finalized_bytes ?? 0) })}
            </p>
          )}
          {data.last && (data.last.skipped_busy > 0 || data.last.skipped_nospace > 0) && (
            <p className="text-xs text-slate-500">
              {data.last.skipped_busy > 0 && `${t('{n} skipped because in use.', { n: data.last.skipped_busy })} `}
              {data.last.skipped_nospace > 0 && t('{n} without free space on the data disks.', { n: data.last.skipped_nospace })}
            </p>
          )}
        </div>
      </div>

      {msg && <p className={`mb-2 text-sm ${msg.ok ? 'text-emerald-400' : 'text-red-400'}`}>{msg.text}</p>}
      {(unit || data.unit_name || data.member_op_unit || data.drain_unit) && <OperationProgress unitName={unit || data.unit_name || data.member_op_unit || data.drain_unit || ''} onDone={() => { setUnit(''); refresh(); onChanged(); setTimeout(refresh, 4000); setTimeout(refresh, 35000); }} />}

      {data.drain && (
        <p className={`mb-2 text-xs ${data.drain.outcome === 'blocked' || data.drain.outcome === 'error' ? 'text-red-300' : 'text-slate-400'}`}>
          {t('Last time room was made: {time} — {outcome}', { time: data.drain.time.replace('T', ' ').slice(0, 16), outcome: t(DRAIN_LABEL[data.drain.outcome] ?? data.drain.outcome) })} {/* i18n-dynamic */}
          {data.drain.message ? `: ${data.drain.message}` : ''} ({t('cache {from} → {to}', { from: formatPercent(data.drain.used_before_pct, 0), to: formatPercent(data.drain.used_after_pct, 0) })}).
          {data.drain.outcome === 'blocked' && (
            <>
              {' '}
              {tx('{link}; the system does not keep trying again.', { link: <TabLink href="/storage/#overzicht" className="underline">{t('Approve the sync or fix the situation')}</TabLink> })}
            </>
          )}
        </p>
      )}

      <h3 className="mt-4 text-xs font-medium text-slate-400">{t('Folders on the cache')}</h3>
      <Help className="mb-2 text-xs text-slate-500">
        {t('“Cache only” leaves a folder on the SSD (for example databases or appdata that must be fast). Those files are not moved by the Mover and are therefore not protected by SnapRAID either.')}
      </Help>
      {folders.length === 0 ? (
        <p className="text-sm text-slate-500">{t('The cache is empty.')}</p>
      ) : (
        <table className="w-full text-left text-xs">
          <thead className="text-slate-500">
            <tr>
              <th className="py-1.5 pr-3 font-medium">{t('Folder')}</th>
              <th className="py-1.5 pr-3 font-medium">{t('Files')}</th>
              <th className="py-1.5 pr-3 font-medium">{t('Size')}</th>
              <th className="py-1.5 font-medium">{t('Cache only')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70 text-slate-300">
            {folders.map((f) => (
              <tr key={f.path}>
                <td className="py-1.5 pr-3 font-mono text-cyan-400">{f.path === '' ? t('(loose files in the root)') : f.path}</td>
                <td className="py-1.5 pr-3">{f.files}</td>
                <td className="py-1.5 pr-3">{formatBytes(f.bytes)}</td>
                <td className="py-1.5">
                  {f.path === '' ? (
                    <span className="text-slate-600">—</span>
                  ) : (
                    <input type="checkbox" checked={f.only} onChange={(e) => toggleOnly(f.path, e.target.checked)} aria-label={t('Keep {path} on the cache only', { path: f.path })} />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <form onSubmit={addOnly} className="mt-3 flex flex-wrap items-end gap-2">
        <label className="text-xs font-medium text-slate-400">
          {tx('Add folder to “cache only” (path inside the pool, e.g. {example})', { example: <span className="font-mono">appdata</span> })}
          <input value={newOnly} onChange={(e) => setNewOnly(e.target.value)} className={`${input} block w-64`} placeholder="appdata" />
        </label>
        <button className={btn} type="submit" disabled={!newOnly.trim()}>
          {t('Add')}
        </button>
      </form>

      <h3 className="mt-5 text-xs font-medium text-slate-400">{t('Schedule & thresholds')}</h3>
      <form onSubmit={saveSchedule} className="mt-2 flex flex-wrap items-end gap-4">
        <label className="flex items-center gap-2 text-xs text-slate-300">
          <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> {t('Move automatically every night at')}
        </label>
        <input type="time" value={time} onChange={(e) => setTime(e.target.value)} disabled={!auto} className={input} aria-label={t('Time')} />
        <label className="text-xs font-medium text-slate-400">
          {t('Minimum age (minutes)')}
          <input type="number" min={0} max={43200} value={minAge} onChange={(e) => setMinAge(Number(e.target.value))} className={`${input} block w-28`} />
        </label>
        <label className="text-xs font-medium text-slate-400" title={t('Scheduled runs do nothing as long as the cache is less full. 0 = always move.')}>
          {t('Only move from % full')}
          <input type="number" min={0} max={99} value={minUsage} onChange={(e) => setMinUsage(Number(e.target.value))} className={`${input} block w-24`} />
        </label>
        <button className="rounded-lg bg-cyan-500 px-4 py-1.5 text-sm font-medium text-slate-950 hover:bg-cyan-400" type="submit">
          {t('Save')}
        </button>
      </form>
      <Help className="mt-2 text-xs text-slate-500">
        {t('Schedule the Mover before the nightly maintenance (time adjustable under Maintenance & schedule, default 02:00): what is copied then is protected by SnapRAID the same night and erased from the cache afterwards. The Mover waits by itself if a SnapRAID task is running.')}
      </Help>

      <h3 className="mt-5 text-xs font-medium text-slate-400">{t('If the cache fills up during the day')}</h3>
      <form onSubmit={saveWatermarks} className="mt-2 flex flex-wrap items-end gap-4">
        <label className="flex items-center gap-2 text-xs text-slate-300">
          <input type="checkbox" checked={wmOn} onChange={(e) => setWmOn(e.target.checked)} /> {t('Make room by itself above')}
        </label>
        <label className="text-xs font-medium text-slate-400">
          {t('Upper limit (% full)')}
          <input type="number" min={2} max={99} value={high} disabled={!wmOn} onChange={(e) => setHigh(Number(e.target.value))} className={`${input} block w-24`} />
        </label>
        <label className="text-xs font-medium text-slate-400" title={t('A guideline: the oldest files that bring the cache down to this go along. The cache only gets there after the sync covers the copies, and what comes in meanwhile does not count.')}>
          {t('Target level (% full)')}
          <input type="number" min={1} max={98} value={low} disabled={!wmOn} onChange={(e) => setLow(Number(e.target.value))} className={`${input} block w-24`} />
        </label>
        <label className="text-xs font-medium text-slate-400" title={t('Under pressure a file may go along if it has not been changed for this long. What fills the cache is all young, so the nightly minimum age would move nothing here. Open files stay.')}>
          {t('Minimum age with a full cache (min)')}
          <input type="number" min={1} max={43200} value={drainAge} disabled={!wmOn} onChange={(e) => setDrainAge(Number(e.target.value))} className={`${input} block w-28`} />
        </label>
        <label className="flex items-center gap-2 text-xs text-slate-300">
          <input type="checkbox" checked={warnOn} onChange={(e) => setWarnOn(e.target.checked)} /> {t('Warn from')}
        </label>
        <input type="number" min={51} max={95} value={warn} disabled={!warnOn} onChange={(e) => setWarn(Number(e.target.value))} className={`${input} w-20`} aria-label={t('Warning from % full')} />
        <button className="rounded-lg bg-cyan-500 px-4 py-1.5 text-sm font-medium text-slate-950 hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40" type="submit" disabled={!!wmProblem}>
          {t('Save')}
        </button>
      </form>
      {wmProblem && <p className="mt-1 text-xs text-amber-300">{wmProblem}</p>}
      <Help className="mt-2 text-xs text-slate-500">
        {t('The Mover runs once a night by default; if a lot comes in during the day, the cache can fill up sooner. Above the upper limit the system itself copies the oldest files to the data disks and syncs right after: only then is room freed, because the cache copy is only erased when a sync covers it. So that does not happen if the Safety Engine blocks the sync (you then get one notification and it is not retried every 5 minutes). If the cache fills up anyway, new files go straight to a data disk: slower, and without parity or mirror until the next sync. That is why the system warns before that point.')}
      </Help>
    </div>
  );
}
