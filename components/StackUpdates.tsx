// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

// Update apps (Docker → Apps): in two steps. "Check" fetches the newest images
// without restarting anything; "Update" (with confirmation) takes a snapshot and recreates only what changed.

import { ArrowUpCircle, CheckCircle2, Loader2, RefreshCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AppIcon } from '@/components/AppIcon';
import { ConfirmActionPanel } from '@/components/ConfirmActionPanel';
import { Help } from '@/components/Help';
import { useConfirmAction } from '@/hooks/useConfirmAction';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { locale, t } from '@/lib/i18n';
import type { AutoUpdateInfo, DockerContainer, StackUpdateItem, StackUpdateStarted, StackUpdateState } from '@/lib/types';

const btn = 'flex items-center gap-1.5 rounded-md border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:border-cyan-500 hover:text-cyan-400 disabled:cursor-not-allowed disabled:opacity-40';

export function StackUpdates({ containers, onChanged }: { containers: DockerContainer[]; onChanged: () => void }) {
  // Poll faster while something is busy; the status call is a cheap in-memory read.
  const [fast, setFast] = useState(false);
  const status = usePolling(api.getDockerUpdates, fast ? 3_000 : 15_000, [fast]);
  const by = new Map((status.data?.stacks ?? []).map((s) => [s.project, s]));
  const projects = Array.from(new Set(containers.map((c) => c.stack).filter((s): s is string => !!s && s !== 'dockge'))).sort();
  const auto = status.data?.auto;
  const busy = Array.from(by.values()).some((s) => s.state === 'checking' || s.state === 'applying') || !!auto?.running;
  useEffect(() => setFast(busy), [busy]);
  if (projects.length === 0) return null;

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
      <h2 className="mb-1 text-sm font-medium text-slate-200">{t('App updates')}</h2>
      <Help className="mb-3 text-xs text-slate-500">
        {t('Download updates fetches the newest versions of an app without restarting it. Update then restarts only what changed, after taking a snapshot of your disks. Your data in the folders on the NAS is kept. Apps pinned to a major version (for example Nextcloud 31) only update within that version.')}
      </Help>
      <AutoLook auto={auto} onChanged={status.refresh} />
      <ul className="divide-y divide-slate-800">
        {projects.map((p) => (
          <StackRow key={p} project={p} st={by.get(p)} found={auto?.apps[p]} autoCheckedAt={auto?.checked_at ?? ''} onChanged={() => { status.refresh(); onChanged(); }} />
        ))}
      </ul>
    </div>
  );
}

/** The daily, light look: on/off, when it last looked, and a button to look right now. Nothing is downloaded by it. */
function AutoLook({ auto, onChanged }: { auto: AutoUpdateInfo | undefined; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!auto) return null;

  async function run(fn: () => Promise<unknown>) {
    setErr(null);
    setBusy(true);
    try {
      await fn();
      onChanged();
    } catch (e) {
      setErr(e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error'));
    } finally {
      setBusy(false);
    }
  }

  const n = Object.keys(auto.apps).length;
  return (
    <div className="mb-3 rounded-xl border border-slate-800 bg-slate-950/40 p-3">
      <div className="flex flex-wrap items-center gap-3">
        <button
          role="switch"
          aria-checked={auto.enabled}
          aria-label={t('Check for app updates every day')}
          disabled={busy}
          onClick={() => void run(() => api.setAutoAppUpdates(!auto.enabled))}
          className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${auto.enabled ? 'bg-emerald-500' : 'bg-slate-700'}`}
        >
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${auto.enabled ? 'left-[22px]' : 'left-0.5'}`} />
        </button>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-slate-200">{t('Check for app updates every day')}</p>
          <p className="text-xs text-slate-500">
            {auto.running && <Loader2 size={11} className="mr-1 inline animate-spin" />}
            {auto.running
              ? t('Looking…')
              : auto.checked_at
                ? t('Last checked {time}', { time: new Date(auto.checked_at).toLocaleString(locale()) })
                : t('Not looked yet')}
            {!auto.running && auto.checked_at && n > 0 && ` · ${t('{n} app(s) with a newer version', { n })}`}
          </p>
        </div>
        <button className={btn} disabled={busy || auto.running} onClick={() => void run(api.lookForAppUpdates)}>
          <RefreshCcw size={13} /> {t('Check now')}
        </button>
      </div>
      <Help className="mt-2 text-xs text-slate-500">
        {t('Once a day Sharvara asks the registries whether an app has a newer version. Nothing is downloaded or restarted. You get a notification and the app shows “Update available”; you decide when to update.')}
      </Help>
      {auto.error && <p className="mt-2 text-xs text-red-300">{t('The last look failed: {message}', { message: auto.error })}</p>}
      {!auto.error && auto.failed > 0 && <p className="mt-2 text-xs text-slate-500">{t('{n} image(s) could not be checked (no connection, or a registry that needs a sign-in).', { n: auto.failed })}</p>}
      {err && <p className="mt-2 text-xs text-red-300">{err}</p>}
    </div>
  );
}

