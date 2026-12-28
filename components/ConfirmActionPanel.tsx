// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { FormEvent, useState } from 'react';
import { AlertTriangle, CheckCircle2, KeyRound, Loader2 } from 'lucide-react';
import { reconfirmPassword } from '@/lib/api';
import { ApiError } from '@/lib/api';
import { t } from '@/lib/i18n';
import { Preview } from '@/lib/types';
import { ConfirmState } from '@/hooks/useConfirmAction';

interface ConfirmActionPanelProps<TResp> {
  state: ConfirmState<TResp>;
  onConfirm: (preview: Preview) => void;
  onReset: () => void;
  confirmButtonLabel: string;
  renderResult?: (response: TResp) => React.ReactNode;
  /** Extra content between the impact list and the buttons (for example a field where you type a word to confirm). */
  beforeConfirm?: React.ReactNode;
  /** Keeps the confirm button off until the extra confirmation is given. */
  confirmDisabled?: boolean;
}

/**
 * The generic preview/impact/confirm/reconfirm chrome shared by every
 * confirm-token destructive action (disk format, driver-profile switch,
 * ...) — see useConfirmAction for the state machine this renders.
 * Callers own the "start preview" trigger (a form submit, a button with
 * op-specific params) and just render this once `state.kind !== 'idle'`.
 */
export function ConfirmActionPanel<TResp>({
  state,
  onConfirm,
  onReset,
  confirmButtonLabel,
  renderResult,
  beforeConfirm,
  confirmDisabled,
}: ConfirmActionPanelProps<TResp>) {
  if (state.kind === 'idle') return null;

  if (state.kind === 'previewing' || state.kind === 'confirming') {
    return (
      <div className="mt-4 flex items-center gap-2 text-sm text-cyan-400">
        <Loader2 size={15} className="animate-spin" />
        {state.kind === 'previewing' ? t('Fetching preview…') : t('Carrying out…')}
      </div>
    );
  }

  if (state.kind === 'preview') {
    const { preview } = state;
    return (
      <div className="mt-4 rounded-lg border border-amber-900/50 bg-amber-950/20 p-4">
        <h3 className="mb-2 flex items-center gap-2 text-sm font-medium text-amber-300">
          <AlertTriangle size={15} />
          {preview.description}
        </h3>
        {preview.impact.length > 0 && (
          <ul className="mb-3 list-inside list-disc space-y-1 text-sm text-amber-200/80">
            {preview.impact.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        )}
        {beforeConfirm}
        <div className="flex items-center gap-3">
          <button
            onClick={() => onConfirm(preview)}
            disabled={confirmDisabled}
            className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-red-600"
          >
            {confirmButtonLabel}
          </button>
          <button
            onClick={onReset}
            className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
          >
            {t('Cancel')}
          </button>
        </div>
      </div>
    );
  }

  if (state.kind === 'needs_reconfirm') {
    return <ReconfirmPasswordForm preview={state.preview} onConfirm={onConfirm} onCancel={onReset} />;
  }

  if (state.kind === 'done') {
    return (
      <div className="mt-4 rounded-lg border border-emerald-900/50 bg-emerald-950/20 p-4">
        <div className="mb-2 flex items-center gap-2 text-sm font-medium text-emerald-300">
          <CheckCircle2 size={15} />
          {t('Done')}
        </div>
        {renderResult ? renderResult(state.response) : null}
        <button
          onClick={onReset}
          className="mt-3 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
        >
          {t('Close')}
        </button>
      </div>
    );
  }

  // state.kind === 'error'
  return (
    <div className="mt-4 rounded-lg border border-red-900/50 bg-red-950/30 px-4 py-3 text-sm text-red-300">
      {state.message}
      <button
        onClick={onReset}
        className="ml-3 rounded border border-red-800/60 px-2 py-0.5 text-xs text-red-200 hover:bg-red-900/40"
      >
        {t('Try again')}
      </button>
    </div>
  );
}

// The CONFIRM step of a destructive op requires the
// session's password to have been confirmed within the last 15 minutes;
// this is what the backend's 403 password_reconfirmation_required means,
// and re-submitting the SAME preview's confirm() call is what actually
// retries the original action once the password checks out.
function ReconfirmPasswordForm<TResp>({
  preview,
  onConfirm,
  onCancel,
}: {
  preview: Preview;
  onConfirm: (preview: Preview) => void;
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
      await reconfirmPassword(password);
      onConfirm(preview);
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) setError(err.detail ?? err.code);
      else setError(err instanceof ApiError ? t('Incorrect password.') : t('Cannot reconfirm the password.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-4 rounded-lg border border-amber-900/50 bg-amber-950/20 p-4"
    >
      <h3 className="mb-2 flex items-center gap-2 text-sm font-medium text-amber-300">
        <KeyRound size={15} />
        {t('Reconfirm your password')}
      </h3>
      <p className="mb-3 text-sm text-amber-200/80">
        {t('This session confirmed the password more than 15 minutes ago — needed before this destructive action may continue.')}
      </p>
      <input
        type="password"
        autoFocus
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        required
        className="mb-3 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none ring-cyan-500/50 focus:border-cyan-500 focus:ring-2"
        placeholder={t('Password')}
      />
      {error && <p className="mb-3 text-sm text-red-300">{error}</p>}
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={submitting}
          className="flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting && <Loader2 size={14} className="animate-spin" />}
          {t('Confirm and continue')}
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
  );
}
