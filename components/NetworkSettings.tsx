// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Network } from 'lucide-react';
import { EndpointForm, EpDraft, epProblem, epSpec, input, newEp } from '@/components/NetworkEndpoint';
import { NicHardware } from '@/components/NicHardware';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { L, t, tp } from '@/lib/i18n';
import { useApplyResult } from '@/lib/applyResult';
import { tx } from '@/lib/i18n-react';
import { NetBond, NetInterface, NetVLAN, NetworkRequest, NetworkStatus } from '@/lib/types';

const btn = 'rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40';
const btnPrimary = 'rounded-lg bg-cyan-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-40';
const btnDanger = 'rounded-lg border border-red-900/60 px-3 py-1.5 text-sm text-red-300 hover:bg-red-950/30 disabled:cursor-not-allowed disabled:opacity-40';
const IFNAMSIZ = 15;

interface BondDraft extends EpDraft {
  key: string;
  name: string;
  bondMode: string;
  members: string[];
  isNew: boolean;
}
interface VlanDraft extends EpDraft {
  key: string;
  parent: string;
  id: string;
  isNew: boolean;
}
interface Draft {
  ifaces: Record<string, EpDraft>;
  bonds: BondDraft[];
  vlans: VlanDraft[];
  removed: string[];
  dnsManual: boolean;
  servers: string;
  search: string;
}

const MODE: Record<NetInterface['mode'], string> = { dhcp: L('DHCP (automatic)'), static: L('Fixed address'), manual: L('No address'), none: L('Not configured') };

function errText(e: unknown): string {
  return e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error');
}

function speed(i: { carrier: boolean; speed_mbps: number }): string {
  if (!i.carrier) return t('no connection');
  if (i.speed_mbps <= 0) return t('speed unknown');
  return i.speed_mbps >= 1000 ? `${i.speed_mbps / 1000} Gbit/s` : `${i.speed_mbps} Mbit/s`;
}

function toEp(x: { mode: string; address: string; gateway: string; config_mtu: number; bridge: string }): EpDraft {
  return { mode: x.mode as EpDraft['mode'], address: x.address, gateway: x.gateway, mtu: x.config_mtu ? String(x.config_mtu) : '', bridge: x.bridge !== '' };
}

/** The labels and notes of the bond modes come from the agent; they are listed here so that they get translated. */
export const BOND_TEXTS = [
  L('Failover (active-backup)'),
  L('LACP (802.3ad)'),
  L('Adaptive load balancing (balance-alb)'),
  L('Static load balancing (balance-xor)'),
  L('One card carries the traffic, the other takes over when its cable or switch port fails. The switch needs nothing.'),
  L('Link aggregation: all cards together, if the switch has a matching LACP group on those ports. Without one, the network does not work. Not tested here: that takes a switch.'),
  L('Spreads the traffic over all cards, without the switch doing anything. Does not need a group on the switch.'),
  L('Spreads the traffic over all cards by address; the switch needs a static group (not LACP) on those ports.'),
];

let nextKey = 1;

function toDraft(d: NetworkStatus): Draft {
  const ifaces: Record<string, EpDraft> = {};
  for (const i of d.interfaces) {
    if (!i.supported) continue;
    ifaces[i.name] = toEp(i);
  }
  return {
    ifaces,
    bonds: d.bonds.map((b) => ({ ...toEp(b), key: b.name, name: b.name, bondMode: b.bond_mode, members: [...b.members], isNew: false })),
    vlans: d.vlans.map((v) => ({ ...toEp(v), key: v.name, parent: v.parent, id: String(v.id), isNew: false })),
    removed: [],
    dnsManual: d.dns_manual,
    servers: d.dns_manual ? d.dns.join('\n') : '',
    search: d.dns_manual ? d.search.join(' ') : '',
  };
}

function words(s: string): string[] {
  return s.split(/[\s,]+/).filter(Boolean);
}

/** The cards that are in one of the bonds of the draft. */
function memberCards(d: Draft): Record<string, string> {
  const out: Record<string, string> = {};
  for (const b of d.bonds) for (const m of b.members) out[m] = b.name;
  return out;
}

const vlanName = (v: VlanDraft) => `${v.parent}.${v.id}`;

