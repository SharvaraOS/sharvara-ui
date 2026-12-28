// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, CloudDownload, Loader2, RefreshCw, ShieldAlert } from 'lucide-react';
import { ConfirmActionPanel } from '@/components/ConfirmActionPanel';
import { Help } from '@/components/Help';
import { UpdateProgress } from '@/components/UpdateProgress';
import { useConfirmAction } from '@/hooks/useConfirmAction';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { formatBytes } from '@/lib/format';
import { getLang, L, locale, t } from '@/lib/i18n';
import type { ReleaseChannel, ReleaseCheck } from '@/lib/types';

/** Sent by the overview card of the Updates page: do the next step of the Sharvara update. */
export const UPDATE_STEP_EVENT = 'sharvara-update-step';
// The overview card has the one button that checks everything; it asks this block to fetch the release list too.
export const UPDATE_CHECK_EVENT = 'sharvara-update-check';
/**
 * sessionStorage key: "Update everything" sets it (with the time) when the Sharvara step starts. The page then reloads itself once the
 * new version runs, and the Updates page takes the Debian step from there. Without it the page only offers the reload.
 */
export const UPDATE_CHAIN_KEY = 'sharvara-update-chain';

/**
 * A block that is folded away on the Updates page (embedded) and shown as it was on its own. `open` unfolds it, for the moment the
 * text is needed to decide (the release notes at the confirmation).
 */
function Fold({ embedded, title, open, children }: { embedded: boolean; title: string; open?: boolean; children: ReactNode }) {
  if (!embedded) return <>{children}</>;
  return (
    <details open={open} className="rounded-lg border border-slate-800 bg-slate-950/30 p-3">
      <summary className="cursor-pointer text-xs font-medium text-slate-400">{title}</summary>
      <div className="mt-3 space-y-3">{children}</div>
    </details>
  );
}

const btn = 'rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40';
const btnPrimary = 'rounded-lg bg-cyan-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-40';
const select = 'rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm text-slate-100 outline-none focus:border-cyan-500';

const CHANNELS: { id: ReleaseChannel; label: string; hint: string }[] = [
  { id: 'general', label: L('General'), hint: L('Tested versions. Few problems are expected. The default.') },
  { id: 'early-adopter', label: L('Early adopter'), hint: L('New features sooner. Some problems may need patience or a workaround.') },
  { id: 'developer', label: L('Developer'), hint: L('Versions that are still being built, with new features and bugs alike. Only for testing!') },
];

const CHECKS: { id: ReleaseCheck; label: string }[] = [
  { id: 'off', label: L('Off') },
  { id: 'hourly', label: L('Every hour') },
  { id: 'daily', label: L('Every day') },
];

/** ALPHA / BETA / RC / STABLE next to a version. The names stay English everywhere, like in other systems. */
function LabelBadge({ label }: { label: string }) {
  if (!label) return null;
  const tone =
    label === 'STABLE' ? 'bg-emerald-500/10 text-emerald-400 ring-emerald-500/20' : label === 'RC' ? 'bg-cyan-500/10 text-cyan-400 ring-cyan-500/20' : 'bg-amber-500/10 text-amber-400 ring-amber-500/20';
  return <span className={`ml-2 rounded px-1.5 py-0.5 align-middle text-[11px] font-medium ring-1 ${tone}`}>{label}</span>;
}

function errText(e: unknown): string {
  return e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error');
}

function day(sec: number): string {
  return new Date(sec * 1000).toLocaleDateString(locale());
}

function stamp(sec: number): string {
  return new Date(sec * 1000).toLocaleString(locale());
}

/** The text in the language of the dashboard; English when the release has no text in it. */
function inLang(m: Record<string, string> | undefined): string {
  if (!m) return '';
  return m[getLang()] ?? m['en'] ?? '';
}

