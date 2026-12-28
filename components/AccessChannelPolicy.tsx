// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { adminChannelURL, isAdminChannel } from '@/lib/adminChannel';
import { Help } from '@/components/Help';
import { t } from '@/lib/i18n';

const btnPrimary = 'rounded-lg bg-cyan-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-40';
const btn = 'rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40';
const input = 'mt-1 w-64 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 outline-none focus:border-cyan-500';

function errText(e: unknown): string {
  return e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error');
}

/**
 * Whether admin functions need a client certificate (opt-in hardening).
 * Off (default): password + TOTP on the normal port is enough. On: only via
 * :9787 with a valid certificate. Turning it ON must happen from :9787 (proves
 * the certificate works, so nobody locks themselves out); turning it OFF asks
 * for the password again.
 */
export function AccessChannelPolicy() {
  const [on, setOn] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [onAdmin, setOnAdmin] = useState(false);

  useEffect(() => {
    setOnAdmin(isAdminChannel());
    // What the server actually enforces, not the file state of agentd.
    api.getChannelPolicy().then(
      (d) => {
        setOn(d.require_client_cert);
        if (d.on_admin_channel) setOnAdmin(true);
      },
      (e) => setError(errText(e)),
    );
  }, []);

  if (error) return <p className="text-sm text-red-400">{t('Cannot fetch the channel policy: {message}', { message: error })}</p>;
  if (on === null) return <p className="text-sm text-slate-500">{t('Loading…')}</p>;

  async function change(next: boolean, pw?: string) {
    setBusy(true);
    setMsg(null);
    try {
      const d = await api.setChannelPolicy(next, pw);
      setOn(d.require_client_cert);
      setConfirmOff(false);
      setPassword('');
      setMsg({
        ok: true,
        text: d.require_client_cert
          ? t('On. Admin functions now only work via port 9787 with a client certificate.')
          : t('Off. Admin functions also work via the normal port, with password and TOTP.'),
      });
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/50 p-4">
      <h2 className="flex items-center gap-2 text-sm font-medium text-slate-200">
        <ShieldCheck size={15} className="text-cyan-400" /> {t('Client certificate for administration')}
      </h2>
      <p className="text-sm text-slate-400">
        {t('Now:')} <span className={on ? 'text-emerald-400' : 'text-amber-300'}>{on ? t('required') : t('not required')}</span>.
        {on
          ? ` ${t('Admin functions only work via port 9787 with a valid client certificate, on top of password and TOTP.')}`
          : ` ${t('Admin functions work via the normal port of the dashboard with password and TOTP. TOTP always stays required for admin.')}`}
      </p>
      <Help className="text-xs text-slate-500">
        {t('Requiring it is an extra hardening: whoever reaches the network then also needs a certificate. Port 9787 always asks for a client certificate, even if this is off.')}
      </Help>

      {msg && <p className={`text-sm ${msg.ok ? 'text-emerald-400' : 'text-red-400'}`}>{msg.text}</p>}

      {!on && !onAdmin && (
        <p className="text-sm text-slate-400">
          {t('Turning it on is only possible from the secured channel, so it is certain that your certificate works:')}{' '}
          <code className="rounded bg-slate-800 px-1 py-0.5 text-xs">{adminChannelURL('/settings/access/')}</code>
        </p>
      )}

      {!on && onAdmin && (
        <button className={btnPrimary} disabled={busy} onClick={() => change(true)}>
          {t('Require client certificate')}
        </button>
      )}

      {on && !confirmOff && (
        <button className={btn} disabled={busy} onClick={() => setConfirmOff(true)}>
          {t('No longer require…')}
        </button>
      )}

      {on && confirmOff && (
        <div className="space-y-2">
          <label className="block text-sm text-slate-400">
            {t('Confirm with your password')}
            <input className={input} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <div className="flex gap-2">
            <button className={btnPrimary} disabled={busy || !password} onClick={() => change(false, password)}>
              {t('No longer require')}
            </button>
            <button
              className={btn}
              disabled={busy}
              onClick={() => {
                setConfirmOff(false);
                setPassword('');
              }}
            >
              {t('Cancel')}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
