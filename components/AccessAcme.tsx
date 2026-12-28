// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { locale, t } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';
import { AcmeProvider, AcmeStatus } from '@/lib/types';
import { Help } from '@/components/Help';

const btn = 'rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40';
const btnPrimary = 'rounded-lg bg-cyan-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-40';
const input = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-sm text-slate-100 outline-none focus:border-cyan-500';
const area = `${input} h-28 resize-y text-xs`;
const OTHER = '__other__';
const STAGING = 'letsencrypt-staging';
const PROD = 'letsencrypt';

function errText(e: unknown): string {
  return e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error');
}

function when(unix: number): string {
  return unix ? new Date(unix * 1000).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
}

/** "NAME=value" per line (for a provider outside the list). */
function parseLines(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of s.split('\n')) {
    const i = line.indexOf('=');
    if (i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return out;
}

/** The lego client version, with a check for updates and a one-click, verified install. */
function LegoVersion({ d, busy, setBusy, setMsg, refresh }: { d: AcmeStatus; busy: boolean; setBusy: (b: boolean) => void; setMsg: (m: { ok: boolean; text: string } | null) => void; refresh: () => void }) {
  const c = d.lego_check;
  const u = d.lego_update;
  const working = d.lego_busy || d.running;

  async function act(fn: () => Promise<{ message: string }>) {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fn();
      setMsg({ ok: true, text: r.message });
      refresh();
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-1 rounded-lg border border-slate-800 p-2 text-xs text-slate-500">
      <div>
        lego {d.lego_version || t('unknown')}
        {c.checked_at > 0 && <span> · {t('checked {time}: {message}', { time: when(c.checked_at), message: c.message })}</span>}
      </div>
      {u.state !== '' && u.state !== 'ok' && <div className={u.state === 'failed' ? 'text-red-300' : 'text-cyan-300'}>{u.state === 'running' ? t('Working…') : u.message}</div>}
      {u.state === 'ok' && u.message && <div className="text-emerald-300">{u.message}</div>}
      <div className="flex flex-wrap gap-2">
        <button className={btn} disabled={busy || working} onClick={() => void act(api.checkLego)}>
          {t('Check for updates')}
        </button>
        {c.allowed && c.latest && (
          <button
            className={btnPrimary}
            disabled={busy || working}
            onClick={() => {
              if (window.confirm(t('Download and install lego {version}? The download is checked against the checksum of the release and only used if it still knows our DNS providers. The previous version is kept.', { version: c.latest }))) void act(() => api.installLego(c.latest));
            }}
          >
            {t('Update to {version}', { version: c.latest })}
          </button>
        )}
        <button className={btn} disabled={busy || working} onClick={() => void act(api.rollbackLego)}>
          {t('Previous version')}
        </button>
      </div>
      <div>
        {t('The checksum proves that the download equals the release on GitHub; lego does not publish a signature. That is why Sharvara never installs an update by itself: you decide. lego runs without privileges and can only read the DNS token.')}
      </div>
    </div>
  );
}

/**
 * Let's Encrypt via DNS-01: no open ports needed, works for a NAS that is only
 * reachable on the LAN. The DNS token is sent to the NAS once and never shown
 * again (only "ingesteld"). Test with the Let's Encrypt test server first: that
 * run proves the credentials but never installs a certificate.
 */
export function AccessAcme() {
  const { data, error, refresh } = usePolling(api.getAcme, 4_000, []);
  const [edit, setEdit] = useState(false);
  const [host, setHost] = useState('');
  const [email, setEmail] = useState('');
  const [provider, setProvider] = useState('cloudflare');
  const [custom, setCustom] = useState('');
  const [server, setServer] = useState(STAGING);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [lines, setLines] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [showLog, setShowLog] = useState(false);

  if (!data) {
    return error ? <p className="text-sm text-red-300">{t('Cannot fetch the Let’s Encrypt settings: {message}', { message: error.message })}</p> : null;
  }

  const d: AcmeStatus = data;
  const isOther = provider === OTHER;
  const cat: AcmeProvider | undefined = d.providers.find((p) => p.code === provider);
  const set = new Set(d.set_names);

  function startEdit() {
    setMsg(null);
    setHost(d.config.hostname || '');
    setEmail(d.config.email || '');
    const known = d.providers.some((p) => p.code === d.config.provider);
    setProvider(d.configured ? (known ? d.config.provider : OTHER) : 'cloudflare');
    setCustom(d.configured && !known ? d.config.provider : '');
    setServer(d.config.server || STAGING);
    setVals({});
    setLines('');
    setEdit(true);
  }

  function close() {
    setEdit(false);
    setVals({});
    setLines('');
  }

  function body(): { config: { hostname: string; provider: string; email: string; server: string }; values: Record<string, string> } {
    const values = isOther ? parseLines(lines) : Object.fromEntries(Object.entries(vals).filter(([, v]) => v.trim() !== ''));
    return {
      config: { hostname: host.trim().toLowerCase(), provider: isOther ? custom.trim().toLowerCase() : provider, email: email.trim(), server },
      values,
    };
  }

  async function save(thenRun: boolean) {
    const { config, values } = body();
    if (thenRun && server === PROD) {
      if (!window.confirm(`${t('A real certificate for {host} is being requested now and then installed (Caddy restarts; you must confirm the change).', { host: config.hostname })}\n\n${t('Continue?')}`)) return;
    }
    setBusy(true);
    setMsg(null);
    try {
      await api.saveAcme(config, values);
      close();
      if (thenRun) {
        await api.runAcme();
        setMsg({ ok: true, text: server === PROD ? t('The issuance has started. This usually takes a few minutes.') : t('The test has started. This usually takes a few minutes.') });
      } else {
        setMsg({ ok: true, text: t('Saved.') });
      }
      refresh();
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  async function runNow() {
    setBusy(true);
    setMsg(null);
    try {
      await api.runAcme();
      setMsg({ ok: true, text: t('Started.') });
      refresh();
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm(t('Remove the Let’s Encrypt settings and the stored DNS details? The certificate now in use stays, but is no longer renewed automatically.'))) return;
    setBusy(true);
    try {
      await api.removeAcme();
      refresh();
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  const run = d.run;
  const inst = d.install;
  const ready =
    host.trim() !== '' && email.trim() !== '' && (isOther ? custom.trim() !== '' && lines.trim() !== '' : true);

  return (
    <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/50 p-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-sm font-medium text-slate-200">{t('Let’s Encrypt via DNS')}</h2>
          <Help className="mt-1 text-xs text-slate-500">
            {t('A free, trusted certificate for your own domain, without your NAS having to be reachable from the internet: only your DNS provider is used to prove the domain. The certificate is renewed automatically.')}
          </Help>
        </div>
        {!edit && (
          <button className={btnPrimary} disabled={busy || d.running} onClick={startEdit}>
            {d.configured ? t('Edit') : t('Set up')}
          </button>
        )}
      </div>

      {d.running && (
        <p className="flex items-center gap-2 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-sm text-cyan-200">
          <RefreshCw size={14} className="animate-spin" /> {t('Issuing… this can take a few minutes (the DNS change has to become visible).')}
        </p>
      )}
      {msg && <p className={['text-sm', msg.ok ? 'text-emerald-400' : 'text-red-300'].join(' ')}>{msg.text}</p>}

      {!edit && d.configured && (
        <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/50 p-3 text-sm text-slate-300">
          <div>
            <span className="text-slate-500">{t('Domain:')} </span>
            <span className="font-mono">{d.config.hostname}</span>
            <span className="text-slate-500"> · {t('Provider:')} </span>
            {d.providers.find((p) => p.code === d.config.provider)?.label ?? d.config.provider}
            <span className="text-slate-500"> · {t('Mode:')} </span>
            {d.config.server === PROD ? t('real certificate') : t('test server (nothing is installed)')}
          </div>
          {run.state !== 'idle' && !d.running && (
            <div className={run.state === 'failed' ? 'text-red-300' : 'text-emerald-300'}>
              {t('Last issuance ({time}): {result}', { time: when(run.finished || run.started), result: run.state === 'ok' ? t('succeeded') : t('failed') })}
              {run.state === 'failed' && run.message ? ` — ${run.message}` : ''}
            </div>
          )}
          {inst.state !== '' && inst.message && !d.running && (
            <div className={inst.state === 'failed' ? 'text-red-300' : 'text-slate-300'}>{inst.message}</div>
          )}
          <LegoVersion d={d} busy={busy} setBusy={setBusy} setMsg={setMsg} refresh={refresh} />
          <div className="flex flex-wrap gap-2 pt-1">
            <button className={btnPrimary} disabled={busy || d.running} onClick={() => void runNow()}>
              {d.config.server === PROD ? t('Issue or renew now') : t('Restart the test')}
            </button>
            {d.log && (
              <button className={btn} onClick={() => setShowLog(!showLog)}>
                {showLog ? t('Hide log') : t('Show log')}
              </button>
            )}
            <button className={btn} disabled={busy || d.running} onClick={() => void remove()}>
              {t('Remove settings')}
            </button>
          </div>
          {showLog && d.log && <pre className="max-h-64 overflow-auto rounded-lg bg-slate-950 p-3 text-xs text-slate-400">{d.log}</pre>}
        </div>
      )}
      {!edit && !d.configured && <p className="text-sm text-slate-400">{t('Not set up yet.')}</p>}

      {edit && (
        <div className="space-y-3">
          <label className="block text-sm text-slate-400">
            {t('Hostname')}
            <input className={input} placeholder="nas.example.com" autoComplete="off" spellCheck={false} value={host} onChange={(e) => setHost(e.target.value)} />
          </label>
          <label className="block text-sm text-slate-400">
            {t('Email address (for warnings from Let’s Encrypt)')}
            <input className={input} type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="block text-sm text-slate-400">
            {t('DNS provider')}
            <select className={input} value={provider} onChange={(e) => { setProvider(e.target.value); setVals({}); }}>
              {d.providers.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.label}
                </option>
              ))}
              <option value={OTHER}>{t('Other provider (advanced)…')}</option>
            </select>
          </label>
          {cat?.note && <p className="text-xs text-amber-200/80">{cat.note}</p>}

          {cat &&
            cat.fields.map((f) => (
              <label key={f.env} className="block text-sm text-slate-400">
                {f.label}
                {f.optional ? ` (${t('optional')})` : ''}
                {f.file ? (
                  <textarea
                    className={area}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder={d.has_key_file && d.config.provider === provider ? t('set: leave empty to keep') : '-----BEGIN PRIVATE KEY-----'}
                    value={vals[f.env] ?? ''}
                    onChange={(e) => setVals({ ...vals, [f.env]: e.target.value })}
                  />
                ) : (
                  <input
                    className={input}
                    type={f.secret ? 'password' : 'text'}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder={set.has(f.env) && d.config.provider === provider ? t('set: leave empty to keep') : ''}
                    value={vals[f.env] ?? ''}
                    onChange={(e) => setVals({ ...vals, [f.env]: e.target.value })}
                  />
                )}
              </label>
            ))}

          {isOther && (
            <>
              <label className="block text-sm text-slate-400">
                {t('Provider code of lego')}
                <input className={input} placeholder={t('for example hosttech')} autoComplete="off" spellCheck={false} value={custom} onChange={(e) => setCustom(e.target.value)} />
              </label>
              <label className="block text-sm text-slate-400">
                {t('Details, one per line as NAME=value')}
                <textarea className={area} autoComplete="off" spellCheck={false} placeholder={'PROVIDER_API_KEY=…'} value={lines} onChange={(e) => setLines(e.target.value)} />
              </label>
              <p className="text-xs text-slate-500">
                {t('Only the details that lego documents for that provider are accepted (see the lego documentation, section DNS providers). Other settings are refused.')}
              </p>
            </>
          )}

          <fieldset className="space-y-1 text-sm text-slate-300">
            <legend className="text-sm text-slate-400">{t('Which certificate?')}</legend>
            <label className="flex items-start gap-2">
              <input type="radio" name="acme-server" checked={server === STAGING} onChange={() => setServer(STAGING)} />
              <span>
                {t('Test first with the Let’s Encrypt test server')} <span className="text-xs text-emerald-400">({t('recommended')})</span>
                <span className="block text-xs text-slate-500">{t('Proves that your DNS details work. Nothing is installed and no limits apply.')}</span>
              </span>
            </label>
            <label className="flex items-start gap-2">
              <input type="radio" name="acme-server" checked={server === PROD} onChange={() => setServer(PROD)} />
              <span>
                {t('Real certificate')}
                <span className="block text-xs text-slate-500">{t('Is issued, installed (Caddy restarts, you confirm) and then renewed automatically. Let’s Encrypt has limits per week.')}</span>
              </span>
            </label>
          </fieldset>

          <Help className="text-xs text-slate-500">
            {t('The DNS details go to your NAS once and are only kept there for root and the issuance; they are never shown here again. Use a token with as few rights as possible (only edit DNS for this domain). Some routers block a public name that points to a 192.168.x.x address (DNS rebind protection); then set an exception or use a local DNS rule.')}
          </Help>
          <div className="flex flex-wrap gap-2">
            <button className={btnPrimary} disabled={busy || !ready} onClick={() => void save(true)}>
              {server === PROD ? t('Save and issue') : t('Save and test')}
            </button>
            <button className={btn} disabled={busy || !ready} onClick={() => void save(false)}>
              {t('Save only')}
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
