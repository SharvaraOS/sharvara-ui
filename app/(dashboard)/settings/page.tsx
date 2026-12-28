// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { KeyRound, LogOut, ShieldAlert } from 'lucide-react';
import { adminChannelURL, useAdminAccess } from '@/lib/adminChannel';
import { PasswordSettings } from '@/components/PasswordSettings';
import { TotpSettings } from '@/components/TotpSettings';
import { useAuth } from '@/hooks/useAuth';
import { t } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';

export default function SettingsPage() {
  const { user, logout } = useAuth();
  const adminAccess = useAdminAccess();

  return (
    <div className="max-w-3xl space-y-6">
      <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
        <h2 className="mb-4 flex items-center gap-2 text-sm font-medium text-slate-300">
          <KeyRound size={15} className="text-cyan-400" />
          {t('Account')}
        </h2>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between">
            <dt className="text-slate-500">{t('Username')}</dt>
            <dd className="text-slate-200">{user?.username}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-500">{t('Role')}</dt>
            <dd className="capitalize text-slate-200">{user?.role}</dd>
          </div>
        </dl>
        <button
          onClick={() => void logout()}
          className="mt-4 flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800 hover:text-red-400"
        >
          <LogOut size={14} />
          {t('Log out')}
        </button>
      </section>

      <PasswordSettings />

      <TotpSettings />

      {adminAccess === 'needs-admin-channel' && (
      <section className="rounded-2xl border border-amber-900/40 bg-amber-950/20 p-5">
        <h2 className="mb-2 flex items-center gap-2 text-sm font-medium text-amber-300">
          <ShieldAlert size={15} />
          {t('Administration settings')}
        </h2>
        <p className="text-sm text-amber-200/80">
          {t('A client certificate is required for administration (Settings → Access). Destructive operations (formatting, driver switch, user management) therefore go through the separate mTLS-protected admin channel on port 9787, not through this dashboard.')}
          {user?.role === 'admin' ? (
            <>
              {' '}
              {tx('Open {url} in a browser with an installed client certificate, or use the {admin} link in the menu if you are already on that channel.', {
                url: <code className="rounded bg-slate-800 px-1 py-0.5 text-xs">{adminChannelURL('/admin/')}</code>,
                admin: <span className="font-medium">Admin</span>,
              })}
            </>
          ) : (
            ` ${t('Requires the role "admin".')}`
          )}
        </p>
      </section>
      )}
    </div>
  );
}
