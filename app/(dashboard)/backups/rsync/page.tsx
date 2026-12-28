// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';
import { ArrowRight, Copy, Loader2, Pencil, Play, Plus, ScrollText, Square, Trash2, X } from 'lucide-react';
import { AdminChannelGate } from '@/components/AdminChannelGate';
import { emptyTask, RsyncTaskForm } from '@/components/RsyncTaskForm';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { L, locale, t } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';
import type { RsyncSchedule, RsyncTaskView } from '@/lib/types';
import { Help } from '@/components/Help';

const btn = 'flex items-center gap-1.5 rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:border-cyan-500 hover:text-cyan-400 disabled:cursor-not-allowed disabled:opacity-40';
const WEEKDAYS = [L('Monday'), L('Tuesday'), L('Wednesday'), L('Thursday'), L('Friday'), L('Saturday'), L('Sunday')];
const pad = (n: number) => String(n).padStart(2, '0');

function errMsg(e: unknown): string {
  return e instanceof ApiError ? e.detail || e.code : e instanceof Error ? e.message : t('Unknown error');
}

function scheduleText(s: RsyncSchedule): string {
  switch (s.kind) {
    case 'hourly':
      return t('every hour, at minute {n}', { n: s.minute });
    case 'daily':
      return t('every day at {time}', { time: `${pad(s.hour)}:${pad(s.minute)}` });
    case 'weekly':
      return t('every {day} at {time}', { day: t(WEEKDAYS[s.weekday - 1] ?? '?').toLowerCase(), time: `${pad(s.hour)}:${pad(s.minute)}` }); // i18n-dynamic
    default:
      return t('manual only');
  }
}

function destText(x: RsyncTaskView): string {
  return x.dest.kind === 'ssh' ? `${x.dest.user}@${x.dest.host}:${x.dest.path}` : x.dest.path;
}

