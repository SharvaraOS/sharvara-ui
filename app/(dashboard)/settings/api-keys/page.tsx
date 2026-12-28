// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { AdminChannelGate } from '@/components/AdminChannelGate';
import { ApiKeys } from '@/components/ApiKeys';

export default function SettingsApiKeysPage() {
  return (
    <AdminChannelGate>
      <div className="max-w-3xl">
        <ApiKeys />
      </div>
    </AdminChannelGate>
  );
}
