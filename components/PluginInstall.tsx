// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Loader2, ShieldCheck } from 'lucide-react';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { formatBytes } from '@/lib/format';
import { t } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';
import type { PluginInspect, PluginInstallResponse, PluginsResponse } from '@/lib/types';
import { useConfirmAction } from '@/hooks/useConfirmAction';
import { ConfirmActionPanel } from '@/components/ConfirmActionPanel';
import { capabilityLabel, manifestText, pluginCard, RiskBadge } from '@/components/PluginBits';

function errText(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === 'network_error') return t('Connection lost');
    return err.detail || err.code;
  }
  return t('Failed');
}

/**
 * The review of a package the catalog downloaded: the system checks it, this shows what it asks for, and it is installed through the
 * same confirm flow as every other risky action (preview, then a confirm token and the password again). Nothing is installed before
 * the owner confirms. There is nothing to see until there is a package.
 */
export function PluginInstall({ data, onChanged, onInstalled, adoptId }: { data: PluginsResponse; onChanged: () => void; onInstalled?: () => void; adoptId?: string }) {
  const [checking, setChecking] = useState(false);
  const [review, setReview] = useState<PluginInspect | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // a review that appears further down the page is brought into view
  const reviewBox = useRef<HTMLDivElement>(null);
  const reviewId = review?.upload_id;
  useEffect(() => {
    if (reviewId) reviewBox.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [reviewId]);
  const noKeys = data.trusted_keys.length === 0;

  // a plugin with full rights: its name has to be typed, agentd checks it
  const [typed, setTyped] = useState('');
  const flow = useConfirmAction<PluginInstallResponse>((dryRun, token) => api.installPlugin(review?.upload_id ?? '', dryRun, token, typed));

  // take over the package the catalog downloaded
  const adopted = useRef('');
  useEffect(() => {
    if (!adoptId || adopted.current === adoptId) return;
    adopted.current = adoptId;
    setMsg(null);
    flow.reset();
    setChecking(true);
    api.inspectPlugin(adoptId).then(
      (r) => {
        setReview(r);
        setChecking(false);
      },
      (err) => {
        setMsg({ ok: false, text: errText(err) });
        setChecking(false);
        void discard(adoptId);
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adoptId]);

  async function discard(id: string) {
    try {
      await api.abortPluginUpload(id);
    } catch {
      // already gone: nothing to clean up
    }
  }

  async function dropReview() {
    if (review) await discard(review.upload_id);
    setReview(null);
    flow.reset();
  }

  const m = review?.manifest;
  const root = !!review?.rights.some((r) => r.capability === 'host.root');
  const nameMissing = root && typed.trim() !== m?.name;
  useEffect(() => setTyped(''), [reviewId]);
  const installing = flow.state.kind !== 'idle';

  if (!noKeys && !checking && !msg && !review) return null;

  return (
    <div className={`${pluginCard} [&>*:first-child]:mt-0`}>
      {noKeys && (
        <p className="mt-3 rounded-lg border border-amber-900/50 bg-amber-950/20 p-3 text-xs text-amber-200">
          {t('This system trusts no plugin publishers, so no plugin can be installed.')}
        </p>
      )}

      {checking && <p className="mt-3 flex items-center gap-2 text-xs text-cyan-400"><Loader2 size={13} className="animate-spin" /> {t('Checking the package…')}</p>}

      {msg && (
        <p className={`mt-3 rounded-lg border p-3 text-xs ${msg.ok ? 'border-emerald-900/50 bg-emerald-950/20 text-emerald-300' : 'border-red-900/50 bg-red-950/20 text-red-300'}`}>{msg.text}</p>
      )}

      {review && m && (
        <div ref={reviewBox} className="mt-4 rounded-xl border border-slate-700 bg-slate-950/40 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-100">
                {m.name} <span className="text-sm font-normal text-slate-500">v{m.version}</span>
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">{m.author}{m.license ? ` · ${m.license}` : ''}</p>
            </div>
            <div className="flex items-center gap-2">
              <RiskBadge risk={review.risk} />
              <span className="flex items-center gap-1 text-xs text-emerald-400"><ShieldCheck size={13} /> {t('Signed by {key}', { key: review.signed_by })}</span>
            </div>
          </div>
          <p className="mt-3 text-sm text-slate-300">{manifestText(m.description, m.description_nl)}</p>

          {review.action === 'update' && (
            <p className="mt-3 text-xs text-slate-400">{t('This replaces the installed version {version}.', { version: review.installed_version })}</p>
          )}
          {review.test_key && (
            <p className="mt-3 flex items-start gap-2 rounded-lg border border-amber-900/50 bg-amber-950/20 p-3 text-xs text-amber-200">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" /> {t('This package is signed with a test key. That key is only meant for testing.')}
            </p>
          )}

          {review.problems.length > 0 && (
            <div className="mt-3 rounded-lg border border-red-900/50 bg-red-950/20 p-3 text-xs text-red-300">
              <p className="mb-1 font-medium">{t('This plugin cannot be installed:')}</p>
              <ul className="space-y-1">{review.problems.map((x, i) => <li key={i}>• {x}</li>)}</ul>
            </div>
          )}

          {root && (
            <div className="mt-4 rounded-lg border border-red-700 bg-red-950/30 p-3 text-xs text-red-200">
              <p className="flex items-start gap-2">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                <span>{t('This plugin can do everything on this NAS, including reading and deleting your files. The other permissions below do not limit that. Only install it if you trust it completely.')}</span>
              </p>
              {review.installable && flow.state.kind === 'idle' && (
                <label className="mt-2 block">
                  <span className="mb-1 block">{t('Type the name of the plugin to confirm: {name}', { name: m.name })}</span>
                  <input className="w-full max-w-xs rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
                </label>
              )}
            </div>
          )}

          {review.rights.some((r) => r.capability === 'network.admin') && (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-900/50 bg-red-950/20 p-3 text-xs text-red-200">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              <span>
                {t('This plugin gets control over the network of this NAS. It creates the interface {name}, and it could change addresses, routes and the firewall. Only install it if you trust it with that.', { name: review.rights.find((r) => r.capability === 'network.admin')?.detail ?? '' })}
              </span>
            </div>
          )}

          <div className="mt-4">
            <h4 className="text-xs font-medium uppercase tracking-wide text-slate-500">{t('Permissions this plugin asks for')}</h4>
            {review.rights.length === 0 && <p className="mt-2 text-xs text-slate-500">{t('This plugin asks for no extra permissions.')}</p>}
            <ul className="mt-2 space-y-2">
              {review.rights.map((r, i) => (
                <li key={i} className="rounded-lg border border-slate-800 bg-slate-950/40 p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-slate-200">
                      {r.new && <span className="mr-2 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">{t('NEW')}</span>}
                      {capabilityLabel(r.capability, r.label)}{r.detail && <code className="ml-2 text-xs text-slate-400">{r.detail}</code>}
                    </span>
                    <RiskBadge risk={r.risk} />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{t('Reason: {reason}', { reason: manifestText(r.reason, r.reason_nl) })}</p>
                </li>
              ))}
            </ul>
          </div>

          {review.units.length > 0 && (
            <p className="mt-3 text-xs text-slate-500">{t('Brings along: {list}', { list: review.units.join(', ') })}</p>
          )}
          {review.ui && (
            <div className="mt-3 rounded-lg border border-slate-800 bg-slate-950/40 p-3 text-xs text-slate-400">
              <p className="text-slate-300">{t('Adds the page "{title}" to the dashboard, with {count} settings.', { title: review.ui.title, count: review.ui.fields })}</p>
              {review.ui.secrets.length > 0 && <p className="mt-1">{t('Write-only fields, never shown again: {list}', { list: review.ui.secrets.map((s) => manifestText(s.en ?? '', s.nl)).join(', ') })}</p>}
              {review.ui.actions.length > 0 && (
                <p className="mt-1">{t('Buttons that start a unit of the plugin: {list}', { list: review.ui.actions.map((a) => `${manifestText(a.label.en ?? '', a.label.nl)} (${a.unit})`).join(', ') })}</p>
              )}
              {review.ui.added.length > 0 && <p className="mt-1 text-amber-300">{t('New settings: {list}', { list: review.ui.added.join(', ') })}</p>}
              {review.ui.removed.length > 0 && <p className="mt-1 text-amber-300">{t('Settings that are dropped, their saved values are discarded: {list}', { list: review.ui.removed.join(', ') })}</p>}
            </div>
          )}
          <p className="mt-1 text-xs text-slate-500">{t('{files} files, {size}', { files: review.files, size: formatBytes(review.payload_bytes, 1) })}</p>

          {flow.state.kind === 'idle' && (
            <div className="mt-4 flex items-center gap-3">
              {review.installable && (
                <button className="rounded-lg bg-cyan-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40" disabled={nameMissing} onClick={() => void flow.preview()}>
                  {review.action === 'update' ? t('Review and update') : t('Review and install')}
                </button>
              )}
              <button className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800" onClick={() => void dropReview()}>{t('Discard')}</button>
            </div>
          )}
          {installing && (
            <ConfirmActionPanel
              state={flow.state}
              onConfirm={(p) => void flow.confirm(p)}
              onReset={() => { const done = flow.state.kind === 'done'; if (done) { setReview(null); setMsg(null); onChanged(); } flow.reset(); if (done) onInstalled?.(); }}
              confirmButtonLabel={review.action === 'update' ? t('Update the plugin') : t('Install the plugin')}
              renderResult={(r) => <p className="text-sm text-emerald-200">{tx('{name} {version} is installed.', { name: <strong>{r.id}</strong>, version: r.version })}</p>}
            />
          )}
        </div>
      )}
    </div>
  );
}
