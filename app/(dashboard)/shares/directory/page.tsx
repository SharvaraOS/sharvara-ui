// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { ActiveDirectoryCard } from '@/components/ActiveDirectoryCard';
import { AdminChannelGate } from '@/components/AdminChannelGate';

// Active Directory has a page of its own next to Shares and Space & quota: it is about who may log in, not about folders.
export default function DirectoryPage() {
  return (
    <AdminChannelGate>
      <div className="space-y-6">
        <ActiveDirectoryCard alwaysOpen />
      </div>
    </AdminChannelGate>
  );
}
