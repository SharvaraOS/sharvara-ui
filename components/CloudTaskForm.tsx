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
import type { CloudHostScan, CloudRemote, CloudSecrets, CloudTask } from '@/lib/types';

const input = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 outline-none focus:border-cyan-500 disabled:opacity-50';
const btn = 'rounded-md border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:border-cyan-500 hover:text-cyan-400 disabled:cursor-not-allowed disabled:opacity-40';
const label = 'mb-1 block text-xs text-slate-400';

const WEEKDAYS = [L('Monday'), L('Tuesday'), L('Wednesday'), L('Thursday'), L('Friday'), L('Saturday'), L('Sunday')];
const PROVIDERS: [string, string][] = [
  ['AWS', 'Amazon S3'],
  ['Wasabi', 'Wasabi'],
  ['Cloudflare', 'Cloudflare R2'],
  ['DigitalOcean', 'DigitalOcean Spaces'],
  ['Scaleway', 'Scaleway'],
  ['Minio', 'MinIO'],
  ['Other', L('Other S3-compatible service (e.g. Backblaze B2)')],
];

export const emptyCloudTask = (): CloudTask => ({
  id: '',
  name: '',
  direction: 'upload',
  local: '',
  remote: { kind: 's3', provider: 'Other', endpoint: '', region: '', bucket: '' },
  path: '',
  mirror: false,
  crypt: true,
  excludes: [],
  bwlimit_kb: 0,
  schedule: { kind: 'daily', hour: 3, minute: 0, weekday: 1 },
  enabled: true,
});

function errMsg(e: unknown): string {
  return e instanceof ApiError ? e.detail || e.code : e instanceof Error ? e.message : t('Unknown error');
}

const pad = (n: number) => String(n).padStart(2, '0');

function randomSecret(len = 32): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const buf = new Uint32Array(len);
  crypto.getRandomValues(buf);
  return Array.from(buf, (n) => chars[n % chars.length]).join('');
}

