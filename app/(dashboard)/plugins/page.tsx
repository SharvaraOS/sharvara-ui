// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, ChevronDown, Loader2, PackageOpen, PanelTop, RefreshCw, ShieldAlert, ShieldCheck, ShieldQuestion, Trash2 } from 'lucide-react';
import { AdminChannelGate } from '@/components/AdminChannelGate';
import { ConfirmActionPanel } from '@/components/ConfirmActionPanel';
import { Help } from '@/components/Help';
import { PluginCatalog } from '@/components/PluginCatalog';
import { PluginInstall } from '@/components/PluginInstall';
import { TabDef, Tabs, useTabHash } from '@/components/Tabs';
import { capabilityHint, capabilityLabel, manifestText, pluginBtn as btn, pluginCard as card, pluginText, RiskBadge } from '@/components/PluginBits';
import { useConfirmAction } from '@/hooks/useConfirmAction';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { L, locale, t } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';
import type { PluginCapability, PluginEntry, PluginPageEntry, PluginRemoveResponse, PluginSignatureStatus } from '@/lib/types';

// What systemd says about a unit, in words. Only what is shown is translated: the colours and the status of the card keep
// looking at the raw state.
const UNIT_ACTIVE: Record<string, string> = {
  active: L('active'),
  inactive: L('inactive'),
  failed: L('failed'),
  activating: L('starting'),
  deactivating: L('stopping'),
  reloading: L('reloading'),
};
const UNIT_ENABLED: Record<string, string> = {
  enabled: L('starts at boot'),
  'enabled-runtime': L('starts until the next restart'),
  disabled: L('does not start at boot'),
  static: L('started by another service'),
  indirect: L('enabled by another unit'),
  masked: L('blocked'),
  generated: L('generated'),
  transient: L('temporary'),
};


const SIGNATURE: Record<PluginSignatureStatus, { label: string; tone: string; Icon: typeof ShieldCheck; hint: string }> = {
  verified: { label: L('Signature verified'), tone: 'text-emerald-400', Icon: ShieldCheck, hint: L('The signature matches the manifest and comes from a publisher this system trusts.') },
  missing: { label: L('Not signed'), tone: 'text-red-300', Icon: ShieldAlert, hint: L('This plugin has no signature. You cannot verify who it comes from.') },
  unverified: {
    label: L('Signature not checked'), tone: 'text-amber-300', Icon: ShieldQuestion,
    hint: L('There is a signature in it, but it could not be checked.'),
  },
  invalid: { label: L('Signature invalid'), tone: 'text-red-300', Icon: ShieldAlert, hint: L('The signature does not match, or the publisher is no longer trusted.') },
};

function RemovePlugin({ p, onDone, onClose }: { p: PluginEntry; onDone: () => void; onClose: () => void }) {
  const [deleteData, setDeleteData] = useState(false);
  const flow = useConfirmAction<PluginRemoveResponse>((dryRun, token) => api.removePlugin(p.dir, deleteData, dryRun, token));
  if (flow.state.kind === 'idle') {
    return (
      <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-slate-800 pt-3">
        <label className="flex items-center gap-2 text-xs text-slate-400">
          <input type="checkbox" checked={deleteData} onChange={(e) => setDeleteData(e.target.checked)} />
          {t('Also delete the plugin’s own data')}
        </label>
        <button className={`${btn} flex items-center gap-1.5 text-red-300`} onClick={() => void flow.preview()}><Trash2 size={13} /> {t('Remove')}</button>
        <button className={btn} onClick={onClose}>{t('Cancel')}</button>
      </div>
    );
  }
  return (
    <div className="mt-3 border-t border-slate-800 pt-3">
      <ConfirmActionPanel
        state={flow.state}
        onConfirm={(pv) => void flow.confirm(pv)}
        onReset={() => { const done = flow.state.kind === 'done'; flow.reset(); if (done) onDone(); else onClose(); }}
        confirmButtonLabel={t('Remove the plugin')}
        renderResult={(r) => <p className="text-sm text-emerald-200">{r.data_deleted ? t('The plugin and its data are removed.') : t('The plugin is removed. Its data is kept in {path}.', { path: r.data_path })}</p>}
      />
    </div>
  );
}

