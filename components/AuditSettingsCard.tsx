// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

// Keeping and forwarding the audit log: how long the log is kept and whether a copy goes to a syslog server.
// The log itself is a chain of hash lines; syslog is a copy, so deleting on the server does not break the chain.

import { useEffect, useState } from 'react';
import { KeyRound, Loader2, Send } from 'lucide-react';
import { Help } from '@/components/Help';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { L, locale, t, tp } from '@/lib/i18n';
import type { AuditConfig } from '@/lib/types';

const input = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 outline-none focus:border-cyan-500 disabled:opacity-50';
const btn = 'rounded-md border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:border-cyan-500 hover:text-cyan-400 disabled:cursor-not-allowed disabled:opacity-40';
const primary = 'rounded-lg bg-cyan-500 px-4 py-1.5 text-sm font-medium text-slate-950 hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40';
const label = 'mb-1 block text-xs text-slate-400';

const CHAIN_LABEL: Record<string, string> = { api: L('Actions in the dashboard'), agentd: L('System commands'), broker: L('Maintenance') };

function retentionLabel(d: number) {
  return d === 0 ? t('Keep without limit') : tp('{n} day', '{n} days', d, { n: d });
}

function mb(n: number) {
  return n >= 1 << 20 ? `${(n / (1 << 20)).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

function errText(e: unknown): string {
  if (e instanceof ApiError) return e.detail || e.code;
  return e instanceof Error ? e.message : t('Unknown error');
}

export function AuditSettingsCard() {
  const { data, error, refresh } = usePolling(api.getAuditSettings, 10_000, []);
  const [form, setForm] = useState<AuditConfig | null>(null);
  const [needPw, setNeedPw] = useState(false);
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Take the stored settings over once; polling must not overwrite what is being typed.
  useEffect(() => {
    if (data && !form) setForm(data.config);
  }, [data, form]);

  if (error && !data) return <p className="text-sm text-red-300">{t('Cannot load the settings: {message}', { message: errText(error) })}</p>;
  if (!data || !form) return null;

  const f = form.forward;
  const setF = (patch: Partial<AuditConfig['forward']>) => setForm({ ...form, forward: { ...f, ...patch } });
  const dirty = JSON.stringify(form) !== JSON.stringify(data.config);
  const st = data.status;

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const saved = await api.saveAuditSettings(form!);
      setForm(saved.config);
      setNeedPw(false);
      setMsg({ ok: true, text: t('Saved.') });
      refresh();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'password_reconfirmation_required') setNeedPw(true);
      else setMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  async function reconfirm() {
    setBusy(true);
    try {
      await api.reconfirmPassword(pw);
      setPw('');
      setNeedPw(false);
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
      setBusy(false);
      return;
    }
    setBusy(false);
    await save();
  }

  async function test() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api.testAuditForward();
      setMsg({ ok: true, text: r.message });
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy(false);
      refresh();
    }
  }

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
        <h2 className="mb-1 text-sm font-medium text-slate-200">{t('Retention period')}</h2>
        <Help className="text-xs text-slate-500">
          {t('The audit log is kept in a separate file per day. After the chosen period whole day files are deleted, after that has itself been recorded in the log, so the chain stays verifiable. Deleting or changing lines is not possible without it being noticed. The new period applies from the next day change.')}
        </Help>
        <select
          className={`${input} mt-3 max-w-xs`}
          value={form.retention_days}
          onChange={(e) => setForm({ ...form, retention_days: Number(e.target.value) })}
        >
          {data.retention_choices.map((d) => (
            <option key={d} value={d}>{retentionLabel(d)}</option>
          ))}
        </select>
        <table className="mt-4 w-full text-left text-xs">
          <thead className="text-slate-500">
            <tr>
              <th className="py-1 pr-3 font-medium">{t('Log')}</th>
              <th className="py-1 pr-3 font-medium">{t('Day files')}</th>
              <th className="py-1 pr-3 font-medium">{t('Space')}</th>
              <th className="py-1 font-medium">{t('Oldest line')}</th>
            </tr>
          </thead>
          <tbody className="text-slate-300">
            {data.chains.map((c) => (
              <tr key={c.name} className="border-t border-slate-800/60">
                {/* i18n-dynamic */}
                <td className="py-1.5 pr-3">{t(CHAIN_LABEL[c.name] ?? c.name)}</td>
                <td className="py-1.5 pr-3">{c.segments}</td>
                <td className="py-1.5 pr-3">{mb(c.bytes)}</td>
                <td className="py-1.5">{c.oldest ? new Date(c.oldest).toLocaleDateString(locale()) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
        <h2 className="mb-1 flex items-center gap-2 text-sm font-medium text-slate-200">
          <Send size={15} /> {t('Forward to a syslog server')}
          {st?.enabled && (
            <span className={`rounded-full px-2 py-0.5 text-xs font-normal ${st.connected ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-300'}`}>
              {st.connected ? t('connected') : t('not connected')}
            </span>
          )}
        </h2>
        <Help className="text-xs text-slate-500">
          {t('Forwards every new line to a central log server (Graylog, Wazuh, Loki, rsyslog…) over TCP, optionally encrypted with TLS. Lines that do not arrive are retried; after a broken connection the last bit can arrive twice (recognisable by chain and sequence number). Forwarding starts at the moment you turn it on. If you turn it off for longer than five minutes and then on again, it starts again from that moment; what happened in between is not sent afterwards (it is in the local log).')}
        </Help>
        <label className="mt-3 flex items-center gap-2 text-sm text-slate-300">
          <input type="checkbox" checked={f.enabled} onChange={(e) => setF({ enabled: e.target.checked })} /> {t('Forwarding on')}
        </label>
        <div className="mt-3 grid grid-cols-6 gap-2">
          <div className="col-span-6 sm:col-span-4">
            <label className={label}>{t('Address of the syslog server')}</label>
            <input className={input} value={f.host} disabled={!f.enabled} placeholder={t('e.g. log.office.example or 192.168.1.50')} onChange={(e) => setF({ host: e.target.value.trim() })} autoComplete="off" />
          </div>
          <div className="col-span-3 sm:col-span-1">
            <label className={label}>{t('Port')}</label>
            <input className={input} type="number" min={1} max={65535} value={f.port || ''} disabled={!f.enabled} onChange={(e) => setF({ port: Number(e.target.value) })} />
          </div>
          <label className="col-span-3 flex items-end gap-2 pb-2 text-sm text-slate-300 sm:col-span-1">
            <input
              type="checkbox"
              checked={f.tls}
              disabled={!f.enabled}
              onChange={(e) => setF({ tls: e.target.checked, port: f.port === 0 || f.port === 514 || f.port === 6514 ? (e.target.checked ? 6514 : 514) : f.port })}
            />
            TLS
          </label>
        </div>
        {f.enabled && !f.tls && <p className="mt-2 text-xs text-amber-300">{t('Without TLS the audit log travels over the network unencrypted. Only use that on a trusted network.')}</p>}
        {f.enabled && f.tls && (
          <div className="mt-3">
            <label className={label}>{t('CA certificate of the server (optional, PEM; empty = the usual trusted CAs)')}</label>
            <textarea
              className={`${input} h-24 font-mono text-xs`}
              value={f.ca_pem ?? ''}
              placeholder="-----BEGIN CERTIFICATE-----"
              onChange={(e) => setF({ ca_pem: e.target.value })}
            />
            <p className="mt-1 text-xs text-slate-500">{t('With your own CA the NAS trusts only that one, and no other.')}</p>
          </div>
        )}
        <p className="mt-3 text-xs text-slate-500">
          {t('Commands that only look (the dashboard constantly asks for the disk status) are not put in the log: that was more than 95% of the lines and says nothing about what someone changed. A failed query and everything that changes something are in it.')}
        </p>

        {needPw && (
          <div className="mt-4 flex flex-wrap items-end gap-2 rounded-lg border border-amber-900/50 bg-amber-950/20 p-3">
            <label className="text-xs text-amber-200">
              <span className="mb-1 flex items-center gap-1"><KeyRound size={12} /> {t('Confirm your password to save')}</span>
              <input type="password" className={input} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" />
            </label>
            <button className={btn} disabled={busy || pw === ''} onClick={() => void reconfirm()}>{t('Confirm')}</button>
            <button className={btn} onClick={() => { setNeedPw(false); setPw(''); }}>{t('Cancel')}</button>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button className={primary} disabled={busy || !dirty} onClick={() => void save()}>{t('Save')}</button>
          <button className={btn} disabled={busy || dirty || !data.config.forward.enabled} title={dirty ? t('Save first: the test uses the saved settings') : ''} onClick={() => void test()}>
            {t('Send a test line')}
          </button>
          {dirty && <button className={btn} onClick={() => setForm(data.config)}>{t('Reset')}</button>}
          {busy && <Loader2 size={14} className="animate-spin text-cyan-400" />}
        </div>
        {msg && <p className={`mt-3 text-xs ${msg.ok ? 'text-emerald-400' : 'text-red-300'}`}>{msg.text}</p>}

        {st?.enabled && (
          <div className="mt-5 border-t border-slate-800 pt-4 text-xs text-slate-400">
            <p>
              {t('Target:')} <span className="font-mono text-slate-300">{st.target}</span>
              {st.last_ok && <> · {t('last sent {time}', { time: new Date(st.last_ok).toLocaleString(locale()) })}</>}
            </p>
            {st.last_error && !st.connected && <p className="mt-1 text-red-300">{t('Last error: {message}', { message: st.last_error })}</p>}
            <ul className="mt-2 space-y-0.5">
              {Object.entries(st.chains).map(([name, c]) => {
                const backlog = Math.max(0, c.latest - c.confirmed);
                return (
                  <li key={name}>
                    {/* i18n-dynamic */}
                    {t(CHAIN_LABEL[name] ?? name)}: {backlog === 0 ? t('everything arrived') : t('{n} line(s) not yet confirmed', { n: backlog })}
                    {c.gaps > 0 && <span className="ml-2 text-amber-300">({t('{n}× lines were already missing in the log itself, for example because of the retention period', { n: c.gaps })})</span>}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {data.test && (
          <p className={`mt-3 text-xs ${data.test.ok ? 'text-emerald-400' : 'text-red-300'}`}>
            {t('Last test ({time}): {message}', { time: new Date(data.test.at).toLocaleString(locale()), message: data.test.message })}
          </p>
        )}
      </div>
    </div>
  );
}
