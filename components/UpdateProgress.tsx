// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { L, t } from '@/lib/i18n';
import type { ReleaseStatus } from '@/lib/types';

// The phases release-apply reports (internal/release, Phase...), with the share of the bar each one gets. The shares follow what an
// update takes on a small machine: unpacking and writing the files is nearly all of it, the restart a few seconds.
const PHASES: { id: string; label: string; from: number; to: number }[] = [
  { id: 'verify', label: L('Verifying and unpacking the release'), from: 0, to: 40 },
  { id: 'backup', label: L('Making a backup of the current files'), from: 40, to: 50 },
  { id: 'install', label: L('Installing the new files'), from: 50, to: 90 },
  { id: 'restart', label: L('Restarting the services'), from: 90, to: 97 },
  { id: 'health', label: L('Checking that everything works'), from: 97, to: 99 },
];

function elapsed(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `${s} ${t('s')}` : `${Math.floor(s / 60)} ${t('min')} ${String(s % 60).padStart(2, '0')} ${t('s')}`;
}

/**
 * How far an update of Sharvara is. It reads the status file the installer writes (through the normal status call), not a live stream:
 * the services behind the dashboard restart in the middle of an update, and a call that failed is simply tried again.
 */
export function UpdateProgress({ to, since, apply, unreachable }: { to: string; since: number; apply: ReleaseStatus['apply']; unreachable: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // the button that starts it is further down the card: bring the progress into view
    box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const rollback = apply.phase === 'rollback';
  const step = PHASES.findIndex((p) => p.id === apply.phase);
  const phase = step >= 0 ? PHASES[step] : null;
  let pct: number | null = null;
  if (phase) {
    const part = apply.total ? Math.min(1, (apply.done ?? 0) / apply.total) : 0;
    pct = Math.round(phase.from + part * (phase.to - phase.from));
  }
  const label = rollback ? t('Putting the previous version back') : phase ? t(phase.label) : t('Starting the update'); // i18n-dynamic: the labels are L() keys above
  const log = apply.log ?? [];

  return (
    <div ref={box} className="rounded-lg border border-cyan-900/50 bg-cyan-950/20 p-3">
      <div className="flex items-center gap-2 text-sm text-cyan-300">
        <Loader2 size={15} className="shrink-0 animate-spin" />
        <span className="min-w-0 flex-1">{to ? t('Installing {to}', { to }) : t('Installing the update')}</span>
        {pct !== null && <span className="shrink-0 text-xs tabular-nums text-slate-300">{pct}%</span>}
      </div>
      <div
        className="mt-2 h-2 overflow-hidden rounded-full bg-slate-800"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct ?? undefined}
        aria-label={label}
      >
        {pct !== null ? (
          <div className="h-full rounded-full bg-cyan-500 transition-all duration-700" style={{ width: `${pct}%` }} />
        ) : (
          <div className={`h-full w-1/3 rounded-full ${rollback ? 'bg-amber-500/80' : 'bg-cyan-500/80'}`} style={{ animation: 'sv-indeterminate 1.4s ease-in-out infinite' }} />
        )}
      </div>
      <p className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-xs text-slate-400">
        <span>
          {label}
          {phase && <span className="text-slate-500"> · {t('step {step} of {steps}', { step: step + 1, steps: PHASES.length })}</span>}
        </span>
        <span className="tabular-nums text-slate-500">{elapsed(now - since)}</span>
      </p>
      {unreachable && (
        <div className="mt-1.5 text-xs text-amber-300">
          <p className="font-medium">{t('Restarting services')}</p>
          <p>{t('The NAS is temporarily unreachable while its services restart. This page will reconnect automatically.')}</p>
        </div>
      )}
      <p className="mt-1.5 text-xs text-slate-500">{t('Your session will remain active. If anything goes wrong, the previous version will be restored automatically with no data loss.')}</p>
      {log.length > 0 && (
        <details className="mt-1">
          <summary className="cursor-pointer text-xs text-slate-500 hover:text-slate-300">{t('Details ({n} lines)', { n: log.length })}</summary>
          <pre className="mt-1.5 max-h-48 overflow-y-auto rounded bg-slate-900 p-2 text-[11px] leading-relaxed text-slate-400">{log.join('\n')}</pre>
        </details>
      )}
    </div>
  );
}
