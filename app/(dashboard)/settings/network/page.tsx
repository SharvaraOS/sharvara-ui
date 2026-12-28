// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { AdminChannelGate } from '@/components/AdminChannelGate';
import { NetworkSettings } from '@/components/NetworkSettings';

export default function SettingsNetworkPage() {
  return (
    <AdminChannelGate>
      <div className="max-w-3xl space-y-6">
        <NetworkSettings />
      </div>
    </AdminChannelGate>
  );
}
