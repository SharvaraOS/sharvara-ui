// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { FormEvent, useState } from 'react';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { Help } from '@/components/Help';
import { useReconfirm } from '@/components/ReconfirmPrompt';
import { t } from '@/lib/i18n';

const btn = 'rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40';
const btnPrimary = 'rounded-lg bg-cyan-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-40';
const input = 'rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 outline-none focus:border-cyan-500';

function errText(e: unknown): string {
  return e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error');
}

const day = (unix: number) => new Date(unix * 1000).toLocaleDateString();

/** Keys with which a script can read the state of the NAS. A key is shown once, when it is made. */
export function ApiKeys() {
  const { data, error, refresh } = usePolling(api.listApiKeys, 15_000, []);
  const [name, setName] = useState('');
  const [days, setDays] = useState(365);
  const [made, setMade] = useState<{ name: string; token: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const { guard, prompt } = useReconfirm();
  const locked = busy || prompt !== null;

  // errors are handled in here: after the password the change runs again, without a caller that could show them
  async function run(change: () => Promise<void>) {
    await guard(async () => {
      setBusy(true);
      setMsg(null);
      try {
        await change();
        refresh();
      } catch (e) {
        if (e instanceof ApiError && e.code === 'password_reconfirmation_required') throw e;
        setMsg(errText(e));
      } finally {
        setBusy(false);
      }
    });
  }

  function create(e: FormEvent) {
    e.preventDefault();
    void run(async () => {
      const r = await api.createApiKey(name, days);
      setMade({ name: r.key.name, token: r.token });
      setCopied(false);
      setName('');
    });
  }

  function revoke(id: string, keyName: string) {
    if (!window.confirm(t('Revoke the key {name}? Scripts that use it stop working at once.', { name: keyName }))) return;
    void run(async () => {
      await api.revokeApiKey(id);
    });
  }

  async function copy(token: string) {
    try {
      await navigator.clipboard.writeText(token);
      setCopied(true);
    } catch {
      setMsg(t('Copying did not work. Select the key and copy it by hand.'));
    }
  }

  const now = Date.now() / 1000;

  return (
    <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/50 p-4">
      <div>
        <h2 className="text-sm font-medium text-slate-200">{t('API keys')}</h2>
        <Help className="mt-1 text-xs text-slate-500">
          {t('With a key a script or another program reads the state of this NAS without signing in: load, disks, protection, running tasks, containers and graphics cards. A key cannot change anything. Send it in the header Authorization: Bearer followed by the key.')}
        </Help>
      </div>

      {made && (
        <div className="space-y-2 rounded-lg border border-amber-700/50 bg-amber-950/30 p-3">
          <p className="text-sm text-amber-200">{t('Copy the key {name} now. It is not shown again.', { name: made.name })}</p>
          <code className="block break-all rounded bg-slate-950 px-2 py-1.5 font-mono text-xs text-slate-100 select-all">{made.token}</code>
          <div className="flex gap-2">
            <button type="button" className={btnPrimary} onClick={() => void copy(made.token)}>
              {copied ? t('Copied') : t('Copy')}
            </button>
            <button type="button" className={btn} onClick={() => setMade(null)}>
              {t('Close')}
            </button>
          </div>
        </div>
      )}

      {msg && <p className="text-sm text-red-300">{msg}</p>}
      {!data && error && <p className="text-sm text-red-300">{t('Cannot fetch the API keys: {message}', { message: error.message })}</p>}

      {data && data.keys.length === 0 && <p className="text-xs text-slate-500">{t('There are no API keys.')}</p>}
      {data && data.keys.length > 0 && (
        <ul className="space-y-1.5">
          {data.keys.map((k) => (
            <li key={k.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/50 px-3 py-2">
              <div>
                <p className="text-sm text-slate-200">
                  {k.name}
                  {k.expires_at !== 0 && k.expires_at <= now && <span className="ml-2 rounded-full bg-amber-500/10 px-2 py-0.5 text-xs text-amber-300">{t('expired')}</span>}
                </p>
                <p className="text-xs text-slate-500">
                  {t('Made by {user} on {date}', { user: k.created_by, date: day(k.created_at) })}
                  {' · '}
                  {k.expires_at === 0 ? t('does not expire') : t('expires on {date}', { date: day(k.expires_at) })}
                  {' · '}
                  {k.last_used_at === 0 ? t('never used') : t('last used on {date}', { date: day(k.last_used_at) })}
                </p>
              </div>
              <button type="button" className={btn} disabled={locked} onClick={() => revoke(k.id, k.name)}>
                {t('Revoke')}
              </button>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={create} className="flex flex-wrap items-end gap-2">
        <label className="text-xs text-slate-400">
          <span className="mb-1 block">{t('Name of the key')}</span>
          <input className={input} value={name} maxLength={64} required placeholder={t('for example Home Assistant')} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="text-xs text-slate-400">
          <span className="mb-1 block">{t('Valid for')}</span>
          <select className={input} value={days} onChange={(e) => setDays(Number(e.target.value))}>
            <option value={30}>{t('30 days')}</option>
            <option value={90}>{t('90 days')}</option>
            <option value={365}>{t('1 year')}</option>
            <option value={0}>{t('Does not expire')}</option>
          </select>
        </label>
        <button type="submit" className={btnPrimary} disabled={locked || !name.trim()}>
          {t('Make key')}
        </button>
      </form>
      {days === 0 && <p className="text-xs text-amber-300">{t('A key that does not expire keeps working until you revoke it.')}</p>}
      {prompt}
    </section>
  );
}
