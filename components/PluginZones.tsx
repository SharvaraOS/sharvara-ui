// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import Link from 'next/link';
import { useState } from 'react';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { AccessApplyBanner } from '@/components/AccessApplyBanner';
import { Help } from '@/components/Help';
import { pluginBtn, pluginCard } from '@/components/PluginBits';
import { ZoneChoices } from '@/components/ZoneChoices';
import { t } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';
import type { AccessNetworksStatus, FirewallZone, ZoneService } from '@/lib/types';

const primary = 'rounded-lg bg-cyan-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-40';

/**
 * What may be reached through the interfaces of one plugin, on the page of that plugin. This is Sharvara's own part of the page: the
 * description a plugin sends cannot change or hide it. It is the same change, with the same 60 seconds to confirm, as on the
 * Firewall page; only the zones of this plugin differ from what is set now.
 */
export function PluginZones({ data, zones, error, refresh }: { data: AccessNetworksStatus; zones: FirewallZone[]; error: unknown; refresh: () => void }) {
  const [edit, setEdit] = useState<Record<string, ZoneService[]>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const applying = data.apply.state === 'applying';
  const same = (a: ZoneService[], b: ZoneService[]) => [...a].sort().join() === [...b].sort().join();
  const dirty = zones.some((z) => edit[z.name] !== undefined && !same(edit[z.name]!, z.services));

  async function apply() {
    if (!window.confirm(`${t('The change is applied at once. You have 60 seconds to confirm, otherwise the old settings are restored.')}\n\n${t('Apply?')}`)) return;
    setBusy(true);
    setMsg('');
    try {
      // the request replaces all zones: send the others as they are now
      const next: Record<string, ZoneService[]> = {};
      for (const z of data.zones) next[z.name] = edit[z.name] ?? z.services;
      await api.applyZones(data.networks, next);
      setEdit({});
      refresh();
    } catch (e) {
      setMsg(e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error'));
    } finally {
      setBusy(false);
    }
  }

  const firewallLink = <Link className="underline" href="/settings/firewall/">{t('Firewall')}</Link>;

  return (
    <div className="space-y-4">
      {zones.map((z) => (
        <section key={z.name} className={`${pluginCard} space-y-3`}>
          <h3 className="text-sm font-medium text-slate-200">{t('Access through {name}', { name: z.name })}</h3>
          <Help className="text-xs text-slate-500">
            {t('What can be reached by those who connect through this interface of the plugin. Only what is ticked gets in, everything else is refused. Your own rules on the Firewall page go first. This part belongs to Sharvara: the plugin cannot change it.')}
          </Help>
          {data.firewall ? (
            <ZoneChoices zone={z} on={edit[z.name] ?? z.services} disabled={busy || applying} onChange={(v) => setEdit({ ...edit, [z.name]: v })} />
          ) : (
            <p className="text-xs text-amber-300">{tx('The firewall is off: every service on this machine is reachable through this interface. Switch it on at {page}.', { page: firewallLink })}</p>
          )}
        </section>
      ))}
      <AccessApplyBanner data={data} error={error} refresh={refresh} />
      {msg && <p className="rounded-lg border border-red-900/50 bg-red-950/20 p-3 text-xs text-red-300">{msg}</p>}
      {dirty && data.firewall && (
        <div className="flex gap-2">
          <button className={primary} disabled={busy || applying} onClick={() => void apply()}>{t('Apply')}</button>
          <button className={pluginBtn} disabled={busy} onClick={() => { setEdit({}); setMsg(''); }}>{t('Cancel')}</button>
        </div>
      )}
    </div>
  );
}
