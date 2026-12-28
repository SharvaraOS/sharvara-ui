// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2, RefreshCw, RotateCw } from 'lucide-react';
import { AdminChannelGate } from '@/components/AdminChannelGate';
import { ConfirmActionPanel } from '@/components/ConfirmActionPanel';
import { OperationProgress } from '@/components/OperationProgress';
import { useConfirmAction } from '@/hooks/useConfirmAction';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { L, locale, t } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';
import type { AptUpgradeResponse, UpdateCheck, UpdatePackage } from '@/lib/types';
import { Help } from '@/components/Help';
import { SharvaraUpdate, UPDATE_STEP_EVENT, UPDATE_CHECK_EVENT, UPDATE_CHAIN_KEY } from '@/components/SharvaraUpdate';

const IMPACT: Record<string, string> = {
  kernel: L('kernel — restart needed'),
  docker: L('Docker — containers restart'),
  'gpu-driver': L('GPU driver'),
  webserver: L('web server — dashboard restarts briefly'),
  storage: L('storage tools'),
};

function Badge({ p }: { p: UpdatePackage }) {
  if (p.security) return <span className="rounded bg-red-500/10 px-1.5 py-0.5 text-[11px] text-red-400 ring-1 ring-red-500/20">security</span>;
  if (p.impact) return <span className="rounded bg-amber-500/10 px-1.5 py-0.5 text-[11px] text-amber-400 ring-1 ring-amber-500/20">{p.impact}</span>;
  return <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-400">{t('regular')}</span>;
}

