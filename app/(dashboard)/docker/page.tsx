// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Loader2, RefreshCcw, X } from 'lucide-react';
import { ConfirmActionPanel } from '@/components/ConfirmActionPanel';
import { GPUToggleCard } from '@/components/GPUToggleCard';
import { Masonry } from '@/components/Masonry';
import { StackGroupCard } from '@/components/StackGroupCard';
import { OperationProgress } from '@/components/OperationProgress';
import { AppdataLocation } from '@/components/AppdataLocation';
import { DockerStorage } from '@/components/DockerStorage';
import { DockerCleanup } from '@/components/DockerCleanup';
import { StackUpdates } from '@/components/StackUpdates';
import { TemplateLibrary } from '@/components/TemplateLibrary';
import { TabDef, Tabs, useTabHash } from '@/components/Tabs';
import { useAuth } from '@/hooks/useAuth';
import { useConfirmAction } from '@/hooks/useConfirmAction';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { ApiError, getDockerContainers } from '@/lib/api';
import { t } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';
import type { DockerContainer, DockerRemoveResponse } from '@/lib/types';

// Container logs carry terminal colour codes; the <pre> would show them as junk.
const stripAnsi = (s: string) => s.replace(/\u001b\[[0-9;]*[A-Za-z]/g, '');

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-4">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="mt-1 font-mono text-xl text-slate-100">{value}</div>
      <div className="text-xs text-slate-500">{sub}</div>
    </div>
  );
}


