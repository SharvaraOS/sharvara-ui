// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

// One card for an app (a stack) that consists of several containers, for example Immich with its server, machine learning, Redis
// and database. Closed it says how many containers run and offers the app's web pages; opened it shows the containers inside as rows
// in the same card (the card keeps its width, so the grid stays tidy).

import { useState } from 'react';
import { ArrowUpCircle, ChevronDown, ExternalLink, Trash2 } from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import { AppSettingsButton } from '@/components/AppSettings';
import { GPUToggleCard, pageURL } from '@/components/GPUToggleCard';
import { t } from '@/lib/i18n';
import type { AppWebPage, DockerContainer, GPUVendor } from '@/lib/types';

export function StackGroupCard({
  stack,
  containers,
  vendors,
  onApplied,
  onLogs,
  onRemove,
  found,
  onShowUpdates,
  canConfigure,
}: {
  stack: string;
  containers: DockerContainer[];
  vendors: GPUVendor[] | null;
  onApplied: () => void;
  onLogs?: (c: DockerContainer) => void;
  /** removing works on the whole app: the first container stands for it */
  onRemove?: (c: DockerContainer) => void;
  /** the daily look found a newer version of this component */
  found: (c: DockerContainer) => boolean;
  onShowUpdates: () => void;
  /** an administrator: the Settings button of an app that has settings */
  canConfigure?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const total = containers.length;
  const running = containers.filter((c) => c.state === 'running').length;
  const badge =
    running === total ? 'bg-emerald-500/10 text-emerald-400' : running === 0 ? 'bg-slate-700/50 text-slate-400' : 'bg-amber-500/10 text-amber-300';
  const update = containers.some(found);
  const first = containers[0];
  const hasSettings = !!canConfigure && containers.some((c) => c.settings);

  // the web pages of the app: one link per port, from the containers that run and know theirs
  const seen = new Set<number>();
  const pages: AppWebPage[] = [];
  if (typeof window !== 'undefined') {
    for (const c of containers) {
      if (c.state !== 'running') continue;
      for (const p of c.web_pages ?? []) {
        if (seen.has(p.port)) continue;
        seen.add(p.port);
        pages.push(p);
      }
    }
  }
  const ab = 'flex items-center gap-1 rounded-md border border-slate-700 px-2 py-1 text-xs text-slate-300 transition hover:border-cyan-500 hover:text-cyan-400';

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-4">
      <div className="flex items-start gap-3">
        <button
          className="flex min-w-0 flex-1 items-start gap-3 text-left"
          aria-expanded={open}
          title={t('Show or hide the containers of this app')}
          onClick={() => setOpen(!open)}
        >
          <AppIcon id={stack} name={stack} size={36} />
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium text-slate-200">{stack}</span>
            <span className="block truncate text-xs text-slate-500">{t('{n} containers', { n: total })}</span>
          </span>
        </button>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] ${badge}`}>{t('{running} of {total} running', { running, total })}</span>
        <button className="shrink-0 text-slate-500 hover:text-cyan-400" aria-label={t('Show or hide the containers of this app')} onClick={() => setOpen(!open)}>
          <ChevronDown size={16} className={open ? 'rotate-180' : ''} />
        </button>
      </div>

      {update && (
        <button
          className="mt-3 inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-300 hover:bg-amber-500/20"
          title={t('A newer version of this app is available. Open the Updates tab to update it.')}
          onClick={onShowUpdates}
        >
          <ArrowUpCircle size={12} /> {t('Update available')}
        </button>
      )}

      {(pages.length > 0 || (onRemove && first) || hasSettings) && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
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
          {hasSettings && <AppSettingsButton stack={stack} className={`${ab} ml-auto`} onSaved={onApplied} />}
          {onRemove && first && (
            <button className={`${ab} ${hasSettings ? '' : 'ml-auto'} hover:!border-red-500 hover:!text-red-400`} onClick={() => onRemove(first)}>
              <Trash2 size={12} /> {t('Remove')}
            </button>
          )}
        </div>
      )}

      {open && (
        <div className="mt-4 border-t border-slate-800 pt-4">
          {containers.map((c) => (
            // removing is for the whole app and sits on this card, not on each container
            <GPUToggleCard key={c.id} nested container={c} vendors={vendors} onApplied={onApplied} onLogs={onLogs} updateAvailable={found(c)} onShowUpdates={onShowUpdates} />
          ))}
        </div>
      )}
    </div>
  );
}
