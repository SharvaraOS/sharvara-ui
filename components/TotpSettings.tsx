// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { CheckCircle2, KeyRound, Loader2, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { t } from '@/lib/i18n';

type TotpUIState =
  | { kind: 'idle' }
  | { kind: 'enroll_password' }
  | { kind: 'enroll_code'; secret: string; otpauthUrl: string }
  | { kind: 'disable_password' };

/**
 * Self-service 2FA management — any authenticated
 * user may enroll; the admin-role "required" enforcement happens
 * server-side on the admin-channel routes, not here. Both enroll and
 * disable require the CURRENT password fresh (not the 15-minute
 * reconfirm window auth/reconfirm uses) — session-cookie possession alone
 * must not be enough to establish or remove a second factor.
 */
export function TotpSettings() {
  const { user, refreshUser } = useAuth();
  const [ui, setUI] = useState<TotpUIState>({ kind: 'idle' });

  if (ui.kind === 'idle') {
    return (
      <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-medium text-slate-300">
          <ShieldCheck size={15} className="text-cyan-400" />
          {t('Two-step verification (TOTP)')}
        </h2>
        <p className="mb-4 text-sm text-slate-500">
          {user?.totp_enabled
            ? t('On — when signing in a code is asked in addition to your password.')
            : t('Not turned on yet.')}
        </p>
        <button
          onClick={() => setUI(user?.totp_enabled ? { kind: 'disable_password' } : { kind: 'enroll_password' })}
          className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800"
        >
          {user?.totp_enabled ? t('Turn off') : t('Turn on')}
        </button>
      </section>
    );
  }

  if (ui.kind === 'enroll_password') {
    return (
      <PasswordStep
        title={t('Turn on two-step verification')}
        submitLabel={t('Continue')}
        onCancel={() => setUI({ kind: 'idle' })}
        onSubmit={async (password) => {
          const res = await api.enrollTotp(password);
          setUI({ kind: 'enroll_code', secret: res.secret, otpauthUrl: res.otpauth_url });
        }}
      />
    );
  }

  if (ui.kind === 'enroll_code') {
    return (
      <EnrollCodeStep
        secret={ui.secret}
        otpauthUrl={ui.otpauthUrl}
        onCancel={() => setUI({ kind: 'idle' })}
        onEnrolled={async () => {
          await refreshUser();
          setUI({ kind: 'idle' });
        }}
      />
    );
  }

  // ui.kind === 'disable_password'
  return (
    <PasswordStep
      title={t('Turn off two-step verification')}
      submitLabel={t('Turn off')}
      onCancel={() => setUI({ kind: 'idle' })}
      onSubmit={async (password) => {
        await api.disableTotp(password);
        await refreshUser();
        setUI({ kind: 'idle' });
      }}
    />
  );
}

function PasswordStep({
  title,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  title: string;
  submitLabel: string;
  onSubmit: (password: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await onSubmit(password);
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) setError(err.detail ?? err.code);
      else setError(err instanceof ApiError ? t('Incorrect password.') : t('Unknown error.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-medium text-slate-300">
        <KeyRound size={15} className="text-cyan-400" />
        {title}
      </h2>
      <form onSubmit={handleSubmit}>
        <input
          type="password"
          autoFocus
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          placeholder={t('Current password')}
          className="mb-3 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none ring-cyan-500/50 placeholder:text-slate-600 focus:border-cyan-500 focus:ring-2"
        />
        {error && <p className="mb-3 text-sm text-red-300">{error}</p>}
        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={submitting}
            className="flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting && <Loader2 size={14} className="animate-spin" />}
            {submitLabel}
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
          >
            {t('Cancel')}
          </button>
        </div>
      </form>
    </section>
  );
}

function EnrollCodeStep({
  secret,
  otpauthUrl,
  onEnrolled,
  onCancel,
}: {
  secret: string;
  otpauthUrl: string;
  onEnrolled: () => Promise<void>;
  onCancel: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (canvasRef.current) {
      QRCode.toCanvas(canvasRef.current, otpauthUrl, { width: 176, margin: 1 }).catch(() => {
        // Non-fatal — the secret below still works for manual entry.
      });
    }
  }, [otpauthUrl]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await api.confirmTotp(code);
      await onEnrolled();
    } catch {
      setError(t('Invalid code — try again.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-medium text-slate-300">
        <CheckCircle2 size={15} className="text-cyan-400" />
        {t('Scan the QR code')}
      </h2>
      <div className="mb-4 flex flex-col items-center gap-3">
        <canvas ref={canvasRef} className="rounded-lg bg-white p-2" />
        <p className="text-center text-xs text-slate-500">
          {t('Or enter manually:')}{' '}
          <code className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-slate-300">{secret}</code>
        </p>
      </div>
      <form onSubmit={handleSubmit}>
        <input
          inputMode="numeric"
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value)}
          required
          maxLength={6}
          placeholder="000000"
          className="mb-3 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-center font-mono text-lg tracking-[0.3em] text-slate-100 outline-none ring-cyan-500/50 placeholder:text-slate-600 focus:border-cyan-500 focus:ring-2"
        />
        {error && <p className="mb-3 text-sm text-red-300">{error}</p>}
        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={submitting}
            className="flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting && <Loader2 size={14} className="animate-spin" />}
            {t('Confirm and turn on')}
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
          >
            {t('Cancel')}
          </button>
        </div>
      </form>
    </section>
  );
}