// Removing an app: the whole stack (or a single container), with a preview and
// confirmation. Folders on the NAS always stay; Docker volumes only if you
// tick that explicitly here.
function RemoveApp({ container, onDone, onClose }: { container: DockerContainer; onDone: () => void; onClose: () => void }) {
  const [volumes, setVolumes] = useState(false);
  // The app's own data (configuration, database; never your media): deleting it asks for the word "Delete" to be typed.
  const [appData, setAppData] = useState(false);
  const [typed, setTyped] = useState('');
  const DELETE_WORD = 'Delete';
  const appDataOk = !appData || typed.trim().toLowerCase() === DELETE_WORD.toLowerCase();
  const r = useConfirmAction<DockerRemoveResponse>((dry, tok) => api.dockerRemove(container.id, volumes, appData, dry, tok));
  const started = r.state.kind !== 'idle';
  const label = container.stack ? t('the stack {name}', { name: container.stack }) : t('the container {name}', { name: container.names });

  // A finished removal tidies itself up, so removing two or three in a row does not leave a pile of panels behind.
  // A stack is removed in a unit that takes as long as its containers need to stop: tidy up once that has finished, not before.
  const [unitDone, setUnitDone] = useState(false);
  const response = r.state.kind === 'done' ? r.state.response : null;
  const finished = !!response && (!response.unit_name || unitDone);
  useEffect(() => {
    if (!finished) return;
    const timer = setTimeout(onClose, 8000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);

  // A different tick after the preview means a different confirmation: back to the start.
  useEffect(() => {
    r.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
    setTyped('');
  }, [volumes, appData, container.id]);

  return (
    <div className="rounded-2xl border border-red-900/40 bg-slate-900/50 p-5 sm:col-span-2">
      <div className="mb-3 flex items-start justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-medium text-slate-200">
          {(r.state.kind === 'confirming' || (!!response?.unit_name && !unitDone)) && <Loader2 size={14} className="animate-spin text-red-400" />}
          {t('Remove: {name}', { name: container.stack ? t('stack {name}', { name: container.stack }) : container.names })}
        </h2>
        <button onClick={onClose} aria-label={t('Close')} className="text-slate-500 hover:text-slate-200">
          <X size={16} />
        </button>
      </div>
      <p className="text-xs text-slate-500">
        {container.stack ? t('Removes {label} from the dashboard and from Dockge.', { label }) : t('Removes {label} from the dashboard.', { label })} {t('Your folders on the NAS (such as your appdata and media) always stay; below you see exactly what stays and what disappears, before you confirm.')}
      </p>
      <label className="mt-3 flex items-start gap-2 text-sm text-slate-300">
        <input type="checkbox" className="mt-1" checked={volumes} disabled={started && r.state.kind !== 'error'} onChange={(e) => setVolumes(e.target.checked)} />
        <span>
          {tx('Also remove the {volumes} of this stack', { volumes: <strong>{t('Docker volumes')}</strong> })}
          <span className="block text-xs text-slate-500">{t('Off by default. This cannot be undone.')}</span>
        </span>
      </label>
      {container.stack && (
        <label className="mt-3 flex items-start gap-2 text-sm text-slate-300">
          <input type="checkbox" className="mt-1" checked={appData} disabled={started && r.state.kind !== 'error'} onChange={(e) => setAppData(e.target.checked)} />
          <span>
            {tx('Also remove the {data} of this app', { data: <strong>{t('app data')}</strong> })}
            <span className="block text-xs text-slate-500">
              {t('Configuration and databases that the app made itself. Your own files (photos, films, downloads) always stay. Off by default. This cannot be undone.')}
            </span>
          </span>
        </label>
      )}
      {!started && (
        <button
          onClick={() => void r.preview()}
          className="mt-3 rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-200 transition hover:border-red-500 hover:text-red-400"
        >
          {t('What will happen?')}
        </button>
      )}
      <ConfirmActionPanel
        state={r.state}
        onConfirm={(p) => {
          void r.confirm(p).then(onDone);
        }}
        onReset={r.reset}
        confirmButtonLabel={appData ? (volumes ? t('Remove, including volumes and app data') : t('Remove, including app data')) : volumes ? t('Remove, including volumes') : t('Remove')}
        confirmDisabled={!appDataOk}
        beforeConfirm={
          appData && (
            <div className="mb-3 rounded-lg border border-red-900/60 bg-red-950/30 p-3">
              <p className="text-sm font-medium text-red-300">{t('Deleting the app data cannot be undone.')}</p>
              <label className="mt-2 block text-xs text-slate-400">
                {tx('Type {word} to confirm', { word: <strong className="text-red-300">{DELETE_WORD}</strong> })}
                <input
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  aria-label={t('Type {word} to confirm', { word: DELETE_WORD })}
                  className="mt-1 block w-40 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-sm text-slate-100 focus:border-red-500 focus:outline-none"
                />
              </label>
            </div>
          )
        }
        renderResult={(res) => (
          <div className="space-y-2 text-sm text-slate-300">
            <p>{res.message}</p>
            {res.unit_name && (
              <OperationProgress
                unitName={res.unit_name}
                onDone={() => {
                  setUnitDone(true);
                  onDone();
                }}
              />
            )}
            {res.kept.length > 0 && (
              <div>
                <p className="text-xs text-slate-500">{t('Stays:')}</p>
                <ul className="list-inside list-disc text-xs text-slate-400">
                  {res.kept.map((k) => (
                    <li key={k} className="break-all">{k}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      />
    </div>
  );
}

/** The logs of one app in a window over the page, so they are in view wherever you pressed the button. Escape or a click outside closes it. */
function LogsWindow({ name, text, loading, onClose }: { name: string; text: string; loading: boolean; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLPreElement>(null);
  useEffect(() => {
    close.current?.focus();
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // the newest lines are at the end: start there
  useEffect(() => {
    if (!loading && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [loading, text]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={t('Logs — {name}', { name })} className="flex max-h-full w-full max-w-5xl flex-col rounded-2xl border border-slate-700 bg-slate-900 p-5" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-sm font-medium text-slate-200">{t('Logs — {name}', { name })} <span className="text-xs font-normal text-slate-500">({t('last 300 lines')})</span></h2>
          <button ref={close} onClick={onClose} aria-label={t('Close')} className="text-slate-500 hover:text-slate-200">
            <X size={16} />
          </button>
        </div>
        <pre ref={box} className="min-h-0 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-950 p-3 font-mono text-xs leading-relaxed text-slate-300">
          {loading ? t('loading…') : text}
        </pre>
      </div>
    </div>
  );
}

const TAB_IDS = ['apps', 'winkel', 'updates', 'beheer'];

// Apps in tabs (like Storage and Plugins): your apps (what you look at), the app store (where you add one), updates, and the things you
// set up once. Who may do what follows the API: a viewer looks, an operator installs and cleans up, an administrator also decides where
// Docker and the app data live and updates apps.
export default function DockerPage() {
  const { data, loading, error, refresh } = usePolling(getDockerContainers, 15_000, []);
  const info = usePolling(api.getDockerInfo, 15_000, []);
  // While the Docker storage is moved Docker is off on purpose: say so, instead of an error about the Docker socket.
  const storage = usePolling(api.getDockerStorage, 5_000, []);
  const moving = !!storage.data?.moving;
  const containers = data?.containers ?? [];
  // which graphics cards a container can use (a card reserved for virtual machines is not among them)
  const gpu = usePolling(api.getGPUStatus, 60_000, []);
  const gpuVendors = gpu.data ? Array.from(new Set(gpu.data.gpus.map((g) => g.vendor))) : null;
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const canOperate = isAdmin || user?.role === 'operator';
  const [wanted, setTab] = useTabHash(TAB_IDS, 'apps');
  const updates = usePolling(() => (isAdmin ? api.getDockerUpdates() : Promise.resolve(null)), 60_000, [isAdmin]);
  const updateReady = !!updates.data?.stacks.some((s) => s.state === 'ready');
  // what the daily look found, per app; an app that was fetched by hand and is waiting for "Update" counts too
  const found = (c: DockerContainer) =>
    !!c.stack && !!c.service &&
    (!!updates.data?.auto.apps[c.stack]?.some((u) => u.service === c.service) ||
      !!updates.data?.stacks.some((s) => s.project === c.stack && s.state === 'ready' && s.updates.some((u) => u.service === c.service)));
  const updateWaiting = updateReady || Object.keys(updates.data?.auto.apps ?? {}).length > 0;
  const hasStacks = containers.some((c) => !!c.stack && c.stack !== 'dockge');
  // Removals in progress, one per stack (or loose container): you can start the next one while the first is still running.
  const [removals, setRemovals] = useState<Record<string, DockerContainer>>({});
  const removalKey = (c: DockerContainer) => (c.stack ? `stack:${c.stack}` : `id:${c.id}`);
  function startRemoval(c: DockerContainer) {
    setRemovals((r) => (r[removalKey(c)] ? r : { ...r, [removalKey(c)]: c }));
  }
  function closeRemoval(key: string) {
    setRemovals((r) => {
      const n = { ...r };
      delete n[key];
      return n;
    });
  }
  const [logs, setLogs] = useState<{ name: string; text: string; loading: boolean } | null>(null);

  // bumps when the app-data location changes, so the app shop shows the new default folders at once
  const [templatesKey, setTemplatesKey] = useState(0);

  function refreshAll() {
    refresh();
    info.refresh();
  }

  async function openLogs(c: DockerContainer) {
    setLogs({ name: c.names, text: '', loading: true });
    try {
      const r = await api.getDockerLogs(c.id, 300);
      setLogs({ name: r.name, text: stripAnsi(r.logs) || t('(no output)'), loading: false });
    } catch (e) {
      setLogs({ name: c.names, text: e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error'), loading: false });
    }
  }

  const i = info.data;
  const dockgeUrl = typeof window !== 'undefined' ? `https://${window.location.hostname}:9788/` : '#';

  const tabs: TabDef[] = [
    { id: 'apps', label: t('My apps') },
    { id: 'winkel', label: t('App store') },
    ...(isAdmin ? [{ id: 'updates', label: t('Updates'), badge: updateWaiting ? ('warn' as const) : undefined }] : []),
    ...(canOperate ? [{ id: 'beheer', label: t('Manage@@tab') }] : []),
  ];
  // an address for a tab this role does not have shows the first one
  const tab = tabs.some((x) => x.id === wanted) ? wanted : 'apps';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs tabs={tabs} active={tab} onChange={setTab} />
        {tab === 'apps' && (
          <div className="flex items-center gap-2">
            <a
              href={dockgeUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={t('Dockge — create stacks and edit compose files. Only an administrator who is signed in here, with two-step verification, can open it. The first time Dockge asks for its own admin account (separate from your dashboard login).')}
              className="flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-medium text-slate-950 hover:bg-cyan-400"
            >
              <ExternalLink size={13} /> {t('Open Dockge')}
            </a>
            <button
              onClick={refreshAll}
              className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-slate-400 hover:bg-slate-800 hover:text-slate-200"
            >
              <RefreshCcw size={13} />
              {t('Refresh')}
            </button>
          </div>
        )}
      </div>

      {/* what concerns every tab stays above them */}
      {moving && (
        <p className="flex flex-wrap items-center gap-2 rounded-lg border border-cyan-900/50 bg-cyan-950/20 px-4 py-2.5 text-sm text-cyan-200">
          <Loader2 size={15} className="animate-spin" /> {t('Docker is being moved: the apps are temporarily unreachable. This screen recovers by itself once it is done; the progress is under Manage.')}
          {isAdmin && tab !== 'beheer' && <button className="underline" onClick={() => setTab('beheer')}>{t('Show progress')}</button>}
        </p>
      )}

      {error && !data && !moving && (
        <p className="rounded-lg border border-amber-900/50 bg-amber-950/30 px-4 py-2.5 text-sm text-amber-300">
          {t('Cannot fetch the Docker status — check that sharvara-agentd can reach the Docker socket ({message}).', { message: error.message })}
        </p>
      )}

      {tab === 'apps' && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Stat label={t('Daemon')} value={!i ? '—' : i.running ? t('active') : i.starting ? t('starting…') : t('off')} sub={!i ? t('checking…') : i.running ? `Docker ${i.version} (${i.storage_driver})` : i.starting ? t('This can take a few minutes after a restart') : t('waiting for a healthy pool')} />
            <Stat
              label={t('Containers')}
              value={i?.running ? `${i.containers_running} / ${i.containers}` : '—'}
              sub={i?.running && i.containers_paused ? t('running / total · {n} paused', { n: i.containers_paused }) : t('running / total')}
            />
            <Stat label={t('Images')} value={i?.running ? String(i.images) : '—'} sub={t('stored')} />
          </div>

          {loading && !data && (
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <Loader2 size={15} className="animate-spin" />
              {t('Loading containers…')}
            </div>
          )}

          {data && containers.length === 0 && (
            <p className="text-sm text-slate-500">
              {t('No containers found.')} <button className="text-cyan-400 hover:underline" onClick={() => setTab('winkel')}>{t('Open the app store')}</button>
            </p>
          )}

          <Masonry>
            {(() => {
              const present = new Set(containers.map(removalKey));
              const shown = new Set<string>();
              // an app of several containers (Immich: server, machine learning, Redis, database) is one card that opens
              const members = new Map<string, DockerContainer[]>();
              for (const c of containers) if (c.stack) members.set(c.stack, [...(members.get(c.stack) ?? []), c]);
              const panel = (key: string, rc: DockerContainer) => <RemoveApp key={key} container={rc} onDone={refreshAll} onClose={() => closeRemoval(key)} />;
              return [
                // containers that are already gone (the removal finished): keep their panel until it tidies itself up
                ...Object.entries(removals).filter(([k]) => !present.has(k)).map(([k, rc]) => panel(k, rc)),
                ...containers.flatMap((c) => {
                  const key = removalKey(c);
                  const rc = removals[key];
                  const group = c.stack ? members.get(c.stack) ?? [] : [];
                  if (!rc && group.length > 1) {
                    if (shown.has(key)) return [];
                    shown.add(key);
                    return [<StackGroupCard key={key} stack={c.stack!} containers={group} vendors={gpuVendors} onApplied={refreshAll} onLogs={openLogs} onRemove={isAdmin ? startRemoval : undefined} canConfigure={isAdmin} found={found} onShowUpdates={() => setTab('updates')} />];
                  }
                  if (!rc) return [<GPUToggleCard key={c.id} container={c} vendors={gpuVendors} onApplied={refreshAll} onLogs={openLogs} onRemove={isAdmin ? startRemoval : undefined} canConfigure={isAdmin} updateAvailable={found(c)} onShowUpdates={() => setTab('updates')} />];
                  if (shown.has(key)) return [];
                  shown.add(key);
                  return [panel(key, rc)];
                }),
              ];
            })()}
          </Masonry>
        </>
      )}

      {/* the other tabs stay mounted: an installation, a check or a move that is under way keeps showing its progress */}
      <div hidden={tab !== 'winkel'}>
        <TemplateLibrary onCreated={refreshAll} reloadKey={templatesKey} />
      </div>

      {isAdmin && (
        <div hidden={tab !== 'updates'}>
          <StackUpdates containers={containers} onChanged={() => { refreshAll(); updates.refresh(); }} />
          {data && !hasStacks && <p className="text-sm text-slate-500">{t('There are no apps from a stack yet, so there is nothing to update here.')}</p>}
        </div>
      )}

      {canOperate && (
        <div className="space-y-6" hidden={tab !== 'beheer'}>
          {isAdmin && <DockerStorage onChanged={refreshAll} />}
          {isAdmin && <AppdataLocation onChanged={() => setTemplatesKey((k) => k + 1)} />}
          <DockerCleanup onDone={refreshAll} />
        </div>
      )}

      {logs && <LogsWindow name={logs.name} text={logs.text} loading={logs.loading} onClose={() => setLogs(null)} />}
    </div>
  );
}
