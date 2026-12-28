// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';
import { ArrowUpCircle, ChevronDown, Cpu, ExternalLink, Loader2, Pause, Play, RotateCw, ScrollText, Square, Trash2 } from 'lucide-react';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { L, t } from '@/lib/i18n';
import { AppSettingsButton } from '@/components/AppSettings';
import { OperationProgress } from '@/components/OperationProgress';
import { AppWebPage, DockerAction, DockerContainer, GPUAssignment, GPUVendor } from '@/lib/types';

const GPU_LABELS: Record<GPUAssignment, string> = {
  none: L('None'),
  intel: 'Intel iGPU',
  amd: 'AMD',
  nvidia: 'Nvidia',
};

const STATE_STYLES: Record<string, string> = {
  running: 'bg-emerald-500/10 text-emerald-400',
  exited: 'bg-slate-700/50 text-slate-400',
};

/**
 * The web addresses behind a container's published ports ("0.0.0.0:8080->80/tcp, [::]:8080->80/tcp", also as a range): one
 * link per host port, on the address this page was opened on. Only used for apps whose web page is not known. 443 and 8443 are
 * taken to be HTTPS, everything else plain HTTP; an address the container does not serve over the web simply does not answer.
 */
export function openLinks(ports: string): { port: number; url: string }[] {
  if (typeof window === 'undefined') return [];
  const seen = new Set<number>();
  const out: { port: number; url: string }[] = [];
  for (const m of ports.matchAll(/(?:^|, )(\[[0-9a-f:]*\]|[0-9.]+|::):(\d{1,5})(?:-(\d{1,5}))?->\d{1,5}(?:-\d{1,5})?\/tcp/gi)) {
    // A port published on the loopback address only is not reachable from the browser: no link.
    if (m[1] === '127.0.0.1' || m[1] === '[::1]') continue;
    const first = Number(m[2]);
    const last = Math.min(Number(m[3] ?? m[2]), first + 19); // a wide range would only bury the card in links
    for (let port = first; port <= last; port++) {
      if (port < 1 || port > 65535 || seen.has(port)) continue;
      seen.add(port);
      out.push({ port, url: pageURL({ port, https: port === 443 || port === 8443 }) });
    }
  }
  return out;
}

/** The address of a web page of an app: the NAS as this browser knows it, with the app's port. */
export function pageURL(p: AppWebPage): string {
  return `${p.https ? 'https' : 'http'}://${window.location.hostname}:${p.port}${p.path || '/'}`;
}

