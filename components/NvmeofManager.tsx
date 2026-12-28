// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { ReactNode, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, KeyRound, Network, Plus, X } from 'lucide-react';
import { Field, Hint, fieldGrid, fieldInput } from '@/components/Field';
import { Help } from '@/components/Help';
import { RunConfirm } from '@/components/IscsiManager';
import { TabLink } from '@/components/TabLink';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { formatBytes } from '@/lib/format';
import { t, tp } from '@/lib/i18n';
import type { NvmeofCreateBody, NvmeofCreateResponse, NvmeofHostKey, NvmeofInfo, NvmeofSetResponse, NvmeofSubsystem, NvmeofVolume } from '@/lib/types';

// Shares → NVMe-oF: volumes are files on an extra pool, subsystems are what a client connects to. Everything that changes
// something goes through the preview → confirm flow; a key (DH-HMAC-CHAP) is shown once, on the result screen, and nowhere else.

const btn = 'rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-medium text-slate-950 hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40';
const btnGhost = 'rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-200 hover:border-slate-500 disabled:opacity-40';
const card = 'rounded-2xl border border-slate-800 bg-slate-900/50 p-5';

const NAME_RE = /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,47}$/;
// A host NQN: nqn.yyyy-mm.domain[:text], which includes the default of Linux, nqn.2014-08.org.nvmexpress:uuid:<uuid>.
const NQN_RE = /^nqn\.[0-9]{4}-[0-9]{2}\.[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[A-Za-z0-9._:-]{1,120})?$/;
const validNQN = (s: string) => s.length <= 223 && NQN_RE.test(s);

/** The private ranges (10/8, 172.16/12, 192.168/16): outside them authentication cannot be off. */
function isPrivate(ip: string): boolean {
  const p = ip.split('.').map(Number);
  const [a = -1, b = -1] = p;
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n))) return false;
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

function stateBadge(s: NvmeofSubsystem['state']): { label: string; cls: string } {
  switch (s) {
    case 'active':
      return { label: t('Active'), cls: 'bg-emerald-950/60 text-emerald-300 border-emerald-900/60' };
    case 'idle':
      return { label: t('Waiting'), cls: 'bg-amber-950/50 text-amber-300 border-amber-900/50' };
    case 'error':
      return { label: t('Error'), cls: 'bg-red-950/50 text-red-300 border-red-900/50' };
    default:
      return { label: t('Off'), cls: 'bg-slate-800 text-slate-400 border-slate-700' };
  }
}

function Keys({ keys }: { keys: NvmeofHostKey[] }) {
  if (keys.length === 0) return null;
  return (
    <div className="mt-2 rounded-lg border border-amber-900/50 bg-amber-950/20 p-3 text-sm text-amber-100">
      <p className="font-medium">{t('Keys: they are shown only now. Write each one down or put it in its client at once.')}</p>
      {keys.map((k) => (
        <p key={k.host} className="mt-2 break-all font-mono text-xs">
          <span className="text-amber-300">{k.host}</span>
          <br />
          <span className="select-all">{k.key}</span>
        </p>
      ))}
    </div>
  );
}

/** "Disconnect the connected clients": the same words and the same switch wherever a change would cut them off. */
function Force({ clients, on, set }: { clients: string[]; on: boolean; set: (v: boolean) => void }) {
  if (clients.length === 0) return null;
  return (
    <label className="mt-2 flex items-start gap-2 text-xs text-amber-300">
      <input type="checkbox" className="mt-0.5" checked={on} onChange={(e) => set(e.target.checked)} />
      <span>{t('Clients are connected to this address ({ips}). The NAS cannot see which subsystem they use; tick this to go on anyway. If they use this one, they lose their disk at once.', { ips: clients.join(', ') })}</span>
    </label>
  );
}

// ── on / off ────────────────────────────────────────────────

