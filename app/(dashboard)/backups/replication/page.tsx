// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { AdminChannelGate } from '@/components/AdminChannelGate';
import { Help } from '@/components/Help';
import { ReplicationCard } from '@/components/ReplicationCard';
import { t } from '@/lib/i18n';

// Replication of the snapshots to a second NAS. It used to sit at the bottom of the Snapshots page; as one of the ways to
// copy data elsewhere it belongs next to Rsync and Cloud sync.
export default function ReplicationPage() {
  return (
    <AdminChannelGate>
      <div className="space-y-6">
        <Help className="text-sm text-slate-500">
          {t('A replica is a real second copy of your snapshots on another Sharvara NAS, in another place. The snapshots themselves are made on the Snapshots tab; here you choose where they go and when.')}
        </Help>
        <ReplicationCard standalone />
      </div>
    </AdminChannelGate>
  );
}
