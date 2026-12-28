// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CloudDownload, Loader2, RefreshCw } from 'lucide-react';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { formatBytes } from '@/lib/format';
import { locale, t } from '@/lib/i18n';
import type { PluginCatalog as Catalog, PluginCatalogEntry } from '@/lib/types';
import { Help } from '@/components/Help';
import { pluginBtn, pluginCard, RiskBadge } from '@/components/PluginBits';

function errText(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === 'network_error') return t('Connection lost');
    return err.detail || err.code;
  }
  return t('Failed');
}

function day(sec: number): string {
  return new Date(sec * 1000).toLocaleDateString(locale());
}

function stamp(sec: number): string {
  return new Date(sec * 1000).toLocaleString(locale());
}

/**
 * The plugin catalog: a signed list that a server publishes. Refreshing and downloading run in a separate helper on the NAS; this
 * card polls until it is done. A downloaded package is handed to the review card, where every right is shown and confirmed before
 * anything happens.
 */
export function PluginCatalog({ onDownloaded, onChanged }: { onDownloaded: (uploadId: string) => void; onChanged: () => void }) {
  const [cat, setCat] = useState<Catalog | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const handed = useRef('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const apply = useCallback(
    (c: Catalog) => {
      setCat(c);
      if (c.fetch.state === 'ok' && c.fetch.upload_id && handed.current !== c.fetch.upload_id) {
        handed.current = c.fetch.upload_id;
        onDownloaded(c.fetch.upload_id);
        onChanged();
      }
    },
    [onDownloaded, onChanged],
  );

  const load = useCallback(async () => {
    try {
      apply(await api.getPluginCatalog());
    } catch (err) {
      setMsg({ ok: false, text: errText(err) });
    }
  }, [apply]);

  useEffect(() => {
    void load();
  }, [load]);

  const working = !!cat && (cat.refreshing || cat.fetch.state === 'running');
  useEffect(() => {
    if (!working) return;
    timer.current = setTimeout(() => void load(), 1500);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [working, cat, load]);

  async function run(f: () => Promise<Catalog>) {
    setMsg(null);
    setBusy(true);
    try {
      apply(await f());
    } catch (err) {
      setMsg({ ok: false, text: errText(err) });
    } finally {
      setBusy(false);
    }
  }

  if (!cat) {
    return (
      <div className={pluginCard}>
        <p className="flex items-center gap-2 text-xs text-slate-500"><Loader2 size={13} className="animate-spin" /> {t('Loading…')}</p>
      </div>
    );
  }

  const noURL = cat.url === '';
  const f = cat.fetch;

  function status(e: PluginCatalogEntry): string {
    if (e.revoked) return t('Revoked');
    if (e.too_new) return t('Needs Sharvara {version}', { version: e.requires });
    if (e.installed_version === e.version) return t('Installed');
    if (e.update) return t('Update from {version}', { version: e.installed_version });
    return '';
  }

  return (
    <div className={pluginCard}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-medium text-slate-200"><CloudDownload size={15} /> {t('Plugin catalog')}</h2>
        <button className={pluginBtn} disabled={busy || working || noURL} onClick={() => void run(api.refreshPluginCatalog)}>
          <RefreshCw size={12} className={`mr-1 inline ${cat.refreshing ? 'animate-spin' : ''}`} />
          {t('Refresh')}
        </button>
      </div>
      <Help className="text-xs text-slate-500">
        {t('A catalog is a signed list of plugins that a server publishes. Its address is fixed in the system. It is only accepted when it is signed by a publisher this system trusts, so even another server could not add plugins that were not signed. A downloaded plugin is checked and shown to you first, and nothing is installed before you confirm.')}
      </Help>

      {noURL && <p className="mt-3 text-xs text-slate-500">{t('This system has no plugin catalog.')}</p>}

      {cat.refreshing && <p className="mt-3 flex items-center gap-2 text-xs text-cyan-400"><Loader2 size={13} className="animate-spin" /> {t('Fetching the catalog…')}</p>}
      {cat.error && (
        <p className="mt-3 flex items-start gap-2 rounded-lg border border-red-900/50 bg-red-950/20 p-3 text-xs text-red-300">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" /> <span>{cat.error}</span>
        </p>
      )}
      {msg && <p className={`mt-3 rounded-lg border p-3 text-xs ${msg.ok ? 'border-emerald-900/50 bg-emerald-950/20 text-emerald-300' : 'border-red-900/50 bg-red-950/20 text-red-300'}`}>{msg.text}</p>}

      {cat.loaded && (
        <>
          <p className="mt-3 text-xs text-slate-500">
            {t('Signed by {key} · issued {issued} · valid until {until}', { key: cat.key_id, issued: day(cat.issued_at), until: day(cat.valid_until) })}
            {cat.fetched_at > 0 && <> · {t('fetched {when}', { when: stamp(cat.fetched_at) })}</>}
          </p>
          {cat.expired && (
            <p className="mt-2 flex items-start gap-2 rounded-lg border border-amber-900/50 bg-amber-950/20 p-3 text-xs text-amber-200">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" /> {t('This catalog has expired. Refresh it before you download anything: it may not list the latest revocations.')}
            </p>
          )}

          {f.state === 'running' && (
            <p className="mt-3 flex items-center gap-2 text-xs text-cyan-400">
              <Loader2 size={13} className="animate-spin" /> {t('Downloading {ref}…', { ref: f.ref })}
              {f.total > 0 && <span className="text-slate-400">{formatBytes(f.bytes, 1)} / {formatBytes(f.total, 1)}</span>}
            </p>
          )}
          {f.state === 'error' && f.message && (
            <p className="mt-3 rounded-lg border border-red-900/50 bg-red-950/20 p-3 text-xs text-red-300">{t('Download of {ref} failed: {message}', { ref: f.ref, message: f.message })}</p>
          )}
          {f.state === 'ok' && f.upload_id && (
            <p className="mt-3 rounded-lg border border-emerald-900/50 bg-emerald-950/20 p-3 text-xs text-emerald-300">{t('{ref} was downloaded and is ready to review below.', { ref: f.ref })}</p>
          )}

          {cat.entries.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">{t('This catalog lists no plugins.')}</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {cat.entries.map((e) => {
                const st = status(e);
                const canGet = !e.revoked && !e.too_new && e.installed_version !== e.version && !cat.expired;
                return (
                  <li key={`${e.id}@${e.version}`} className="rounded-lg border border-slate-800 bg-slate-950/40 p-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm text-slate-200">
                          {e.name} <span className="text-xs text-slate-500">v{e.version}</span>
                        </p>
                        {e.description && <p className="mt-0.5 text-xs text-slate-400">{e.description}</p>}
                        <p className="mt-0.5 text-xs text-slate-500">{e.author ? `${e.author} · ` : ''}{formatBytes(e.size, 1)}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <RiskBadge risk={e.risk} />
                        {st && <span className={`text-xs ${e.revoked ? 'text-red-400' : 'text-slate-400'}`}>{st}</span>}
                        {canGet && (
                          <button className={pluginBtn} disabled={busy || working} onClick={() => void run(() => api.fetchCatalogPlugin(e.id, e.version))}>
                            {t('Download and review')}
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
