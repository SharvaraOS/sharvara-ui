// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

// Replication to a second NAS: the snapshots go over SSH to another Sharvara NAS, incrementally.
// The SSH key and the trusted host keys are the same as for the rsync tasks.

import { useEffect, useState } from 'react';
import { Loader2, Send } from 'lucide-react';
import { Help } from '@/components/Help';
import { OperationProgress } from '@/components/OperationProgress';
import { ReplicationRestore } from '@/components/ReplicationRestore';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { formatBytes } from '@/lib/format';
import { locale, t, tp } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';
import type { ReplicationConfig, ReplicationInfo, RsyncHostScan } from '@/lib/types';

const input = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 outline-none focus:border-cyan-500 disabled:opacity-50';
const btn = 'rounded-md border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:border-cyan-500 hover:text-cyan-400 disabled:cursor-not-allowed disabled:opacity-40';
const label = 'mb-1 block text-xs text-slate-400';
const INTERVALS = [1, 3, 6, 12, 24, 48, 168];

function errMsg(e: unknown): string {
  if (e instanceof ApiError) return e.detail || e.code;
  return e instanceof Error ? e.message : t('Unknown error');
}

function fmtTime(s: string): string {
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s : d.toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' });
}

function intervalText(h: number): string {
  return h === 1 ? t('every hour') : h < 24 ? t('every {n} hours', { n: h }) : h === 24 ? t('every day') : h === 168 ? t('every week') : t('every {n} days', { n: h / 24 });
}

// standalone: the card is the page. Without it the card sits on a page whose own error panel already says why it is missing.
export function ReplicationCard({ standalone = false }: { standalone?: boolean }) {
  const { data, error, refresh } = usePolling(api.getReplication, 10_000, []);
  if (error && !data) return standalone ? <p className="text-sm text-red-300">{error instanceof ApiError ? error.detail || error.code : t('Unknown error')}</p> : null;
  if (!data) return standalone ? <p className="text-sm text-slate-500">{t('Loading…')}</p> : null;
  return <ReplicationForm info={data} onChanged={refresh} />;
}