export default function UpdatesPage() {
  const { data, loading, error, refresh } = usePolling(api.getUpdates, 60_000, [], { slow: true });
  const [check, setCheck] = useState<UpdateCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkErr, setCheckErr] = useState('');
  const [doneNote, setDoneNote] = useState(false);
  const [togglingAuto, setTogglingAuto] = useState(false);
  const [autoErr, setAutoErr] = useState('');

  // Two hook instances (not one with a flag): the hook captures its callback per render.
  const upSafe = useConfirmAction<AptUpgradeResponse>((dry, tok) => api.aptUpgrade(false, dry, tok));
  const upFull = useConfirmAction<AptUpgradeResponse>((dry, tok) => api.aptUpgrade(true, dry, tok));
  const release = usePolling(api.getRelease, 30_000, [], { slow: true });
  const rollback = useConfirmAction<AptUpgradeResponse>((dry, tok) => api.aptRollback(dry, tok));
  const reboot = useConfirmAction<Record<string, never>>((dry, tok) => api.systemReboot(dry, tok));
  async function keepVersions() {
    try {
      await api.aptRollbackKeep();
      refresh();
    } catch {
      /* the message stays; try again */
    }
  }

  async function runCheck() {
    setChecking(true);
    setCheckErr('');
    try {
      setCheck(await api.checkUpdates());
      refresh();
    } catch (e) {
      setCheckErr(e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error'));
    } finally {
      setChecking(false);
    }
  }

  async function toggleAutoSecurity(enabled: boolean) {
    setTogglingAuto(true);
    setAutoErr('');
    try {
      await api.setAutoSecurity(enabled);
      refresh();
    } catch (e) {
      setAutoErr(e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error'));
    } finally {
      setTogglingAuto(false);
    }
  }

  function startUpgrade(isFull: boolean) {
    setDoneNote(false);
    if (isFull) {
      upSafe.reset();
      upFull.preview();
    } else {
      upFull.reset();
      upSafe.preview();
    }
  }

  const rebootPkgs = data?.reboot_pkgs ?? [];
  // The server's copy of the same check wins: it leaves out what has been installed since. The own result only counts while it
  // is newer (right after "check", before the page has fetched the status again).
  const last = check && (!data?.last || check.checked_at > data.last.checked_at) ? check : data?.last;
  const pkgs = last?.packages ?? [];
  const sec = pkgs.filter((p) => p.security).length;
  const imp = pkgs.filter((p) => !p.security && p.impact).length;
  const idleLike = (k: string) => k === 'idle' || k === 'error' || k === 'done';
  const busy = !idleLike(upSafe.state.kind) || !idleLike(upFull.state.kind);

  // "Update everything": Sharvara first (a new release can change which Docker and Caddy versions are offered), then the rest.
  // The next step follows from what is pending, so after the Sharvara update has restarted the page the Debian step is simply
  // the next one; nothing has to be remembered. Each step keeps its own confirmation.
  const rel = release.data;
  const sharvaraPending = !!rel?.update;
  const sharvaraBusy = !!rel?.applying;
  const debianPending = pkgs.length > 0;
  const everythingDone = !!rel && rel.loaded && !!last && !sharvaraPending && !sharvaraBusy && !debianPending;
  const somethingPending = sharvaraPending || sharvaraBusy || debianPending;
  // One button for both lists: the Debian check here, the Sharvara release list through the block below.
  function checkAll() {
    window.dispatchEvent(new Event(UPDATE_CHECK_EVENT));
    void runCheck();
  }
  // The chain: after the Sharvara update has restarted the services the page is reloaded (SharvaraUpdate does that when the flag is
  // set). This effect then looks again (the new release can change what Debian, Docker and Caddy offer) and opens the confirmation
  // of the Debian step by itself. It stays a confirmation of its own: the server wants one per operation.
  const chainBusy = useRef(false);
  useEffect(() => {
    if (!rel || !rel.loaded || chainBusy.current) return;
    const at = Number(window.sessionStorage.getItem(UPDATE_CHAIN_KEY) ?? '0');
    if (!at) return;
    if (Date.now() - at > 30 * 60_000 || rel.apply.state === 'error') {
      window.sessionStorage.removeItem(UPDATE_CHAIN_KEY);
      return;
    }
    if (sharvaraPending || sharvaraBusy) return; // the Sharvara step is not done yet
    chainBusy.current = true;
    window.sessionStorage.removeItem(UPDATE_CHAIN_KEY);
    void (async () => {
      try {
        const c = await api.checkUpdates();
        setCheck(c);
        refresh();
        if ((c.packages ?? []).length > 0) startUpgrade(false);
      } catch (e) {
        setCheckErr(e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error'));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rel, sharvaraPending, sharvaraBusy]);

  function updateEverything() {
    if (sharvaraPending) {
      window.sessionStorage.setItem(UPDATE_CHAIN_KEY, String(Date.now()));
      window.dispatchEvent(new Event(UPDATE_STEP_EVENT));
    } else if (debianPending) {
      startUpgrade(false);
      document.getElementById('debian-updates')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  return (
    <AdminChannelGate>
      <div className="space-y-6">
        {data && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1 text-sm">
                <h2 className="text-sm font-medium text-slate-200">{t('Everything at a glance')}</h2>
                {!everythingDone && (
                  <>
                    <p className={sharvaraPending || sharvaraBusy ? 'text-amber-300' : 'text-slate-400'}>
                      {t('Sharvara')}: {sharvaraBusy ? t('being updated…') : sharvaraPending ? t('version {version} is available', { version: rel?.update?.version ?? '' }) : rel ? (rel.loaded ? t('up to date') : t('not checked yet')) : '…'}
                    </p>
                    <p className={debianPending ? 'text-amber-300' : 'text-slate-400'}>
                      {t('Debian, Docker and Caddy')}: {!last ? t('not checked yet') : debianPending ? t('{n} updates available', { n: pkgs.length }) : t('up to date')}
                    </p>
                  </>
                )}
                {sharvaraPending && debianPending && (
                  <p className="text-xs text-slate-500">{t('Step 1 of 2: Sharvara. When it has restarted, the other updates are next.')}</p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {everythingDone && (
                  <span className="flex items-center gap-2 text-sm text-emerald-400">
                    <CheckCircle2 size={15} /> {t('Everything is up to date.')}
                  </span>
                )}
                {somethingPending ? (
                  <button
                    onClick={updateEverything}
                    disabled={busy || sharvaraBusy || (!sharvaraPending && !debianPending)}
                    className="rounded-lg bg-cyan-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
                  >
                    {sharvaraPending ? (debianPending ? t('Update everything: start with Sharvara') : t('Update Sharvara')) : t('Update everything')}
                  </button>
                ) : (
                  <button
                    onClick={checkAll}
                    disabled={checking || !!rel?.refreshing}
                    className="flex items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
                  >
                    <RefreshCw size={14} className={checking || rel?.refreshing ? 'animate-spin' : ''} /> {t('Check for updates')}
                  </button>
                )}
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
              {somethingPending && (
                <button onClick={checkAll} disabled={checking || !!rel?.refreshing} className="flex items-center gap-1 hover:text-slate-300 disabled:opacity-50">
                  <RefreshCw size={11} className={checking || rel?.refreshing ? 'animate-spin' : ''} /> {t('Check again')}
                </button>
              )}
              <Link href="/updates/history/" className="hover:text-slate-300">{t('Update history')}</Link>
            </div>
          </section>
        )}
        <SharvaraUpdate embedded={!!data} />
        <div className="flex items-start justify-between gap-4">
          <Help className="text-sm text-slate-500">
            {tx('The system looks for updates by itself every day. Security updates are installed automatically if wanted via {tool} (without an automatic restart). Here you check and install the rest, such as kernel, Docker and regular updates.', { tool: <code className="rounded bg-slate-800 px-1 text-xs">unattended-upgrades</code> })}
          </Help>
          {!data && (
            <button
              onClick={() => void runCheck()}
              disabled={checking}
              className="flex shrink-0 items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
            >
              <RefreshCw size={14} className={checking ? 'animate-spin' : ''} /> {t('Check')}
            </button>
          )}
        </div>

        {loading && !data && (
          <div className="flex items-center gap-2 text-sm text-cyan-400">
            <Loader2 size={15} className="animate-spin" /> {t('Loading…')}
          </div>
        )}
        {error && !data && (
          <div className="rounded-lg border border-red-900/50 bg-red-950/20 p-4 text-sm text-red-300">
            <p>{t('Cannot fetch the update status: {message}', { message: error.message })}</p>
            {/totp/i.test(error.message) && (
              <p className="mt-2">
                {tx('Admin functions require two-step verification. {link}.', { link: <Link href="/settings/" className="text-cyan-400 underline">{t('Turn on 2FA in Settings')}</Link> })}
              </p>
            )}
          </div>
        )}
        {checkErr && <p className="rounded-lg border border-red-900/50 bg-red-950/20 px-4 py-2 text-sm text-red-300">{checkErr}</p>}

        {autoErr && <p className="rounded-lg border border-red-900/50 bg-red-950/20 px-4 py-2 text-sm text-red-300">{autoErr}</p>}

        {data?.reboot_required && (
          <div className="rounded-xl border border-amber-900/50 bg-amber-950/20 p-4">
            <div className="flex items-center justify-between gap-4">
              <p className="text-sm text-amber-200">
                {t('A recent update (kernel or library) asks for a restart.')}
                {rebootPkgs.length > 0 && <span className="ml-2 font-mono text-xs text-amber-300/70">{rebootPkgs.join(', ')}</span>}
              </p>
              <button onClick={() => reboot.preview()} className="flex items-center gap-1.5 rounded-lg border border-amber-700 px-3 py-1.5 text-sm text-amber-300 hover:bg-amber-900/30">
                <RotateCw size={14} /> {t('Restart now')}
              </button>
            </div>
            <ConfirmActionPanel
              state={reboot.state}
              onConfirm={reboot.confirm}
              onReset={reboot.reset}
              confirmButtonLabel={t('Confirm restart')}
              renderResult={() => <p className="mt-3 text-sm text-emerald-300">{t('Restart started — the dashboard is unreachable for a moment.')}</p>}
            />
          </div>
        )}

        {data?.rollback && (
          <div className="rounded-xl border border-slate-700 bg-slate-900/50 p-4">
            <div className="flex items-start justify-between gap-4">
              <div className="text-sm text-slate-300">
                <p className="font-medium text-slate-200">{t('Something wrong after the last update?')}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {t('These packages changed in the last update and can be put back on the version they had:')}
                </p>
                <ul className="mt-1 space-y-0.5 font-mono text-xs text-slate-400">
                  {data.rollback.changes.map((c) => (
                    <li key={c.name}>{c.name}: {c.from} → {c.to}</li>
                  ))}
                </ul>
              </div>
              <div className="flex shrink-0 gap-2">
                <button onClick={() => void keepVersions()} disabled={busy} className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-400 hover:bg-slate-800 disabled:opacity-40" title={t('Keep the new versions and hide this message')}>
                  {t('Keep')}
                </button>
                <button onClick={() => rollback.preview()} disabled={busy} className="rounded-lg border border-slate-600 px-3 py-1.5 text-sm text-slate-200 hover:bg-slate-800 disabled:opacity-40">
                  {t('Put back')}
                </button>
              </div>
            </div>
            <ConfirmActionPanel
              state={rollback.state}
              onConfirm={rollback.confirm}
              onReset={rollback.reset}
              confirmButtonLabel={t('Confirm putting back')}
              renderResult={(res) => <OperationProgress unitName={res.unit_name} onDone={refresh} />}
            />
          </div>
        )}

        <div id="debian-updates" className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-medium text-slate-200">{t('Debian, Docker and Caddy')}</h2>
              <p className="mt-1 text-sm text-slate-400">
                {!last
                  ? t('Not checked yet.')
                  : pkgs.length === 0
                    ? t('Everything is up to date — no updates are available.')
                    : t('{sec} security · {imp} with impact · checked {time}', { sec, imp, time: new Date(last.checked_at).toLocaleString(locale()) })}
              </p>
            </div>
            {data && (
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <span>
                  {t('Automatic security updates')}: <span className={data.auto_security ? 'text-emerald-400' : 'text-amber-400'}>{data.auto_security ? t('on') : t('off')}</span>
                </span>
                <button
                  onClick={() => void toggleAutoSecurity(!data.auto_security)}
                  disabled={togglingAuto}
                  title={data.auto_security ? t('daily, no automatic restart') : t('you install yourself')}
                  className="shrink-0 rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-50"
                >
                  {togglingAuto ? '…' : data.auto_security ? t('Turn off') : t('Turn on')}
                </button>
              </div>
            )}
          </div>
          {([[t('Confirm installing'), upSafe], [t('Confirm full upgrade'), upFull]] as const).map(([label, up]) => (
            <ConfirmActionPanel
              key={label}
              state={up.state}
              onConfirm={up.confirm}
              onReset={up.reset}
              confirmButtonLabel={label}
              renderResult={(res) => (
                <OperationProgress
                  unitName={res.unit_name}
                  onDone={() => {
                    setDoneNote(true);
                    void runCheck();
                  }}
                />
              )}
            />
          ))}
          {doneNote && <p className="mt-2 text-xs text-slate-500">{t('The list is being refreshed…')}</p>}
          {pkgs.length > 0 && (
            <details className="mt-3 rounded-lg border border-slate-800 bg-slate-950/30 p-3">
              <summary className="cursor-pointer text-xs font-medium text-slate-400">{t('Package list ({n})', { n: pkgs.length })}</summary>
              <div className="mt-3">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-slate-500">
                  <tr>
                    <th className="py-1.5 pr-3 font-medium">{t('Type')}</th>
                    <th className="py-1.5 pr-3 font-medium">{t('Package')}</th>
                    <th className="py-1.5 pr-3 font-medium">{t('Current')}</th>
                    <th className="py-1.5 pr-3 font-medium">{t('New')}</th>
                    <th className="py-1.5 font-medium">{t('Remark')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {pkgs.map((p) => (
                    <tr key={p.name}>
                      <td className="py-1.5 pr-3"><Badge p={p} /></td>
                      <td className="py-1.5 pr-3 font-mono text-slate-200">{p.name}</td>
                      <td className="py-1.5 pr-3 font-mono text-slate-500">{p.current}</td>
                      <td className="py-1.5 pr-3 font-mono text-slate-300">{p.candidate}</td>
                      <td className="py-1.5 text-slate-500">{/* i18n-dynamic */}
                      {p.impact ? t(IMPACT[p.impact] ?? p.impact) : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => startUpgrade(true)}
                    disabled={busy}
                    title={t('full-upgrade: may also remove packages when an update requires it')}
                    className="rounded-lg border border-red-900/60 px-3 py-1.5 text-xs text-red-300 hover:bg-red-950/30 disabled:opacity-40"
                  >
                    {t('Full upgrade')}
                  </button>
                  <span className="text-xs text-slate-500">{t('“Update everything” also installs new kernels, but never removes packages; the full upgrade may remove packages.')}</span>
                </div>
              </div>
            </details>
          )}
        </div>

      </div>
    </AdminChannelGate>
  );
}
