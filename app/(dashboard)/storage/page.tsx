// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { AdminChannelGate } from '@/components/AdminChannelGate';
import { PoolManager, type PoolTab } from '@/components/PoolManager';
import { StorageOverview } from '@/components/StorageOverview';
import { TabDef, Tabs, useTabHash } from '@/components/Tabs';
import { useAuth } from '@/hooks/useAuth';
import { useCacheAttention } from '@/hooks/useCacheAttention';
import { t } from '@/lib/i18n';

const TAB_IDS = ['overzicht', 'schijven', 'extra', 'cache', 'onderhoud'];

// Opslag: what is there and how it is doing (Overzicht, for every user) and the management of the pool (the other tabs, admin only,
// behind the admin channel when the owner has required a client certificate).
function StorageAdmin() {
  const [tab, setTab] = useTabHash(TAB_IDS, 'overzicht');
  const { bad, note } = useCacheAttention();
  const tabs: TabDef[] = [
    { id: 'overzicht', label: t('Overview') },
    { id: 'schijven', label: t('Disks & array') },
    { id: 'extra', label: t('Extra pools') },
    { id: 'cache', label: t('Cache & Mover'), badge: bad ? 'bad' : note ? 'warn' : undefined },
    { id: 'onderhoud', label: t('Integrity & maintenance') },
  ];
  return (
    <div className="space-y-6">
      <Tabs tabs={tabs} active={tab} onChange={setTab} />
      {tab === 'overzicht' ? (
        <StorageOverview />
      ) : (
        <AdminChannelGate>
          <PoolManager tab={tab as PoolTab} setTab={setTab} />
        </AdminChannelGate>
      )}
    </div>
  );
}

export default function StoragePage() {
  const { user } = useAuth();
  return user?.role === 'admin' ? <StorageAdmin /> : <StorageOverview />;
}
