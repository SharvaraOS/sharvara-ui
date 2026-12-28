// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, ListChecks, Loader2, X, XCircle } from 'lucide-react';
import { useOperation } from '@/hooks/useOperation';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { onOperationAnnounced } from '@/lib/events';
import { t } from '@/lib/i18n';
import { operationName, operationText, slugOfUnit } from '@/lib/operations';

// The finished tasks in the list: at most this many, and none older than two days. Running ones always stay.
const KEEP_FINISHED = 20;
const KEEP_MS = 2 * 24 * 60 * 60 * 1000;

interface Tracked {
  unit: string;
  slug: string;
}

function mins(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? t('{s} s', { s }) : t('{m} min {s} s', { m: Math.floor(s / 60), s: String(s % 60).padStart(2, '0') });
}

/** One operation in the list: a bar with its name, and the log behind a click. It reports back when it has finished. */
function JobRow({ job, onFinished, onDismiss }: { job: Tracked; onFinished: (job: Tracked, ok: boolean) => void; onDismiss: () => void }) {
  const [open, setOpen] = useState(false);
  const op = useOperation(job.unit, (s) => onFinished(job, s.result === 'success'));
  const known = op.progress !== null && op.progress.percent >= 0;
  const pct = op.succeeded ? 100 : known ? op.progress!.percent : 0;
  const color = op.failed ? 'bg-red-500' : op.succeeded ? 'bg-emerald-500' : 'bg-cyan-500';
  return (
    <li className="px-4 py-3">
      <div className="flex items-center gap-2 text-sm">
        {!op.isDone && <Loader2 size={14} className="shrink-0 animate-spin text-cyan-400" />}
        {op.succeeded && <CheckCircle2 size={14} className="shrink-0 text-emerald-400" />}
        {op.failed && <XCircle size={14} className="shrink-0 text-red-400" />}
        <button onClick={() => setOpen((o) => !o)} className="min-w-0 flex-1 truncate text-left font-medium text-slate-200 hover:text-white">
          {operationName(job.slug)}
        </button>
        {(known || op.succeeded) && <span className="shrink-0 text-xs tabular-nums text-slate-300">{pct}%</span>}
        {op.isDone && (
          <button onClick={onDismiss} aria-label={t('Remove from the list')} className="shrink-0 text-slate-500 hover:text-slate-200">
            <X size={13} />
          </button>
        )}
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-800">
        {known || op.isDone ? (
          <div className={`h-full rounded-full transition-all duration-500 ${color}`} style={{ width: `${pct}%` }} />
        ) : (
          <div className="h-full w-1/3 rounded-full bg-cyan-500/80" style={{ animation: 'sv-indeterminate 1.4s ease-in-out infinite' }} />
        )}
      </div>
      <p className={`mt-1 flex justify-between gap-3 text-xs ${op.failed ? 'text-red-300' : 'text-slate-500'}`}>
        <span className="min-w-0 flex-1 truncate">{op.label}</span>
        <span className="shrink-0 tabular-nums">{mins(op.elapsedMs)}</span>
      </p>
      {open && op.logLines.length > 0 && (
        <pre className="mt-2 max-h-40 overflow-y-auto rounded bg-slate-900 p-2 text-[11px] leading-relaxed text-slate-400">{op.logLines.map(operationText).join('\n')}</pre>
      )}
    </li>
  );
}

/**
 * The task list in the header: every long operation that is running (wherever it was started, also after a reload) with a bar,
 * and the ones that just finished until you dismiss them. A short message pops up when one finishes. Hidden when there is nothing.
 */
export function JobCenter() {
  const { data } = usePolling(api.getOperations, 5000, []);
  const [jobs, setJobs] = useState<Tracked[]>([]);
  const [results, setResults] = useState<Record<string, { ok: boolean; at: number }>>({});
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<{ text: string; ok: boolean } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const track = (unit: string) =>
    setJobs((l) => (l.some((j) => j.unit === unit) ? l : [...l, { unit, slug: slugOfUnit(unit) }]));

  // What the server says is running, and what a page announces the moment it starts something.
  useEffect(() => {
    for (const o of data?.operations ?? []) track(o.unit);
  }, [data]);
  useEffect(() => onOperationAnnounced(track), []);

  // Click outside closes the list.
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open]);

  const announced = useRef(new Set<string>());
  function finished(job: Tracked, ok: boolean) {
    if (announced.current.has(job.unit)) return;
    announced.current.add(job.unit);
    setResults((r) => ({ ...r, [job.unit]: { ok, at: Date.now() } }));
    setToast({ text: ok ? t('{name}: done', { name: operationName(job.slug) }) : t('{name}: failed', { name: operationName(job.slug) }), ok });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 7000);
  }

  // Keep the list short, also in a page that stays open for days.
  useEffect(() => {
    const prune = () =>
      setJobs((list) => {
        const keep = new Set(
          list
            .map((j) => j.unit)
            .filter((u) => results[u] !== undefined && Date.now() - (results[u]?.at ?? 0) < KEEP_MS)
            .sort((a, b) => (results[b]?.at ?? 0) - (results[a]?.at ?? 0))
            .slice(0, KEEP_FINISHED),
        );
        const next = list.filter((j) => results[j.unit] === undefined || keep.has(j.unit));
        return next.length === list.length ? list : next;
      });
    prune();
    const timer = setInterval(prune, 10 * 60 * 1000);
    return () => clearInterval(timer);
  }, [results]);

  const running = jobs.filter((j) => results[j.unit] === undefined).length;
  if (jobs.length === 0 && !toast) return null;

  return (
    <div ref={box} className="relative">
      {jobs.length > 0 && (
        <button
          onClick={() => setOpen((o) => !o)}
          aria-label={t('Tasks')}
          title={t('Tasks')}
          className="relative flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
        >
          {running > 0 ? <Loader2 size={16} className="animate-spin text-cyan-400" /> : <ListChecks size={16} />}
          <span className="text-xs tabular-nums">{running > 0 ? running : jobs.length}</span>
        </button>
      )}

      {/* The rows stay mounted when the list is closed: one stream per operation, so the result (and the message) always arrives. */}
      {jobs.length > 0 && (
        <div className={`${open ? '' : 'hidden'} absolute right-0 top-full z-30 mt-2 w-96 max-w-[90vw] max-sm:fixed max-sm:inset-x-2 max-sm:top-16 max-sm:mt-0 max-sm:w-auto max-sm:max-w-none overflow-hidden rounded-xl border border-slate-800 bg-slate-950 shadow-2xl`}>
          <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2 text-xs text-slate-400">
            <span>{t('Tasks')}</span>
            {running < jobs.length && (
              <button onClick={() => setJobs((l) => l.filter((j) => results[j.unit] === undefined))} className="hover:text-slate-200">
                {t('Clear finished')}
              </button>
            )}
          </div>
          <ul className="max-h-[70vh] divide-y divide-slate-800/70 overflow-y-auto">
            {jobs.map((j) => (
              <JobRow key={j.unit} job={j} onFinished={finished} onDismiss={() => setJobs((l) => l.filter((x) => x.unit !== j.unit))} />
            ))}
          </ul>
        </div>
      )}

      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-40 flex items-center gap-2 rounded-lg border px-4 py-2.5 text-sm shadow-lg ${
            toast.ok ? 'border-emerald-800 bg-emerald-950 text-emerald-200' : 'border-red-800 bg-red-950 text-red-200'
          }`}
        >
          {toast.ok ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
          {toast.text}
        </div>
      )}
    </div>
  );
}