function AppLinks({ container, running }: { container: DockerContainer; running: boolean }) {
  const pages = running && typeof window !== 'undefined' ? container.web_pages : [];
  const links = running && !pages ? openLinks(container.ports ?? '') : [];
  if (!container.ports && !pages?.length) return null;
  return (
    <div className="mb-2">
      {container.ports && <p className="break-words font-mono text-[11px] text-slate-500">{container.ports}</p>}
      {pages && pages.length > 0 && (
        <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
          {pages.map((p) => (
            <a
              key={p.port}
              href={pageURL(p)}
              target="_blank"
              rel="noopener noreferrer"
              title={pageURL(p)}
              className={p.setup ? 'inline-flex items-center gap-1 text-cyan-400 hover:text-cyan-300' : 'inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-1.5 font-medium text-slate-950 hover:bg-cyan-400'}
            >
              {p.setup ? t('Setup page :{port}', { port: p.port }) : t('Open :{port}', { port: p.port })} <ExternalLink size={11} />
            </a>
          ))}
        </p>
      )}
      {links.length > 0 && (
        <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs">
          {links.map((l) => (
            <a key={l.port} href={l.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-cyan-400 hover:text-cyan-300">
              {t('Open :{port}', { port: l.port })} <ExternalLink size={11} />
            </a>
          ))}
        </p>
      )}
    </div>
  );
}

export function GPUToggleCard({
  container,
  vendors,
  onApplied,
  onLogs,
  onRemove,
  updateAvailable,
  onShowUpdates,
  nested,
  canConfigure,
}: {
  container: DockerContainer;
  /** the makes of the graphics cards a container can use now; null = not known (yet) */
  vendors: GPUVendor[] | null;
  onApplied: () => void;
  onLogs?: (c: DockerContainer) => void;
  onRemove?: (c: DockerContainer) => void;
  /** the daily look found a newer version of this component */
  updateAvailable?: boolean;
  onShowUpdates?: () => void;
  /** shown as a row inside the card of its app (no frame of its own) */
  nested?: boolean;
  /** the owner may change the settings of an app (an administrator); the button also needs an app that has settings */
  canConfigure?: boolean;
}) {
  const current: GPUAssignment = container.gpu_type ?? 'none';
  const [selected, setSelected] = useState<GPUAssignment>(current);
  const [applying, setApplying] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const dirty = selected !== current;
  const [gpuOpen, setGpuOpen] = useState(false);
  // Only a container of a stack can get a graphics card, and only an app that can use one (a download client has nothing to do
  // with it), and only of the makes that app works with (Ollama has no Intel build). Without a usable card there is nothing to
  // choose either. An assigned card always stays visible and removable, whatever the app is.
  const appVendors: GPUVendor[] = container.gpu_vendors ?? [];
  const usable = appVendors.filter((v) => vendors === null || vendors.includes(v));
  const showGpu = !!container.stack && !!container.service && (current !== 'none' || usable.length > 0);
  const choices = (Object.keys(GPU_LABELS) as GPUAssignment[]).filter((g) => g === 'none' || g === current || usable.includes(g as GPUVendor));
  const [unit, setUnit] = useState<string | null>(null);
  const [acting, setActing] = useState<DockerAction | null>(null);
  const running = container.state === 'running';
  const paused = container.state === 'paused';

  async function act(action: DockerAction) {
    if ((action === 'stop' || action === 'kill') && !window.confirm(action === 'kill' ? t('Force-terminate {name} (kill)?', { name: container.names }) : t('Stop {name}?', { name: container.names }))) return;
    setActing(action);
    setMessage(null);
    try {
      const r = await api.dockerAction(container.id, action);
      setMessage({ kind: 'ok', text: r.message });
      onApplied();
    } catch (err) {
      setMessage({ kind: 'error', text: err instanceof ApiError ? err.detail ?? err.code : t('Unknown error') });
    } finally {
      setActing(null);
    }
  }
  const ab = 'flex items-center gap-1 rounded-md border border-slate-700 px-2 py-1 text-xs text-slate-300 transition hover:border-cyan-500 hover:text-cyan-400 disabled:opacity-40';

  async function handleApply() {
    setApplying(true);
    setMessage(null);
    try {
      const r = await api.toggleContainerGPU(container.id, selected);
      if (r.unit_name) {
        // another build of the app is needed: it is downloaded first (several GB), then the stack restarts
        setUnit(r.unit_name);
        setMessage({ kind: 'ok', text: t('The app needs another build for this card. It is being downloaded; the stack restarts when it is there.') });
      } else {
        setMessage({ kind: 'ok', text: t('Applied — the stack has been restarted.') });
      }
      onApplied();
    } catch (err) {
      const text = err instanceof ApiError ? err.detail ?? err.code : t('Unknown error');
      setMessage({ kind: 'error', text });
    } finally {
      setApplying(false);
    }
  }

  return (
    <div className={nested ? 'border-t border-slate-800 py-3 first:border-t-0 first:pt-0' : 'rounded-xl border border-slate-800 bg-slate-900/40 p-4'}>
      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-slate-200">{container.names}</p>
          <p className="truncate text-xs text-slate-500">
            {container.stack && container.service ? `${container.stack} / ${container.service}` : container.image}
          </p>
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] ${STATE_STYLES[container.state] ?? 'bg-slate-700/50 text-slate-400'}`}>
          {container.status}
        </span>
      </div>

      {updateAvailable && (
        <button
          className="mb-3 inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-300 hover:bg-amber-500/20"
          title={t('A newer version of this app is available. Open the Updates tab to update it.')}
          onClick={onShowUpdates}
        >
          <ArrowUpCircle size={12} /> {t('Update available')}
        </button>
      )}

      <AppLinks container={container} running={running} />

      <div className="flex flex-wrap items-center gap-1.5">
        {acting ? (
          <Loader2 size={15} className="animate-spin text-cyan-400" />
        ) : (
          <>
            {!running && !paused && (
              <button className={ab} onClick={() => void act('start')}><Play size={12} /> {t('Start')}</button>
            )}
            {running && (
              <>
                <button className={ab} onClick={() => void act('stop')}><Square size={12} /> {t('Stop')}</button>
                <button className={ab} onClick={() => void act('restart')}><RotateCw size={12} /> {t('Restart')}</button>
                <button className={ab} onClick={() => void act('pause')}><Pause size={12} /> {t('Pause')}</button>
              </>
            )}
            {paused && <button className={ab} onClick={() => void act('unpause')}><Play size={12} /> {t('Resume')}</button>}
            {(running || paused) && (
              <button className={`${ab} hover:!border-red-500 hover:!text-red-400`} onClick={() => void act('kill')}>Kill</button>
            )}
            {onLogs && (
              <button className={ab} onClick={() => onLogs(container)}><ScrollText size={12} /> {t('Logs')}</button>
            )}
            {canConfigure && !nested && container.settings && container.stack && <AppSettingsButton stack={container.stack} className={ab} onSaved={onApplied} />}
            {onRemove && container.names !== 'dockge' && (
              <button className={`${ab} hover:!border-red-500 hover:!text-red-400`} onClick={() => onRemove(container)}>
                <Trash2 size={12} /> {t('Remove')}
              </button>
            )}
          </>
        )}
        {showGpu && (
          <button
            className={`${ab} ml-auto ${current !== 'none' ? '!border-cyan-700 !text-cyan-300' : ''}`}
            aria-expanded={gpuOpen}
            aria-controls={`gpu-${container.id}`}
            title={t('GPU assignment')}
            onClick={() => { setGpuOpen(!gpuOpen); setSelected(current); }}
          >
            <Cpu size={12} />
            {/* i18n-dynamic */}
            {current === 'none' ? 'GPU' : `GPU: ${t(GPU_LABELS[current])}`}
            <ChevronDown size={12} className={gpuOpen ? 'rotate-180' : ''} />
          </button>
        )}
      </div>

      {showGpu && gpuOpen && (
        // wraps on a narrow card: the button goes under the list instead of out of the card
        <div id={`gpu-${container.id}`} className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-800 pt-3">
          <select
            aria-label={t('GPU assignment')}
            value={selected}
            onChange={(e) => setSelected(e.target.value as GPUAssignment)}
            className="min-w-[8rem] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-slate-200 outline-none focus:border-cyan-500"
          >
            {choices.map((g) => (
              <option key={g} value={g}>
                {/* i18n-dynamic */}
                {t(GPU_LABELS[g])}
              </option>
            ))}
          </select>
          <button
            onClick={handleApply}
            disabled={!dirty || applying}
            className="flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-cyan-500 px-3 py-1.5 text-sm font-medium text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {applying ? <Loader2 size={14} className="animate-spin" /> : <RotateCw size={14} />}
            {t('Apply & restart stack')}
          </button>
        </div>
      )}

      {message && (
        <p className={`mt-2 text-xs ${message.kind === 'ok' ? 'text-emerald-400' : 'text-red-400'}`}>{message.text}</p>
      )}
      {unit && <OperationProgress unitName={unit} onDone={onApplied} />}
    </div>
  );
}
