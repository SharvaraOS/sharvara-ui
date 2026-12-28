// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { t, tp } from '@/lib/i18n';
import { AccessStatus } from '@/lib/types';

const btnPrimary = 'rounded-lg bg-cyan-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-40';
const btn = 'rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40';
const input = 'mt-1 w-32 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-sm text-slate-100 outline-none focus:border-cyan-500';

// Same bounds as internal/access; the backend decides for real.
const IDLE = { min: 15, max: 1440 };
const ABS = { min: 1, max: 72 };

function errText(e: unknown): string {
  return e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error');
}

function human(minutes: number): string {
  if (minutes < 60) return t('{n} minutes', { n: minutes });
  const h = minutes / 60;
  return Number.isInteger(h) ? t('{n} hours', { n: h }) : t('{n} minutes', { n: minutes });
}

export function AccessSettings() {
  const [data, setData] = useState<AccessStatus | null>(null);
  const [error, setError] = useState('');
  const [idle, setIdle] = useState('');
  const [abs, setAbs] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  function load(d: AccessStatus) {
    setData(d);
    setIdle(String(d.idle_minutes));
    setAbs(String(d.absolute_hours));
  }

  useEffect(() => {
    api.getAccess().then(load, (e) => setError(errText(e)));
  }, []);

  if (error) return <p className="text-sm text-red-400">{t('Cannot fetch the settings: {message}', { message: error })}</p>;
  if (!data) return <p className="text-sm text-slate-500">{t('Loading…')}</p>;

  const i = Number(idle);
  const a = Number(abs);
  let bad = '';
  if (!Number.isInteger(i) || i < IDLE.min || i > IDLE.max) bad = t('Inactivity: {min} to {max} minutes.', { min: IDLE.min, max: IDLE.max });
  else if (!Number.isInteger(a) || a < ABS.min || a > ABS.max) bad = t('Maximum duration: {min} to {max} hours.', { min: ABS.min, max: ABS.max });
  else if (i > a * 60) bad = t('The inactivity time must not be longer than the maximum duration.');
  const changed = i !== data.idle_minutes || a !== data.absolute_hours;

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      load(await api.saveAccess({ idle_minutes: i, absolute_hours: a }));
      setMsg({ ok: true, text: t('Saved. The new duration applies at once, also for sessions that are already running.') });
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-lg font-semibold text-slate-100">
          <Lock size={18} /> {t('Access')}
        </h1>
        <p className="mt-1 text-sm text-slate-500">{t('How long a login session of the dashboard keeps working.')}</p>
      </div>

      {data.config_warn && (
        <p className="rounded-lg border border-amber-700/50 bg-amber-950/30 px-3 py-2 text-sm text-amber-300">
          {t('The settings file is unusable ({reason}). Until you save again the default values apply.', { reason: data.config_warn })}
        </p>
      )}

      <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/50 p-4">
        <h2 className="text-sm font-medium text-slate-200">{t('Session duration')}</h2>
        <label className="block text-sm text-slate-400">
          {t('Sign out after inactivity (minutes)')}
          <input className={input} inputMode="numeric" value={idle} onChange={(e) => setIdle(e.target.value)} />
          <span className="mt-1 block text-xs text-slate-500">
            {t('{min} to {max}. Now: {now}. Default: {default}.', { min: IDLE.min, max: IDLE.max, now: human(data.idle_minutes), default: human(data.defaults.idle_minutes) })}
          </span>
        </label>
        <label className="block text-sm text-slate-400">
          {t('Maximum duration of a session (hours)')}
          <input className={input} inputMode="numeric" value={abs} onChange={(e) => setAbs(e.target.value)} />
          <span className="mt-1 block text-xs text-slate-500">
            {t('{min} to {max}, regardless of activity. Now: {now} hours. Default: {default} hours.', { min: ABS.min, max: ABS.max, now: data.absolute_hours, default: data.defaults.absolute_hours })}
          </span>
        </label>
        <p className="text-xs text-slate-500">
          {t('A shorter duration also applies to whoever is logged in now: whoever has been inactive for longer must log in again on the next click. That includes yourself.')}
        </p>
        {bad && changed && <p className="text-sm text-red-400">{bad}</p>}
        {msg && <p className={`text-sm ${msg.ok ? 'text-emerald-400' : 'text-red-400'}`}>{msg.text}</p>}
        <div className="flex gap-2">
          <button className={btnPrimary} disabled={busy || !changed || !!bad} onClick={save}>
            {t('Save')}
          </button>
          <button
            className={btn}
            disabled={busy}
            onClick={() => {
              setIdle(String(data.defaults.idle_minutes));
              setAbs(String(data.defaults.absolute_hours));
            }}
          >
            {t('Default')}
          </button>
        </div>
      </section>
    </div>
  );
}
