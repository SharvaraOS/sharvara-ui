// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

// Docker cleanup (Docker → Onderhoud): look first, then clean, and keep the answer in this card.

import { CheckCircle2, Loader2, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Help } from '@/components/Help';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { t } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';
import type { DockerCleanupItem, DockerCleanupResult } from '@/lib/types';

const btn = 'flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:border-cyan-500 hover:text-cyan-400 disabled:cursor-not-allowed disabled:opacity-40';

function size(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)} GB`;
  if (n >= 1e6) return `${Math.round(n / 1e6)} MB`;
  if (n >= 1e3) return `${Math.round(n / 1e3)} kB`;
  return `${n} B`;
}

function List({ title, items, empty, showSize }: { title: string; items: DockerCleanupItem[]; empty: string; showSize: boolean }) {
  return (
    <div>
      <p className="text-xs font-medium text-slate-300">
        {title} <span className="font-normal text-slate-500">({items.length})</span>
      </p>
      {items.length === 0 ? (
        <p className="text-xs text-slate-600">{empty}</p>
      ) : (
        <ul className="mt-1 max-h-40 overflow-auto text-xs text-slate-400">
          {items.map((i) => (
            <li key={i.name + i.detail} className="flex justify-between gap-3 py-0.5">
              <span className="min-w-0 break-all">
                {i.name}
                {i.detail && <span className="text-slate-600"> · {i.detail}</span>}
              </span>
              {showSize && i.size > 0 && <span className="shrink-0 font-mono text-slate-500">{size(i.size)}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function DockerCleanup({ onDone }: { onDone: () => void }) {
  const [plan, setPlan] = useState<DockerCleanupResult | null>(null);
  const [result, setResult] = useState<DockerCleanupResult | null>(null);
  const [unused, setUnused] = useState(false);
  const [cache, setCache] = useState(false);
  const [busy, setBusy] = useState<'look' | 'clean' | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function run(kind: 'look' | 'clean') {
    setBusy(kind);
    setErr(null);
    try {
      const r = await api.dockerCleanup(kind === 'look', unused, cache);
      if (kind === 'look') {
        setPlan(r);
        setResult(null);
      } else {
        setResult(r);
        setPlan(null);
        onDone();
      }
    } catch (e) {
      setErr(e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error'));
    } finally {
      setBusy(null);
    }
  }

  // A cleanup runs in the background (removing images takes time): follow it until it ends.
  const running = result?.phase === 'running';
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      api.dockerCleanupStatus().then(
        (r) => {
          setResult(r);
          if (r.phase !== 'running') onDone();
        },
        () => undefined,
      );
    }, 2000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  const nothing = plan && plan.containers.length + plan.dangling.length + plan.unused.length === 0 && plan.build_cache_bytes === 0;
  const total = plan
    ? plan.dangling.reduce((n, i) => n + i.size, 0) + (unused ? plan.unused.reduce((n, i) => n + i.size, 0) : 0) + (cache ? plan.build_cache_bytes : 0)
    : 0;

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
      <h2 className="text-sm font-medium text-slate-200">{t('Maintenance')}</h2>
      <Help className="mt-1 text-xs text-slate-500">
        {t('Clean up stopped containers, unused images and, if you want, the build cache. Your data, your Docker volumes and everything that is running stay. First you see what would disappear.')}
      </Help>

      {!plan && (
        <button className={`${btn} mt-3`} disabled={busy !== null} onClick={() => void run('look')}>
          {busy === 'look' ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />} {t('See what can be cleaned up')}
        </button>
      )}

      {err && <p className="mt-3 text-xs text-red-300">{err}</p>}

      {plan && (
        <div className="mt-4 space-y-4">
          {nothing ? (
            <p className="flex items-center gap-2 text-sm text-emerald-400"><CheckCircle2 size={15} /> {t('Nothing to clean up.')}</p>
          ) : (
            <>
              <List title={t('Stopped containers')} items={plan.containers} empty={t('None.')} showSize={false} />
              <List title={t('Unused images without a name (old versions)')} items={plan.dangling} empty={t('None.')} showSize />
              <label className="flex items-start gap-2 text-sm text-slate-300">
                <input type="checkbox" className="mt-1" checked={unused} onChange={(e) => setUnused(e.target.checked)} />
                <span>
                  {t('Also clean up unused images with a name ({n}{size})', { n: plan.unused.length, size: plan.unused.length > 0 ? `, ${t('about {size}', { size: size(plan.unused.reduce((n, i) => n + i.size, 0)) })}` : '' })}
                  <span className="block text-xs text-slate-500">
                    {t('Images that no container refers to, for example from apps you have removed. They are downloaded again on a new installation.')}
                  </span>
                </span>
              </label>
              {unused && <List title={t('Unused images with a name')} items={plan.unused} empty={t('None.')} showSize />}
              <p className="text-xs text-slate-500">{tx('Frees about {size} (images that share layers sometimes free less).', { size: <strong className="text-slate-300">{size(total)}</strong> })}</p>
            </>
          )}
          <label className={`flex items-start gap-2 text-sm ${plan.build_cache_bytes > 0 ? 'text-slate-300' : 'text-slate-500'}`}>
            <input type="checkbox" className="mt-1" checked={cache && plan.build_cache_bytes > 0} disabled={plan.build_cache_bytes === 0} onChange={(e) => setCache(e.target.checked)} />
            <span>
              {plan.build_cache_bytes > 0
                ? t("Also clear Docker's build cache (about {size})", { size: size(plan.build_cache_bytes) })
                : t("Also clear Docker's build cache (empty at the moment)")}
              <span className="block text-xs text-slate-500">
                {t('Temporary data from building images. Nothing you use is lost. An app that is built on this NAS is built again on its next update, which then takes a little longer.')}
              </span>
            </span>
          </label>
          <div className="flex gap-2">
            {!nothing && (
              <button className={`${btn} !border-cyan-600 !text-cyan-300`} disabled={busy !== null} onClick={() => void run('clean')}>
                {busy === 'clean' ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />} {t('Clean up')}
              </button>
            )}
            <button className={btn} disabled={busy !== null} onClick={() => { setPlan(null); setUnused(false); setCache(false); }}>
              {nothing ? t('Close') : t('Cancel')}
            </button>
          </div>
        </div>
      )}

      {result && (
        <div className="mt-4 space-y-1 text-sm">
          {result.phase === 'running' && (
            <>
              <p className="flex items-center gap-2 text-cyan-400">
                <Loader2 size={15} className="animate-spin" /> {t('Cleaning up…')} {result.total > 0 ? t('{done} of {total} images', { done: result.done, total: result.total }) : ''}
              </p>
              {result.total > 0 && (
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div className="h-full bg-cyan-500 transition-all" style={{ width: `${Math.min(100, Math.round((result.done / result.total) * 100))}%` }} />
                </div>
              )}
            </>
          )}
          {result.phase === 'error' && <p className="text-red-300">{result.message}</p>}
          {result.phase === 'done' && (
            <>
              <p className="flex items-center gap-2 text-emerald-400"><CheckCircle2 size={15} /> {result.message}</p>
              <p className="text-xs text-slate-500">{t('About {size} freed.', { size: size(result.freed_bytes) })}</p>
            </>
          )}
          {result.failed.length > 0 && (
            <div className="text-xs text-amber-300">
              <p>{t('Not removed:')}</p>
              <ul className="list-inside list-disc text-slate-400">
                {result.failed.map((f) => <li key={f} className="break-all">{f}</li>)}
              </ul>
            </div>
          )}
          {!running && <button className={`${btn} mt-2`} onClick={() => { setResult(null); setUnused(false); setCache(false); }}>{t('Close')}</button>}
        </div>
      )}
    </div>
  );
}
