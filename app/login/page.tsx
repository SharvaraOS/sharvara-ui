// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { HardDrive, Loader2, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { ApiError } from '@/lib/api';
import { LangSwitch } from '@/components/LangSwitch';
import { t } from '@/lib/i18n';

export default function LoginPage() {
  const { user, loading, login, verifyTotp } = useAuth();
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  // A TOTP-enabled account's password step doesn't issue a
  // session — it hands back a pending_token that the code step exchanges
  // for one. `pendingToken !== null` is what switches the form to the
  // code-entry step below.
  const [pendingToken, setPendingToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!loading && user) {
      router.replace('/');
    }
  }, [loading, user, router]);

  async function handlePasswordSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result = await login(username, password);
      if (result.totpRequired) {
        setPendingToken(result.pendingToken);
      } else {
        router.replace('/');
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        setError(t('Too many failed attempts — try again in a few minutes.'));
      } else if (err instanceof ApiError) {
        setError(t('Invalid username or password.'));
      } else {
        setError(t('Cannot connect to the backend.'));
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCodeSubmit(e: FormEvent) {
    e.preventDefault();
    if (!pendingToken) return;
    setError(null);
    setSubmitting(true);
    try {
      await verifyTotp(pendingToken, code);
      router.replace('/');
    } catch (err) {
      // slowed down: the sign-in stays open, the code can be tried again after the wait
      if (err instanceof ApiError && err.status === 429) {
        setError(t('Too many failed attempts — try again in a few minutes.'));
        setCode('');
        return;
      }
      // A wrong OR expired code both land here (backend returns the same
      // totp_invalid either way) — and the pending token is one-time-use
      // regardless, so a failed attempt always needs a fresh
      // login, not just a retyped code.
      setError(t('Invalid or expired code — sign in again.'));
      setPendingToken(null);
      setPassword('');
      setCode('');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center bg-slate-950 px-4">
      <LangSwitch className="absolute right-4 top-4" />
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center gap-2">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-cyan-500/10 text-cyan-400 ring-1 ring-cyan-500/30">
            <HardDrive size={26} />
          </div>
          <h1 className="text-lg font-semibold text-slate-100">Sharvara NAS OS</h1>
          <p className="text-sm text-slate-500">{t('Sign in to manage the dashboard')}</p>
        </div>

        {pendingToken === null ? (
          <form
            onSubmit={handlePasswordSubmit}
            className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 shadow-xl shadow-black/20"
          >
            <div className="mb-4">
              <label htmlFor="username" className="mb-1.5 block text-xs font-medium text-slate-400">
                {t('Username')}
              </label>
              <input
                id="username"
                name="username"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none ring-cyan-500/50 placeholder:text-slate-600 focus:border-cyan-500 focus:ring-2"
              />
            </div>
            <div className="mb-5">
              <label htmlFor="password" className="mb-1.5 block text-xs font-medium text-slate-400">
                {t('Password')}
              </label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none ring-cyan-500/50 placeholder:text-slate-600 focus:border-cyan-500 focus:ring-2"
              />
            </div>

            {error && (
              <p className="mb-4 rounded-lg border border-red-900/50 bg-red-950/40 px-3 py-2 text-sm text-red-300">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-sm font-medium text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting && <Loader2 size={16} className="animate-spin" />}
              {t('Sign in')}
            </button>
          </form>
        ) : (
          <form
            onSubmit={handleCodeSubmit}
            className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 shadow-xl shadow-black/20"
          >
            <div className="mb-4 flex items-center gap-2 text-sm text-slate-300">
              <ShieldCheck size={16} className="text-cyan-400" />
              {t('Enter the 6-digit code from your authenticator app.')}
            </div>
            <div className="mb-5">
              <label htmlFor="code" className="mb-1.5 block text-xs font-medium text-slate-400">
                {t('Verification code')}
              </label>
              <input
                id="code"
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-center font-mono text-lg tracking-[0.3em] text-slate-100 outline-none ring-cyan-500/50 placeholder:text-slate-600 focus:border-cyan-500 focus:ring-2"
                placeholder="000000"
                maxLength={6}
              />
            </div>

            {error && (
              <p className="mb-4 rounded-lg border border-red-900/50 bg-red-950/40 px-3 py-2 text-sm text-red-300">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-sm font-medium text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting && <Loader2 size={16} className="animate-spin" />}
              {t('Confirm')}
            </button>
            <button
              type="button"
              onClick={() => {
                setPendingToken(null);
                setPassword('');
                setCode('');
                setError(null);
              }}
              className="mt-3 w-full text-center text-xs text-slate-500 hover:text-slate-300"
            >
              {t('Back to sign in')}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
