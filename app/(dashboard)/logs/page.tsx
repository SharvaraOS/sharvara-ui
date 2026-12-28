// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import Link from 'next/link';
import { Fragment, useCallback, useEffect, useState } from 'react';
import { Download, Loader2, RefreshCw, ShieldCheck } from 'lucide-react';
import { AuditSettingsCard } from '@/components/AuditSettingsCard';
import { AdminChannelGate } from '@/components/AdminChannelGate';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { t } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';
import type { AuditResponse, JournalSource } from '@/lib/types';
import { Help } from '@/components/Help';

const field =
  'rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 outline-none focus:border-cyan-500';
const btn = 'rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 transition hover:border-cyan-500 hover:text-cyan-400 disabled:opacity-40';

function errMsg(e: unknown): string {
  if (e instanceof ApiError) return e.detail || e.code;
  return e instanceof Error ? e.message : t('Unknown error');
}

function ErrorBox({ text }: { text: string }) {
  return (
    <div className="rounded-lg border border-red-900/50 bg-red-950/20 p-4 text-sm text-red-300">
      <p>{text}</p>
      {/totp/i.test(text) && (
        <p className="mt-2">
          {tx('Admin functions require two-step verification. {link}.', {
            link: (
              <Link href="/settings/" className="text-cyan-400 underline">
                {t('Turn on 2FA in Settings')}
              </Link>
            ),
          })}
        </p>
      )}
    </div>
  );
}