export default function RsyncTasksPage() {
  const [fast, setFast] = useState(false);
  const { data, loading, error, refresh } = usePolling(
    async () => {
      const r = await api.getRsyncTasks();
      setFast((r.tasks ?? []).some((x) => x.running));
      return r;
    },
    fast ? 3_000 : 15_000,
    [fast],
  );
  const [editing, setEditing] = useState<RsyncTaskView | 'new' | null>(null);
  const [err, setErr] = useState('');
  const [busyId, setBusyId] = useState('');
  const [log, setLog] = useState<{ name: string; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const tasks = data?.tasks ?? [];

  async function act(id: string, fn: () => Promise<unknown>) {
    setBusyId(id);
    setErr('');
    try {
      await fn();
      refresh();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusyId('');
    }
  }

  async function showLog(x: RsyncTaskView) {
    try {
      const r = await api.getRsyncLog(x.id);
      setLog({ name: x.name, text: r.log || t('No log lines yet.') });
    } catch (e) {
      setErr(errMsg(e));
    }
  }

  // One line to run on the target server: idempotent, with the right permissions.
  const installCmd = data?.public_key
    ? `mkdir -p ~/.ssh && chmod 700 ~/.ssh && { grep -qxF '${data.public_key}' ~/.ssh/authorized_keys 2>/dev/null || echo '${data.public_key}' >> ~/.ssh/authorized_keys; } && chmod 600 ~/.ssh/authorized_keys && echo '${t('The NAS key is in place.')}'`
    : '';

  async function copyKey() {
    try {
      await navigator.clipboard.writeText(installCmd);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard unavailable: the key is selectable text */
    }
  }

  return (
    <AdminChannelGate>
      <div className="max-w-4xl space-y-6">
        <div className="flex items-start justify-between gap-4">
          <Help className="text-sm text-slate-500">
            {tx('Copy folders with {rsync} to another folder or to another server over SSH (sent encrypted). Tasks run on a schedule or on request; the files on the destination are only deleted if you turn on ‘mirror’.', { rsync: <code className="rounded bg-slate-800 px-1 text-xs">rsync</code> })}
          </Help>
          <button
            onClick={() => setEditing('new')}
            className="flex shrink-0 items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-cyan-400"
          >
            <Plus size={14} /> {t('New task')}
          </button>
        </div>

        {loading && !data && (
          <div className="flex items-center gap-2 text-sm text-cyan-400">
            <Loader2 size={15} className="animate-spin" /> {t('Loading…')}
          </div>
        )}
        {error && !data && <p className="rounded-lg border border-red-900/50 bg-red-950/20 p-4 text-sm text-red-300">{t('Cannot fetch the tasks: {message}', { message: error.message })}</p>}
        {err && <p className="rounded-lg border border-red-900/50 bg-red-950/20 px-4 py-2 text-sm text-red-300">{err}</p>}

        {data?.public_key && (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
            <div className="mb-1 flex items-center justify-between">
              <h2 className="text-sm font-medium text-slate-200">{t('Public SSH key of this NAS')}</h2>
              <button className={btn} onClick={() => void copyKey()}>
                <Copy size={12} /> {copied ? t('Copied') : t('Copy')}
              </button>
            </div>
            <p className="mb-2 text-xs text-slate-500">
              {tx('Paste this command on the destination server, logged in as the user you use as destination. It creates {dir}, sets the permissions right and adds the key only once.', { dir: <code>~/.ssh</code> })}
            </p>
            <code className="block break-all rounded-lg bg-slate-950 p-2 text-xs text-slate-300">{installCmd}</code>
            <details className="mt-2 text-xs text-slate-500">
              <summary className="cursor-pointer">{t('Only the key')}</summary>
              <code className="mt-1 block break-all rounded-lg bg-slate-950 p-2 text-slate-300">{data.public_key}</code>
            </details>
          </div>
        )}

        {data && tasks.length === 0 && <p className="text-sm text-slate-500">{t('No tasks yet. Create one with ‘New task’.')}</p>}

        {tasks.map((x) => (
          <div key={x.id} className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="truncate text-sm font-medium text-slate-100">{x.name}</h3>
                  {x.running && (
                    <span className="flex items-center gap-1 rounded bg-cyan-500/10 px-1.5 py-0.5 text-[11px] text-cyan-400">
                      <Loader2 size={11} className="animate-spin" /> {t('running')}
                    </span>
                  )}
                  {x.dest.kind === 'ssh' && <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-400">SSH</span>}
                  {x.delete && <span className="rounded bg-amber-500/10 px-1.5 py-0.5 text-[11px] text-amber-400">{t('mirrors')}</span>}
                </div>
                <p className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-xs text-slate-400">
                  <span className="break-all">{x.source}</span> <ArrowRight size={12} /> <span className="break-all">{destText(x)}</span>
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {scheduleText(x.schedule)}
                  {x.schedule.kind !== 'manual' && !x.enabled && ` (${t('disabled')})`}
                  {x.next_run && ` · ${t('next: {time}', { time: x.next_run })}`}
                </p>
                {x.last ? (
                  <p className={`mt-1 text-xs ${x.last.ok ? 'text-emerald-400' : x.last.running ? 'text-cyan-400' : 'text-red-400'}`}>
                    {x.last.running
                      ? t('started {time}', { time: new Date(x.last.started).toLocaleString(locale()) })
                      : x.last.ok
                        ? `${t('Last time succeeded: {time}', { time: new Date(x.last.finished ?? x.last.started).toLocaleString(locale()) })}${x.last.files ? ` · ${t('{n} file(s), {size}', { n: x.last.files, size: x.last.bytes ?? '' })}` : ''}`
                        : t('Last time failed: {message}', { message: x.last.message ?? t('unknown error') })}
                  </p>
                ) : (
                  <p className="mt-1 text-xs text-slate-600">{t('Not run yet.')}</p>
                )}
                {x.dest.kind === 'ssh' && !x.host_trusted && <p className="mt-1 text-xs text-amber-400">{t('The host key of the destination server has not been confirmed yet — edit the task to do that.')}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                {x.running ? (
                  <button className={btn} disabled={busyId === x.id} onClick={() => void act(x.id, () => api.stopRsyncTask(x.id))}>
                    <Square size={12} /> {t('Stop')}
                  </button>
                ) : (
                  <button className={btn} disabled={busyId === x.id} onClick={() => void act(x.id, () => api.runRsyncTask(x.id))}>
                    <Play size={12} /> {t('Run now')}
                  </button>
                )}
                <button className={btn} onClick={() => void showLog(x)}>
                  <ScrollText size={12} /> {t('Log')}
                </button>
                <button className={btn} onClick={() => setEditing(x)}>
                  <Pencil size={12} /> {t('Edit')}
                </button>
                <button
                  className={`${btn} hover:!border-red-500 hover:!text-red-400`}
                  disabled={busyId === x.id}
                  onClick={() => {
                    if (window.confirm(t("Delete task '{name}'? The files on the destination stay.", { name: x.name }))) void act(x.id, () => api.removeRsyncTask(x.id));
                  }}
                >
                  <Trash2 size={12} /> {t('Remove')}
                </button>
              </div>
            </div>
          </div>
        ))}

        {editing && (
          <RsyncTaskForm
            initial={editing === 'new' ? emptyTask() : editing}
            hostTrusted={editing === 'new' ? false : editing.host_trusted}
            poolRoot="/mnt/storage"
            onClose={() => setEditing(null)}
            onSaved={() => {
              setEditing(null);
              refresh();
            }}
          />
        )}

        {log && (
          <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4">
            <div className="flex max-h-[80vh] w-full max-w-3xl flex-col rounded-2xl border border-slate-700 bg-slate-900 shadow-xl">
              <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3">
                <h3 className="text-sm font-medium text-slate-100">{t('Log — {name}', { name: log.name })}</h3>
                <button onClick={() => setLog(null)} aria-label={t('Close')} className="text-slate-400 hover:text-slate-200">
                  <X size={16} />
                </button>
              </div>
              <pre className="flex-1 overflow-auto whitespace-pre-wrap p-4 font-mono text-xs text-slate-300">{log.text}</pre>
            </div>
          </div>
        )}
      </div>
    </AdminChannelGate>
  );
}