/**
 * Updates of Sharvara itself: the version now, the version that is out, its release notes, and the button that installs it. The Debian
 * packages are further down this page and have their own list. Nothing is installed without the confirmation (token and password), and
 * a release that does not start is put back automatically.
 */
export function SharvaraUpdate({ embedded = false }: { embedded?: boolean }) {
  // On its own (embedded = false, when the Debian side of the page cannot be read) this block has its own buttons: check, download,
  // install. Embedded, the one button of the overview card on the Updates page does all of that; this block only shows the state.
  const showCheck = !embedded;
  const [every, setEvery] = useState(30_000);
  const { data, error, refresh } = usePolling(api.getRelease, every, []);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  // set when this page started an installation: the version, when, and the start time of the status that was there before
  const [started, setStarted] = useState<{ to: string; at: number; before: number | undefined } | null>(null);
  const seenAt = useRef(0);
  const startVersion = useRef('');
  const ready = data?.ready ?? null;
  const install = useConfirmAction<{ message: string }>((dry, tok) => api.installRelease(ready?.version ?? '', dry, tok));

  // the answer to the confirmation only says that the installer started: from here on the status call tells how far it is
  useEffect(() => {
    if (install.state.kind !== 'done' || !data) return;
    setStarted({ to: ready?.version ?? '', at: Date.now(), before: data.apply.started });
    install.reset();
    refresh();
  }, [install, data, ready, refresh]);

  // finished: a status of THIS run (its start time differs from the one before) that is no longer running; or nothing appeared at all
  const finished =
    !!started &&
    !!data &&
    !data.applying &&
    (((data.apply.state === 'ok' || data.apply.state === 'error') && data.apply.started !== started.before) || (data.apply.state === '' && !error && Date.now() - started.at > 60_000));
  useEffect(() => {
    if (finished) setStarted(null);
  }, [finished]);
  const installing = !!data && (data.applying || (!!started && !finished));
  if (!installing) seenAt.current = 0;
  else if (seenAt.current === 0) {
    // a page that is opened halfway counts from the start the NAS reports, when that is a plausible time ago
    const age = Date.now() - (data?.apply.started ?? 0) * 1000;
    seenAt.current = started?.at ?? (age >= 0 && age < 3_600_000 ? Date.now() - age : Date.now());
  }

  const working = !!data && (data.refreshing || data.fetch.state === 'running');
  useEffect(() => {
    setEvery(installing ? 1_000 : working ? 2_000 : 30_000);
  }, [working, installing]);

  // the page was loaded from the old version: after an update the new files are on the NAS, so load them
  useEffect(() => {
    if (data && startVersion.current === '') startVersion.current = data.version;
  }, [data]);

  // During "Update everything" the page loads the new dashboard by itself once the update has finished, so the next step
  // (Debian) starts with the new files and no extra click.
  const needsReloadNow = !!data && !installing && startVersion.current !== '' && data.version !== startVersion.current;
  useEffect(() => {
    if (needsReloadNow && window.sessionStorage.getItem(UPDATE_CHAIN_KEY)) window.location.reload();
  });

  // The overview card on this page ("Update everything") asks for the next step of the Sharvara update: download it, or when it
  // is downloaded show the confirmation. Nothing is installed without that confirmation. The handler is kept in a ref so the
  // listener always sees the data of the latest render.
  const stepRef = useRef<() => void>(() => undefined);
  stepRef.current = () => {
    const u = data?.update;
    if (!u || installing || busy || working) return;
    document.getElementById('sharvara-update')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (!ready || ready.version !== u.version) {
      // one press does both: download now, and the confirmation opens by itself as soon as the download is ready (see below)
      continueFor.current = u.version;
      void act(() => api.downloadRelease(u.version));
    } else if (install.state.kind === 'idle') void install.preview();
  };
  const continueFor = useRef('');
  useEffect(() => {
    const v = continueFor.current;
    if (!v || !data) return;
    if (data.fetch.state === 'error' || (data.update && data.update.version !== v)) {
      continueFor.current = ''; // the download failed or another version is offered now: stop, the page shows why
    } else if (ready && ready.version === v && !installing && !busy && install.state.kind === 'idle') {
      continueFor.current = '';
      void install.preview();
    }
  });
  const checkRef = useRef<() => void>(() => undefined);
  checkRef.current = () => {
    if (data?.url && !installing && !busy && !working) void act(api.refreshRelease);
  };
  useEffect(() => {
    const h = () => stepRef.current();
    const c = () => checkRef.current();
    window.addEventListener(UPDATE_STEP_EVENT, h);
    window.addEventListener(UPDATE_CHECK_EVENT, c);
    return () => {
      window.removeEventListener(UPDATE_STEP_EVENT, h);
      window.removeEventListener(UPDATE_CHECK_EVENT, c);
    };
  }, []);

  async function act(f: () => Promise<unknown>) {
    setBusy(true);
    setMsg('');
    try {
      await f();
      refresh();
    } catch (e) {
      setMsg(errText(e));
    } finally {
      setBusy(false);
    }
  }

  if (!data) {
    return error ? (
      <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
        <p className="text-sm text-red-300">{t('Cannot fetch the Sharvara updates: {message}', { message: error.message })}</p>
      </section>
    ) : null;
  }

  const upd = data.update;
  const needsReload = startVersion.current !== '' && data.version !== startVersion.current;
  const fetching = data.fetch.state === 'running';
  const lockedBusy = busy || working || installing || install.state.kind === 'confirming';

  return (
    <section id="sharvara-update" className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-medium text-slate-200">
            <CloudDownload size={15} /> {t('Sharvara')}
          </h2>
          <p className="mt-1 text-sm text-slate-300">
            {t('Installed version')}: <span className="font-mono text-slate-100">{data.version || t('unknown')}</span>
            <LabelBadge label={data.label} />
          </p>
          {!installing && data.apply.state === 'ok' && data.apply.finished && (
            <p className="mt-0.5 text-xs text-slate-500">{t('Updated from {from} on {when}.', { from: data.apply.from ?? '', when: stamp(data.apply.finished) })}</p>
          )}
        </div>
        {showCheck && (
          <button className={btn} disabled={lockedBusy || data.url === ''} onClick={() => void act(api.refreshRelease)}>
            <RefreshCw size={12} className={`mr-1 inline ${data.refreshing ? 'animate-spin' : ''}`} />
            {t('Check for updates')}
          </button>
        )}
      </div>
      <Help className="text-xs text-slate-500">
        {t('Updates of Sharvara itself: the dashboard and the services behind it. They come as a signed release from the address that is fixed in this system; a release that is not signed by Sharvara is never accepted. Debian packages are updated separately, further down.')}
      </Help>

      {needsReload && !installing && (
        <p className="flex items-center justify-between gap-3 rounded-lg border border-emerald-900/50 bg-emerald-950/20 p-3 text-sm text-emerald-300">
          <span className="flex items-center gap-2">
            <CheckCircle2 size={15} /> {t('Sharvara was updated to {version}. Reload the page to use the new dashboard.', { version: data.version })}
          </span>
          <button className={btnPrimary} onClick={() => window.location.reload()}>
            {t('Reload')}
          </button>
        </p>
      )}

      {installing && (
        // until the installer of this run has written its status, what is there belongs to an earlier update
        <UpdateProgress
          to={data.apply.to || started?.to || ''}
          since={seenAt.current}
          apply={started && data.apply.started === started.before ? { state: '' } : data.apply}
          unreachable={!!error}
        />
      )}
      {!installing && data.apply.state === 'error' && data.apply.message && (
        <p className="flex items-start gap-2 rounded-lg border border-red-900/50 bg-red-950/20 p-3 text-sm text-red-300">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" />
          <span>{t('The last update did not succeed: {message}', { message: data.apply.message })}</span>
        </p>
      )}

      {data.url === '' ? (
        <p className="text-sm text-slate-500">{t('This system has no address for Sharvara updates.')}</p>
      ) : (
        <>
          <Fold embedded={embedded} title={t('Sharvara settings')}>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="text-slate-400" htmlFor="release-channel">
              {t('Update profile')}
            </label>
            <select
              id="release-channel"
              className={select}
              value={data.channel}
              disabled={lockedBusy}
              onChange={(e) => void act(() => api.setReleaseChannel(e.target.value as ReleaseChannel))}
            >
              {CHANNELS.map((c) => (
                <option key={c.id} value={c.id}>
                  {/* i18n-dynamic: the labels are L() keys above */}
                  {t(c.label)}
                </option>
              ))}
            </select>
            {/* i18n-dynamic: the hints are L() keys above */}
            <span className="text-xs text-slate-500">{t(CHANNELS.find((c) => c.id === data.channel)?.hint ?? '')}</span>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="text-slate-400" htmlFor="release-check">
              {t('Check automatically')}
            </label>
            <select
              id="release-check"
              className={select}
              value={data.check}
              disabled={lockedBusy}
              onChange={(e) => void act(() => api.setReleaseCheck(e.target.value as ReleaseCheck))}
            >
              {CHECKS.map((c) => (
                <option key={c.id} value={c.id}>
                  {/* i18n-dynamic: the labels are L() keys above */}
                  {t(c.label)}
                </option>
              ))}
            </select>
            <span className="text-xs text-slate-500">
              {data.check === 'off' ? t('Nothing is checked by itself; press “Check for updates”.') : t('A new version is announced in the menu and in your notifications.')}
              {data.fetched_at > 0 && ` ${t('Last checked {when}.', { when: stamp(data.fetched_at) })}`}
            </span>
          </div>
          </Fold>

          {data.refreshing && (
            <p className="flex items-center gap-2 text-xs text-cyan-400">
              <Loader2 size={13} className="animate-spin" /> {t('Checking for updates…')}
            </p>
          )}
          {data.error && (
            <p className="flex items-start gap-2 rounded-lg border border-red-900/50 bg-red-950/20 p-3 text-xs text-red-300">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" /> <span>{data.error}</span>
            </p>
          )}
          {msg && <p className="rounded-lg border border-red-900/50 bg-red-950/20 p-3 text-xs text-red-300">{msg}</p>}
          {data.expired && (
            <p className="flex items-start gap-2 rounded-lg border border-amber-900/50 bg-amber-950/20 p-3 text-xs text-amber-200">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              {t('The list of updates has expired. Check for updates first: it may no longer list a release that was withdrawn.')}
            </p>
          )}

          {!data.loaded ? (
            <p className="text-xs text-slate-500">{t('Not checked yet. Press “Check for updates”.')}</p>
          ) : !upd ? (
            <p className="flex items-center gap-2 text-sm text-emerald-400">
              <CheckCircle2 size={15} /> {data.needs_step ? t('No update can be installed straight from this version yet.') : t('Sharvara is up to date.')}
              {data.fetched_at > 0 && <span className="text-xs text-slate-500">{t('Checked {when}', { when: stamp(data.fetched_at) })}</span>}
            </p>
          ) : (
            <div className="rounded-lg border border-slate-800 bg-slate-950/40 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm text-slate-100">
                    {t('Version {version} is available', { version: upd.version })}
                    <LabelBadge label={upd.label} />
                    {upd.security && (
                      <span className="ml-2 inline-flex items-center gap-1 rounded bg-red-500/10 px-1.5 py-0.5 text-[11px] text-red-400 ring-1 ring-red-500/20">
                        <ShieldAlert size={11} /> {t('security')}
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {day(upd.date)} · {formatBytes(upd.size, 1)}
                  </p>
                  {upd.notes && inLang(upd.notes) && !(ready && ready.version === upd.version) ? (
                    <div className="mt-3">
                      <Fold embedded={embedded} title={t('What is new')}>
                        {!embedded && <h3 className="mb-1 text-xs font-medium text-slate-400">{t('What is new')}</h3>}
                        <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-lg border border-slate-800 bg-slate-950/60 p-3 font-sans text-xs text-slate-300">{inLang(upd.notes)}</pre>
                      </Fold>
                    </div>
                  ) : (
                    <p className="mt-1 text-sm text-slate-300">{inLang(upd.summary)}</p>
                  )}
                </div>
                {!embedded && (!ready || ready.version !== upd.version) ? (
                  <button className={btnPrimary} disabled={lockedBusy} onClick={() => void act(() => api.downloadRelease(upd.version))}>
                    {t('Download')}
                  </button>
                ) : null}
              </div>
              {data.needs_step && <p className="mt-2 text-xs text-slate-500">{t('An even newer version needs this one first; it is offered after this update.')}</p>}

              {fetching && (
                <p className="mt-3 flex items-center gap-2 text-xs text-cyan-400">
                  <Loader2 size={13} className="animate-spin" /> {t('Downloading {ref}…', { ref: data.fetch.ref })}
                  {data.fetch.total > 0 && (
                    <span className="text-slate-400">
                      {formatBytes(data.fetch.bytes, 1)} / {formatBytes(data.fetch.total, 1)}
                    </span>
                  )}
                </p>
              )}
              {fetching && data.fetch.total > 0 && (
                <div
                  className="mt-2 h-2 overflow-hidden rounded-full bg-slate-800"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.min(100, Math.round((data.fetch.bytes / data.fetch.total) * 100))}
                  aria-label={t('Downloading {ref}…', { ref: data.fetch.ref })}
                >
                  <div className="h-full rounded-full bg-cyan-500 transition-all duration-700" style={{ width: `${Math.min(100, (data.fetch.bytes / data.fetch.total) * 100)}%` }} />
                </div>
              )}
              {data.fetch.state === 'error' && data.fetch.message && (
                <p className="mt-3 rounded-lg border border-red-900/50 bg-red-950/20 p-3 text-xs text-red-300">
                  {t('Download of {ref} failed: {message}', { ref: data.fetch.ref, message: data.fetch.message })}
                </p>
              )}

              {ready && ready.version === upd.version && !installing && (
                <div className="mt-4 space-y-3 border-t border-slate-800 pt-4">
                  <p className="flex items-center gap-2 text-xs text-emerald-400">
                    <CheckCircle2 size={14} /> {t('Downloaded and verified: the signature, the key and every file are correct.')}
                  </p>
                  <Fold embedded={embedded} title={t('Release notes')} open>
                    {!embedded && <h3 className="mb-1 text-xs font-medium text-slate-400">{t('Release notes')}</h3>}
                    <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-lg border border-slate-800 bg-slate-950/60 p-3 font-sans text-xs text-slate-300">{inLang(ready.notes)}</pre>
                  </Fold>
                  <p className="text-xs text-slate-500">
                    {t('{n} files, {size} unpacked.', { n: ready.files, size: formatBytes(ready.unpacked_size, 1) })}
                    {ready.reboot && ` ${t('The machine has to be restarted afterwards.')}`}
                  </p>
                  {install.state.kind === 'idle' && !embedded && (
                    <button className={btnPrimary} disabled={lockedBusy} onClick={() => void install.preview()}>
                      {t('Install')}
                    </button>
                  )}
                  {install.state.kind === 'idle' && embedded && <p className="text-xs text-slate-400">{t('Ready to install. Use the button at the top of this page.')}</p>}
                  <ConfirmActionPanel
                    state={install.state}
                    onConfirm={install.confirm}
                    onReset={install.reset}
                    confirmButtonLabel={t('Install now')}
                  />
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
