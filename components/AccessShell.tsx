// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { SquareTerminal } from 'lucide-react';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { t } from '@/lib/i18n';
import { ShellStatus } from '@/lib/types';

function errText(e: unknown): string {
  return e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error');
}

function Switch({ on, label, disabled, onChange }: { on: boolean; label: string; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${on ? 'bg-emerald-500' : 'bg-slate-700'}`}
    >
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${on ? 'left-[22px]' : 'left-0.5'}`} />
    </button>
  );
}

const IDLE_CHOICES = [5, 15, 30, 60, 120];

/** Web terminal: off by default; logging in happens in the terminal itself with a Linux account. */
export function AccessShell() {
  const [data, setData] = useState<ShellStatus | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    api.getShell().then(setData, (e) => setError(errText(e)));
  }, []);

  if (error) return <p className="text-sm text-red-400">{t('Cannot fetch the settings: {message}', { message: error })}</p>;
  if (!data) return <p className="text-sm text-slate-500">{t('Loading…')}</p>;
  const d = data;

  async function save(enabled: boolean, idle: number, ok: string) {
    setBusy(true);
    setMsg(null);
    try {
      setData(await api.saveShell({ enabled, idle_minutes: idle }));
      setMsg({ ok: true, text: ok });
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  const choices = IDLE_CHOICES.includes(d.idle_minutes) ? IDLE_CHOICES : [...IDLE_CHOICES, d.idle_minutes].sort((a, b) => a - b);

  return (
    <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/50 p-4">
      <h2 className="flex items-center gap-2 text-sm font-medium text-slate-200">
        <SquareTerminal size={15} /> {t('Web terminal')}
        <span className={`rounded-full px-2 py-0.5 text-xs font-normal ${d.enabled ? 'bg-emerald-500/10 text-emerald-400' : 'bg-slate-800 text-slate-400'}`}>{d.enabled ? t('on') : t('off')}</span>
      </h2>
      <p className="text-xs text-slate-500">
        {t('A terminal in the browser. It asks for the user name and password of a Linux account, so a dashboard login alone gives no shell. If the client certificate is required for admin, it only works on the admin channel. Use sudo for root rights.')}
      </p>

      {!d.installed ? (
        <p className="text-sm text-amber-300">{t('The web terminal is not installed on this system.')}</p>
      ) : (
        <>
          <div className="flex items-center justify-between gap-4">
            <span className="text-sm text-slate-300">{t('Web terminal')}</span>
            <Switch on={d.enabled} label={d.enabled ? t('Turn the web terminal off') : t('Turn the web terminal on')} disabled={busy} onChange={(v) => void save(v, d.idle_minutes, v ? t('The web terminal is on.') : t('The web terminal is off.'))} />
          </div>
          <label className="flex items-center justify-between gap-4 text-sm text-slate-300">
            <span>
              {t('Close an idle terminal after')}
              <span className="block text-xs text-slate-500">{t('A terminal that nobody types in or reads from is closed. Longest session: 12 hours; at most {n} at a time.', { n: d.max_sessions })}</span>
            </span>
            <select
              className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm text-slate-100"
              value={d.idle_minutes}
              disabled={busy}
              onChange={(e) => void save(d.enabled, Number(e.target.value), t('Saved.'))}
            >
              {choices.map((m) => (
                <option key={m} value={m}>{t('{n} minutes', { n: m })}</option>
              ))}
            </select>
          </label>
          <p className="text-xs text-slate-500">
            {d.accounts.length === 0
              ? t('No Linux account can log in yet. Make one in the first-boot wizard, or with useradd.')
              : t('Accounts that can log in: {names}', { names: d.accounts.join(', ') })}
          </p>
          <p className="text-xs text-slate-500">{t('Logged: when a terminal opens and closes, and why. Never what you type or see.')}</p>
          {d.enabled && (
            <Link href="/shell/" className="inline-block rounded-lg bg-cyan-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-cyan-500">
              {t('Open the terminal')}
            </Link>
          )}
        </>
      )}
      {msg && <p className={`text-sm ${msg.ok ? 'text-emerald-400' : 'text-red-400'}`}>{msg.text}</p>}
    </section>
  );
}
