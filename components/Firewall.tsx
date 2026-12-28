// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowDown, ArrowUp, ShieldCheck, Trash2 } from 'lucide-react';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { AccessApplyBanner } from '@/components/AccessApplyBanner';
import { Help } from '@/components/Help';
import { useReconfirm } from '@/components/ReconfirmPrompt';
import { TabDef, Tabs, useTabHash } from '@/components/Tabs';
import { serviceName, ZONE_SERVICES, ZoneChoices } from '@/components/ZoneChoices';
import { t } from '@/lib/i18n';
import type { AccessNetworksStatus, FirewallMode, FirewallRule, FirewallZone, ZoneService } from '@/lib/types';

const btn = 'rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40';
const btnPrimary = 'rounded-lg bg-cyan-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-40';
const input = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-sm text-slate-100 outline-none focus:border-cyan-500';
const select = 'rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm text-slate-100 outline-none focus:border-cyan-500';
const card = 'space-y-3 rounded-xl border border-slate-800 bg-slate-900/50 p-4';

// The page is split in tabs: the switch and the state stay on top, then what is open (Diensten), the plugin interfaces (Plugins), the
// own rules (Regels) and what listens now (Luistert). One draft is shared by the tabs, the Apply bar stays visible on all of them.
const TAB_IDS = ['diensten', 'plugins', 'regels', 'luistert'];

interface Draft {
  firewall: boolean;
  services: Record<string, FirewallMode>;
  rules: FirewallRule[];
  zones: Record<string, ZoneService[]>;
}

function errText(e: unknown): string {
  return e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error');
}

function reachName(r: string): string {
  switch (r) {
    case 'all':
      return t('Everybody');
    case 'none':
      return t('Nobody');
    case 'custom':
      return t('Depends on a rule');
    default:
      return t('Allowed networks');
  }
}

function fromServer(d: AccessNetworksStatus): Draft {
  const services: Record<string, FirewallMode> = {};
  for (const s of d.services) services[s.id] = s.mode;
  const zones: Record<string, ZoneService[]> = {};
  for (const z of d.zones) zones[z.name] = ZONE_SERVICES.filter((s) => z.services.includes(s));
  return { firewall: d.firewall, services, rules: d.rules.map((r) => ({ ...r })), zones };
}