/** Something is wrong with this plugin: the card says so without being asked, and the tab gets a red dot. */
function broken(p: PluginEntry, page?: PluginPageEntry): boolean {
  return p.revoked || !p.valid || p.signature !== 'verified' || !!page?.problem || p.units.some((u) => u.active === 'failed');
}

const SUMMARY_TONE = { ok: 'text-emerald-400', warn: 'text-amber-400', error: 'text-red-400' } as const;

/**
 * A few words about how the plugin is doing. Anything wrong comes first. A running plugin that names a status line for its card
 * shows that line ("Connection: disconnected"): its service running says nothing about what it is doing. Otherwise a one-off unit
 * that is not running is normal, so "running" wins.
 */
function condition(p: PluginEntry, page?: PluginPageEntry): { text: string; tone: string; updated?: number } {
  if (p.revoked) return { text: t('Revoked'), tone: 'text-red-400' };
  if (!p.valid) return { text: t('Manifest invalid'), tone: 'text-red-400' };
  // i18n-dynamic
  if (p.signature !== 'verified') return { text: t(SIGNATURE[p.signature].label), tone: SIGNATURE[p.signature].tone };
  if (p.units.some((u) => u.active === 'failed')) return { text: t('A service failed'), tone: 'text-red-400' };
  // Only buttons ("static": no unit is meant to keep running): not running is how it should be, so its own status line counts.
  // A waiting timer counts too: its job runs now and then and is then not running.
  const onDemand = p.units.length > 0 && p.units.every((u) => u.enabled === 'static' || (u.name.endsWith('.timer') && u.active === 'active'));
  if (onDemand || p.units.some((u) => u.active === 'active')) {
    const s = page?.summary;
    if (s) return { text: `${pluginText(s.label)}: ${pluginText(s.text) || s.value}`, tone: s.tone ? SUMMARY_TONE[s.tone] : 'text-slate-300', updated: s.updated };
    if (!onDemand) return { text: t('Running'), tone: 'text-emerald-400' };
  }
  if (p.units.length > 0 && !onDemand) return { text: t('Not running'), tone: 'text-slate-400' };
  return { text: t('Installed'), tone: 'text-slate-400' };
}

