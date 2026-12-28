// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';
import { ApiError } from '@/lib/api';
import { Preview } from '@/lib/types';

import { t } from '@/lib/i18n';

function isPreview(x: unknown): x is Preview {
  return typeof x === 'object' && x !== null && 'token' in x && 'expires_at' in x && 'description' in x;
}

export type ConfirmState<TResp> =
  | { kind: 'idle' }
  | { kind: 'previewing' }
  | { kind: 'preview'; preview: Preview }
  | { kind: 'confirming' }
  // The CONFIRM step (never the harmless preview) additionally requires
  // the session's password to have been confirmed within the last 15
  // minutes — this state holds onto the SAME preview
  // (same token, same params) so confirming the password can retry the
  // exact same confirm call, not restart from a fresh preview.
  | { kind: 'needs_reconfirm'; preview: Preview }
  | { kind: 'done'; response: TResp }
  | { kind: 'error'; message: string };

/**
 * Drives one confirm-token destructive action end to end:
 * dry-run preview -> user reviews description/impact -> confirm
 * (resending the SAME params plus the preview's token) -> possibly a
 * password-reconfirmation detour -> the real result.
 *
 * `call` is the one op-specific API function (e.g. api.formatDisk bound
 * to its params), always shaped `(dryRun, confirmToken?) => Promise<Preview | TResp>`
 * — the backend returns a Preview for dry_run:true and the op's own
 * response type for the confirmed call; isPreview() tells them apart at
 * runtime since TS can't from the response alone.
 */
export function useConfirmAction<TResp>(call: (dryRun: boolean, confirmToken?: string) => Promise<Preview | TResp>) {
  const [state, setState] = useState<ConfirmState<TResp>>({ kind: 'idle' });

  function errorMessage(err: unknown): string {
    if (err instanceof ApiError) return err.detail || err.code;
    return err instanceof Error ? err.message : t('Unknown error');
  }

  async function preview() {
    setState({ kind: 'previewing' });
    try {
      const res = await call(true);
      if (isPreview(res)) {
        setState({ kind: 'preview', preview: res });
      } else {
        // Shouldn't happen for a dry_run request, but don't strand the UI.
        setState({ kind: 'done', response: res });
      }
    } catch (err) {
      setState({ kind: 'error', message: errorMessage(err) });
    }
  }

  async function confirm(p: Preview) {
    setState({ kind: 'confirming' });
    try {
      const res = await call(false, p.token);
      if (isPreview(res)) {
        setState({ kind: 'error', message: t('Unexpected answer from the server (do a preview again).') });
      } else {
        setState({ kind: 'done', response: res });
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'password_reconfirmation_required') {
        setState({ kind: 'needs_reconfirm', preview: p });
      } else {
        setState({ kind: 'error', message: errorMessage(err) });
      }
    }
  }

  function reset() {
    setState({ kind: 'idle' });
  }

  return { state, preview, confirm, reset };
}