/** Returns a problem with the draft, or '' when it looks fine (the backend decides for real). */
function problem(d: Draft): string {
  let gws = 0;
  let dhcp = false;
  const mem = memberCards(d);
  const eps: [string, EpDraft][] = [
    ...Object.entries(d.ifaces).filter(([name, i]) => !mem[name] && i.mode !== 'none'),
    ...d.bonds.map((b): [string, EpDraft] => [b.name, b]),
    ...d.vlans.map((v): [string, EpDraft] => [vlanName(v), v]),
  ];
  for (const [name, i] of eps) {
    if (i.mode === 'dhcp') dhcp = true;
    const p = epProblem(name, i);
    if (p) return p;
    if (i.mode === 'static' && i.gateway) gws++;
  }
  for (const b of d.bonds) {
    if (b.members.length < 2) return t('{name}: a bond needs at least two network cards', { name: b.name });
  }
  const seen = new Set<string>();
  for (const v of d.vlans) {
    const id = Number(v.id);
    if (!v.parent) return t('Choose where the VLAN goes');
    if (!/^\d{1,4}$/.test(v.id) || id < 1 || id > 4094) return t('{name}: a VLAN number is between 1 and 4094', { name: v.parent });
    const name = vlanName(v);
    if (name.length > IFNAMSIZ) return t('{name}: the name is longer than {n} characters; use a VLAN on a bond or on a card with a shorter name', { name, n: IFNAMSIZ });
    if (seen.has(name)) return t('The VLAN {name} is given twice', { name });
    seen.add(name);
  }
  if (gws > 1) return t('At most one network card may have a gateway');
  if (d.dnsManual && words(d.servers).length === 0) return t('Enter at least one DNS server');
  if (!dhcp && !d.dnsManual) return t('With fixed addresses a DNS server is needed');
  return '';
}

/** A device that already has a bridge keeps its name; a new one gets the first free vmbr0…vmbr9. */
function bridgeNames(d: Draft, data: NetworkStatus): Record<string, string> {
  const out: Record<string, string> = {};
  const had: Record<string, string> = {};
  for (const i of data.interfaces) if (i.bridge) had[`card:${i.name}`] = i.bridge;
  for (const b of data.bonds) if (b.bridge) had[`bond:${b.name}`] = b.bridge;
  for (const v of data.vlans) if (v.bridge) had[`vlan:${v.name}`] = v.bridge;
  const taken = new Set(Object.values(had));
  const give = (key: string, wants: boolean) => {
    if (!wants) return;
    if (had[key]) {
      out[key] = had[key];
      return;
    }
    let n = 0;
    while (taken.has(`vmbr${n}`)) n++;
    taken.add(`vmbr${n}`);
    out[key] = `vmbr${n}`;
  };
  const mem = memberCards(d);
  for (const [name, i] of Object.entries(d.ifaces)) give(`card:${name}`, !!i.bridge && i.mode !== 'none' && !mem[name]);
  for (const b of d.bonds) give(`bond:${b.name}`, b.bridge);
  for (const v of d.vlans) give(`vlan:${vlanName(v)}`, v.bridge);
  return out;
}

function toRequest(d: Draft, data: NetworkStatus): NetworkRequest {
  const br = bridgeNames(d, data);
  const mem = memberCards(d);
  return {
    interfaces: Object.entries(d.ifaces)
      .filter(([name, i]) => i.mode !== 'none' && !mem[name])
      .map(([name, i]) => ({ name, ...epSpec(i, br[`card:${name}`] ?? '') })),
    bonds: d.bonds.map((b) => ({ name: b.name, bond_mode: b.bondMode, members: b.members, ...epSpec(b, br[`bond:${b.name}`] ?? '') })),
    vlans: d.vlans.map((v) => ({ parent: v.parent, id: Number(v.id), ...epSpec(v, br[`vlan:${vlanName(v)}`] ?? '') })),
    remove: d.removed,
    dns: { manual: d.dnsManual, servers: d.dnsManual ? words(d.servers) : [], search: d.dnsManual ? words(d.search) : [] },
  };
}

/** Does the draft change a bond, a VLAN or the cards in a bond? Then the change gets the long window. */
function stackChanged(d: Draft, data: NetworkStatus): boolean {
  if (d.removed.length > 0) return true;
  const same = (a: EpDraft, b: EpDraft) => a.mode === b.mode && a.address === b.address && a.gateway === b.gateway && a.mtu === b.mtu && a.bridge === b.bridge;
  for (const b of d.bonds) {
    const o = data.bonds.find((x) => x.name === b.name);
    if (!o || o.bond_mode !== b.bondMode || o.members.join() !== b.members.join() || !same(toEp(o), b)) return true;
  }
  for (const v of d.vlans) {
    const o = data.vlans.find((x) => x.name === vlanName(v));
    if (!o || !same(toEp(o), v)) return true;
  }
  return false;
}