function EnableCard({ info, onChanged }: { info: NvmeofInfo; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [force, setForce] = useState(false);
  const clients = useMemo(() => [...new Set(info.connections.map((c) => c.client))], [info.connections]);
  return (
    <div className={card}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-medium text-slate-200">
          <Network size={15} className="text-cyan-400" /> {t('NVMe-oF')}
          <span className={`rounded border px-2 py-0.5 text-xs ${info.enabled ? 'border-emerald-900/60 bg-emerald-950/60 text-emerald-300' : 'border-slate-700 bg-slate-800 text-slate-400'}`}>{info.enabled ? t('On') : t('Off')}</span>
        </h2>
        {!open && (
          <button className={info.enabled ? btnGhost : btn} onClick={() => setOpen(true)}>
            {info.enabled ? t('Turn off') : t('Turn on')}
          </button>
        )}
      </div>
      <Help className="mt-2 text-xs text-slate-500">
        {t('NVMe-oF (NVMe over TCP) gives another machine a disk from this NAS, over the network, like iSCSI but with less overhead and several queues. A volume is a file on an extra pool; a subsystem is what the client connects to. Only the clients you name can connect, and nothing listens until a subsystem has an address, a client and a volume. It pays off from 10 GbE up and with many requests at once; on 1 GbE the network is the limit and iSCSI is just as fast.')}
      </Help>
      {open && (
        <>
          {info.enabled && <Force clients={clients} on={force} set={setForce} />}
          <RunConfirm
            key={String(force)}
            call={(dry, tok) => api.nvmeofEnable(!info.enabled, force, dry, tok)}
            label={info.enabled ? t('Turn NVMe-oF off') : t('Turn NVMe-oF on')}
            onClose={() => {
              setOpen(false);
              setForce(false);
              onChanged();
            }}
          />
        </>
      )}
    </div>
  );
}

// ── subsystems ──────────────────────────────────────────────

type SubAct = {
  sub: NvmeofSubsystem;
  kind: 'remove-host' | 'rotate-key' | 'auth-on' | 'auth-off' | 'set-listen' | 'delete' | 'delete-all';
  host?: string;
  listen?: string[];
};

function SubAction({ act, force, onClose }: { act: SubAct; force: boolean; onClose: () => void }) {
  const name = act.sub.name;
  if (act.kind === 'delete' || act.kind === 'delete-all') {
    return <RunConfirm<unknown> key={String(force)} call={(d, tok) => api.nvmeofSubsystemDelete(name, act.kind === 'delete-all', force, d, tok)} label={t('Delete subsystem')} onClose={onClose} />;
  }
  const label =
    act.kind === 'remove-host' ? t('Remove client') : act.kind === 'auth-off' ? t('Turn authentication off') : act.kind === 'auth-on' ? t('Turn authentication on') : act.kind === 'set-listen' ? t('Change addresses') : t('New key');
  return (
    <RunConfirm<NvmeofSetResponse>
      key={String(force)}
      call={(d, tok) => api.nvmeofSubsystemSet({ name, action: act.kind, host: act.host, listen: act.listen, force }, d, tok)}
      label={label}
      renderResult={(r) => <Keys keys={r.keys} />}
      onClose={onClose}
    />
  );
}

function AddHost({ sub, onClose }: { sub: NvmeofSubsystem; onClose: () => void }) {
  const [nqn, setNqn] = useState('');
  const [go, setGo] = useState(false);
  const bad = nqn !== '' && !validNQN(nqn);
  if (go) {
    return (
      <RunConfirm<NvmeofSetResponse>
        call={(d, tok) => api.nvmeofSubsystemSet({ name: sub.name, action: 'add-host', host: nqn }, d, tok)}
        label={t('Allow this client')}
        renderResult={(r) => <Keys keys={r.keys} />}
        onClose={onClose}
      />
    );
  }
  return (
    <div className="mt-2 flex flex-wrap items-start gap-2">
      <div>
        <input className={fieldInput('w-96 max-w-full')} value={nqn} onChange={(e) => setNqn(e.target.value.trim())} placeholder="nqn.2014-08.org.nvmexpress:uuid:…" aria-label={t('Client name (host NQN)')} />
        {bad && <p className="mt-1 text-xs text-amber-400">{t('That is not a host NQN (nqn.yyyy-mm.domain:name).')}</p>}
      </div>
      <button className={btn} disabled={!validNQN(nqn)} onClick={() => setGo(true)}>{t('Show preview')}</button>
      <button className={btnGhost} onClick={onClose}>{t('Cancel')}</button>
    </div>
  );
}

function ListenEditor({ sub, info, onPick, onClose }: { sub: NvmeofSubsystem; info: NvmeofInfo; onPick: (l: string[]) => void; onClose: () => void }) {
  const [sel, setSel] = useState<string[]>(sub.listen);
  const needsAuth = sel.some((a) => !isPrivate(a)) && !sub.auth;
  return (
    <div className="mt-2">
      <div className="flex flex-wrap gap-3">
        {info.addresses.map((a) => (
          <label key={a} className="flex items-center gap-2 text-sm text-slate-200">
            <input type="checkbox" checked={sel.includes(a)} onChange={(e) => setSel(e.target.checked ? [...sel, a] : sel.filter((x) => x !== a))} />
            {a}:{info.port}
          </label>
        ))}
      </div>
      {needsAuth && <p className="mt-1 text-xs text-amber-400">{t('An address outside the private ranges needs authentication. Turn it on first.')}</p>}
      <div className="mt-2 flex gap-2">
        <button className={btn} disabled={sel.length === 0 || needsAuth} onClick={() => onPick(sel)}>{t('Show preview')}</button>
        <button className={btnGhost} onClick={onClose}>{t('Cancel')}</button>
      </div>
    </div>
  );
}

function SubsystemsCard({ info, onChanged }: { info: NvmeofInfo; onChanged: () => void }) {
  const [act, setAct] = useState<SubAct | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [force, setForce] = useState<Record<string, boolean>>({});
  const finish = () => {
    setAct(null);
    setAdding(null);
    setEditing(null);
    onChanged();
  };
  return (
    <div className={card}>
      <h2 className="text-sm font-medium text-slate-200">{t('Subsystems')}</h2>
      {info.subsystems.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">{t('No subsystems yet. Make one with “New NVMe-oF volume”: it creates the volume and the subsystem in one go.')}</p>
      ) : (
        <div className="mt-2">
          {info.subsystems.map((s) => {
            const b = stateBadge(s.state);
            const mine = act?.sub.name === s.name;
            const f = !!force[s.name];
            return (
              <div key={s.name} className="border-t border-slate-800/70 py-3 first:border-t-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-slate-100">{s.name}</span>
                  <span className={`rounded border px-2 py-0.5 text-xs ${b.cls}`}>{b.label}</span>
                  {s.clients.length > 0 && <span className="text-xs text-slate-400">{tp('{n} client connected', '{n} clients connected', s.clients.length)}</span>}
                </div>
                <p className="mt-1 break-all font-mono text-xs text-slate-400 select-all">{s.nqn}</p>
                {s.why && s.state !== 'active' && <p className="mt-1 text-xs text-amber-300">{s.why}</p>}
                <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                  <dt className="text-slate-500">{t('Address')}</dt>
                  <dd className="text-slate-300">{s.listen.map((p) => `${p}:${info.port}`).join(', ') || '—'}</dd>
                  <dt className="text-slate-500">{t('Volume')}</dt>
                  <dd className="text-slate-300">{s.namespaces.join(', ') || '—'}</dd>
                  <dt className="text-slate-500">{t('Clients')}</dt>
                  <dd className="text-slate-300">
                    {s.hosts.map((h) => (
                      <span key={h.nqn} className="mr-3 inline-flex items-center gap-1 break-all">
                        {h.auth && <KeyRound size={11} className="text-emerald-400" aria-label={t('has a key')} />}
                        {h.nqn}
                        {h.auth && (
                          <button className="text-slate-500 hover:text-cyan-300" title={t('New key')} aria-label={t('New key')} onClick={() => setAct({ sub: s, kind: 'rotate-key', host: h.nqn })}>
                            ↻
                          </button>
                        )}
                        <button aria-label={t('Remove client')} title={t('Remove client')} className="text-slate-600 hover:text-red-400" onClick={() => setAct({ sub: s, kind: 'remove-host', host: h.nqn })}>
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </dd>
                  <dt className="text-slate-500">{t('Authentication')}</dt>
                  <dd className="text-slate-300">{s.auth ? t('On (DH-HMAC-CHAP)') : <span className="text-amber-300">{t('Off: the listed clients connect without a key')}</span>}</dd>
                  {s.clients.length > 0 && (
                    <>
                      <dt className="text-slate-500">{t('Connected from')}</dt>
                      <dd className="text-slate-300">{s.clients.join(', ')}</dd>
                    </>
                  )}
                </dl>
                <Force clients={s.clients} on={f} set={(v) => setForce({ ...force, [s.name]: v })} />
                <div className="mt-2 flex flex-wrap gap-2">
                  <button className={btnGhost} onClick={() => setAdding(s.name)}><Plus size={12} className="mr-1 inline" />{t('Add client')}</button>
                  <button className={btnGhost} onClick={() => setEditing(s.name)}>{t('Change addresses')}</button>
                  {s.auth ? (
                    <button className={btnGhost} disabled={s.listen.some((a) => !isPrivate(a))} title={s.listen.some((a) => !isPrivate(a)) ? t('An address outside the private ranges needs authentication.') : undefined} onClick={() => setAct({ sub: s, kind: 'auth-off' })}>
                      {t('Turn authentication off')}
                    </button>
                  ) : (
                    <button className={btnGhost} onClick={() => setAct({ sub: s, kind: 'auth-on' })}>{t('Turn authentication on')}</button>
                  )}
                  <button className={btnGhost} onClick={() => setAct({ sub: s, kind: 'delete' })}>{t('Delete subsystem, keep volume')}</button>
                  <button className="rounded-lg border border-red-900/60 px-3 py-1.5 text-xs text-red-300 hover:bg-red-950/40" onClick={() => setAct({ sub: s, kind: 'delete-all' })}>
                    {t('Delete subsystem and its volume')}
                  </button>
                </div>
                {adding === s.name && <AddHost sub={s} onClose={finish} />}
                {editing === s.name && !mine && <ListenEditor sub={s} info={info} onPick={(l) => setAct({ sub: s, kind: 'set-listen', listen: l })} onClose={() => setEditing(null)} />}
                {mine && act && <SubAction act={act} force={f} onClose={finish} />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── volumes ─────────────────────────────────────────────────

function VolumesCard({ info, onChanged }: { info: NvmeofInfo; onChanged: () => void }) {
  const [del, setDel] = useState<string | null>(null);
  return (
    <div className={card}>
      <h2 className="text-sm font-medium text-slate-200">{t('Volumes')}</h2>
      {info.volumes.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">{t('No volumes yet.')}</p>
      ) : (
        <div className="mt-2">
          {info.volumes.map((v: NvmeofVolume) => (
            <div key={v.name} className="border-t border-slate-800/70 py-2.5 first:border-t-0">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 text-sm text-slate-100">
                  {v.name} <span className="ml-2 text-xs text-slate-500">{v.gib} GiB · {t('uses {size}', { size: formatBytes(v.used_bytes) })} · {v.pool}</span>
                  <span className="ml-2 text-xs text-slate-400">{v.subsystem ? t('in subsystem {name}', { name: v.subsystem }) : t('free (not in a subsystem)')}</span>
                  {!v.present && <span className="ml-2 text-xs text-amber-300">{t('the file or its pool is not there')}</span>}
                </div>
                {!v.subsystem && <button className={btnGhost} onClick={() => setDel(v.name)}>{t('Delete volume')}</button>}
              </div>
              {del === v.name && (
                <RunConfirm<unknown>
                  call={(d, tok) => api.nvmeofVolumeDelete(v.name, d, tok)}
                  label={t('Delete volume')}
                  onClose={() => {
                    setDel(null);
                    onChanged();
                  }}
                />
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── who is connected ────────────────────────────────────────

function ConnectionsCard({ info }: { info: NvmeofInfo }) {
  return (
    <div className={card}>
      <h2 className="text-sm font-medium text-slate-200">{t('Connections')}</h2>
      <Help className="mt-2 text-xs text-slate-500">
        {t('The kernel does not say which client is connected to which subsystem, so this is per address of this NAS. A client normally has one connection for commands and several for data.')}
      </Help>
      {info.connections.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">{t('Nobody is connected.')}</p>
      ) : (
        <table className="mt-3 w-full text-left text-xs">
          <thead className="text-slate-500">
            <tr>
              <th className="pb-1 font-medium">{t('Address of the NAS')}</th>
              <th className="pb-1 font-medium">{t('Client')}</th>
              <th className="pb-1 font-medium">{t('Connections')}</th>
            </tr>
          </thead>
          <tbody className="text-slate-300">
            {info.connections.map((c) => (
              <tr key={`${c.listen}-${c.client}`} className="border-t border-slate-800/70">
                <td className="py-1">{c.listen}:{info.port}</td>
                <td className="py-1">{c.client}</td>
                <td className="py-1">{c.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

// ── the wizard: Subsystem → Volume → Access ─────────────────

function connectionLines(r: NvmeofCreateResponse, host: string): string {
  const a = `-a ${r.listen[0]} -s ${r.port}`;
  const key = r.keys.find((k) => k.host === host);
  const connect = `sudo nvme connect -t tcp ${a} -n ${r.nqn}${key ? " --dhchap-secret='<the key of this client above>'" : ''}`;
  return ['sudo modprobe nvme-tcp', `sudo nvme discover -t tcp ${a}`, connect].join('\n');
}

function Result({ r, hosts }: { r: NvmeofCreateResponse; hosts: string[] }) {
  return (
    <div className="mt-1 space-y-2 text-sm text-slate-200">
      <p>{t('Volume {v} is ready in subsystem {s}.', { v: r.volume, s: r.subsystem })}</p>
      <p className="break-all font-mono text-xs text-slate-400 select-all">{r.nqn}</p>
      <p className="text-xs text-slate-400">{t('Address: {a}', { a: r.listen.map((p) => `${p}:${r.port}`).join(', ') })}</p>
      <Keys keys={r.keys} />
      {r.notes && r.notes.length > 0 && <p className="text-xs text-amber-300">{r.notes.join(' ')}</p>}
      <details className="text-xs text-slate-400" open>
        <summary className="cursor-pointer text-slate-300">{t('How to connect')}</summary>
        <p className="mt-2">{t('Linux (nvme-cli), on the client:')}</p>
        {hosts.map((h) => (
          <div key={h}>
            {hosts.length > 1 && <p className="mt-2 break-all text-slate-300">{t('For client {nqn}:', { nqn: h })}</p>}
            <pre className="mt-1 overflow-x-auto whitespace-pre rounded bg-slate-950 p-2 text-[11px] text-slate-300">{connectionLines(r, h)}</pre>
            {r.keys.length > 0 && !r.keys.some((k) => k.host === h) && (
              <p className="mt-1 text-amber-300">{t('No new key was made for this client: it keeps the key it already has.')}</p>
            )}
          </div>
        ))}
        <p className="mt-2">{t('The client is known by its host NQN, which is in /etc/nvme/hostnqn. The new disk shows up as /dev/nvmeXnY; put a file system on it the first time.')}</p>
        <p className="mt-2">{t('If this NAS restarts while the disk is mounted on the client, the client normally waits and connects again by itself once the NAS is back, as long as that is within about ten minutes. After that the disk is gone from the client and has to be connected again with the commands above. If the file system on the client reports errors anyway, unmount it, run “sudo nvme ns-rescan /dev/nvme0” and mount it again. The safest way is to unmount it before restarting this NAS.')}</p>
      </details>
    </div>
  );
}

function Wizard({ info, onClose, onDone }: { info: NvmeofInfo; onClose: () => void; onDone: () => void }) {
  const pools = info.pools.filter((p) => p.mounted);
  const [step, setStep] = useState(1);
  const [subsystem, setSubsystem] = useState('');
  const [volume, setVolume] = useState('');
  const [pool, setPool] = useState(pools[0]?.name ?? '');
  const [gib, setGib] = useState(Math.max(1, Math.min(100, Math.floor(((pools[0]?.free_bytes ?? 0) / 2 ** 30) * 0.5))));
  const [listen, setListen] = useState<string[]>(info.addresses.length === 1 ? info.addresses : []);
  const [hostsText, setHostsText] = useState('');
  const [auth, setAuth] = useState(true);
  const [started, setStarted] = useState(false);

  const hosts = useMemo(() => hostsText.split(/[\s,]+/).filter(Boolean), [hostsText]);
  const poolInfo = pools.find((p) => p.name === pool);
  const forced = listen.some((a) => !isPrivate(a)); // outside the private ranges authentication cannot be off
  const authOn = auth || forced;

  const err1 = !NAME_RE.test(subsystem) ? t('Name the subsystem: letters, digits, . - and _, up to 48 characters, not starting with a dot.') : info.subsystems.some((s) => s.name === subsystem) ? t('A subsystem with that name exists.') : '';
  const err2 =
    pools.length === 0
      ? t('There is no extra pool yet.')
      : !NAME_RE.test(volume)
        ? t('Name the volume: letters, digits, . - and _, up to 48 characters, not starting with a dot.')
        : info.volumes.some((v) => v.name === volume)
          ? t('A volume with that name exists.')
          : gib < 1 || gib > 65536
            ? t('The size must be 1 GiB to 64 TiB.')
            : poolInfo && gib * 2 ** 30 > poolInfo.free_bytes * 0.95
              ? t('That does not fit: {free} is free on {pool} and 5% stays free.', { free: formatBytes(poolInfo.free_bytes), pool })
              : '';
  const badHost = hosts.find((h) => !validNQN(h));
  const err3 =
    listen.length === 0
      ? t('Choose at least one address to listen on.')
      : hosts.length === 0
        ? t('Name at least one client that may connect. A subsystem is never open to everyone.')
        : badHost
          ? t('“{c}” is not a host NQN (nqn.yyyy-mm.domain:name).', { c: badHost })
          : '';

  const body: NvmeofCreateBody = { subsystem, volume, pool, gib, listen, hosts, auth: authOn };
  const stepErr = [err1, err2, err3][step - 1];
  const names = [t('Subsystem'), t('Volume'), t('Access')];

  return (
    <div className={card}>
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium text-slate-200">{t('New NVMe-oF volume')}</h2>
        <button className="text-slate-500 hover:text-slate-200" aria-label={t('Close')} onClick={onClose}><X size={16} /></button>
      </div>
      <ol className="mt-3 flex flex-wrap gap-2 text-xs">
        {names.map((n, i) => (
          <li key={n} className={`rounded-full border px-3 py-1 ${step === i + 1 ? 'border-cyan-500 text-cyan-300' : 'border-slate-700 text-slate-500'}`}>{i + 1}. {n}</li>
        ))}
      </ol>

      {pools.length === 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-amber-900/50 bg-amber-950/20 p-3 text-sm text-amber-200">
          <span>{t('NVMe-oF volumes live on an extra pool, and there is none yet. Make one under Storage → Extra pools.')}</span>
          <TabLink href="/storage/#extra" className={`${btn} inline-block`}>{t('Go to Extra pools')}</TabLink>
        </div>
      )}

      {started ? (
        <RunConfirm<NvmeofCreateResponse>
          call={(d, tok) => api.nvmeofCreate(body, d, tok)}
          label={t('Create volume')}
          renderResult={(r) => <Result r={r} hosts={hosts} />}
          onClose={() => {
            setStarted(false);
            onDone();
          }}
        />
      ) : (
        <div className="mt-4 max-w-3xl space-y-3">
          {step === 1 && (
            <Field label={t('Name of the subsystem')} hint={t('A subsystem is what a client connects to. The name is part of the NQN the client sees and cannot be changed later. A subsystem has one volume.')}>
              <input className={fieldInput('w-64')} value={subsystem} onChange={(e) => setSubsystem(e.target.value)} placeholder="vmstore" />
            </Field>
          )}
          {step === 2 && (
            <div className={fieldGrid}>
              <Field label={t('Name of the volume')}>
                <input className={fieldInput('w-full')} value={volume} onChange={(e) => setVolume(e.target.value)} placeholder="vmstore-disk1" />
              </Field>
              <Field label={t('Extra pool')} hint={poolInfo ? t('{free} free of {total}.', { free: formatBytes(poolInfo.free_bytes), total: formatBytes(poolInfo.total_bytes) }) : undefined}>
                <select className={fieldInput('w-full')} value={pool} onChange={(e) => setPool(e.target.value)}>
                  {pools.map((p) => <option key={p.name} value={p.name}>{p.name} ({p.profile})</option>)}
                </select>
              </Field>
              <Field label={t('Size (GiB)')} hint={t('The file is sparse: it only takes space when the client writes. It cannot be made smaller later. It is not compressed: compression does not work on a disk file.')}>
                <input type="number" min={1} className={fieldInput('w-28')} value={gib} onChange={(e) => setGib(Math.floor(Number(e.target.value)))} />
              </Field>
            </div>
          )}
          {step === 3 && (
            <>
              <fieldset>
                <legend className="text-xs font-medium text-slate-400">{t('Listen on')}</legend>
                <div className="mt-1.5 flex flex-wrap gap-3">
                  {info.addresses.map((a) => (
                    <label key={a} className="flex items-center gap-2 text-sm text-slate-200">
                      <input type="checkbox" checked={listen.includes(a)} onChange={(e) => setListen(e.target.checked ? [...listen, a] : listen.filter((x) => x !== a))} />
                      {a}:{info.port}
                    </label>
                  ))}
                </div>
                <Hint>{t('The addresses of this NAS a client can use. Use the one on your storage network.')}</Hint>
              </fieldset>
              <Field label={t('Clients that may connect (host NQNs, one per line)')} hint={t('On Linux it is in /etc/nvme/hostnqn (run “cat /etc/nvme/hostnqn” on the client).')}>
                <textarea className={fieldInput('w-full max-w-xl') + ' font-mono'} rows={3} value={hostsText} onChange={(e) => setHostsText(e.target.value)} placeholder="nqn.2014-08.org.nvmexpress:uuid:4c4c4544-0042-5a10-8052-b4c04f4d3432" />
              </Field>
              {hosts.length > 1 && <p className="text-xs text-amber-300">{t('More than one client on one volume corrupts it unless they use a cluster file system.')}</p>}
              <label className="flex items-center gap-2 text-sm text-slate-200">
                <input type="checkbox" checked={authOn} disabled={forced} onChange={(e) => setAuth(e.target.checked)} />
                {t('Ask for a key (DH-HMAC-CHAP)')}
              </label>
              {forced ? (
                <Hint>{t('One of the addresses is outside the private ranges (10/8, 172.16/12, 192.168/16): authentication cannot be off there.')}</Hint>
              ) : authOn ? (
                <Hint>{t('A key is made for each client when you confirm and shown once.')}</Hint>
              ) : (
                <p className="text-xs text-amber-300">{t('Without a key, anyone who can reach this NAS and uses a listed host NQN can connect. Only do this on a network that is yours alone.')}</p>
              )}
            </>
          )}
          {stepErr && <p className="text-xs text-amber-400">{stepErr}</p>}
          <div className="flex gap-2 pt-1">
            {step > 1 && <button className={btnGhost} onClick={() => setStep(step - 1)}><ChevronLeft size={12} className="mr-1 inline" />{t('Back')}</button>}
            {step < 3 ? (
              <button className={btn} disabled={!!stepErr} onClick={() => setStep(step + 1)}>{t('Next')}<ChevronRight size={12} className="ml-1 inline" /></button>
            ) : (
              <button className={btn} disabled={!!stepErr} onClick={() => setStarted(true)}>{t('Show preview')}</button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── the page ────────────────────────────────────────────────

export function NvmeofManager(): ReactNode {
  const { data, refresh } = usePolling(api.getNvmeof, 8000, []);
  const [wizard, setWizard] = useState(false);
  if (!data) return <p className="text-sm text-slate-500">{t('Loading…')}</p>;
  return (
    <div className="space-y-6">
      <EnableCard info={data} onChanged={refresh} />
      {data.enabled && (
        <>
          {data.problems.length > 0 && (
            <div className="rounded-lg border border-amber-900/50 bg-amber-950/20 p-3 text-sm text-amber-200">
              {data.problems.map((p) => <p key={p}>{p}</p>)}
            </div>
          )}
          {wizard ? (
            <Wizard info={data} onClose={() => setWizard(false)} onDone={() => { setWizard(false); refresh(); }} />
          ) : (
            <div>
              <button className={btn} onClick={() => setWizard(true)}><Plus size={12} className="mr-1 inline" />{t('New NVMe-oF volume')}</button>
            </div>
          )}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <SubsystemsCard info={data} onChanged={refresh} />
            <VolumesCard info={data} onChanged={refresh} />
          </div>
          <ConnectionsCard info={data} />
        </>
      )}
    </div>
  );
}