/** A compact card: name, how it is doing and what you can do with it. Rights, units and signature are behind "Details". */
function PluginCard({ p, caps, page, onChanged }: { p: PluginEntry; caps: Map<string, PluginCapability>; page?: PluginPageEntry; onChanged: () => void }) {
  const m = p.manifest;
  const sig = SIGNATURE[p.signature];
  const state = condition(p, page);
  const [details, setDetails] = useState(false);
  const [removing, setRemoving] = useState(false);
  return (
    <div className={card}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-slate-100">
            {m?.name ?? p.dir} {m && <span className="text-sm font-normal text-slate-500">v{m.version}</span>}
            <span
              className={`ml-3 text-xs font-normal ${state.tone}`}
              title={state.updated ? t('Status updated {when}', { when: new Date(state.updated * 1000).toLocaleString(locale()) }) : undefined}
            >{state.text}</span>
          </h3>
          {m && <p className="mt-0.5 text-xs text-slate-400">{manifestText(m.description, m.description_nl)}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {m && <RiskBadge risk={p.risk} />}
          {page && !page.problem && (
            <Link href={`/plugin/?id=${encodeURIComponent(page.id)}`} className={`${btn} flex items-center gap-1.5 text-cyan-300`}><PanelTop size={13} /> {t('Open')}</Link>
          )}
          <button className={`${btn} flex items-center gap-1.5`} aria-expanded={details} onClick={() => setDetails(!details)}>
            <ChevronDown size={13} className={details ? 'rotate-180' : ''} /> {t('Details')}
          </button>
          {!removing && <button className={`${btn} flex items-center gap-1.5`} onClick={() => setRemoving(true)}><Trash2 size={13} /> {t('Remove')}</button>}
        </div>
      </div>

      {/* problems are never hidden behind Details */}
      {p.revoked && <p className="mt-3 text-xs font-medium text-red-300">{t('This plugin or its publisher key has been revoked. Remove it.')}</p>}
      {p.signature_problem && <p className="mt-2 text-xs text-red-300">{p.signature_problem}</p>}
      {page?.problem && <p className="mt-2 text-xs text-red-300">{t('The page of this plugin cannot be shown: {problem}', { problem: page.problem })}</p>}
      {!p.valid && (
        <ul className="mt-3 space-y-1 rounded-lg border border-red-900/50 bg-red-950/20 p-3 text-xs text-red-300">
          {p.problems.map((x, i) => <li key={i}>• {x}</li>)}
        </ul>
      )}

      {removing && <RemovePlugin p={p} onDone={onChanged} onClose={() => setRemoving(false)} />}

      {details && (
        <div className="mt-4 border-t border-slate-800 pt-3">
          {m && <p className="text-xs text-slate-500">{m.author}{m.license ? ` · ${m.license}` : ''} · {t('requires Sharvara {version} or newer', { version: m.requires.sharvara })}</p>}
          {/* i18n-dynamic */}
          <p className={`mt-2 flex items-center gap-1.5 text-xs ${sig.tone}`} title={t(sig.hint)}>
            {/* i18n-dynamic */}
            <sig.Icon size={13} /> {t(sig.label)}
          </p>
          {p.units.length > 0 && (
            <ul className="mt-3 space-y-1 text-xs text-slate-400">
              {p.units.map((u) => (
                <li key={u.name} className="flex flex-wrap items-center gap-2">
                  <code className="text-slate-300">{u.name}</code>
                  <span className={u.active === 'active' ? 'text-emerald-400' : u.active === 'failed' ? 'text-red-400' : 'text-slate-500'}>{/* i18n-dynamic */}{t(UNIT_ACTIVE[u.active] ?? u.active)}</span>
                  {u.enabled && <span className="text-slate-600">· {/* i18n-dynamic */}{t(UNIT_ENABLED[u.enabled] ?? u.enabled)}</span>}
                </li>
              ))}
            </ul>
          )}
          {m && m.permissions.length > 0 && (
            <div className="mt-4">
              <h4 className="text-xs font-medium uppercase tracking-wide text-slate-500">{t('Permissions this plugin asks for')}</h4>
              <ul className="mt-2 space-y-2">
                {m.permissions.map((perm, i) => {
                  const c = caps.get(perm.capability);
                  return (
                    <li key={i} className="rounded-lg border border-slate-800 bg-slate-950/40 p-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-slate-200">{capabilityLabel(perm.capability, c?.label)}{perm.detail && <code className="ml-2 text-xs text-slate-400">{perm.detail}</code>}</span>
                        {c && <RiskBadge risk={c.risk} />}
                      </div>
                      <p className="mt-1 text-xs text-slate-500">{t('Reason: {reason}', { reason: manifestText(perm.reason, perm.reason_nl) })}</p>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {m && m.permissions.length === 0 && <p className="mt-4 text-xs text-slate-500">{t('This plugin asks for no extra permissions.')}</p>}
          {m && (m.provides.units?.length || m.provides.ui_page) && (
            <p className="mt-3 text-xs text-slate-500">
              {t('Brings along: {list}', { list: [...(m.provides.units ?? []), m.provides.ui_page ? t('page “{name}”', { name: m.provides.ui_page }) : ''].filter(Boolean).join(', ') })}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

const TAB_IDS = ['geinstalleerd', 'catalogus'];

// Plugins in two tabs (like Storage): what is installed (what you look at), and the catalog (where you add something).
export default function PluginsPage() {
  const { data, loading, error, refresh } = usePolling(api.getPlugins, 30_000, []);
  // the cards show a status the plugin reports: fetched more often than the list itself
  const pages = usePolling(api.getPluginPages, 10_000, []);
  const pageOf = new Map((pages.data?.pages ?? []).map((x) => [x.id, x]));
  const [tab, setTab] = useTabHash(TAB_IDS, 'geinstalleerd');
  const [adoptId, setAdoptId] = useState('');
  const caps = new Map((data?.capabilities ?? []).map((c) => [c.id, c]));
  const attention = !!data && data.plugins.some((p) => broken(p, pageOf.get(p.dir)));
  const tabs: TabDef[] = [
    { id: 'geinstalleerd', label: t('Installed'), badge: attention ? 'bad' : undefined },
    { id: 'catalogus', label: t('Catalog') },
  ];
  function changed() {
    refresh();
    pages.refresh();
  }

  return (
    <AdminChannelGate>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs tabs={tabs} active={tab} onChange={setTab} />
          {/* the catalog has its own refresh button */}
          {tab === 'geinstalleerd' && <button onClick={changed} className={`${btn} flex shrink-0 items-center gap-1.5`}><RefreshCw size={13} /> {t('Refresh')}</button>}
        </div>

        {loading && !data && <div className="flex items-center gap-2 text-sm text-cyan-400"><Loader2 size={15} className="animate-spin" /> {t('Loading…')}</div>}
        {error && !data && (
          <div className="rounded-lg border border-red-900/50 bg-red-950/20 p-4 text-sm text-red-300">{t('Cannot fetch the plugins: {message}', { message: error.message })}</div>
        )}

        {data?.test_key_active && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-900/50 bg-amber-950/20 p-3 text-xs text-amber-200">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" />
            {t('Test key active: this system was built to trust a plugin test key. Do not use it in production.')}
          </div>
        )}

        {tab === 'geinstalleerd' && data && data.plugins.length === 0 && (
          <div className={`${card} flex flex-col items-center gap-3 py-10 text-center`}>
            <PackageOpen size={32} className="text-slate-600" />
            <p className="text-sm text-slate-300">{t('There are no plugins yet.')}</p>
            <button className={btn} onClick={() => setTab('catalogus')}>{t('Open the catalog')}</button>
          </div>
        )}
        {tab === 'geinstalleerd' && data && data.plugins.length > 0 && (
          <div className="space-y-4">
            {data.plugins.map((p) => <PluginCard key={p.dir} p={p} caps={caps} page={pageOf.get(p.dir)} onChanged={changed} />)}
          </div>
        )}

        {/* the catalog tab stays mounted while you look at the other one: a download or a review that is under way is not lost */}
        {data && (
          <div className="space-y-6" hidden={tab !== 'catalogus'}>
            <Help className="text-sm text-slate-500">
              {t('Plugins extend Sharvara with an extra service or page. Each plugin tells in a manifest what it is, who made it and which permissions it asks for, with a reason. The more permissions, the more trust you need: a plugin with system permissions can do as much as you as an administrator.')}
            </Help>
            {data.install_supported && <PluginCatalog onDownloaded={setAdoptId} onChanged={changed} />}
            {/* below the catalog: what was downloaded, to look at before it is installed */}
            {data.install_supported && <PluginInstall data={data} onChanged={changed} onInstalled={() => setTab('geinstalleerd')} adoptId={adoptId} />}
            <details className={card}>
              <summary className="cursor-pointer text-sm font-medium text-slate-200">{t('Which permissions can a plugin ask for?')}</summary>
              <p className="mt-3 text-xs text-slate-500">
                {t('This is the fixed list: a plugin cannot invent its own permissions. A permission that is not listed here makes the manifest invalid.')}
              </p>
              <ul className="mt-3 space-y-2">
                {data.capabilities.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/40 p-3 text-sm">
                    <div>
                      <code className="text-xs text-cyan-400">{c.id}</code>
                      <p className="text-slate-300">{capabilityLabel(c.id, c.label)}</p>
                      {c.needs_detail && <p className="text-xs text-slate-500">{t('Asks for a detail: {hint}', { hint: capabilityHint(c.id, c.detail_hint) })}</p>}
                    </div>
                    <RiskBadge risk={c.risk} />
                  </li>
                ))}
              </ul>
            </details>
          </div>
        )}
      </div>
    </AdminChannelGate>
  );
}