function ReplicationForm({ info, onChanged }: { info: ReplicationInfo; onChanged: () => void }) {
  const [cfg, setCfg] = useState<ReplicationConfig>(() => ({ ...info.config, source: info.config.source || 'nas1' }));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [scan, setScan] = useState<RsyncHostScan | null>(null);
  const [trusted, setTrusted] = useState(info.host_trusted);
  const [unit, setUnit] = useState('');
  const [base, setBase] = useState('/mnt/pools/backup');
  const [copied, setCopied] = useState(false);

  // A change made elsewhere shows up unless the form is being edited.
  useEffect(() => {
    if (!dirty) setCfg({ ...info.config, source: info.config.source || 'nas1' });
    setTrusted(info.host_trusted);
  }, [info, dirty]);

  const set = (patch: Partial<ReplicationConfig>) => {
    setDirty(true);
    setCfg((c) => ({ ...c, ...patch }));
    if ('host' in patch || 'port' in patch) {
      setTrusted(false);
      setScan(null);
    }
  };

  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setMsg({ ok: false, text: errMsg(e) });
    } finally {
      setBusy(false);
    }
  }

  const fetchKey = () => act(async () => setScan(await api.scanRsyncHost(cfg.host, cfg.port)));
  const trustKey = () =>
    act(async () => {
      if (!scan) return;
      await api.trustRsyncHost(cfg.host, cfg.port, scan.fingerprint);
      setTrusted(true);
      setScan(null);
      setMsg({ ok: true, text: t('Host key pinned.') });
    });
  const save = () =>
    act(async () => {
      await api.saveReplication(cfg);
      setDirty(false);
      setMsg({ ok: true, text: cfg.enabled ? t('Saved. The first replication starts in about 15 minutes, then {interval}.', { interval: intervalText(cfg.every_hours) }) : t('Saved; the replication is off.') });
      onChanged();
    });
  const test = () =>
    act(async () => {
      if (dirty) await api.saveReplication(cfg);
      setDirty(false);
      const r = await api.testReplication();
      setMsg({ ok: true, text: r.message });
    });
  const runNow = () =>
    act(async () => {
      const r = await api.runReplication();
      setUnit(r.unit_name);
    });

  const authLine = `restrict,command="/usr/lib/sharvara/pool-replicate serve ${base || '/path/to/target'} ${cfg.source || 'nas1'}" ${info.public_key}`;
  const last = info.last;
  const hostOK = cfg.host.trim() !== '' && cfg.user.trim() !== '' && cfg.source.trim() !== '';

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
      <h2 className="mb-1 flex items-center gap-2 text-sm font-medium text-slate-200"><Send size={15} /> {t('Replication to a second NAS')}</h2>
      <Help className="text-xs text-slate-500">
        {t('Sends the snapshots encrypted (SSH) to another Sharvara NAS, so your data also exists if this machine or this building is lost. Only what has changed goes along (Btrfs send, incremental). The second NAS must have a Btrfs folder where the copy goes. On the receiver the key can only manage that one folder.')}
      </Help>

      <div className="mt-4 grid grid-cols-6 gap-2">
        <div className="col-span-6 sm:col-span-3">
          <label className={label}>{t('Second NAS (server or IP address)')}</label>
          <input className={input} value={cfg.host} onChange={(e) => set({ host: e.target.value.trim() })} placeholder={t('e.g. nas2.local')} autoComplete="off" />
        </div>
        <div className="col-span-3 sm:col-span-1">
          <label className={label}>{t('Port')}</label>
          <input className={input} type="number" min={1} max={65535} value={cfg.port} onChange={(e) => set({ port: Number(e.target.value) })} />
        </div>
        <div className="col-span-3 sm:col-span-2">
          <label className={label}>{t('User')}</label>
          <input className={input} value={cfg.user} onChange={(e) => set({ user: e.target.value })} autoComplete="off" />
        </div>
        <div className="col-span-6 sm:col-span-2">
          <label className={label}>{t('Name of this NAS on the target')}</label>
          <input className={input} value={cfg.source} onChange={(e) => set({ source: e.target.value.trim() })} placeholder="nas1" autoComplete="off" />
        </div>
        <div className="col-span-3 sm:col-span-2">
          <label className={label}>{t('Interval')}</label>
          <select className={input} value={cfg.every_hours} onChange={(e) => set({ every_hours: Number(e.target.value) })}>
            {(INTERVALS.includes(cfg.every_hours) ? INTERVALS : [...INTERVALS, cfg.every_hours].sort((a, b) => a - b)).map((h) => (
              <option key={h} value={h}>{intervalText(h)}</option>
            ))}
          </select>
        </div>
        <div className="col-span-3 sm:col-span-2">
          <label className={label}>{t('Keep on the target (per disk)')}</label>
          <input className={input} type="number" min={2} max={1000} value={cfg.keep} onChange={(e) => set({ keep: Number(e.target.value) })} />
        </div>
      </div>

      <div className="mt-3 rounded-lg border border-slate-800 bg-slate-950/50 p-3 text-xs text-slate-400">
        <p className="mb-2">
          {tx('On the second NAS put this line in {file} of {user} (who must be allowed to receive Btrfs, usually root). The key can then only run the replication commands, in the folder below, and only for the name {name}: so another NAS that sends to the same receiver cannot read or delete your copies. If you change the name of this NAS on the target, also adjust the line on the receiver. An older line without a name keeps working for sending, but cannot be used to restore.', { file: <code>~/.ssh/authorized_keys</code>, user: <b>{cfg.user || t('the user')}</b>, name: <b>{cfg.source || 'nas1'}</b> })}
        </p>
        <label className={label}>{t('Folder on the second NAS (a Btrfs filesystem)')}</label>
        <input className={`${input} mb-2 font-mono`} value={base} onChange={(e) => setBase(e.target.value.trim())} />
        <pre className="whitespace-pre-wrap break-all rounded bg-slate-900 p-2 font-mono text-[11px] text-slate-300">{authLine}</pre>
        <button type="button" className={`${btn} mt-2`} onClick={() => { void navigator.clipboard?.writeText(authLine); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
          {copied ? t('Copied') : t('Copy line')}
        </button>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {trusted ? (
            <span className="rounded bg-emerald-500/10 px-2 py-0.5 text-emerald-400">{t('host key confirmed')}</span>
          ) : (
            <button type="button" className={btn} disabled={busy || !cfg.host} onClick={() => void fetchKey()}>{t('Fetch host key')}</button>
          )}
          <button type="button" className={btn} disabled={busy || !trusted || !hostOK} onClick={() => void test()}>{t('Test connection')}</button>
        </div>
        {scan && (
          <div className="mt-3 space-y-2 rounded-lg border border-amber-900/50 bg-amber-950/20 p-3 text-amber-200">
            <p>{t('The server introduces itself with {type}, fingerprint:', { type: scan.type })}</p>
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

      <label className="mt-3 flex items-center gap-2 text-sm text-slate-300">
        <input type="checkbox" checked={cfg.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
        {t('Replicate automatically ({interval})', { interval: intervalText(cfg.every_hours) })}
      </label>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button className={btn} disabled={busy || !dirty || (cfg.enabled && (!hostOK || !trusted))} onClick={() => void save()}>{t('Save')}</button>
        <button className={btn} disabled={busy || info.running || !info.config.enabled || dirty} onClick={() => void runNow()}>{t('Replicate now')}</button>
        {(busy || info.running) && <Loader2 size={14} className="animate-spin text-cyan-400" />}
        {info.running && <span className="text-xs text-cyan-400">{t('A replication is running.')}</span>}
      </div>
      {msg && <p className={`mt-2 text-xs ${msg.ok ? 'text-emerald-400' : 'text-red-300'}`}>{msg.text}</p>}
      {unit && <div className="mt-3"><OperationProgress unitName={unit} onDone={() => { onChanged(); }} /></div>}

      {trusted && info.config.host && <ReplicationRestore info={info} onChanged={onChanged} />}

      {(last || info.next_run) && (
        <div className="mt-4 border-t border-slate-800 pt-3 text-xs">
          {last && (
            <>
              <p className="text-slate-300">
                {t('Last replication: {time} —', { time: fmtTime(last.time) })}{' '}
                <span className={last.ok ? 'text-emerald-400' : 'text-red-400'}>{last.ok ? t('succeeded') : t('failed')}</span>
                {last.message && <span className="text-slate-500"> ({last.message})</span>}
              </p>
              {last.warning && <p className="mt-2 rounded border border-amber-900/50 bg-amber-950/20 p-2 text-amber-200">{last.warning}</p>}
              <ul className="mt-2 space-y-1">
                {last.streams.map((s) => (
                  <li key={s.label} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-slate-300">{s.label}</span>
                    <span className={s.status === 'failed' ? 'text-red-300' : 'text-slate-400'} title={s.error}>
                      {s.status === 'failed' ? `${t('failed')}: ${s.error ?? ''}`.slice(0, 120)
                        : s.status === 'uptodate' ? t('up to date')
                        : `${s.parent ? t('incremental') : t('full')} · ${formatBytes(s.bytes)} · ${s.seconds}s`}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {info.next_run && <p className="mt-2 text-slate-500">{t('Next replication: {time}', { time: fmtTime(info.next_run) })}</p>}
        </div>
      )}
    </div>
  );
}