export function CloudTaskForm({
  initial,
  secretsSet,
  hostTrusted,
  poolRoot,
  onSaved,
  onClose,
}: {
  initial: CloudTask;
  secretsSet: boolean;
  hostTrusted: boolean;
  poolRoot: string;
  onSaved: () => void;
  onClose: () => void;
}) {
  const editing = initial.id !== '';
  const [task, setTask] = useState<CloudTask>({ ...initial, excludes: initial.excludes ?? [] });
  const [sec, setSec] = useState<CloudSecrets>({});
  const [excl, setExcl] = useState((initial.excludes ?? []).join('\n'));
  const [picker, setPicker] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const [scan, setScan] = useState<CloudHostScan | null>(null);
  const [trusted, setTrusted] = useState(hostTrusted);
  const [kept, setKept] = useState(false); // password and salt kept

  const r = task.remote;
  const kind = r.kind;
  const port = r.port || 22;
  const set = (patch: Partial<CloudTask>) => setTask((x) => ({ ...x, ...patch }));
  const setRemote = (patch: Partial<CloudRemote>) => {
    setTask((x) => ({ ...x, remote: { ...x.remote, ...patch } }));
    if ('host' in patch || 'port' in patch) {
      setTrusted(false);
      setScan(null);
    }
  };
  const setSched = (patch: Partial<CloudTask['schedule']>) => setTask((x) => ({ ...x, schedule: { ...x.schedule, ...patch } }));
  const setS = (patch: CloudSecrets) => setSec((x) => ({ ...x, ...patch }));

  const changeKind = (k: CloudRemote['kind']) => {
    setSec({});
    setTrusted(false);
    setScan(null);
    setTask((x) => ({
      ...x,
      path: '',
      remote:
        k === 's3'
          ? { kind: 's3', provider: 'Other', endpoint: '', region: '', bucket: '' }
          : k === 'webdav'
            ? { kind: 'webdav', url: '', vendor: 'other', user: '' }
            : { kind: 'sftp', host: '', port: 22, user: '' },
    }));
  };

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

  const finalTask = (): CloudTask => ({
    ...task,
    excludes: excl.split('\n').map((l) => l.trim()).filter(Boolean),
    remote: kind === 'sftp' ? { ...r, port } : r,
  });

  const fetchKeys = () =>
    act(async () => {
      setScan(await api.scanCloudHost(r.host ?? '', port));
    });
  const trustKeys = () =>
    act(async () => {
      if (!scan) return;
      await api.trustCloudHost(r.host ?? '', port, scan.keys.map((k) => k.fingerprint));
      setTrusted(true);
      setScan(null);
      setInfo(t('Host keys pinned.'));
    });
  const testConn = () =>
    act(async () => {
      const res = await api.testCloudRemote(finalTask(), sec);
      setInfo(res.message);
    });
  const save = () =>
    act(async () => {
      await api.saveCloudTask(finalTask(), sec);
      onSaved();
    });

  const timeValue = `${pad(task.schedule.hour)}:${pad(task.schedule.minute)}`;
  const setTime = (v: string) => {
    const [h, m] = v.split(':').map(Number);
    if (!Number.isNaN(h) && !Number.isNaN(m)) setSched({ hour: h, minute: m });
  };

  // A new task asks for all secrets; when editing, empty means "unchanged".
  const need = (v?: string) => editing && secretsSet ? true : !!v;
  const remoteOK =
    kind === 's3'
      ? !!r.bucket && (r.provider === 'AWS' || !!r.endpoint) && need(sec.access_key) && need(sec.secret_key)
      : kind === 'webdav'
        ? !!r.url && !!r.user && need(sec.password)
        : !!r.host && !!r.user && trusted;
  const cryptOK = !task.crypt || editing || (!!sec.crypt_password && !!sec.crypt_salt && kept);
  const canSave = !busy && task.name.trim() !== '' && task.local !== '' && remoteOK && cryptOK;
  const canTest = !busy && remoteOK;
  const ph = editing && secretsSet ? t('(unchanged)') : '';

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-700 bg-slate-900 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3">
          <h3 className="text-sm font-medium text-slate-100">{editing ? t('Edit Cloud Sync task') : t('New Cloud Sync task')}</h3>
          <button onClick={onClose} aria-label={t('Close')} className="text-slate-400 hover:text-slate-200">
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={label}>{t('Name')}</label>
              <input className={input} value={task.name} onChange={(e) => set({ name: e.target.value })} maxLength={60} placeholder={t('Photos to Backblaze')} />
            </div>
            <div>
              <label className={label}>{t('Direction')}</label>
              <select className={input} value={task.direction} onChange={(e) => set({ direction: e.target.value as CloudTask['direction'] })}>
                <option value="upload">{t('Upload: NAS → cloud')}</option>
                <option value="download">{t('Download: cloud → NAS')}</option>
              </select>
            </div>
          </div>

          <div>
            <label className={label}>{task.direction === 'upload' ? t('Local folder (its contents are uploaded)') : t('Local folder (the files end up here)')}</label>
            <div className="flex gap-2">
              <input className={input} value={task.local} onChange={(e) => set({ local: e.target.value })} placeholder={`${poolRoot}/fotos`} />
              <button type="button" className={btn} onClick={() => setPicker(true)}>{t('Choose…')}</button>
            </div>
            {task.direction === 'download' && <p className="mt-1 text-xs text-slate-500">{t('Downloaded files are owned by root; set permissions afterwards under Shares if needed.')}</p>}
          </div>

          <div className="space-y-3 rounded-lg border border-slate-800 bg-slate-950/50 p-3">
            <div>
              <label className={label}>{t('Cloud')}</label>
              <select className={input} value={kind} disabled={editing} onChange={(e) => changeKind(e.target.value as CloudRemote['kind'])}>
                <option value="s3">{t('S3-compatible (Amazon, Backblaze B2, Wasabi, MinIO, …)')}</option>
                <option value="webdav">{t('WebDAV (Nextcloud, ownCloud, …)')}</option>
                <option value="sftp">{t('SFTP (server with SSH)')}</option>
              </select>
            </div>

            {kind === 's3' && (
              <>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <label className={label}>{t('Provider')}</label>
                    <select className={input} value={r.provider} onChange={(e) => setRemote({ provider: e.target.value, endpoint: e.target.value === 'AWS' ? '' : r.endpoint })}>
                      {/* i18n-dynamic */}
                      {PROVIDERS.map(([v, n]) => <option key={v} value={v}>{t(n)}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className={label}>{t('Region (optional)')}</label>
                    <input className={input} value={r.region ?? ''} onChange={(e) => setRemote({ region: e.target.value.trim() })} placeholder="eu-central-003" />
                  </div>
                </div>
                {r.provider !== 'AWS' && (
                  <div>
                    <label className={label}>Endpoint</label>
                    <input className={input} value={r.endpoint ?? ''} onChange={(e) => setRemote({ endpoint: e.target.value.trim() })} placeholder="https://s3.eu-central-003.backblazeb2.com" />
                  </div>
                )}
                <div>
                  <label className={label}>Bucket</label>
                  <input className={input} value={r.bucket ?? ''} onChange={(e) => setRemote({ bucket: e.target.value.trim() })} placeholder={t('my-nas-backup')} />
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <label className={label}>{t('Access key (key ID)')}</label>
                    <input className={input} value={sec.access_key ?? ''} onChange={(e) => setS({ access_key: e.target.value })} placeholder={ph} autoComplete="off" />
                  </div>
                  <div>
                    <label className={label}>{t('Secret key')}</label>
                    <input className={input} type="password" value={sec.secret_key ?? ''} onChange={(e) => setS({ secret_key: e.target.value })} placeholder={ph} autoComplete="new-password" />
                  </div>
                </div>
              </>
            )}

            {kind === 'webdav' && (
              <>
                <div>
                  <label className={label}>URL</label>
                  <input className={input} value={r.url ?? ''} onChange={(e) => setRemote({ url: e.target.value.trim() })} placeholder="https://cloud.example.nl/remote.php/dav/files/user" />
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div>
                    <label className={label}>{t('Type')}</label>
                    <select className={input} value={r.vendor} onChange={(e) => setRemote({ vendor: e.target.value })}>
                      <option value="nextcloud">Nextcloud</option>
                      <option value="owncloud">ownCloud</option>
                      <option value="other">{t('Other')}</option>
                    </select>
                  </div>
                  <div>
                    <label className={label}>{t('User')}</label>
                    <input className={input} value={r.user ?? ''} onChange={(e) => setRemote({ user: e.target.value })} autoComplete="off" />
                  </div>
                  <div>
                    <label className={label}>{t('Password (or app password)')}</label>
                    <input className={input} type="password" value={sec.password ?? ''} onChange={(e) => setS({ password: e.target.value })} placeholder={ph} autoComplete="new-password" />
                  </div>
                </div>
              </>
            )}

            {kind === 'sftp' && (
              <>
                <div className="grid grid-cols-6 gap-2">
                  <input className={`${input} col-span-2`} value={r.user ?? ''} onChange={(e) => setRemote({ user: e.target.value })} placeholder={t('user')} autoComplete="off" />
                  <input className={`${input} col-span-3`} value={r.host ?? ''} onChange={(e) => setRemote({ host: e.target.value.trim() })} placeholder={t('server or IP address')} autoComplete="off" />
                  <input className={input} type="number" min={1} max={65535} value={port} onChange={(e) => setRemote({ port: Number(e.target.value) })} />
                </div>
                <div className="text-xs text-slate-400">
                  <p className="mb-2">
                    {tx('Put the public key of this NAS (at the top of the page) on the server for {user}. That key is used to log in, not a password.', { user: <b>{r.user || t('the user')}</b> })}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {trusted ? (
                      <span className="rounded bg-emerald-500/10 px-2 py-0.5 text-emerald-400">{t('host keys confirmed')}</span>
                    ) : (
                      <button type="button" className={btn} disabled={busy || !r.host} onClick={() => void fetchKeys()}>{t('Fetch host keys')}</button>
                    )}
                    {trusted && <button type="button" className="text-slate-500 hover:text-slate-300" disabled={busy} onClick={() => void fetchKeys()}>{t('check again')}</button>}
                  </div>
                  {scan && (
                    <div className="mt-3 space-y-2 rounded-lg border border-amber-900/50 bg-amber-950/20 p-3 text-amber-200">
                      <p>{tx('The server gives these keys. Compare {all} fingerprints with those on the server ({cmd}):', { all: <b>{t('all')}</b>, cmd: <code>ssh-keygen -lf /etc/ssh/ssh_host_*_key.pub</code> })}</p>
                      <ul className="space-y-1 font-mono text-sm">
                        {scan.keys.map((k) => (
                          <li key={k.type} className="break-all"><span className="text-amber-400">{k.type}</span> {k.fingerprint}</li>
                        ))}
                      </ul>
                      <div className="flex gap-2">
                        <button type="button" className={btn} disabled={busy} onClick={() => void trustKeys()}>{t('Yes, they all match')}</button>
                        <button type="button" className={btn} onClick={() => setScan(null)}>{t('No')}</button>
                      </div>
                      {scan.known && <p className="text-amber-300">{t('Note: keys are already known for this server; they will be replaced.')}</p>}
                    </div>
                  )}
                </div>
              </>
            )}

            <div>
              <label className={label}>{kind === 's3' ? t('Folder inside the bucket (optional)') : kind === 'sftp' ? t('Folder on the server (relative to the home folder, or absolute with /)') : t('Folder (optional)')}</label>
              <input className={input} value={task.path} onChange={(e) => set({ path: e.target.value })} disabled={editing && task.crypt} placeholder="nas/fotos" />
              {editing && task.crypt && <p className="mt-1 text-xs text-slate-500">{t('For an encrypted task the location is fixed.')}</p>}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className={btn} disabled={!canTest} onClick={() => void testConn()}>{t('Test connection')}</button>
              <span className="text-xs text-slate-500">{t('Checks whether the details are right and whether the bucket or server is reachable.')}</span>
            </div>
          </div>

          <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/50 p-3 text-sm text-slate-300">
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1" checked={task.crypt} disabled={editing} onChange={(e) => { set({ crypt: e.target.checked }); setKept(false); setS({ crypt_password: '', crypt_salt: '' }); }} />
              <span>
                {t('Encrypt before it goes into the cloud (files and file names)')}
                <span className="block text-xs text-slate-500">
                  {editing ? t('This is fixed after the task has been created.') : t('Recommended: the provider then only sees encrypted data.')}
                </span>
              </span>
            </label>
            {task.crypt && !editing && (
              <div className="space-y-2 pl-6">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <label className={label}>{t('Password')}</label>
                    <input className={`${input} font-mono`} value={sec.crypt_password ?? ''} onChange={(e) => setS({ crypt_password: e.target.value })} autoComplete="off" />
                  </div>
                  <div>
                    <label className={label}>{t('Salt (second password)')}</label>
                    <input className={`${input} font-mono`} value={sec.crypt_salt ?? ''} onChange={(e) => setS({ crypt_salt: e.target.value })} autoComplete="off" />
                  </div>
                </div>
                <button type="button" className={btn} onClick={() => { setS({ crypt_password: randomSecret(), crypt_salt: randomSecret() }); setKept(false); }}>{t('Generate strong password and salt')}</button>
                <p className="rounded border border-amber-900/50 bg-amber-950/20 px-3 py-2 text-xs text-amber-300">
                  {t('Keep both outside this NAS (for example in your password manager). They are never shown again after this. Without these two the backups in the cloud are unreadable, even if the NAS breaks.')}
                </p>
                <label className="flex items-start gap-2 text-xs">
                  <input type="checkbox" className="mt-0.5" checked={kept} onChange={(e) => setKept(e.target.checked)} /> {t('I have kept the password and the salt safe')}
                </label>
              </div>
            )}
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1" checked={task.mirror} onChange={(e) => set({ mirror: e.target.checked })} />
              <span>
                {t('Mirror: delete files that no longer exist in the source')}
                {task.mirror && (
                  <span className="block text-xs text-amber-400">
                    {t('Note: this deletes data on the {side} side. An empty source is never mirrored.', { side: task.direction === 'upload' ? t('cloud') : t('NAS') })}
                  </span>
                )}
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
              <select className={`${input} w-auto`} value={task.schedule.kind} onChange={(e) => setSched({ kind: e.target.value as CloudTask['schedule']['kind'] })}>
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
          onClose={() => setPicker(false)}
          onSelect={(p) => {
            set({ local: p });
            setPicker(false);
          }}
        />
      )}
    </div>
  );
}