/** The firewall of the machine: per service who may reach it, your own rules, and what is listening now. */
export function Firewall() {
  const { data, error, refresh } = usePolling(api.getAccessNetworks, 4_000, []);
  // a plugin with a page of its own is set up there; here it gets one line, so that everything that is open stays visible
  const pages = usePolling(api.getPluginPages, 30_000, []);
  const [edit, setEdit] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [nr, setNr] = useState<FirewallRule>({ action: 'allow', proto: 'tcp', port: '', source: '', comment: '' });
  const [tabWanted, setTab] = useTabHash(TAB_IDS, 'diensten');
  // opening something up asks for the password when it was not confirmed recently (agentd decides what that is)
  const { guard, prompt } = useReconfirm();

  if (!data) {
    return error ? <p className="text-sm text-red-300">{t('Cannot fetch the firewall: {message}', { message: error.message })}</p> : null;
  }

  const base = fromServer(data);
  const cur = edit ?? base;
  const dirty = edit !== null && JSON.stringify(edit) !== JSON.stringify(base);
  const applying = data.apply.state === 'applying';
  const set = (p: Partial<Draft>) => setEdit({ ...cur, ...p });

  function addRule() {
    if (!nr.port.trim()) return;
    set({ rules: [...cur.rules, { ...nr, port: nr.port.trim(), source: nr.source.trim(), comment: nr.comment.trim() }] });
    setNr({ ...nr, port: '', source: '', comment: '' });
  }

  function move(i: number, d: number) {
    const l = [...cur.rules];
    const j = i + d;
    if (j < 0 || j >= l.length) return;
    const a = l[i]!;
    l[i] = l[j]!;
    l[j] = a;
    set({ rules: l });
  }

  const onPluginPage = (z: FirewallZone) => !!pages.data?.pages.some((p) => p.id === z.plugin && !p.problem);
  // until the list of pages is there nobody knows where a zone belongs
  const pagesKnown = pages.data !== null || pages.error !== null;
  const withPage = pagesKnown ? data.zones.filter(onPluginPage) : [];
  const withoutPage = pagesKnown ? data.zones.filter((z) => !onPluginPage(z)) : [];

  async function apply() {
    // a service on Everybody, and a rule that lets a port in from anywhere, open it to the whole internet
    const opened = [
      ...Object.entries(cur.services).filter(([, m]) => m === 'all').map(([id]) => serviceName(id)),
      ...cur.rules.filter((r) => r.action === 'allow' && !r.source.trim()).map((r) => `${r.port}/${r.proto}`),
    ];
    const warn =
      t('The change is applied at once. You have 60 seconds to confirm, otherwise the old settings are restored.') +
      (!cur.firewall && base.firewall ? `\n\n${t('The firewall is switched off: every service on this machine is then reachable from any network that can reach it.')}` : '') +
      (opened.length ? `\n\n${t('Open to everybody: {list}', { list: opened.join(', ') })}` : '');
    if (!window.confirm(`${warn}\n\n${t('Apply?')}`)) return;
    // the errors are handled in here: after the password this runs again, without a caller that could show them
    await guard(async () => {
      setBusy(true);
      setMsg(null);
      try {
        // the zones that are set on a plugin page go as they are now, not as they were when this draft was started
        const zones = { ...cur.zones };
        for (const z of withPage) zones[z.name] = base.zones[z.name] ?? [];
        await api.applyFirewall(data!.networks, cur.firewall, cur.services, cur.rules, zones);
        setEdit(null);
        refresh();
      } catch (e) {
        if (e instanceof ApiError && e.code === 'password_reconfirmation_required') throw e;
        setMsg({ ok: false, text: errText(e) });
      } finally {
        setBusy(false);
      }
    });
  }

  const info = data.firewall_info;
  // while the password is asked the draft stays as it is: that is what will be applied
  const locked = applying || busy || prompt !== null;
  // with the firewall off there is nothing to set: only what listens
  const tabs: TabDef[] = cur.firewall
    ? [
        { id: 'diensten', label: t('Services') },
        ...(data.zones.length > 0 ? [{ id: 'plugins', label: t('Plugins') }] : []),
        { id: 'regels', label: cur.rules.length > 0 ? `${t('Your own rules')} (${cur.rules.length})` : t('Your own rules') },
        { id: 'luistert', label: t('Listening') },
      ]
    : [{ id: 'luistert', label: t('Listening') }];
  const active = tabs.some((x) => x.id === tabWanted) ? tabWanted : tabs[0]!.id;

  return (
    <div className="space-y-6">
      <section className={card}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-medium text-slate-200">
              <ShieldCheck size={15} className={data.firewall ? 'text-emerald-400' : 'text-amber-400'} />
              {t('Firewall')}
            </h2>
            <Help className="mt-1 text-xs text-slate-500">
              {t('The firewall decides who can connect to this machine. By default only the allowed networks (set under Access) can, and nothing else. Below you can open or close single services, and add rules of your own.')}
            </Help>
          </div>
          <label className="flex shrink-0 items-center gap-2 text-sm text-slate-200">
            <input type="checkbox" checked={cur.firewall} disabled={locked} onChange={(e) => set({ firewall: e.target.checked })} />
            {t('Firewall on')}
          </label>
        </div>
        {data.config_warn && (
          <p className="rounded-lg border border-amber-700/50 bg-amber-950/30 px-3 py-2 text-sm text-amber-300">
            {t('The file with the list is unusable ({reason}). Until you save again the default ranges apply.', { reason: data.config_warn })}
          </p>
        )}
        <div className="space-y-1 text-xs text-slate-500">
          {data.firewall && !info.loaded && <p className="text-amber-300">{t('(not loaded yet)')}</p>}
          {data.firewall && info.loaded && <p>{t('{n} connections refused since the firewall was loaded', { n: info.drops })}</p>}
          {data.firewall && info.on_link.length > 0 && <p>{t('Also allowed, because this machine sits in them: {list}', { list: info.on_link.join(', ') })}</p>}
          {!data.firewall && <p className="text-amber-300/80">{t('Every service on this machine is reachable from any network that can reach it.')}</p>}
          {!cur.firewall && data.zones.length > 0 && (
            <p className="text-amber-300">{t('This also goes for the interfaces of plugins ({list}): without the firewall everything is reachable through them.', { list: data.zones.map((z) => z.name).join(', ') })}</p>
          )}
          <p>{t('Allowed networks: {list}', { list: data.networks.join(', ') })}</p>
        </div>
        <AccessApplyBanner data={data} error={error} refresh={refresh} />
        {msg && <p className={['text-sm', msg.ok ? 'text-emerald-400' : 'text-red-300'].join(' ')}>{msg.text}</p>}
      </section>

      {edit !== null && (
        <div className="flex gap-2">
          <button className={btnPrimary} disabled={locked || !dirty} onClick={() => void apply()}>
            {t('Apply')}
          </button>
          <button className={btn} disabled={busy || prompt !== null} onClick={() => { setEdit(null); setMsg(null); }}>
            {t('Cancel')}
          </button>
        </div>
      )}

      {prompt}

      <Tabs tabs={tabs} active={active} onChange={setTab} />

      {active === 'diensten' && (
          <section className={card}>
            <h2 className="text-sm font-medium text-slate-200">{t('Services')}</h2>
            <Help className="text-xs text-slate-500">
              {t('Allowed networks is the default. Everybody opens the service to the whole internet, Nobody closes it even for your own network.')}
            </Help>
            <ul className="space-y-1.5">
              <li className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/50 px-3 py-2">
                <span>
                  <span className="text-sm text-slate-200">{serviceName('dashboard')}</span>
                  <span className="ml-2 font-mono text-xs text-slate-500">{[data.ports.http, data.ports.https, data.admin_port, 9788].filter(Boolean).sort((a, b) => a - b).join(', ')}</span>
                </span>
                <span className="text-xs text-slate-500">{t('Always the allowed networks')}</span>
              </li>
              {data.services.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/50 px-3 py-2">
                  <span className="min-w-0">
                    <span className="text-sm text-slate-200">{serviceName(s.id)}</span>
                    {s.ports.length > 0 && <span className="ml-2 font-mono text-xs text-slate-500">{s.ports.map((p) => `${p.port}/${p.proto}`).join(', ')}</span>}
                  </span>
                  <select className={select} disabled={locked} value={cur.services[s.id] ?? 'lan'} onChange={(e) => set({ services: { ...cur.services, [s.id]: e.target.value as FirewallMode } })}>
                    <option value="lan">{t('Allowed networks')}</option>
                    <option value="all">{t('Everybody')}</option>
                    <option value="none">{t('Nobody')}</option>
                  </select>
                </li>
              ))}
            </ul>
          </section>
      )}

      {active === 'plugins' && (
        <>
          {withPage.length > 0 && (
            <section className={card}>
              <h2 className="text-sm font-medium text-slate-200">{t('Through plugins')}</h2>
              <ul className="space-y-1.5">
                {withPage.map((z) => (
                  <li key={z.name} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg border border-slate-800 bg-slate-950/50 px-3 py-2">
                    <span className="min-w-0 text-sm text-slate-200">
                      <span className="font-mono">{z.name}</span> <span className="text-xs text-slate-500">{t('plugin {name}', { name: z.plugin_name })}</span>
                      <span className="block text-xs text-slate-400">
                        {z.services.length > 0 ? t('Reachable: {list}', { list: z.services.map(serviceName).join(', ') }) : t('Nothing is reachable.')}
                      </span>
                    </span>
                    <Link className="shrink-0 text-xs text-cyan-400 hover:underline" href={`/plugin/?id=${encodeURIComponent(z.plugin)}#access`}>
                      {t('Change on the plugin page')}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {withoutPage.map((z) => (
            <section key={z.name} className={card}>
              <h2 className="text-sm font-medium text-slate-200">
                {t('Through {name}', { name: z.name })} <span className="text-xs font-normal text-slate-500">{t('plugin {name}', { name: z.plugin_name })}</span>
              </h2>
              <Help className="text-xs text-slate-500">
                {t('What can be reached by those who connect through this interface of a plugin. Only what is ticked gets in, everything else is refused, also when a service is open to everybody above. Your own rules go first.')}
              </Help>
              <ZoneChoices zone={z} on={cur.zones[z.name] ?? []} disabled={locked} onChange={(v) => set({ zones: { ...cur.zones, [z.name]: v } })} />
            </section>
          ))}
        </>
      )}

      {active === 'regels' && (
          <section className={card}>
            <h2 className="text-sm font-medium text-slate-200">{t('Your own rules')}</h2>
            <Help className="text-xs text-slate-500">
              {t('Rules are checked in this order, before the services and the allowed networks. The first rule that fits decides. A rule also applies to ports that containers publish, and it also ends connections that are open now. Containers and virtual machines on this machine are not affected by these rules.')}
            </Help>
            {cur.rules.length === 0 ? (
              <p className="text-xs text-slate-500">{t('No rules of your own.')}</p>
            ) : (
              <ul className="space-y-1.5">
                {cur.rules.map((r, i) => (
                  <li key={i} className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/50 px-3 py-1.5">
                    <span className="min-w-0 text-sm text-slate-200">
                      <span className={r.action === 'allow' ? 'text-emerald-400' : 'text-red-300'}>{r.action === 'allow' ? t('Allow') : t('Deny')}</span>{' '}
                      <span className="font-mono">{r.port}/{r.proto}</span>{' '}
                      <span className="text-xs text-slate-500">{r.source ? t('from {source}', { source: r.source }) : t('from anywhere')}</span>
                      {r.comment && <span className="ml-2 text-xs text-slate-500">· {r.comment}</span>}
                    </span>
                    <span className="flex shrink-0 gap-1">
                      <button className="p-1 text-slate-400 hover:text-slate-100 disabled:opacity-30" disabled={locked || i === 0} aria-label={t('Move up')} onClick={() => move(i, -1)}>
                        <ArrowUp size={14} />
                      </button>
                      <button className="p-1 text-slate-400 hover:text-slate-100 disabled:opacity-30" disabled={locked || i === cur.rules.length - 1} aria-label={t('Move down')} onClick={() => move(i, 1)}>
                        <ArrowDown size={14} />
                      </button>
                      <button className="p-1 text-slate-400 hover:text-red-300" disabled={locked} aria-label={t('remove')} onClick={() => set({ rules: cur.rules.filter((_, j) => j !== i) })}>
                        <Trash2 size={14} />
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <div className="grid gap-2 sm:grid-cols-[auto_auto_1fr_1.4fr]">
              <select className={select} value={nr.action} onChange={(e) => setNr({ ...nr, action: e.target.value as FirewallRule['action'] })}>
                <option value="allow">{t('Allow')}</option>
                <option value="deny">{t('Deny')}</option>
              </select>
              <select className={select} value={nr.proto} onChange={(e) => setNr({ ...nr, proto: e.target.value as FirewallRule['proto'] })}>
                <option value="tcp">{'tcp'}</option>
                <option value="udp">{'udp'}</option>
              </select>
              <input className={input} placeholder={t('Port or range, e.g. 51820 or 8000-8100')} value={nr.port} onChange={(e) => setNr({ ...nr, port: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && addRule()} />
              <input className={input} placeholder={t('From (empty = anywhere), e.g. 203.0.113.0/24')} value={nr.source} onChange={(e) => setNr({ ...nr, source: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && addRule()} />
            </div>
            <div className="flex gap-2">
              <input className={input} placeholder={t('Comment (optional)')} maxLength={60} value={nr.comment} onChange={(e) => setNr({ ...nr, comment: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && addRule()} />
              <button className={btn} disabled={locked || !nr.port.trim()} onClick={addRule}>
                {t('Add')}
              </button>
            </div>
          </section>
      )}

      {active === 'luistert' && (
      <section className={card}>
        <h2 className="text-sm font-medium text-slate-200">{t('What is listening now')}</h2>
        <Help className="text-xs text-slate-500">
          {t('The ports this machine accepts connections on, and who can reach each of them with the settings now in force. Ports that only listen on the machine itself are not shown.')}
        </Help>
        {data.listening.length === 0 ? (
          <p className="text-xs text-slate-500">{t('Nothing is listening.')}</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-slate-500">
              <tr>
                <th className="py-1 pr-3 font-normal">{t('Port')}</th>
                <th className="py-1 pr-3 font-normal">{t('Service')}</th>
                <th className="py-1 font-normal">{t('Reachable from')}</th>
              </tr>
            </thead>
            <tbody>
              {[...data.listening].sort((a, b) => Number(a.service === '') - Number(b.service === '') || a.port - b.port).map((l) => (
                <tr key={`${l.proto}/${l.port}`} className="border-t border-slate-800/70">
                  <td className="py-1 pr-3 font-mono text-slate-200">{l.port}/{l.proto}</td>
                  <td className="py-1 pr-3 text-slate-400">{l.service ? serviceName(l.service) : '—'}</td>
                  <td className={['py-1', l.reach === 'all' ? 'text-amber-300' : l.reach === 'none' ? 'text-emerald-400' : 'text-slate-300'].join(' ')}>
                    {data.firewall ? reachName(l.reach) : t('Everybody')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      )}
    </div>
  );
}
