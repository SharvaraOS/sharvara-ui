// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import Link from 'next/link';
import { HardDriveIcon, ShieldAlert, Users2 } from 'lucide-react';
import { AdminChannelGate } from '@/components/AdminChannelGate';
import { useAuth } from '@/hooks/useAuth';
import { L, t } from '@/lib/i18n';

const ADMIN_PAGES = [
  {
    href: '/admin/disks/',
    icon: HardDriveIcon,
    title: L('Format disk'),
    description: L('Formats a data disk — destroys all data on it irreversibly.'),
  },
  {
    href: '/admin/driver/',
    icon: ShieldAlert,
    title: L('GPU driver profile'),
    description: L('Switches the active NVIDIA driver profile — restarts the driver stack.'),
  },
  {
    href: '/admin/users/',
    icon: Users2,
    title: L('Devices & client certificates'),
    description: L('Manages which devices may reach the admin channel (:9787).'),
  },
];

export default function AdminHomePage() {
  const { user } = useAuth();

  return (
    <AdminChannelGate>
      {user?.role !== 'admin' ? (
        <p className="rounded-lg border border-amber-900/50 bg-amber-950/30 px-4 py-2.5 text-sm text-amber-300">
          {t('These pages require the role “admin” — your current role is “{role}”.', { role: user?.role ?? '' })}
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {ADMIN_PAGES.map(({ href, icon: Icon, title, description }) => (
            <Link
              key={href}
              href={href}
              className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5 transition hover:border-cyan-500/40 hover:bg-slate-900"
            >
              <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-lg bg-cyan-500/10 text-cyan-400 ring-1 ring-cyan-500/20">
                <Icon size={18} />
              </div>
              {/* i18n-dynamic */}
              <h2 className="mb-1 text-sm font-medium text-slate-200">{t(title)}</h2>
              {/* i18n-dynamic */}
              <p className="text-xs text-slate-500">{t(description)}</p>
            </Link>
          ))}
        </div>
      )}
    </AdminChannelGate>
  );
}
