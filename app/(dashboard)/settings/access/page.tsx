// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { AdminChannelGate } from '@/components/AdminChannelGate';
import { AccessSettings } from '@/components/AccessSettings';
import { AccessNetworks } from '@/components/AccessNetworks';
import { AccessDashboardPort } from '@/components/AccessDashboardPort';
import { AccessApplyBanner } from '@/components/AccessApplyBanner';
import { AccessCerts } from '@/components/AccessCerts';
import { AccessChannelPolicy } from '@/components/AccessChannelPolicy';
import { AccessDomain } from '@/components/AccessDomain';
import { AccessAcme } from '@/components/AccessAcme';
import { AccessSsh } from '@/components/AccessSsh';
import { AccessShell } from '@/components/AccessShell';
import { TabDef, Tabs, useTabHash } from '@/components/Tabs';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { t } from '@/lib/i18n';

const TAB_IDS = ['inloggen', 'afstand', 'netwerk', 'domein'];

function AccessTabs() {
  const [tab, setTab] = useTabHash(TAB_IDS, 'inloggen');
  // A change to the networks, the ports or the firewall waits for confirmation for a few minutes. The banner sits above the tabs, so
  // it is in view on every tab, and the tab it belongs to gets a dot.
  const { data, error, refresh } = usePolling(api.getAccessNetworks, 4_000, []);
  const waiting = data?.apply.state === 'applying';
  const tabs: TabDef[] = [
    { id: 'inloggen', label: t('Sign-in') },
    { id: 'afstand', label: t('Remote access') },
    { id: 'netwerk', label: t('Network@@tab'), badge: waiting ? 'warn' : undefined },
    { id: 'domein', label: t('Domain & certificates') },
  ];
  return (
    <div className="max-w-3xl space-y-6">
      <AccessApplyBanner data={data} error={error} refresh={refresh} />
      <Tabs tabs={tabs} active={tab} onChange={setTab} />
      {tab === 'inloggen' && (
        <div className="space-y-6">
          <AccessSettings />
          <AccessChannelPolicy />
        </div>
      )}
      {tab === 'afstand' && (
        <div className="space-y-6">
          <AccessSsh />
          <AccessShell />
        </div>
      )}
      {tab === 'netwerk' && (
        <div className="space-y-6">
          <AccessNetworks />
          <AccessDashboardPort />
        </div>
      )}
      {tab === 'domein' && (
        <div className="space-y-6">
          <AccessDomain />
          <AccessAcme />
          <AccessCerts />
        </div>
      )}
    </div>
  );
}

export default function SettingsAccessPage() {
  return (
    <AdminChannelGate>
      <AccessTabs />
    </AdminChannelGate>
  );
}
