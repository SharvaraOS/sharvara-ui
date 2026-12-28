// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Globe } from 'lucide-react';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { Help } from '@/components/Help';
import { locale, t } from '@/lib/i18n';
import { useApplyResult } from '@/lib/applyResult';
import { tx } from '@/lib/i18n-react';

const btn = 'rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40';
const btnPrimary = 'rounded-lg bg-cyan-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-40';
const input = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-sm text-slate-100 outline-none focus:border-cyan-500';
const area = `${input} h-32 resize-y text-xs`;

function errText(e: unknown): string {
  return e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error');
}

function date(unix: number): string {
  return new Date(unix * 1000).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' });
}

/** Reads a chosen file as text (certificate and key files are small PEM text). */
function readText(file: File | undefined, set: (s: string) => void) {
  if (!file || file.size > 100 * 1024) return;
  void file.text().then(set);
}

/**
 * Hostname plus an own certificate for the dashboard (Let's Encrypt via DNS
 * follows). Applying restarts Caddy and rolls back unless confirmed, like the
 * allowed networks. The private key only lives in this form's state until
 * applied; it is cleared afterwards and never stored in the browser.
 */
export function AccessDomain() {
  const { data, error, refresh } = usePolling(api.getDomain, 4_000, []);
  const [edit, setEdit] = useState(false);
  const [host, setHost] = useState('');
  const [cert, setCert] = useState('');
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const { show: showResult, dismiss: dismissResult } = useApplyResult('domain', data?.apply ?? { state: 'idle', message: '' }, data?.now ?? 0);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [left, setLeft] = useState(0);
  const seen = useRef<{ remaining: number; at: number } | null>(null);
  const applyingTarget = useRef('');

  const applying = data?.apply.state === 'applying';
  // Confirming is only possible once the new settings are in force. After a "yes" the panel goes; an error of an earlier change
  // does not stay under a new one.
  const active = applying && data?.apply.ready === true;
  const [confirmed, setConfirmed] = useState(0);
  const round = data?.apply.started ?? 0;
  useEffect(() => setMsg(null), [round]);

  useEffect(() => {
    if (!data || !applying) {
      seen.current = null;
      setLeft(0);
      return;
    }
    seen.current = { remaining: Math.max(0, data.apply.deadline - data.now), at: Date.now() };
  }, [data, applying]);
  useEffect(() => {
    if (!applying) return;
    const timer = setInterval(() => {
      const s = seen.current;
      if (s) setLeft(Math.max(0, Math.round(s.remaining - (Date.now() - s.at) / 1000)));
    }, 500);
    return () => clearInterval(timer);
  }, [applying]);

  if (!data) {
    return error ? <p className="text-sm text-red-300">{t('Cannot fetch the domain settings: {message}', { message: error.message })}</p> : null;
  }

  function close() {
    setEdit(false);
    setHost('');
    setCert('');
    setKey('');
  }

  async function act(fn: () => Promise<{ message: string }>, okText: string) {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      if (fn === api.confirmDomain) setConfirmed(round);
      setMsg({ ok: true, text: okText });
      refresh();
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  async function apply() {
    const h = host.trim().toLowerCase();
    const warn =
      t('The certificate is applied at once and Caddy is restarted (the page is gone for a few seconds). You have 90 seconds to confirm, otherwise the previous state is restored.') +
      `\n\n${t('Make sure {host} points to the address of this NAS (your DNS or hosts file), otherwise you cannot open the new name. The IP address always keeps working with the local CA.', { host: h })}`;
    if (!window.confirm(`${warn}\n\n${t('Apply?')}`)) return;
    setBusy(true);
    setMsg(null);
    try {
      await api.applyDomain({ hostname: h, certPem: cert, keyPem: key });
      applyingTarget.current = h;
      close(); // also clears the key from the form
      refresh();
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  async function clearDomain() {
    if (!window.confirm(t('Back to the local CA on the IP address? Caddy is restarted and you have 90 seconds to confirm.') + '\n\n' + t('Remove?'))) return;
    setBusy(true);
    setMsg(null);
    try {
      await api.applyDomain({ clear: true });
      applyingTarget.current = '';
      refresh();
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  const result = data.apply;
  const c = data.cert;
  const soon = c ? c.not_after - data.now < 14 * 86400 : false;
  const expired = c ? c.not_after < data.now : false;
  const target = applyingTarget.current || data.hostname;
  const ready = host.trim() !== '' && cert.trim() !== '' && key.trim() !== '';

  return (
    <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/50 p-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-medium text-slate-200">
            <Globe size={15} className="text-cyan-400" /> {t('Domain and certificate')}
          </h2>
          <Help className="mt-1 text-xs text-slate-500">
            {t('Your own domain name with a real certificate, so the browser gives no warning. Without a domain the dashboard uses the local CA on the IP address.')}
          </Help>
        </div>
        {!edit && !applying && (
          <button className={btnPrimary} onClick={() => { setMsg(null); setEdit(true); }}>
            {data.hostname ? t('Replace') : t('Set up')}
          </button>
        )}
      </div>

      {data.config_warn && (
        <p className="rounded-lg border border-amber-700/50 bg-amber-950/30 px-3 py-2 text-sm text-amber-300">{data.config_warn}</p>
      )}

      {applying && confirmed !== round && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4">
          <p className="flex items-center gap-2 text-sm font-medium text-amber-200">
            <AlertTriangle size={16} /> {active ? t('Change applied: confirm within {n} seconds', { n: left }) : t('Applying the change…')}
          </p>
          <p className="mt-1 text-sm text-amber-100/80">
            {active ? t('If you can read this, the connection still works.') : t('You can confirm as soon as the new settings are active.')}
            {active && target && (
              <>
                {' '}{tx('First check whether the new name works: {link} (new tab; a padlock without a warning means the certificate is right).', {
                  link: (
                    <a className="underline" href={`https://${target}/settings/access/#domein`} target="_blank" rel="noreferrer">
                      https://{target}
                    </a>
                  ),
                })}
              </>
            )}{' '}
            {t('If you do nothing, the previous state is restored automatically.')}
            {error && ` ${t('The connection is briefly gone because Caddy restarts; that takes about ten seconds.')}`}
          </p>
          <div className="mt-3 flex gap-2">
            <button className={btnPrimary} disabled={busy || !active} onClick={() => void act(api.confirmDomain, t('Confirmed'))}>
              {t('Confirm')}
            </button>
            <button className={btn} disabled={busy} onClick={() => void act(api.revertDomain, t('Rolled back'))}>
              {t('Roll back now')}
            </button>
          </div>
        </div>
      )}
      {showResult && (
        <div className={['flex items-start justify-between gap-3 rounded-lg border px-3 py-2 text-sm', result.state === 'failed' ? 'border-red-500/30 bg-red-500/10 text-red-300' : 'border-amber-500/30 bg-amber-500/10 text-amber-200'].join(' ')}>
          <span>{result.state === 'failed' ? t('Change failed: ') : t('Rolled back: ')}{result.message}</span>
          <button className="text-xs underline" onClick={dismissResult}>
            {t('close')}
          </button>
        </div>
      )}
      {msg && <p className={['text-sm', msg.ok ? 'text-emerald-400' : 'text-red-300'].join(' ')}>{msg.text}</p>}

      {!edit && (
        <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3 text-sm">
          {data.hostname && c ? (
            <dl className="space-y-1 text-slate-300">
              <div>
                <dt className="inline text-slate-500">{t('Domain:')} </dt>
                <dd className="inline font-mono">{data.hostname}</dd>
              </div>
              <div>
                <dt className="inline text-slate-500">{t('Issued by:')} </dt>
                <dd className="inline">{c.issuer}</dd>
                {!c.trusted && (
                  <span className="ml-2 rounded-full bg-amber-500/10 px-2 py-0.5 text-xs text-amber-300">{t('own CA: install it on your devices')}</span>
                )}
              </div>
              <div>
                <dt className="inline text-slate-500">{t('Valid until:')} </dt>
                <dd className={['inline', expired ? 'text-red-400' : soon ? 'text-amber-300' : ''].join(' ')}>
                  {date(c.not_after)}
                  {expired ? ` (${t('expired')})` : soon ? ` (${t('expires soon: replace the certificate')})` : ''}
                </dd>
              </div>
              <div className="text-xs text-slate-500">
                {tx('Open the dashboard at {link}. On the IP address the local CA keeps working.', { link: <a className="underline" href={`https://${data.hostname}/`}>https://{data.hostname}/</a> })}
              </div>
            </dl>
          ) : (
            <p className="text-slate-400">{t('No domain set: the local CA serves the dashboard on the IP address.')}</p>
          )}
        </div>
      )}

      {!edit && data.hostname && !applying && (
        <button className={btn} disabled={busy} onClick={() => void clearDomain()}>
          {t('Back to the local CA')}
        </button>
      )}

      {edit && (
        <div className="space-y-3">
          <label className="block text-sm text-slate-400">
            {t('Hostname')}
            <input className={input} placeholder="nas.example.com" autoComplete="off" spellCheck={false} value={host} onChange={(e) => setHost(e.target.value)} />
          </label>
          <label className="block text-sm text-slate-400">
            {t('Certificate (PEM, server certificate first, then any intermediate certificates)')}
            <textarea className={area} placeholder="-----BEGIN CERTIFICATE-----" spellCheck={false} value={cert} onChange={(e) => setCert(e.target.value)} />
            <input type="file" accept=".pem,.crt,.cer,text/plain" className="mt-1 text-xs text-slate-500" onChange={(e) => readText(e.target.files?.[0], setCert)} />
          </label>
          <label className="block text-sm text-slate-400">
            {t('Private key (PEM, without a password)')}
            <textarea className={area} placeholder="-----BEGIN PRIVATE KEY-----" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} />
            <input type="file" accept=".pem,.key,text/plain" className="mt-1 text-xs text-slate-500" onChange={(e) => readText(e.target.files?.[0], setKey)} />
          </label>
          <p className="text-xs text-slate-500">
            {t('Make sure the hostname points to the address of this NAS. Some routers block a public name that points to a 192.168.x.x address (DNS rebind protection); then set an exception or use a local DNS rule. The key only leaves this form towards your NAS and is not stored here.')}
          </p>
          <div className="flex gap-2">
            <button className={btnPrimary} disabled={busy || !ready} onClick={() => void apply()}>
              {t('Apply')}
            </button>
            <button className={btn} disabled={busy} onClick={close}>
              {t('Cancel')}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