function AuditTab() {
  const [f, setF] = useState({ user: '', op: '', result: '', q: '', limit: 200 });
  const [data, setData] = useState<AuditResponse | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [chain, setChain] = useState<{ ok: boolean; error?: string } | null>(null);
  const [open, setOpen] = useState<number | null>(null);

  const load = useCallback(async (filters: typeof f) => {
    setBusy(true);
    setErr('');
    try {
      setData(await api.getAuditLog(filters));
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void load({ user: '', op: '', result: '', q: '', limit: 200 });
  }, [load]);

  async function verify() {
    setChain(null);
    try {
      setChain(await api.verifyAuditLog());
    } catch (e) {
      setChain({ ok: false, error: errMsg(e) });
    }
  }

  const ops = Object.entries(data?.ops ?? {}).sort((a, b) => b[1] - a[1]);
  const bad = (r: string, op: string) => r !== 'ok' || /failed|denied|throttled/.test(op);

  return (
    <div className="space-y-4">
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void load(f);
        }}
      >
        <label className="text-xs text-slate-400">
          {t('User')}
          <input className={`${field} block w-36`} value={f.user} onChange={(e) => setF({ ...f, user: e.target.value })} placeholder={t('all')} />
        </label>
        <label className="text-xs text-slate-400">
          {t('Action')}
          <select className={`${field} block w-56`} value={f.op} onChange={(e) => setF({ ...f, op: e.target.value })}>
            <option value="">{t('— all —')}</option>
            {ops.map(([o, n]) => (
              <option key={o} value={o}>
                {o} ({n})
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-slate-400">
          {t('Result')}
          <select className={`${field} block`} value={f.result} onChange={(e) => setF({ ...f, result: e.target.value })}>
            <option value="">{t('all')}</option>
            <option value="ok">ok</option>
            <option value="error">{t('error')}</option>
          </select>
        </label>
        <label className="text-xs text-slate-400">
          {t('Search')}
          <input className={`${field} block w-40`} value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder={t('IP, target, …')} />
        </label>
        <label className="text-xs text-slate-400">
          {t('Count')}
          <select className={`${field} block`} value={f.limit} onChange={(e) => setF({ ...f, limit: Number(e.target.value) })}>
            {[100, 200, 500, 1000].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <button type="submit" className="rounded-lg bg-cyan-500 px-4 py-1.5 text-sm font-medium text-slate-950 hover:bg-cyan-400">
          {t('Filter')}
        </button>
        <button
          type="button"
          className={btn}
          onClick={() => {
            const z = { user: '', op: '', result: '', q: '', limit: 200 };
            setF(z);
            void load(z);
          }}
        >
          {t('Clear')}
        </button>
        <button type="button" className={`${btn} ml-auto flex items-center gap-1.5`} onClick={() => void verify()} title={t('Checks the whole hash chain for edited or deleted lines')}>
          <ShieldCheck size={13} /> {t('Check chain')}
        </button>
        <a className={`${btn} flex items-center gap-1.5`} href={api.auditExportUrl('json')} download title={t('All lines as JSON, with the result of the chain check')}>
          <Download size={13} /> JSON
        </a>
        <a className={`${btn} flex items-center gap-1.5`} href={api.auditExportUrl('csv')} download title={t('All lines as CSV for a spreadsheet')}>
          <Download size={13} /> CSV
        </a>
      </form>

      {chain && (
        <p className={`rounded-lg border px-4 py-2 text-sm ${chain.ok ? 'border-emerald-900/50 bg-emerald-950/20 text-emerald-300' : 'border-red-900/50 bg-red-950/20 text-red-300'}`}>
          {chain.ok ? t('Audit chain intact: no line has been edited, deleted or moved.') : t('Audit chain BROKEN: {error}', { error: chain.error ?? '' })}
        </p>
      )}
      {err && <ErrorBox text={t('Cannot fetch the audit log: {message}', { message: err })} />}
      {busy && !data && (
        <div className="flex items-center gap-2 text-sm text-cyan-400">
          <Loader2 size={15} className="animate-spin" /> {t('Loading…')}
        </div>
      )}

      {data && (
        <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
          <p className="mb-2 text-xs text-slate-500">{t('{n} results (from the last {scanned} lines)', { n: data.entries.length, scanned: data.scanned })}</p>
          <table className="w-full text-left text-xs">
            <thead className="text-slate-500">
              <tr>
                <th className="py-1.5 pr-3 font-medium">{t('Time (UTC)')}</th>
                <th className="py-1.5 pr-3 font-medium">{t('User')}</th>
                <th className="py-1.5 pr-3 font-medium">{t('Action')}</th>
                <th className="py-1.5 pr-3 font-medium">{t('Target')}</th>
                <th className="py-1.5 pr-3 font-medium">IP</th>
                <th className="py-1.5 pr-3 font-medium">{t('Result')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {data.entries.map((r) => (
                <Fragment key={r.seq}>
                  <tr className="cursor-pointer hover:bg-slate-800/30" onClick={() => setOpen(open === r.seq ? null : r.seq)}>
                    <td className="whitespace-nowrap py-1.5 pr-3 font-mono text-slate-400">{r.ts}</td>
                    <td className="py-1.5 pr-3 text-slate-200">{r.user || '—'}</td>
                    <td className="py-1.5 pr-3">
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-slate-300">{r.op}</span>
                    </td>
                    <td className="py-1.5 pr-3 font-mono text-slate-500">{r.target ? Object.entries(r.target).map(([k, v]) => `${k}=${v}`).join(' ') : ''}</td>
                    <td className="py-1.5 pr-3 font-mono text-slate-500">{r.ip}</td>
                    <td className={`py-1.5 pr-3 ${bad(r.result, r.op) ? 'text-red-400' : 'text-emerald-400'}`}>{r.result}</td>
                  </tr>
                  {open === r.seq && (
                    <tr className="bg-slate-950/50">
                      <td colSpan={6} className="px-3 py-2 font-mono text-[11px] leading-relaxed text-slate-400">
                        {t('#{seq} · role {role} · duration {ms} ms · cert {cert}', { seq: r.seq, role: r.role || '—', ms: r.duration_ms, cert: r.mtls_cn || '—' })}
                        <br />
                        {r.ua || t('no user agent')}
                        {r.warnings?.length ? (
                          <>
                            <br />⚠ {r.warnings.join('; ')}
                          </>
                        ) : null}
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
              {data.entries.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-3 text-slate-500">
                    {t('No results for these filters.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function SystemTab() {
  const [sources, setSources] = useState<JournalSource[]>([]);
  const [source, setSource] = useState('');
  const [lines, setLines] = useState(200);
  const [prio, setPrio] = useState('');
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (src: string, n: number, p: string) => {
    setBusy(true);
    setErr('');
    try {
      const r = await api.getJournal(src, n, p);
      if (!src) {
        setSources(r.sources);
        return;
      }
      setText(r.logs.trim() || t('(no lines)'));
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void load('', 0, '');
  }, [load]);

  function pick(id: string) {
    setSource(id);
    if (id) void load(id, lines, prio);
    else setText('');
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs text-slate-400">
          {t('Source')}
          <select className={`${field} block w-80`} value={source} onChange={(e) => pick(e.target.value)}>
            <option value="">{t('— choose a source —')}</option>
            {sources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-slate-400">
          {t('Lines')}
          <select
            className={`${field} block`}
            value={lines}
            onChange={(e) => {
              const n = Number(e.target.value);
              setLines(n);
              if (source) void load(source, n, prio);
            }}
          >
            {[100, 200, 500, 1000, 2000].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label className="text-xs text-slate-400">
          {t('Level')}
          <select
            className={`${field} block`}
            value={prio}
            onChange={(e) => {
              setPrio(e.target.value);
              if (source) void load(source, lines, e.target.value);
            }}
          >
            <option value="">{t('everything')}</option>
            <option value="warning">{t('warning and higher')}</option>
            <option value="err">{t('errors only')}</option>
          </select>
        </label>
        <button className={`${btn} flex items-center gap-1.5`} disabled={!source || busy} onClick={() => void load(source, lines, prio)}>
          <RefreshCw size={13} className={busy ? 'animate-spin' : ''} /> {t('Refresh')}
        </button>
      </div>
      {err && <ErrorBox text={t('Cannot fetch the logs: {message}', { message: err })} />}
      {source && (
        <pre className="max-h-[600px] overflow-auto whitespace-pre-wrap break-words rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-xs leading-relaxed text-slate-300">
          {busy && !text ? t('loading…') : text}
        </pre>
      )}
    </div>
  );
}

export default function LogsPage() {
  const [tab, setTab] = useState<'audit' | 'system' | 'retention'>('audit');
  const tabBtn = (id: 'audit' | 'system' | 'retention', label: string) => (
    <button
      onClick={() => setTab(id)}
      className={`rounded-lg px-4 py-1.5 text-sm ${tab === id ? 'bg-cyan-500/10 font-medium text-cyan-400 ring-1 ring-cyan-500/20' : 'text-slate-400 hover:bg-slate-900'}`}
    >
      {label}
    </button>
  );
  return (
    <AdminChannelGate>
      <div className="space-y-5">
        <Help className="text-sm text-slate-500">
          {tx('The {audit} shows who did what and from where (chains of hash lines, so editing stands out). {system} are the journald output of the services.', { audit: <strong className="text-slate-300">{t('audit log')}</strong>, system: <strong className="text-slate-300">{t('System logs')}</strong> })}
        </Help>
        <div className="flex gap-2">
          {tabBtn('audit', t('Audit log'))}
          {tabBtn('system', t('System logs'))}
          {tabBtn('retention', t('Retention and forwarding'))}
        </div>
        {tab === 'audit' ? <AuditTab /> : tab === 'system' ? <SystemTab /> : <AuditSettingsCard />}
      </div>
    </AdminChannelGate>
  );
}
