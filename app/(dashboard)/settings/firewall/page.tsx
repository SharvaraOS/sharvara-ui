// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { AdminChannelGate } from '@/components/AdminChannelGate';
import { Firewall } from '@/components/Firewall';

export default function SettingsFirewallPage() {
  return (
    <AdminChannelGate>
      <div className="max-w-3xl">
        <Firewall />
      </div>
    </AdminChannelGate>
  );
}
