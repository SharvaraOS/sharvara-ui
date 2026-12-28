// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import Link from 'next/link';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { adminChannelURL, useAdminAccess } from '@/lib/adminChannel';
import { t } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';

/**
 * Wraps an admin page: when a client certificate is required for admin
 * (Instellingen -> Toegang, opt-in) it shows a "switch to the admin channel"
 * message instead of the real form unless served from :9787; otherwise the page
 * works on the normal port too (password + TOTP). This is a UX
 * convenience only — the backend enforces the real gate
 * (requireAdminChannel + requireRole(admin) + requireTOTPEnabled) on
 * every request regardless, so this component being bypassed somehow
 * would just mean the user sees a 403 instead of this friendlier message,
 * not an actual security gap.
 */
export function AdminChannelGate({ children }: { children: React.ReactNode }) {
  const access = useAdminAccess();
  const { user } = useAuth();

  if (access === 'loading') return null;

  // Admin functions require TOTP. Without TOTP every call would
  // return a bare 403; better to point the way straight away.
  if (access === 'allowed' && user?.role === 'admin' && user.totp_enabled === false) {
    return (
      <div className="rounded-2xl border border-amber-900/40 bg-amber-950/20 p-6">
        <h2 className="mb-2 flex items-center gap-2 text-sm font-medium text-amber-300">
          <ShieldAlert size={16} />
          {t('Turn on TOTP first')}
        </h2>
        <p className="text-sm text-amber-200/80">
          {tx('Admin functions require two-step verification for the admin account. Turn on TOTP via {link} and come back here.', {
            link: (
              <Link href="/settings/" className="underline">
                {t('Settings → Account')}
              </Link>
            ),
          })}
        </p>
      </div>
    );
  }

  if (access === 'needs-admin-channel') {
    return (
      <div className="rounded-2xl border border-amber-900/40 bg-amber-950/20 p-6">
        <h2 className="mb-2 flex items-center gap-2 text-sm font-medium text-amber-300">
          <ShieldAlert size={16} />
          {t('Admin channel required')}
        </h2>
        <p className="text-sm text-amber-200/80">
          {tx('A client certificate is required for administration (Settings → Access). This page therefore only works through the separate mTLS-protected admin channel on port 9787. Open {url} in a browser with an installed client certificate.', {
            url: <code className="rounded bg-slate-800 px-1 py-0.5 text-xs">{adminChannelURL('/admin/')}</code>,
          })}
        </p>
      </div>
    );
  }

  return <>{children}</>;
}
