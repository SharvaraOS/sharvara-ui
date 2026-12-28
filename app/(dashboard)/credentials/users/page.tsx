// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { AdminChannelGate } from '@/components/AdminChannelGate';
import { UserManagement } from '@/components/UserManagement';

export default function SettingsUsersPage() {
  return (
    <AdminChannelGate>
      <div className="max-w-3xl space-y-6">
        <UserManagement />
      </div>
    </AdminChannelGate>
  );
}