/** Network cards, bonds, VLANs, gateway and DNS, with changes that roll back unless confirmed. Admin channel only (the caller decides). */
export function NetworkSettings() {
  const { data, error, refresh } = usePolling(api.getNetworkStatus, 4_000, []);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [newUrl, setNewUrl] = useState('');
  const [left, setLeft] = useState(0);
  const seen = useRef<{ remaining: number; at: number } | null>(null);

  const applying = data?.apply.state === 'applying';
  // Confirming is only possible once the new settings are in force. After a "yes" the panel goes; an error of an earlier change
  // does not stay under a new one.
  const ready = applying && data?.apply.ready === true;
  const [confirmed, setConfirmed] = useState(0);
  const round = data?.apply.started ?? 0;
  useEffect(() => setMsg(null), [round]);
  const { show: showResult, dismiss: dismissResult } = useApplyResult('network', data?.apply ?? { state: 'idle', message: '' }, data?.now ?? 0);

  // Countdown from the server's clock: remaining seconds at the time of the poll, minus what has passed since.
  useEffect(() => {
    if (!data || !applying) {
      seen.current = null;
      setLeft(0);
      return;
    }
    seen.current = { remaining: Math.max(0, data.apply.deadline - data.now), at: Date.now() };
  }, [data, applying]);
  useEffect(() => {
    if (!applying) return;
    const timer = setInterval(() => {
      const s = seen.current;
      if (s) setLeft(Math.max(0, Math.round(s.remaining - (Date.now() - s.at) / 1000)));
    }, 500);
    return () => clearInterval(timer);
  }, [applying]);

  if (!data) {
    return error ? (
      <div className="space-y-3">
        <p className="text-sm text-red-300">{t('Cannot fetch the network details: {message}', { message: error.message })}</p>
        {newUrl && (
          <p className="text-sm text-amber-300">
            {tx('Has the IP address changed? Open {url}, log in again and confirm the change there.', { url: <a className="underline" href={newUrl}>{newUrl}</a> })}
          </p>
        )}
      </div>
    ) : null;
  }

  async function act(fn: () => Promise<{ message: string }>, okText: string) {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      if (fn === api.confirmNetwork) setConfirmed(round);
      setMsg({ ok: true, text: okText });
      refresh();
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  function startEdit() {
    setMsg(null);
    setDraft(toDraft(data!));
  }

  async function apply() {
    if (!draft) return;
    const req = toRequest(draft, data!);
    const stack = stackChanged(draft, data!);
    const changedBridge = req.interfaces.some((r) => (data!.interfaces.find((i) => i.name === r.name)?.bridge ?? '') !== (r.bridge ?? ''));
    const changedIP =
      changedBridge ||
      req.interfaces.some((r) => {
        const cur = data!.interfaces.find((i) => i.name === r.name);
        return cur && (cur.mode !== r.mode || cur.address !== r.address);
      });
    const secs = stack || changedIP ? 180 : 60;
    const first = [...req.interfaces, ...(req.bonds ?? []), ...(req.vlans ?? [])].find((r) => r.mode === 'static' && !data!.interfaces.some((i) => i.name === ('name' in r ? r.name : '') && i.address === r.address));
    const host = first ? first.address.split('/')[0] : '';
    const warn = stack
      ? t('You are changing bonds, VLANs or the cards in them. The connection drops briefly, and the router may then give another IP address. You get {secs} seconds to log in again and confirm, otherwise everything is rolled back.', { secs })
      : changedBridge
      ? t('The network card becomes the port of a bridge for virtual machines. The connection drops briefly, and the router may then give another IP address (the bridge takes over the MAC address of the card, so it usually stays the same). You get {secs} seconds to log in again and confirm, otherwise everything is rolled back.', { secs })
      : changedIP
      ? t('The address or setting of a network card changes. Your connection may drop. You get {secs} seconds to log in at the new address and confirm, otherwise everything is rolled back.', { secs })
      : t('The change is applied at once. You get {secs} seconds to confirm, otherwise everything is rolled back.', { secs });
    if (!window.confirm(`${warn}\n\n${t('Apply?')}`)) return;
    if (host) setNewUrl(`${window.location.protocol}//${host}${window.location.port ? `:${window.location.port}` : ''}/settings/network/`);
    setBusy(true);
    setMsg(null);
    try {
      await api.applyNetwork(req);
      setDraft(null);
      refresh();
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  const upd = (name: string, p: Partial<EpDraft>) =>
    setDraft((d) => (d ? { ...d, ifaces: { ...d.ifaces, [name]: { ...d.ifaces[name], ...p } as EpDraft } } : d));
  const updBond = (key: string, p: Partial<BondDraft>) => setDraft((d) => (d ? { ...d, bonds: d.bonds.map((b) => (b.key === key ? { ...b, ...p } : b)) } : d));
  const updVlan = (key: string, p: Partial<VlanDraft>) => setDraft((d) => (d ? { ...d, vlans: d.vlans.map((v) => (v.key === key ? { ...v, ...p } : v)) } : d));

  function addBond() {
    setDraft((d) => {
      if (!d) return d;
      let n = 0;
      while (d.bonds.some((b) => b.name === `bond${n}`) || d.removed.includes(`bond${n}`) || data!.bonds.some((b) => b.name === `bond${n}`)) n++;
      const name = `bond${n}`;
      return { ...d, bonds: [...d.bonds, { ...newEp('dhcp'), key: `new-${nextKey++}`, name, bondMode: 'active-backup', members: [], isNew: true }] };
    });
  }

  /** Removing a bond takes the VLANs on it with it; the first of its cards gets DHCP, so that the NAS can still be reached. */
  function removeBond(b: BondDraft) {
    setDraft((d) => {
      if (!d) return d;
      const gone = d.vlans.filter((v) => v.parent === b.name);
      const removed = [...d.removed, ...(b.isNew ? [] : [b.name]), ...gone.filter((v) => !v.isNew).map(vlanName)];
      const ifaces = { ...d.ifaces };
      if (!b.isNew) b.members.forEach((m, k) => ifaces[m] && (ifaces[m] = { ...newEp(k === 0 ? 'dhcp' : 'none') }));
      return { ...d, bonds: d.bonds.filter((x) => x.key !== b.key), vlans: d.vlans.filter((v) => v.parent !== b.name), removed, ifaces };
    });
  }

  function removeVlan(v: VlanDraft) {
    setDraft((d) => (d ? { ...d, vlans: d.vlans.filter((x) => x.key !== v.key), removed: v.isNew ? d.removed : [...d.removed, vlanName(v)] } : d));
  }

  function addVlan() {
    setDraft((d) => {
      if (!d) return d;
      const first = vlanParents(d, data!)[0] ?? '';
      return { ...d, vlans: [...d.vlans, { ...newEp('dhcp'), key: `new-${nextKey++}`, parent: first, id: '', isNew: true }] };
    });
  }

  const bad = draft ? problem(draft) : '';
  const result = data.apply;
  const mem = draft ? memberCards(draft) : {};
  const showBonds = data.bonds.length > 0 || (draft?.bonds.length ?? 0) > 0 || !!draft;
  const showVlans = data.vlans.length > 0 || (draft?.vlans.length ?? 0) > 0 || !!draft;

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-semibold text-slate-100">
            <Network size={18} /> {t('Network')}
          </h1>
          <p className="mt-1 text-sm text-slate-500">{t('Network cards, gateway and DNS. Changes are rolled back if you do not confirm them.')}</p>
        </div>
        {!draft && !applying && (
          <button className={btnPrimary} onClick={startEdit}>
            {t('Edit')}
          </button>
        )}
      </div>

      {data.config_error && <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">{data.config_error}</p>}

      {applying && confirmed !== round && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4">
          <p className="flex items-center gap-2 text-sm font-medium text-amber-200">
            <AlertTriangle size={16} /> {ready ? t('Change applied: confirm within {n} seconds', { n: left }) : t('Applying the change…')}
          </p>
          <p className="mt-1 text-sm text-amber-100/80">
            {ready ? t('Does everything still work? Then confirm. If you do nothing, the previous setting is restored automatically.') : t('You can confirm as soon as the new settings are active.')}
          </p>
          <div className="mt-3 flex gap-2">
            <button className={btnPrimary} disabled={busy || !ready} onClick={() => void act(api.confirmNetwork, t('Confirmed'))}>
              {t('Confirm')}
            </button>
            <button className={btn} disabled={busy} onClick={() => void act(api.revertNetwork, t('Rolled back'))}>
              {t('Roll back now')}
            </button>
          </div>
          {newUrl && (
            <p className="mt-3 text-xs text-amber-100/70">
              {tx('Can you no longer confirm here because the IP has changed? Open {url}, log in again and confirm there.', { url: <a className="underline" href={newUrl}>{newUrl}</a> })}
            </p>
          )}
        </div>
      )}
      {showResult && (
        <div className={['flex items-start justify-between gap-3 rounded-lg border px-3 py-2 text-sm', result.state === 'failed' ? 'border-red-500/30 bg-red-500/10 text-red-300' : 'border-amber-500/30 bg-amber-500/10 text-amber-200'].join(' ')}>
          <span>{result.state === 'failed' ? t('Change failed: ') : t('Rolled back: ')}{result.message}</span>
          <button className="text-xs underline" onClick={dismissResult}>
            {t('close')}
          </button>
        </div>
      )}
      {msg && <p className={['text-sm', msg.ok ? 'text-emerald-400' : 'text-red-300'].join(' ')}>{msg.text}</p>}

      {data.interfaces.length === 0 && <p className="text-sm text-slate-400">{t('No physical network cards found.')}</p>}
      {data.interfaces.map((i) => {
        const d = draft?.ifaces[i.name];
        const bond = draft ? mem[i.name] : i.bond;
        const hasVlans = !!draft?.vlans.some((v) => v.parent === i.name);
        return (
          <section key={i.name} className="rounded-xl border border-slate-800 bg-slate-900/40 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-mono text-sm font-medium text-slate-100">{i.name}</h2>
              <span className={['rounded-full px-2 py-0.5 text-xs', i.carrier ? 'bg-emerald-500/10 text-emerald-400' : 'bg-slate-800 text-slate-400'].join(' ')}>
                {i.carrier ? t('connected') : t('not connected')}
              </span>
              {bond && <span className="rounded-full bg-violet-500/10 px-2 py-0.5 text-xs text-violet-300">{t('in {bond}', { bond })}</span>}
              {i.bridge && <span className="rounded-full bg-cyan-500/10 px-2 py-0.5 text-xs text-cyan-400">{t('bridge {name}', { name: i.bridge })}</span>}
              {i.is_default && <span className="rounded-full bg-cyan-500/10 px-2 py-0.5 text-xs text-cyan-400">{t('default route')}</span>}
              {!i.supported && <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-xs text-amber-300">{t('managed manually')}</span>}
            </div>
            <dl className="mt-3 grid grid-cols-[7rem_minmax(0,1fr)] gap-y-1.5 break-words text-sm sm:grid-cols-[9rem_minmax(0,1fr)]">
              <dt className="text-slate-500">{t('Addresses')}</dt>
              <dd className="font-mono text-slate-200">{i.addresses.length ? i.addresses.map((a) => <div key={a}>{a}</div>) : '—'}</dd>
              <dt className="text-slate-500">{t('Setting')}</dt>
              <dd className="text-slate-200">
                {bond ? t('Part of the bond {bond}', { bond }) : (
                  <>
                    {/* i18n-dynamic */}
                    {t(MODE[i.mode])}
                    {i.mode === 'static' && <span className="ml-2 font-mono text-slate-400">{i.address}{i.gateway && ` ${t('via {gateway}', { gateway: i.gateway })}`}</span>}
                  </>
                )}
              </dd>
              <dt className="text-slate-500">{t('Speed')}</dt>
              <dd className="text-slate-200">{speed(i)}</dd>
              <dt className="text-slate-500">MTU</dt>
              <dd className="text-slate-200">{i.mtu || '—'}</dd>
              <dt className="text-slate-500">{t('MAC address')}</dt>
              <dd className="font-mono text-slate-200">{i.mac || '—'}</dd>
            </dl>
            <NicHardware i={i} fw={data.firmware_install} busy={data.firmware_busy} onChanged={refresh} />
            {!i.supported && <p className="mt-3 text-xs text-amber-300/90">{t('Not managed by Sharvara: {reason}. It can only be changed by hand.', { reason: i.unsupported })}</p>}

            {d && !bond && (
              <div className="mt-4 border-t border-slate-800 pt-4">
                <EndpointForm id={i.name} d={d} onChange={(p) => upd(i.name, p)} allowNone allowManual={hasVlans} noneDisabled={i.mode !== 'none'} />
              </div>
            )}
            {d && bond && <p className="mt-4 border-t border-slate-800 pt-4 text-xs text-slate-500">{t('This card is part of the bond {bond}; it has no address of its own.', { bond })}</p>}
          </section>
        );
      })}

      {showBonds && (
        <BondsSection
          data={data}
          draft={draft}
          onAdd={addBond}
          onUpdate={updBond}
          onRemove={removeBond}
        />
      )}
      {showVlans && (
        <VlansSection
          data={data}
          draft={draft}
          onAdd={addVlan}
          onUpdate={updVlan}
          onRemove={removeVlan}
        />
      )}

      <section className="rounded-xl border border-slate-800 bg-slate-900/40 p-4">
        <h2 className="text-sm font-medium text-slate-100">{t('Gateway and DNS')}</h2>
        <dl className="mt-3 grid grid-cols-[7rem_minmax(0,1fr)] gap-y-1.5 break-words text-sm sm:grid-cols-[9rem_minmax(0,1fr)]">
          <dt className="text-slate-500">{t('Default gateway')}</dt>
          <dd className="font-mono text-slate-200">{data.gateway || '—'}</dd>
          <dt className="text-slate-500">{t('DNS servers')}</dt>
          <dd className="font-mono text-slate-200">
            {data.dns.length ? data.dns.map((s) => <div key={s}>{s}</div>) : '—'}
            {data.dns_from_dhcp && <span className="font-sans text-xs text-slate-500">{t('via DHCP')}</span>}
          </dd>
          <dt className="text-slate-500">{t('Search domain')}</dt>
          <dd className="font-mono text-slate-200">{data.search.length ? data.search.join(' ') : '—'}</dd>
        </dl>
        {draft && (
          <div className="mt-4 space-y-3 border-t border-slate-800 pt-4">
            <label className="flex items-center gap-2 text-sm text-slate-200">
              <input
                type="checkbox"
                checked={draft.dnsManual}
                onChange={(e) => setDraft({ ...draft, dnsManual: e.target.checked, servers: draft.servers || data.dns.join('\n'), search: draft.search || data.search.join(' ') })}
              />
              {t('Set DNS servers yourself (otherwise via DHCP)')}
            </label>
            {draft.dnsManual && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs text-slate-400">
                  {t('DNS servers (at most 3, one per line)')}
                  <textarea className={input + ' h-20'} value={draft.servers} onChange={(e) => setDraft({ ...draft, servers: e.target.value })} />
                </label>
                <label className="text-xs text-slate-400">
                  {t('Search domains (optional)')}
                  <input className={input} placeholder="lan" value={draft.search} onChange={(e) => setDraft({ ...draft, search: e.target.value })} />
                </label>
              </div>
            )}
          </div>
        )}
      </section>

      {draft && (
        <div className="space-y-2">
          {bad && <p className="text-sm text-amber-300">{bad}</p>}
          <div className="flex gap-2">
            <button className={btnPrimary} disabled={busy || !!bad} onClick={() => void apply()}>
              {t('Apply')}
            </button>
            <button className={btn} disabled={busy} onClick={() => setDraft(null)}>
              {t('Cancel')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** What a VLAN can sit on: a card that is not in a bond and has no bridge of its own, or a bond without one. */
function vlanParents(d: Draft, data: NetworkStatus): string[] {
  const mem = memberCards(d);
  const cards = data.interfaces.filter((i) => i.supported && !mem[i.name] && !d.ifaces[i.name]?.bridge).map((i) => i.name);
  const bonds = d.bonds.filter((b) => !b.bridge).map((b) => b.name);
  return [...cards, ...bonds];
}

const section = 'rounded-xl border border-slate-800 bg-slate-900/40 p-4';

function BondsSection({ data, draft, onAdd, onUpdate, onRemove }: { data: NetworkStatus; draft: Draft | null; onAdd: () => void; onUpdate: (key: string, p: Partial<BondDraft>) => void; onRemove: (b: BondDraft) => void }) {
  const mem = draft ? memberCards(draft) : {};
  const free = data.interfaces.filter((i) => i.supported && !mem[i.name]);
  return (
    <section className={section}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-medium text-slate-100">{t('Bonds')}</h2>
          <p className="mt-1 text-xs text-slate-500">{t('Two or more network cards combined into one connection: for when one of them fails, or for more bandwidth.')}</p>
        </div>
        {draft && (
          <button className={btn} onClick={onAdd} disabled={free.length < 2}>
            {t('Add a bond')}
          </button>
        )}
      </div>
      {!draft && data.bonds.length === 0 && <p className="mt-3 text-sm text-slate-500">{t('No bonds yet. Press Edit to make one.')}</p>}
      {draft
        ? draft.bonds.map((b) => <BondEdit key={b.key} b={b} data={data} cards={data.interfaces.filter((i) => i.supported && (!mem[i.name] || mem[i.name] === b.name)).map((i) => i.name)} hasVlans={draft.vlans.some((v) => v.parent === b.name)} onUpdate={(p) => onUpdate(b.key, p)} onRemove={() => onRemove(b)} />)
        : data.bonds.map((b) => <BondView key={b.name} b={b} modes={data.bond_modes} />)}
    </section>
  );
}

function modeLabel(modes: NetworkStatus['bond_modes'], id: string): string {
  const m = modes.find((x) => x.id === id);
  // i18n-dynamic: the labels of the bond modes come from the agent
  return m ? t(m.label) : id;
}

function BondView({ b, modes }: { b: NetBond; modes: NetworkStatus['bond_modes'] }) {
  return (
    <div className="mt-4 border-t border-slate-800 pt-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-mono text-sm font-medium text-slate-100">{b.name}</h3>
        <span className="rounded-full bg-violet-500/10 px-2 py-0.5 text-xs text-violet-300">{modeLabel(modes, b.bond_mode)}</span>
        {!b.present ? (
          <span className="rounded-full bg-red-500/10 px-2 py-0.5 text-xs text-red-300">{t('not started')}</span>
        ) : (
          <span className={['rounded-full px-2 py-0.5 text-xs', b.carrier ? 'bg-emerald-500/10 text-emerald-400' : 'bg-slate-800 text-slate-400'].join(' ')}>
            {tp('{n} of {total} card has a link', '{n} of {total} cards have a link', b.members.length, { n: b.linked.length, total: b.members.length })}
          </span>
        )}
        {b.bridge && <span className="rounded-full bg-cyan-500/10 px-2 py-0.5 text-xs text-cyan-400">{t('bridge {name}', { name: b.bridge })}</span>}
        {b.is_default && <span className="rounded-full bg-cyan-500/10 px-2 py-0.5 text-xs text-cyan-400">{t('default route')}</span>}
      </div>
      <dl className="mt-3 grid grid-cols-[7rem_minmax(0,1fr)] gap-y-1.5 break-words text-sm sm:grid-cols-[9rem_minmax(0,1fr)]">
        <dt className="text-slate-500">{t('Network cards')}</dt>
        <dd className="text-slate-200">
          {b.members.map((m) => (
            <div key={m} className="font-mono">
              {m}
              <span className="ml-2 font-sans text-xs text-slate-500">
                {b.linked.includes(m) ? t('link') : t('no link')}
                {b.active_member === m && ` · ${t('carries the traffic')}`}
              </span>
            </div>
          ))}
        </dd>
        <DeviceRows d={b} />
      </dl>
    </div>
  );
}

function DeviceRows({ d }: { d: NetBond | NetVLAN }) {
  return (
    <>
      <dt className="text-slate-500">{t('Addresses')}</dt>
      <dd className="font-mono text-slate-200">{d.addresses.length ? d.addresses.map((a) => <div key={a}>{a}</div>) : '—'}</dd>
      <dt className="text-slate-500">{t('Setting')}</dt>
      <dd className="text-slate-200">
        {/* i18n-dynamic */}
        {t(MODE[d.mode])}
        {d.mode === 'static' && <span className="ml-2 font-mono text-slate-400">{d.address}{d.gateway && ` ${t('via {gateway}', { gateway: d.gateway })}`}</span>}
      </dd>
      <dt className="text-slate-500">{t('Speed')}</dt>
      <dd className="text-slate-200">{speed(d)}</dd>
      <dt className="text-slate-500">MTU</dt>
      <dd className="text-slate-200">{d.mtu || '—'}</dd>
      <dt className="text-slate-500">{t('MAC address')}</dt>
      <dd className="font-mono text-slate-200">{d.mac || '—'}</dd>
    </>
  );
}

function BondEdit({ b, data, cards, hasVlans, onUpdate, onRemove }: { b: BondDraft; data: NetworkStatus; cards: string[]; hasVlans: boolean; onUpdate: (p: Partial<BondDraft>) => void; onRemove: () => void }) {
  const mode = data.bond_modes.find((m) => m.id === b.bondMode);
  return (
    <div className="mt-4 space-y-3 border-t border-slate-800 pt-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-mono text-sm font-medium text-slate-100">
          {b.name} {b.isNew && <span className="font-sans text-xs font-normal text-cyan-400">{t('new')}</span>}
        </h3>
        <button className={btnDanger} onClick={onRemove}>
          {t('Remove bond')}
        </button>
      </div>
      <label className="block text-xs text-slate-400">
        {t('Mode')}
        <select className={input + ' font-sans'} value={b.bondMode} onChange={(e) => onUpdate({ bondMode: e.target.value })}>
          {data.bond_modes.map((m) => (
            <option key={m.id} value={m.id}>{modeLabel(data.bond_modes, m.id)}</option>
          ))}
        </select>
        {/* i18n-dynamic: the notes come from the agent */}
        {mode && <span className="mt-1 block text-[11px] text-slate-500">{t(mode.note)}</span>}
      </label>
      <fieldset>
        <legend className="text-xs text-slate-400">{t('Network cards in the bond')}</legend>
        <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-200">
          {cards.map((c) => (
            <label key={c} className="flex items-center gap-2">
              <input type="checkbox" checked={b.members.includes(c)} onChange={(e) => onUpdate({ members: e.target.checked ? [...b.members, c].sort() : b.members.filter((m) => m !== c) })} />
              <span className="font-mono">{c}</span>
            </label>
          ))}
        </div>
        <p className="mt-1 text-xs text-slate-500">{t('The cards give up their own address; the bond gets one instead. Connect them all to the same switch or network.')}</p>
      </fieldset>
      <EndpointForm id={b.key} d={b} onChange={(p) => onUpdate(p)} allowManual={hasVlans || b.mode === 'manual'} />
    </div>
  );
}

function VlansSection({ data, draft, onAdd, onUpdate, onRemove }: { data: NetworkStatus; draft: Draft | null; onAdd: () => void; onUpdate: (key: string, p: Partial<VlanDraft>) => void; onRemove: (v: VlanDraft) => void }) {
  const parents = draft ? vlanParents(draft, data) : [];
  return (
    <section className={section}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-medium text-slate-100">{t('VLANs')}</h2>
          <p className="mt-1 text-xs text-slate-500">{t('A VLAN is a separate network on the same cable. The port of the switch has to pass that VLAN (tagged).')}</p>
        </div>
        {draft && (
          <button className={btn} onClick={onAdd} disabled={parents.length === 0}>
            {t('Add a VLAN')}
          </button>
        )}
      </div>
      {!draft && data.vlans.length === 0 && <p className="mt-3 text-sm text-slate-500">{t('No VLANs yet. Press Edit to make one.')}</p>}
      {draft
        ? draft.vlans.map((v) => <VlanEdit key={v.key} v={v} parents={parents.includes(v.parent) ? parents : [v.parent, ...parents].filter(Boolean)} onUpdate={(p) => onUpdate(v.key, p)} onRemove={() => onRemove(v)} />)
        : data.vlans.map((v) => <VlanView key={v.name} v={v} />)}
    </section>
  );
}

function VlanView({ v }: { v: NetVLAN }) {
  return (
    <div className="mt-4 border-t border-slate-800 pt-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-mono text-sm font-medium text-slate-100">{v.name}</h3>
        <span className="rounded-full bg-violet-500/10 px-2 py-0.5 text-xs text-violet-300">{t('VLAN {id}', { id: v.id })}</span>
        {!v.present && <span className="rounded-full bg-red-500/10 px-2 py-0.5 text-xs text-red-300">{t('not started')}</span>}
        {v.bridge && <span className="rounded-full bg-cyan-500/10 px-2 py-0.5 text-xs text-cyan-400">{t('bridge {name}', { name: v.bridge })}</span>}
        {v.is_default && <span className="rounded-full bg-cyan-500/10 px-2 py-0.5 text-xs text-cyan-400">{t('default route')}</span>}
      </div>
      <dl className="mt-3 grid grid-cols-[7rem_minmax(0,1fr)] gap-y-1.5 break-words text-sm sm:grid-cols-[9rem_minmax(0,1fr)]">
        <dt className="text-slate-500">{t('On')}</dt>
        <dd className="font-mono text-slate-200">{v.parent}</dd>
        <DeviceRows d={v} />
      </dl>
    </div>
  );
}

function VlanEdit({ v, parents, onUpdate, onRemove }: { v: VlanDraft; parents: string[]; onUpdate: (p: Partial<VlanDraft>) => void; onRemove: () => void }) {
  return (
    <div className="mt-4 space-y-3 border-t border-slate-800 pt-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-mono text-sm font-medium text-slate-100">
          {v.parent && v.id ? `${v.parent}.${v.id}` : t('New VLAN')} {v.isNew && <span className="font-sans text-xs font-normal text-cyan-400">{t('new')}</span>}
        </h3>
        <button className={btnDanger} onClick={onRemove}>
          {t('Remove VLAN')}
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-slate-400">
          {t('On')}
          <select className={input} value={v.parent} disabled={!v.isNew} onChange={(e) => onUpdate({ parent: e.target.value })}>
            {parents.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
        </label>
        <label className="text-xs text-slate-400">
          {t('VLAN number (1-4094)')}
          <input className={input} inputMode="numeric" placeholder="20" value={v.id} disabled={!v.isNew} onChange={(e) => onUpdate({ id: e.target.value.trim() })} />
        </label>
      </div>
      <EndpointForm id={v.key} d={v} onChange={(p) => onUpdate(p)} allowManual />
    </div>
  );
}
