// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { Help } from '@/components/Help';
import { useReconfirm } from '@/components/ReconfirmPrompt';
import { t } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';

const btn = 'rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40';
const btnPrimary = 'rounded-lg bg-cyan-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-40';
const input = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-sm text-slate-100 outline-none focus:border-cyan-500';

function errText(e: unknown): string {
  return e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error');
}

/** Rough check for the warning only; the backend validates for real. */
function isPrivate(n: string): boolean {
  const s = n.toLowerCase();
  if (/^(10\.|192\.168\.|127\.|169\.254\.)/.test(s)) return true;
  const m = /^172\.(\d+)\./.exec(s);
  if (m) return Number(m[1]) >= 16 && Number(m[1]) <= 31;
  return /^(f[cd][0-9a-f]{2}:|fe80:|::1)/.test(s);
}

function words(s: string): string[] {
  return s.split(/[\s,]+/).filter(Boolean);
}

/** Which networks may reach the dashboard (all three ports). Changes roll back unless confirmed. */
export function AccessNetworks() {
  const { data, error, refresh } = usePolling(api.getAccessNetworks, 4_000, []);
  const [draft, setDraft] = useState<string[] | null>(null);
  const [add, setAdd] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // adding a network outside the home ranges asks for the password when it was not confirmed recently
  const { guard, prompt } = useReconfirm();
  const locked = busy || prompt !== null;

  const applying = data?.apply.state === 'applying';

  if (!data) {
    return error ? <p className="text-sm text-red-300">{t('Cannot fetch the allowed networks: {message}', { message: error.message })}</p> : null;
  }

  function addEntries() {
    const w = words(add);
    if (!w.length || !draft) return;
    setDraft([...draft, ...w.filter((x) => !draft.includes(x))]);
    setAdd('');
  }

  async function apply() {
    if (!draft) return;
    const open = draft.filter((n) => !isPrivate(n));
    const warn =
      t('The list is applied at once and Caddy is restarted (the page is gone for a few seconds). You have 60 seconds to confirm, otherwise the old list is restored.') +
      (open.length ? `\n\n${t('Note: {list} lies outside the private address ranges. Then someone outside your home network can reach the dashboard if that network is reachable.', { list: open.join(', ') })}` : '');
    if (!window.confirm(`${warn}\n\n${t('Apply?')}`)) return;
    // the errors are handled in here: after the password this runs again, without a caller that could show them
    await guard(async () => {
      setBusy(true);
      setMsg(null);
      try {
        await api.applyAccessNetworks(draft);
        setDraft(null);
        refresh();
      } catch (e) {
        if (e instanceof ApiError && e.code === 'password_reconfirmation_required') throw e;
        setMsg({ ok: false, text: errText(e) });
      } finally {
        setBusy(false);
      }
    });
  }

  const same = draft && draft.length === data.networks.length && draft.every((n, i) => n === data.networks[i]);
  const isDefault = data.networks.join(',') === data.defaults.join(',');

  return (
    <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/50 p-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-sm font-medium text-slate-200">{t('Allowed networks')}</h2>
          <Help className="mt-1 text-xs text-slate-500">
            {tx('From which networks this machine can be reached: the dashboard (its ports, 9787 and 9788) and, with the firewall on, also SSH, file sharing and containers. This device itself (127.0.0.1) is always allowed. Your address now: {ip}', { ip: <span className="font-mono">{data.client_ip || t('unknown')}</span> })}
          </Help>
        </div>
        {!draft && !applying && (
          <button className={btnPrimary} onClick={() => { setMsg(null); setDraft([...data.networks]); }}>
            {t('Edit')}
          </button>
        )}
      </div>

      {data.config_warn && (
        <p className="rounded-lg border border-amber-700/50 bg-amber-950/30 px-3 py-2 text-sm text-amber-300">
          {t('The file with the list is unusable ({reason}). Until you save again the default ranges apply.', { reason: data.config_warn })}
        </p>
      )}

      {msg && <p className={['text-sm', msg.ok ? 'text-emerald-400' : 'text-red-300'].join(' ')}>{msg.text}</p>}

      <ul className="space-y-1.5">
        {(draft ?? data.networks).map((n) => (
          <li key={n} className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/50 px-3 py-1.5">
            <span className="font-mono text-sm text-slate-200">
              {n}
              {!isPrivate(n) && <span className="ml-2 rounded-full bg-amber-500/10 px-2 py-0.5 font-sans text-xs text-amber-300">{t('not a private network')}</span>}
            </span>
            {draft && (
              <button className="text-xs text-slate-400 underline hover:text-red-300" disabled={locked} onClick={() => setDraft(draft.filter((x) => x !== n))}>
                {t('remove')}
              </button>
            )}
          </li>
        ))}
      </ul>

      {draft && (
        <div className="space-y-3">
          <div className="flex gap-2">
            <input
              className={input}
              placeholder={t('192.168.1.0/24 or 10.8.0.5 (space or comma between several)')}
              value={add}
              onChange={(e) => setAdd(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addEntries()}
            />
            <button className={btn} disabled={locked || !add.trim()} onClick={addEntries}>
              {t('Add')}
            </button>
          </div>
          <p className="text-xs text-slate-500">{t('A single address counts as one device. Your own address must stay in the list, otherwise Sharvara refuses the change.')}</p>
          <div className="flex gap-2">
            <button className={btnPrimary} disabled={locked || !!same || draft.length === 0} onClick={() => void apply()}>
              {t('Apply')}
            </button>
            <button className={btn} disabled={locked} onClick={() => setDraft([...data.defaults])}>
              {t('Default')}
            </button>
            <button className={btn} disabled={locked} onClick={() => { setDraft(null); setAdd(''); }}>
              {t('Cancel')}
            </button>
          </div>
          {prompt}
        </div>
      )}
      {!draft && (
        <p className="text-xs text-slate-500">
          {tx('Who may reach which service, and your own rules, are set on the {page} page.', { page: <a className="underline" href="/settings/firewall/">{t('Firewall')}</a> })}
        </p>
      )}
      {!draft && isDefault && <p className="text-xs text-slate-500">{t('These are the default ranges for home networks.')}</p>}
    </section>
  );
}