function StackRow({ project, st, found, autoCheckedAt, onChanged }: { project: string; st: StackUpdateState | undefined; found: StackUpdateItem[] | undefined; autoCheckedAt: string; onChanged: () => void }) {
  const [err, setErr] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const r = useConfirmAction<StackUpdateStarted>((dry, tok) => api.applyStackUpdate(project, dry, tok));
  const state = st?.state ?? 'idle';
  const working = state === 'checking' || state === 'applying';

  async function check() {
    setErr(null);
    setStarting(true);
    try {
      await api.checkStackUpdate(project);
      onChanged();
    } catch (e) {
      setErr(e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error'));
    } finally {
      setStarting(false);
    }
  }

  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center gap-3">
        <AppIcon id={project} name={project} size={36} />
        <div className="min-w-0 flex-1">
          <div className="text-sm text-slate-200">{project}</div>
          <div className={`text-xs ${state === 'error' ? 'text-red-300' : state === 'ready' ? 'text-amber-300' : 'text-slate-500'}`}>
            {working && <Loader2 size={11} className="mr-1 inline animate-spin" />}
            {st?.message || t('Not checked yet')}
            {st?.checked_at && state !== 'checking' && ` · ${t('checked {time}', { time: new Date(st.checked_at).toLocaleString(locale()) })}`}
          </div>
          {found && found.length > 0 && state !== 'ready' && state !== 'applying' && !(st?.checked_at && st.checked_at > autoCheckedAt) && (
            <div className="mt-1 text-xs text-amber-300">
              <ArrowUpCircle size={12} className="mr-1 inline" />
              {t('Update available')}: {found.map((u) => `${u.service} (${u.image})`).join(', ')}
              <span className="text-slate-500"> · {t('Press “Download updates” to fetch it, then “Update”.')}</span>
            </div>
          )}
          {state === 'ready' && (
            <div className="mt-1 text-xs text-slate-400">{st?.updates.map((u) => `${u.service} (${u.image})`).join(', ')}</div>
          )}
        </div>
        <div className="flex gap-2">
          {state === 'ready' && r.state.kind === 'idle' && (
            <button className={`${btn} !border-amber-500/60 !text-amber-300`} onClick={() => void r.preview()}>
              <ArrowUpCircle size={13} /> {t('Update')}
            </button>
          )}
          <button className={btn} disabled={working || starting} onClick={() => void check()}>
            {state === 'done' || state === 'current' ? <CheckCircle2 size={13} /> : <RefreshCcw size={13} />} {t('Download updates')}
          </button>
        </div>
      </div>
      {err && <p className="mt-2 text-xs text-red-300">{err}</p>}
      <ConfirmActionPanel
        state={r.state}
        onConfirm={(p) => void r.confirm(p).then(onChanged)}
        onReset={() => { r.reset(); onChanged(); }}
        confirmButtonLabel={t('Update now')}
        renderResult={(res) => <p className="mt-1 text-sm text-emerald-400">{res.message}</p>}
      />
    </li>
  );
}
