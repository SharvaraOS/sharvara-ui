// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useState } from 'react';
import { getChannelPolicy } from '@/lib/api';

// Admin pages work on the normal port too, UNLESS Instellingen -> Toegang
// requires a client certificate for admin (opt-in). useAdminAccess() below asks
// the backend which applies; the backend enforces it either way.
//
// The admin channel is a SEPARATE port (:9787), not a route — Caddy
// serves the exact same static export on both :443 and :9787, but only
// :9787 requires mTLS and proxies /api/* to the admin-authorized socket
// (the backend enforces this regardless of what the
// frontend does: requireAdminChannel, 403 admin_channel_required). This
// check exists purely so the UI can show a clear "you're on the wrong
// port" message instead of letting someone fill out a destructive form
// that's guaranteed to fail on submit.
const ADMIN_PORT = '9787';

export function isAdminChannel(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.port === ADMIN_PORT;
}

/** Same as isAdminChannel(), but safe to call during SSR/first render
 * (returns false until mounted, then the real value) — avoids a
 * hydration mismatch since window.location isn't available server-side. */
export function useIsAdminChannel(): boolean {
  const [onAdminChannel, setOnAdminChannel] = useState(false);
  useEffect(() => {
    setOnAdminChannel(isAdminChannel());
    // The server knows which channel the request came in on. The port number is
    // only a guess: behind a port mapping (NAT, reverse proxy) :9787 can be
    // reached as another port.
    let live = true;
    getChannelPolicy().then(
      (p) => live && p.on_admin_channel && setOnAdminChannel(true),
      () => {},
    );
    return () => {
      live = false;
    };
  }, []);
  return onAdminChannel;
}

export function adminChannelURL(path: string): string {
  if (typeof window === 'undefined') return path;
  return `${window.location.protocol}//${window.location.hostname}:${ADMIN_PORT}${path}`;
}

export type AdminAccess = 'loading' | 'allowed' | 'needs-admin-channel';

/** Whether admin pages may be used from this origin. On :9787 always; elsewhere
 * only while the client-certificate requirement is off. If the policy cannot be
 * read we fall back to the safe message instead of showing a form that may fail. */
export function useAdminAccess(): AdminAccess {
  const [state, setState] = useState<AdminAccess>('loading');
  useEffect(() => {
    if (isAdminChannel()) {
      setState('allowed');
      return;
    }
    let live = true;
    getChannelPolicy().then(
      (p) => live && setState(p.on_admin_channel || !p.require_client_cert ? 'allowed' : 'needs-admin-channel'),
      () => live && setState('needs-admin-channel'),
    );
    return () => {
      live = false;
    };
  }, []);
  return state;
}
