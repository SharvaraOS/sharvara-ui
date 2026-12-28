// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';

/** How long the result of a change that was rolled back or failed stays on the page. After that it is old news. */
export const RESULT_SHOW_SECONDS = 600;

const STORE = 'sharvara.apply-dismissed.';

interface ApplyLike {
  state: string;
  message?: string;
  finished?: number;
}

/**
 * The result of the last change that went through a confirmation (allowed networks, network, domain). The helper leaves its status
 * behind until the next change, so showing it every time would greet you with last week's rollback. It is shown for ten minutes after
 * it ended, and "close" is remembered in the browser, not just for this page load.
 */
export function useApplyResult(kind: string, apply: ApplyLike, now: number): { show: boolean; dismiss: () => void } {
  const key = `${apply.finished ?? 0}|${apply.message ?? ''}`;
  const [dismissed, setDismissed] = useState<string>(() => {
    try {
      return window.localStorage.getItem(STORE + kind) ?? '';
    } catch {
      return '';
    }
  });
  const ended = apply.state === 'reverted' || apply.state === 'failed';
  const fresh = !apply.finished || now - apply.finished <= RESULT_SHOW_SECONDS;
  return {
    show: ended && fresh && dismissed !== key,
    dismiss: () => {
      setDismissed(key);
      try {
        window.localStorage.setItem(STORE + kind, key);
      } catch {
        /* a browser that cannot store only brings the message back on the next load */
      }
    },
  };
}
