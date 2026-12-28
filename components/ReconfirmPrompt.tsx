// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { FormEvent, useState } from 'react';
import { KeyRound } from 'lucide-react';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { t } from '@/lib/i18n';

/**
 * For a change that asks for the password when it was confirmed more than 15 minutes ago, and that has no preview step of its
 * own: `guard` runs the change, and when the system asks for the password, `prompt` shows the field and runs the change again.
 */
export function useReconfirm() {
  const [pending, setPending] = useState<(() => Promise<void>) | null>(null);

  async function guard(change: () => Promise<void>) {
    try {
      await change();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'password_reconfirmation_required') {
        setPending(() => change);
        return;
      }
      throw err;
    }
  }

  const prompt = pending ? <ReconfirmPrompt onCancel={() => setPending(null)} onConfirmed={() => { setPending(null); return pending(); }} /> : null;
  return { guard, prompt };
}

function ReconfirmPrompt({ onConfirmed, onCancel }: { onConfirmed: () => Promise<void>; onCancel: () => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api.reconfirmPassword(password);
    } catch (err) {
      setError(err instanceof ApiError && err.status === 429 ? (err.detail ?? err.code) : t('Incorrect password.'));
      setBusy(false);
      return;
    }
    try {
      await onConfirmed();
    } catch (err) {
      setError(err instanceof ApiError ? (err.detail ?? err.code) : t('Unknown error'));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-3 flex flex-wrap items-end gap-2 rounded-lg border border-amber-900/50 bg-amber-950/20 p-3">
      <label className="text-xs text-amber-200">
        <span className="mb-1 flex items-center gap-1"><KeyRound size={12} /> {t('Confirm your password to continue')}</span>
        <input
          type="password"
          autoFocus
          required
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 outline-none focus:border-cyan-500"
        />
      </label>
      <button type="submit" disabled={busy || password === ''} className="rounded-lg bg-cyan-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-cyan-500 disabled:opacity-40">{t('Confirm')}</button>
      <button type="button" onClick={onCancel} className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800">{t('Cancel')}</button>
      {error && <p className="w-full text-xs text-red-300">{error}</p>}
    </form>
  );
}
