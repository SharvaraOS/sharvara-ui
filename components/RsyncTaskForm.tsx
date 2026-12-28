// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { FolderPicker } from '@/components/FolderPicker';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { L, t } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';
import type { RsyncHostScan, RsyncTask } from '@/lib/types';

const input = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 outline-none focus:border-cyan-500 disabled:opacity-50';
const btn = 'rounded-md border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:border-cyan-500 hover:text-cyan-400 disabled:cursor-not-allowed disabled:opacity-40';
const label = 'mb-1 block text-xs text-slate-400';

const WEEKDAYS = [L('Monday'), L('Tuesday'), L('Wednesday'), L('Thursday'), L('Friday'), L('Saturday'), L('Sunday')];

export const emptyTask = (): RsyncTask => ({
  id: '',
  name: '',
  source: '',
  dest: { kind: 'local', path: '' },
  delete: false,
  compress: false,
  acls: true,
  excludes: [],
  bwlimit_kb: 0,
  schedule: { kind: 'daily', hour: 3, minute: 0, weekday: 1 },
  enabled: true,
});

function errMsg(e: unknown): string {
  return e instanceof ApiError ? e.detail || e.code : e instanceof Error ? e.message : t('Unknown error');
}

const pad = (n: number) => String(n).padStart(2, '0');

