// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { FormEvent, useState } from 'react';
import { Lock } from 'lucide-react';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { t } from '@/lib/i18n';

const input = 'mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 outline-none focus:border-cyan-500 disabled:opacity-50';
const btn = 'rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40';

/** Change your own password. Works on both channels; other sessions are logged out. */
export function PasswordSettings() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const tooShort = next.length > 0 && next.length < 12;
  const mismatch = repeat.length > 0 && repeat !== next;
  const canSave = !busy && current !== '' && next.length >= 12 && next === repeat;

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await api.changeOwnPassword(current, next);
      setCurrent('');
      setNext('');
      setRepeat('');
      setMsg({ ok: true, text: t('Password changed. Your other sessions have been logged out.') });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiError ? (err.detail ?? err.code) : t('Unknown error') });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
      <h2 className="mb-4 flex items-center gap-2 text-sm font-medium text-slate-300">
        <Lock size={15} className="text-cyan-400" />
        {t('Change password')}
      </h2>
      <form onSubmit={save} className="space-y-3">
        <div>
          <label htmlFor="pw-current" className="text-xs text-slate-500">{t('Current password')}</label>
          <input id="pw-current" type="password" autoComplete="current-password" className={input} value={current} onChange={(e) => setCurrent(e.target.value)} />
        </div>
        <div>
          <label htmlFor="pw-new" className="text-xs text-slate-500">{t('New password')}</label>
          <input id="pw-new" type="password" autoComplete="new-password" className={input} value={next} onChange={(e) => setNext(e.target.value)} />
          <p className={`mt-1 text-xs ${tooShort ? 'text-red-400' : 'text-slate-500'}`}>{t('At least 12 characters.')}</p>
        </div>
        <div>
          <label htmlFor="pw-repeat" className="text-xs text-slate-500">{t('Repeat new password')}</label>
          <input id="pw-repeat" type="password" autoComplete="new-password" className={input} value={repeat} onChange={(e) => setRepeat(e.target.value)} />
          {mismatch && <p className="mt-1 text-xs text-red-400">{t('The passwords are not equal.')}</p>}
        </div>
        <button type="submit" className={btn} disabled={!canSave}>{busy ? '…' : t('Change password')}</button>
      </form>
      {msg && <p className={`mt-3 text-sm ${msg.ok ? 'text-emerald-400' : 'text-red-400'}`}>{msg.text}</p>}
    </section>
  );
}
