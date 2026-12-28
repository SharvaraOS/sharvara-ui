// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { CheckCircle2, Loader2, X, XCircle } from 'lucide-react';
import { useEffect } from 'react';
import { useOperation } from '@/hooks/useOperation';
import { announceOperation } from '@/lib/events';
import { t } from '@/lib/i18n';
import { OperationStatusEvent } from '@/lib/types';

interface OperationProgressProps {
  unitName: string;
  onDone?: (status: OperationStatusEvent) => void;
  /** Shows a close button once the operation is over, so the card does not stay on the page for ever. */
  onClose?: () => void;
  /** With onClose: closes by itself this long after the operation succeeded. A failed one stays until it is closed. */
  autoCloseMs?: number;
}

function elapsed(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `${s} ${t('s')}` : `${Math.floor(s / 60)} ${t('min')} ${String(s % 60).padStart(2, '0')} ${t('s')}`;
}

/**
 * Live progress for one sharvara-op-* transient unit, via GET /api/v1/operations/{unit}/stream.
 *
 * A bar with a percentage and one status line; the raw log lines sit behind "Details" (open when it failed).
 * The operation reports how far it is itself (a `PROGRESS` line, see internal/opprogress): with a percentage the bar fills,
 * as "step 3 of 7" it fills per step, and an operation that cannot say how far it is gets a moving bar. Operations that
 * do not report anything yet still work: the status line then shows the latest log line.
 */
export function OperationProgress({ unitName, onDone, onClose, autoCloseMs }: OperationProgressProps) {
  const { progress, logLines, connected, isDone, succeeded, failed, elapsedMs, label } = useOperation(unitName, onDone);
  useEffect(() => {
    if (unitName) announceOperation(unitName); // the task list in the header follows it too
  }, [unitName]);
  useEffect(() => {
    if (!onClose || !autoCloseMs || !succeeded) return;
    const id = window.setTimeout(onClose, autoCloseMs);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [succeeded, autoCloseMs]);
  const known = progress !== null && progress.percent >= 0;
  const pct = succeeded ? 100 : known ? progress.percent : 0;
  const barColor = failed ? 'bg-red-500' : succeeded ? 'bg-emerald-500' : 'bg-cyan-500';
  const stepText = progress?.steps ? t('step {step} of {steps}', { step: progress.step ?? 0, steps: progress.steps }) : '';

  return (
    <div className="mt-3 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2.5">
      <div className="flex items-center gap-2 text-sm">
        {!isDone && <Loader2 size={15} className="shrink-0 animate-spin text-cyan-400" />}
        {succeeded && <CheckCircle2 size={15} className="shrink-0 text-emerald-400" />}
        {failed && <XCircle size={15} className="shrink-0 text-red-400" />}
        <span className={`min-w-0 flex-1 ${isDone ? (succeeded ? 'text-emerald-300' : 'text-red-300') : 'truncate text-cyan-300'}`}>{label}</span>
        {(known || succeeded) && <span className="shrink-0 text-xs tabular-nums text-slate-300">{pct}%</span>}
        {!connected && !isDone && <span className="shrink-0 text-xs text-slate-500">({t('connecting…')})</span>}
        {onClose && isDone && (
          <button type="button" onClick={onClose} aria-label={t('Close')} title={t('Close')} className="shrink-0 rounded p-0.5 text-slate-500 hover:bg-slate-800 hover:text-slate-200">
            <X size={14} />
          </button>
        )}
      </div>

      <div
        className="mt-2 h-2 overflow-hidden rounded-full bg-slate-800"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={known || isDone ? pct : undefined}
        aria-label={label}
      >
        {known || isDone ? (
          <div className={`h-full rounded-full transition-all duration-500 ${barColor}`} style={{ width: `${pct}%` }} />
        ) : (
          <div className="h-full w-1/3 rounded-full bg-cyan-500/80" style={{ animation: 'sv-indeterminate 1.4s ease-in-out infinite' }} />
        )}
      </div>

      <p className="mt-1 flex justify-between text-xs text-slate-500">
        <span>{!isDone ? stepText : ''}</span>
        <span className="tabular-nums">{elapsed(elapsedMs)}</span>
      </p>

      {logLines.length > 0 && (
        <details className="mt-1" open={failed}>
          <summary className="cursor-pointer text-xs text-slate-500 hover:text-slate-300">{t('Details ({n} lines)', { n: logLines.length })}</summary>
          <pre className="mt-1.5 max-h-48 overflow-y-auto rounded bg-slate-900 p-2 text-[11px] leading-relaxed text-slate-400">{logLines.join('\n')}</pre>
          <p className="mt-1 truncate font-mono text-[10px] text-slate-600">{t('unit: {name}', { name: unitName })}</p>
        </details>
      )}
    </div>
  );
}