export function RsyncTaskForm({
  initial,
  hostTrusted,
  poolRoot,
  onSaved,
  onClose,
}: {
  initial: RsyncTask;
  hostTrusted: boolean;
  poolRoot: string;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [task, setTask] = useState<RsyncTask>({ ...initial, excludes: initial.excludes ?? [] });
  const [excl, setExcl] = useState((initial.excludes ?? []).join('\n'));
  const [picker, setPicker] = useState<'source' | 'dest' | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const [scan, setScan] = useState<RsyncHostScan | null>(null);
  const [trusted, setTrusted] = useState(hostTrusted);

  const ssh = task.dest.kind === 'ssh';
  const set = (patch: Partial<RsyncTask>) => setTask((x) => ({ ...x, ...patch }));
  const setDest = (patch: Partial<RsyncTask['dest']>) => {
    setTask((x) => ({ ...x, dest: { ...x.dest, ...patch } }));
    if ('host' in patch || 'port' in patch) {
      setTrusted(false);
      setScan(null);
    }
  };
  const setSched = (patch: Partial<RsyncTask['schedule']>) => setTask((x) => ({ ...x, schedule: { ...x.schedule, ...patch } }));
  const port = task.dest.port || 22;

  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setErr('');
    setInfo('');
    try {
      await fn();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  const fetchKey = () =>
    act(async () => {
      const r = await api.scanRsyncHost(task.dest.host ?? '', port);
      setScan(r);
    });
  const trustKey = () =>
    act(async () => {
      if (!scan) return;
      await api.trustRsyncHost(task.dest.host ?? '', port, scan.fingerprint);
      setTrusted(true);
      setScan(null);
      setInfo(t('Host key pinned.'));
    });
  const testConn = () =>
    act(async () => {
      const r = await api.testRsyncHost(task.dest.host ?? '', port, task.dest.user ?? '');
      setInfo(r.message);
    });
  const save = () =>
    act(async () => {
      const payload: RsyncTask = {
        ...task,
        excludes: excl.split('\n').map((l) => l.trim()).filter(Boolean),
        dest: ssh ? { ...task.dest, port } : { kind: 'local', path: task.dest.path },
        compress: ssh && task.compress,
      };
      await api.saveRsyncTask(payload);
      onSaved();
    });

  const timeValue = `${pad(task.schedule.hour)}:${pad(task.schedule.minute)}`;
  const setTime = (v: string) => {
    const [h, m] = v.split(':').map(Number);
    if (!Number.isNaN(h) && !Number.isNaN(m)) setSched({ hour: h, minute: m });
  };
  const canSave = !busy && task.name.trim() !== '' && task.source !== '' && task.dest.path !== '' && (!ssh || (trusted && !!task.dest.host && !!task.dest.user));

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-700 bg-slate-900 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3">
          <h3 className="text-sm font-medium text-slate-100">{initial.id ? t('Edit Rsync task') : t('New Rsync task')}</h3>
          <button onClick={onClose} aria-label={t('Close')} className="text-slate-400 hover:text-slate-200">
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div>
            <label className={label}>{t('Name')}</label>
            <input className={input} value={task.name} onChange={(e) => set({ name: e.target.value })} maxLength={60} placeholder={t('Photos to second NAS')} />
          </div>

          <div>
            <label className={label}>{t('Source (the contents of this folder are copied)')}</label>
            <div className="flex gap-2">
              <input className={input} value={task.source} onChange={(e) => set({ source: e.target.value })} placeholder={`${poolRoot}/fotos`} />
              <button type="button" className={btn} onClick={() => setPicker('source')}>{t('Choose…')}</button>
            </div>
          </div>

          <div>
            <label className={label}>{t('Destination')}</label>
            <div className="mb-2 flex gap-4 text-sm text-slate-300">
              <label className="flex items-center gap-1.5">
                <input type="radio" checked={!ssh} onChange={() => setTask((x) => ({ ...x, dest: { kind: 'local', path: '' }, compress: false }))} /> {t('Folder on this NAS')}
              </label>
              <label className="flex items-center gap-1.5">
                <input type="radio" checked={ssh} onChange={() => { setTask((x) => ({ ...x, dest: { kind: 'ssh', path: '', user: '', host: '', port: 22 }, acls: false })); setTrusted(false); }} /> {t('Another server (SSH, encrypted)')}
              </label>
            </div>
            {!ssh ? (
              <div className="flex gap-2">
                <input className={input} value={task.dest.path} onChange={(e) => setDest({ path: e.target.value })} placeholder="/mnt/usb-backup/photos" />
                <button type="button" className={btn} onClick={() => setPicker('dest')}>{t('Choose…')}</button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-6 gap-2">
                  <input className={`${input} col-span-2`} value={task.dest.user ?? ''} onChange={(e) => setDest({ user: e.target.value })} placeholder={t('user')} autoComplete="off" />
                  <input className={`${input} col-span-3`} value={task.dest.host ?? ''} onChange={(e) => setDest({ host: e.target.value.trim() })} placeholder={t('server or IP address')} autoComplete="off" />
                  <input className={input} type="number" min={1} max={65535} value={port} onChange={(e) => setDest({ port: Number(e.target.value) })} />
                </div>
                <input className={input} value={task.dest.path} onChange={(e) => setDest({ path: e.target.value })} placeholder={t('/path/on/the/server (without spaces)')} />
                <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3 text-xs text-slate-400">
                  <p className="mb-2">
                    {tx('Paste the command with the public key of this NAS (at the top of the page, Copy button) on the destination server, as {user}. The traffic goes encrypted over SSH.', { user: <b>{task.dest.user || t('the user')}</b> })}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {trusted ? (
                      <span className="rounded bg-emerald-500/10 px-2 py-0.5 text-emerald-400">{t('host key confirmed')}</span>
                    ) : (
                      <button type="button" className={btn} disabled={busy || !task.dest.host} onClick={() => void fetchKey()}>{t('Fetch host key')}</button>
                    )}
                    <button type="button" className={btn} disabled={busy || !trusted || !task.dest.user} onClick={() => void testConn()}>{t('Test connection')}</button>
                    {trusted && (
                      <button type="button" className="text-slate-500 hover:text-slate-300" disabled={busy} onClick={() => void fetchKey()}>{t('check again')}</button>
                    )}
                  </div>
                  {scan && (
                    <div className="mt-3 space-y-2 rounded-lg border border-amber-900/50 bg-amber-950/20 p-3 text-amber-200">
                      <p>
                        {t('The server introduces itself with {type}, fingerprint:', { type: scan.type })}
                      </p>
                      <p className="break-all font-mono text-sm">{scan.fingerprint}</p>
                      <p>{tx('Compare this with the fingerprint on the server ({cmd}). Does it match?', { cmd: <code>ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub</code> })}</p>
                      <div className="flex gap-2">
                        <button type="button" className={btn} disabled={busy} onClick={() => void trustKey()}>{t('Yes, trust this server')}</button>
                        <button type="button" className={btn} onClick={() => setScan(null)}>{t('No')}</button>
                      </div>
                      {scan.known && <p className="text-amber-300">{t('Note: a key is already known for this server; it will be replaced.')}</p>}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2 text-sm text-slate-300 sm:grid-cols-2">
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1" checked={task.acls} onChange={(e) => set({ acls: e.target.checked })} />
              <span>{t('Include permissions (ACLs) and extra attributes')}{ssh && <span className="block text-xs text-slate-500">{t('Only turn on if the destination server supports ACLs.')}</span>}</span>
            </label>
            {ssh && (
              <label className="flex items-start gap-2">
                <input type="checkbox" className="mt-1" checked={task.compress} onChange={(e) => set({ compress: e.target.checked })} />
                <span>{t('Compress while sending')}<span className="block text-xs text-slate-500">{t('Handy on a slow connection.')}</span></span>
              </label>
            )}
            <label className="flex items-start gap-2 sm:col-span-2">
              <input type="checkbox" className="mt-1" checked={task.delete} onChange={(e) => set({ delete: e.target.checked })} />
              <span>
                {t('Mirror: delete files on the destination that no longer exist in the source')}
                {task.delete && <span className="block text-xs text-amber-400">{t('Note: this deletes data on the destination. An empty source folder is never mirrored.')}</span>}
              </span>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={label}>{t('Exclude (one pattern per line, e.g. *.tmp)')}</label>
              <textarea className={`${input} h-20 font-mono`} value={excl} onChange={(e) => setExcl(e.target.value)} />
            </div>
            <div>
              <label className={label}>{t('Speed limit (KB/s, 0 = unlimited)')}</label>
              <input className={input} type="number" min={0} value={task.bwlimit_kb} onChange={(e) => set({ bwlimit_kb: Math.max(0, Number(e.target.value)) })} />
            </div>
          </div>

          <div>
            <label className={label}>{t('Schedule')}</label>
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-300">
              <select className={`${input} w-auto`} value={task.schedule.kind} onChange={(e) => setSched({ kind: e.target.value as RsyncTask['schedule']['kind'] })}>
                <option value="manual">{t('Manual only')}</option>
                <option value="hourly">{t('Every hour')}</option>
                <option value="daily">{t('Every day')}</option>
                <option value="weekly">{t('Every week')}</option>
              </select>
              {task.schedule.kind === 'weekly' && (
                <select className={`${input} w-auto`} value={task.schedule.weekday} onChange={(e) => setSched({ weekday: Number(e.target.value) })}>
                  {/* i18n-dynamic */}
                  {WEEKDAYS.map((d, i) => <option key={d} value={i + 1}>{t(d)}</option>)}
                </select>
              )}
              {(task.schedule.kind === 'daily' || task.schedule.kind === 'weekly') && (
                <input type="time" className={`${input} w-auto`} value={timeValue} onChange={(e) => setTime(e.target.value)} />
              )}
              {task.schedule.kind === 'hourly' && (
                <label className="flex items-center gap-1.5">
                  {t('at minute')}
                  <input type="number" min={0} max={59} className={`${input} w-20`} value={task.schedule.minute} onChange={(e) => setSched({ minute: Math.min(59, Math.max(0, Number(e.target.value))) })} />
                </label>
              )}
              {task.schedule.kind !== 'manual' && (
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={task.enabled} onChange={(e) => set({ enabled: e.target.checked })} /> {t('schedule active')}
                </label>
              )}
            </div>
            {task.schedule.kind !== 'manual' && <p className="mt-1 text-xs text-slate-500">{t('If the NAS is off at the planned moment, the task runs at the next start.')}</p>}
          </div>

          {err && <p className="rounded-lg border border-red-900/50 bg-red-950/20 px-3 py-2 text-sm text-red-300">{err}</p>}
          {info && <p className="text-sm text-emerald-400">{info}</p>}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-800 px-5 py-3">
          {busy && <Loader2 size={15} className="animate-spin text-cyan-400" />}
          <button type="button" className={btn} onClick={onClose}>{t('Cancel')}</button>
          <button type="button" className="rounded-md bg-cyan-500 px-4 py-1.5 text-sm font-medium text-slate-950 hover:bg-cyan-400 disabled:opacity-40" disabled={!canSave} onClick={() => void save()}>
            {t('Save')}
          </button>
        </div>
      </div>

      {picker && (
        <FolderPicker
          root={poolRoot}
          onClose={() => setPicker(null)}
          onSelect={(p) => {
            if (picker === 'source') set({ source: p });
            else setDest({ path: p });
            setPicker(null);
          }}
        />
      )}
    </div>
  );
}
