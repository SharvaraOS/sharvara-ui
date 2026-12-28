// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { AdminChannelGate } from '@/components/AdminChannelGate';
import { SettingsBackupCard } from '@/components/SettingsBackupCard';
import { SystemSettings } from '@/components/SystemSettings';

export default function SettingsSystemPage() {
  return (
    <AdminChannelGate>
      <div className="max-w-3xl space-y-6">
        <SystemSettings />
        <SettingsBackupCard />
      </div>
    </AdminChannelGate>
  );
}
