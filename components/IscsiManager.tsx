// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { ReactNode, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Network, Plus, X } from 'lucide-react';
import { ConfirmActionPanel } from '@/components/ConfirmActionPanel';
import { Field, Hint, fieldGrid, fieldInput } from '@/components/Field';
import { Help } from '@/components/Help';
import { TabLink } from '@/components/TabLink';
import { useConfirmAction } from '@/hooks/useConfirmAction';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { formatBytes } from '@/lib/format';
import { t, tp } from '@/lib/i18n';
import type { IscsiCreateBody, IscsiCreateResponse, IscsiInfo, IscsiTarget, IscsiTargetSetResponse, IscsiVolume, Preview } from '@/lib/types';

// Shares → iSCSI: volumes are files on an extra pool, targets are what a client connects to. Everything that changes
// something goes through the preview → confirm flow; the CHAP password is shown once, on the result screen, and nowhere else.

const btn = 'rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-medium text-slate-950 hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40';
const btnGhost = 'rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-200 hover:border-slate-500 disabled:opacity-40';
const card = 'rounded-2xl border border-slate-800 bg-slate-900/50 p-5';

const NAME_RE = /^[a-z0-9][a-z0-9-]{0,47}$/;
const IQN_RE = /^iqn\.[0-9]{4}-[0-9]{2}\.[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[a-z0-9._:-]{1,100})?$/;
const CHAP_USER_RE = /^[A-Za-z0-9._-]{1,32}$/;

export function platformLabel(id: string): string {
  switch (id) {
    case 'vmware':
      return t('VMware ESXi');
    case 'modern':
      return t('Windows / Linux / other');
    case 'legacy':
      return t('Older systems (512-byte blocks)');
    case 'xen':
      return t('Xen / XenServer');
    default:
      return id;
  }
}

function stateBadge(s: IscsiTarget['state']): { label: string; cls: string } {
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

/** Runs one confirm-token action: the preview is fetched at once, then confirm; closing hands control back and refreshes. */
export function RunConfirm<T>({ call, label, renderResult, onClose }: { call: (dryRun: boolean, token?: string) => Promise<Preview | T>; label: string; renderResult?: (r: T) => ReactNode; onClose: () => void }) {
  const { state, preview, confirm, reset } = useConfirmAction<T>(call);
  useEffect(() => {
    void preview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <ConfirmActionPanel
      state={state}
      onConfirm={(p) => void confirm(p)}
      onReset={() => {
        reset();
        onClose();
      }}
      confirmButtonLabel={label}
      renderResult={renderResult}
    />
  );
}

function Secret({ user, secret }: { user: string; secret: string }) {
  return (
    <div className="mt-2 rounded-lg border border-amber-900/50 bg-amber-950/20 p-3 text-sm text-amber-100">
      <p className="font-medium">{t('CHAP password: it is shown only now. Write it down or put it in the client at once.')}</p>
      <p className="mt-1 break-all font-mono text-xs">
        {t('User')}: <span className="select-all">{user}</span> · {t('Password')}: <span className="select-all">{secret}</span>
      </p>
    </div>
  );
}

// ── on / off ────────────────────────────────────────────────

function EnableCard({ info, onChanged }: { info: IscsiInfo; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={card}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-medium text-slate-200">
          <Network size={15} className="text-cyan-400" /> {t('iSCSI')}
          <span className={`rounded border px-2 py-0.5 text-xs ${info.enabled ? 'border-emerald-900/60 bg-emerald-950/60 text-emerald-300' : 'border-slate-700 bg-slate-800 text-slate-400'}`}>{info.enabled ? t('On') : t('Off')}</span>
        </h2>
        {!open && (
          <button className={info.enabled ? btnGhost : btn} onClick={() => setOpen(true)}>
            {info.enabled ? t('Turn off') : t('Turn on')}
          </button>
        )}
      </div>
      <Help className="mt-2 text-xs text-slate-500">
        {t('iSCSI gives another machine a disk from this NAS, over the network. A volume is a file on an extra pool; a target is what the client connects to. Only the clients you name can connect, and nothing listens until a target has an address, a client and a volume.')}
      </Help>
      {open && (
        <RunConfirm
          call={(dry, tok) => api.iscsiEnable(!info.enabled, dry, tok)}
          label={info.enabled ? t('Turn iSCSI off') : t('Turn iSCSI on')}
          onClose={() => {
            setOpen(false);
            onChanged();
          }}
        />
      )}
    </div>
  );
}

// ── targets ─────────────────────────────────────────────────

type TargetAct = { target: IscsiTarget; kind: 'remove-client' | 'chap-on' | 'chap-rotate' | 'chap-off' | 'delete' | 'delete-all'; client?: string };

function TargetAction({ act, onClose }: { act: TargetAct; onClose: () => void }) {
  const name = act.target.name;
  const done = (r: IscsiTargetSetResponse) => (r.chap_secret ? <Secret user={r.chap_user} secret={r.chap_secret} /> : null);
  if (act.kind === 'delete' || act.kind === 'delete-all') {
    return <RunConfirm<unknown> call={(d, tok) => api.iscsiTargetDelete(name, act.kind === 'delete-all', d, tok)} label={t('Delete target')} onClose={onClose} />;
  }
  return (
    <RunConfirm<IscsiTargetSetResponse>
      call={(d, tok) => api.iscsiTargetSet({ name, action: act.kind, client: act.client }, d, tok)}
      label={act.kind === 'remove-client' ? t('Remove client') : act.kind === 'chap-off' ? t('Turn CHAP off') : act.kind === 'chap-on' ? t('Turn CHAP on') : t('New CHAP password')}
      renderResult={done}
      onClose={onClose}
    />
  );
}

function AddClient({ target, onClose }: { target: IscsiTarget; onClose: () => void }) {
  const [iqn, setIqn] = useState('');
  const [go, setGo] = useState(false);
  const bad = iqn !== '' && !IQN_RE.test(iqn);
  if (go) return <RunConfirm<IscsiTargetSetResponse> call={(d, tok) => api.iscsiTargetSet({ name: target.name, action: 'add-client', client: iqn }, d, tok)} label={t('Allow this client')} onClose={onClose} />;
  return (
    <div className="mt-2 flex flex-wrap items-start gap-2">
      <div>
        <input className={fieldInput('w-80 max-w-full')} value={iqn} onChange={(e) => setIqn(e.target.value.trim())} placeholder="iqn.1993-08.org.debian:01:…" aria-label={t('Client name (initiator name)')} />
        {bad && <p className="mt-1 text-xs text-amber-400">{t('That is not an initiator name (iqn.yyyy-mm.domain:name, lowercase).')}</p>}
      </div>
      <button className={btn} disabled={!IQN_RE.test(iqn)} onClick={() => setGo(true)}>{t('Show preview')}</button>
      <button className={btnGhost} onClick={onClose}>{t('Cancel')}</button>
    </div>
  );
}

function TargetsCard({ info, onChanged }: { info: IscsiInfo; onChanged: () => void }) {
  const [act, setAct] = useState<TargetAct | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const finish = () => {
    setAct(null);
    setAdding(null);
    onChanged();
  };
  return (
    <div className={card}>
      <h2 className="text-sm font-medium text-slate-200">{t('Targets')}</h2>
      {info.targets.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">{t('No targets yet. Make one with “New iSCSI volume”: it creates the volume and the target in one go.')}</p>
      ) : (
        <div className="mt-2">
          {info.targets.map((tg) => {
            const b = stateBadge(tg.state);
            const busy = tg.sessions.length > 0;
            const mine = act?.target.name === tg.name;
            return (
              <div key={tg.name} className="border-t border-slate-800/70 py-3 first:border-t-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-slate-100">{tg.name}</span>
                  <span className={`rounded border px-2 py-0.5 text-xs ${b.cls}`}>{b.label}</span>
                  {busy && <span className="text-xs text-slate-400">{tp('{n} client connected', '{n} clients connected', tg.sessions.length)}</span>}
                </div>
                <p className="mt-1 break-all font-mono text-xs text-slate-400 select-all">{tg.iqn}</p>
                {tg.why && tg.state !== 'active' && <p className="mt-1 text-xs text-amber-300">{tg.why}</p>}
                <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                  <dt className="text-slate-500">{t('Address')}</dt>
                  <dd className="text-slate-300">{tg.portals.map((p) => `${p}:${info.port}`).join(', ') || '—'}</dd>
                  <dt className="text-slate-500">{t('Volumes')}</dt>
                  <dd className="text-slate-300">{tg.luns.map((l, i) => `LUN ${i}: ${l}`).join(', ') || '—'}</dd>
                  <dt className="text-slate-500">{t('Clients')}</dt>
                  <dd className="text-slate-300">
                    {tg.clients.map((c) => (
                      <span key={c} className="mr-2 inline-flex items-center gap-1 break-all">
                        {c}
                        {tg.sessions.includes(c) && <span className="text-emerald-400">●</span>}
                        <button aria-label={t('Remove client')} title={t('Remove client')} disabled={busy} className="text-slate-600 hover:text-red-400 disabled:opacity-30" onClick={() => setAct({ target: tg, kind: 'remove-client', client: c })}>
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </dd>
                  <dt className="text-slate-500">CHAP</dt>
                  <dd className="text-slate-300">{tg.chap ? t('On, user {user}', { user: tg.chap_user }) : <span className="text-amber-300">{t('Off: the listed clients log in without a password')}</span>}</dd>
                </dl>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button className={btnGhost} disabled={busy} onClick={() => setAdding(tg.name)}><Plus size={12} className="mr-1 inline" />{t('Add client')}</button>
                  {tg.chap ? (
                    <>
                      <button className={btnGhost} disabled={busy} onClick={() => setAct({ target: tg, kind: 'chap-rotate' })}>{t('New CHAP password')}</button>
                      <button className={btnGhost} disabled={busy} onClick={() => setAct({ target: tg, kind: 'chap-off' })}>{t('Turn CHAP off')}</button>
                    </>
                  ) : (
                    <button className={btnGhost} disabled={busy} onClick={() => setAct({ target: tg, kind: 'chap-on' })}>{t('Turn CHAP on')}</button>
                  )}
                  <button className={btnGhost} disabled={busy} onClick={() => setAct({ target: tg, kind: 'delete' })}>{t('Delete target, keep volumes')}</button>
                  <button className="rounded-lg border border-red-900/60 px-3 py-1.5 text-xs text-red-300 hover:bg-red-950/40 disabled:opacity-40" disabled={busy} onClick={() => setAct({ target: tg, kind: 'delete-all' })}>
                    {t('Delete target and its volumes')}
                  </button>
                </div>
                {busy && <p className="mt-2 text-xs text-slate-500">{t('A client is connected. Log it out first: a change switches the target off for a moment.')}</p>}
                {adding === tg.name && <AddClient target={tg} onClose={finish} />}
                {mine && act && <TargetAction act={act} onClose={finish} />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── volumes ─────────────────────────────────────────────────

function VolumesCard({ info, onChanged }: { info: IscsiInfo; onChanged: () => void }) {
  const [del, setDel] = useState<string | null>(null);
  return (
    <div className={card}>
      <h2 className="text-sm font-medium text-slate-200">{t('Volumes')}</h2>
      {info.volumes.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">{t('No volumes yet.')}</p>
      ) : (
        <div className="mt-2">
          {info.volumes.map((v: IscsiVolume) => (
            <div key={v.name} className="border-t border-slate-800/70 py-2.5 first:border-t-0">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 text-sm text-slate-100">
                  {v.name} <span className="ml-2 text-xs text-slate-500">{v.gib} GiB · {t('uses {size}', { size: formatBytes(v.used_bytes) })} · {v.pool} · {platformLabel(v.platform)}{v.safe_writes ? ` · ${t('safe writes')}` : ''}</span>
                  <span className="ml-2 text-xs text-slate-400">{v.target ? t('in target {name}', { name: v.target }) : t('free (not in a target)')}</span>
                  {!v.present && <span className="ml-2 text-xs text-amber-300">{t('the file or its pool is not there')}</span>}
                </div>
                {!v.target && (
                  <button className={btnGhost} onClick={() => setDel(v.name)}>{t('Delete volume')}</button>
                )}
              </div>
              {del === v.name && (
                <RunConfirm<unknown>
                  call={(d, tok) => api.iscsiVolumeDelete(v.name, d, tok)}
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

// ── the wizard: Target → Volume → Access ────────────────────

function connectionLines(r: IscsiCreateResponse): string {
  const addr = `${r.portals[0]}:${r.port}`;
  const lines = [`sudo iscsiadm -m node -o new -T ${r.iqn} -p ${addr}`];
  if (r.chap_user) {
    lines.push(`sudo iscsiadm -m node -T ${r.iqn} -p ${addr} -o update -n node.session.auth.authmethod -v CHAP`);
    lines.push(`sudo iscsiadm -m node -T ${r.iqn} -p ${addr} -o update -n node.session.auth.username -v ${r.chap_user}`);
    lines.push(`sudo iscsiadm -m node -T ${r.iqn} -p ${addr} -o update -n node.session.auth.password -v '<the password above>'`);
  }
  lines.push(`sudo iscsiadm -m node -T ${r.iqn} -p ${addr} --login`);
  return lines.join('\n');
}

function Result({ r }: { r: IscsiCreateResponse }) {
  return (
    <div className="mt-1 space-y-2 text-sm text-slate-200">
      <p>{t('Volume {v} is ready in target {tg}.', { v: r.volume, tg: r.target })}</p>
      <p className="break-all font-mono text-xs text-slate-400 select-all">{r.iqn}</p>
      <p className="text-xs text-slate-400">{t('Address: {a}', { a: r.portals.map((p) => `${p}:${r.port}`).join(', ') })}</p>
      {r.chap_secret && <Secret user={r.chap_user} secret={r.chap_secret} />}
      {r.notes && r.notes.length > 0 && <p className="text-xs text-amber-300">{r.notes.join(' ')}</p>}
      <details className="text-xs text-slate-400">
        <summary className="cursor-pointer text-slate-300">{t('How to connect')}</summary>
        <p className="mt-2">{t('Linux (open-iscsi):')}</p>
        <pre className="mt-1 overflow-x-auto whitespace-pre rounded bg-slate-950 p-2 text-[11px] text-slate-300">{connectionLines(r)}</pre>
        <p className="mt-2">{t('The default time a Linux client waits for a NAS that restarts is 120 seconds; set node.session.timeo.replacement_timeout to 300 so it waits longer.')}</p>
        <p className="mt-2">{t('Windows: iSCSI Initiator → Targets → Quick Connect (address above), then Connect → Advanced → CHAP to enter the user and password.')}</p>
        <p className="mt-2">{t('VMware: Storage adapters → Add software iSCSI adapter → Dynamic discovery → the address above, and fill in CHAP under Authentication.')}</p>
      </details>
    </div>
  );
}

function Wizard({ info, onClose, onDone }: { info: IscsiInfo; onClose: () => void; onDone: () => void }) {
  const usable = info.targets.filter((tg) => tg.luns.length < 8 && tg.sessions.length === 0);
  const pools = info.pools.filter((p) => p.mounted);
  const [step, setStep] = useState(1);
  const [existing, setExisting] = useState('');
  const [newName, setNewName] = useState('');
  const [volume, setVolume] = useState('');
  const [pool, setPool] = useState(pools[0]?.name ?? '');
  // a sensible start: 100 GiB, or half of what the first pool has free when that is less
  const [gib, setGib] = useState(Math.max(1, Math.min(100, Math.floor(((pools[0]?.free_bytes ?? 0) / 2 ** 30) * 0.5))));
  const [platform, setPlatform] = useState('modern');
  const [safe, setSafe] = useState(false);
  const [portals, setPortals] = useState<string[]>(info.addresses.length === 1 ? info.addresses : []);
  const [clientsText, setClientsText] = useState('');
  const [chap, setChap] = useState(true);
  const [chapUser, setChapUser] = useState('sharvara');
  const [started, setStarted] = useState(false);

  const isNew = existing === '';
  const clients = useMemo(() => clientsText.split(/[\s,]+/).filter(Boolean), [clientsText]);
  const poolInfo = pools.find((p) => p.name === pool);
  const taken = (n: string) => info.volumes.some((v) => v.name === n) || info.targets.some((tg) => tg.name === n);

  const err1 = isNew ? (!NAME_RE.test(newName) ? t('Name the target: lowercase letters, digits and -, up to 48 characters.') : info.targets.some((tg) => tg.name === newName) ? t('A target with that name exists.') : '') : '';
  const err2 =
    pools.length === 0
      ? t('There is no extra pool yet.')
      : !NAME_RE.test(volume)
        ? t('Name the volume: lowercase letters, digits and -, up to 48 characters.')
        : info.volumes.some((v) => v.name === volume)
          ? t('A volume with that name exists.')
          : gib < 1 || gib > 65536
            ? t('The size must be 1 GiB to 64 TiB.')
            : poolInfo && gib * 2 ** 30 > poolInfo.free_bytes * 0.95
              ? t('That does not fit: {free} is free on {pool} and 5% stays free.', { free: formatBytes(poolInfo.free_bytes), pool })
              : '';
  const err3 = !isNew
    ? ''
    : portals.length === 0
      ? t('Choose at least one address to listen on.')
      : clients.length === 0
        ? t('Name at least one client that may connect. A target is never open to everyone.')
        : clients.find((c) => !IQN_RE.test(c))
          ? t('“{c}” is not an initiator name (iqn.yyyy-mm.domain:name, lowercase).', { c: clients.find((c) => !IQN_RE.test(c)) ?? '' })
          : chap && !CHAP_USER_RE.test(chapUser)
            ? t('The CHAP user has 1 to 32 letters, digits, . - or _.')
            : '';

  const body: IscsiCreateBody = {
    target: isNew ? '' : existing,
    new_target: isNew ? newName : '',
    volume,
    pool,
    gib,
    platform,
    safe_writes: safe,
    portals: isNew ? portals : [],
    clients: isNew ? clients : [],
    chap: isNew && chap,
    chap_user: isNew && chap ? chapUser : '',
  };
  const stepErr = [err1, err2, err3][step - 1];
  const last = isNew ? 3 : 2;
  const names = [t('Target'), t('Volume'), t('Access')];

  return (
    <div className={card}>
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium text-slate-200">{t('New iSCSI volume')}</h2>
        <button className="text-slate-500 hover:text-slate-200" aria-label={t('Close')} onClick={onClose}><X size={16} /></button>
      </div>
      <ol className="mt-3 flex flex-wrap gap-2 text-xs">
        {names.slice(0, last).map((n, i) => (
          <li key={n} className={`rounded-full border px-3 py-1 ${step === i + 1 ? 'border-cyan-500 text-cyan-300' : 'border-slate-700 text-slate-500'}`}>{i + 1}. {n}</li>
        ))}
      </ol>

      {pools.length === 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-amber-900/50 bg-amber-950/20 p-3 text-sm text-amber-200">
          <span>{t('iSCSI volumes live on an extra pool, and there is none yet. Make one under Storage → Extra pools.')}</span>
          <TabLink href="/storage/#extra" className={`${btn} inline-block`}>{t('Go to Extra pools')}</TabLink>
        </div>
      )}

      {started ? (
        <RunConfirm<IscsiCreateResponse>
          call={(d, tok) => api.iscsiCreate(body, d, tok)}
          label={t('Create volume')}
          renderResult={(r) => <Result r={r} />}
          onClose={() => {
            setStarted(false);
            onDone();
          }}
        />
      ) : (
        <div className="mt-4 max-w-3xl space-y-3">
          {step === 1 && (
            <>
              <Field label={t('Which target?')} hint={t('A target is what a client connects to. Put the volume in a new one, or add it to a target as another disk (a target that has a client connected cannot be changed).')}>
                <select className={fieldInput('w-80 max-w-full')} value={existing} onChange={(e) => setExisting(e.target.value)}>
                  <option value="">{t('A new target')}</option>
                  {usable.map((tg) => <option key={tg.name} value={tg.name}>{t('Add to {name}', { name: tg.name })}</option>)}
                </select>
              </Field>
              {isNew && (
                <Field label={t('Name of the new target')} hint={t('Part of the name clients see. It cannot be changed later.')}>
                  <input className={fieldInput('w-64')} value={newName} onChange={(e) => setNewName(e.target.value.toLowerCase())} placeholder="vmstore" />
                </Field>
              )}
            </>
          )}
          {step === 2 && (
            <div className={fieldGrid}>
              <Field label={t('Name of the volume')}>
                <input className={fieldInput('w-full')} value={volume} onChange={(e) => setVolume(e.target.value.toLowerCase())} placeholder="vmstore-disk1" />
              </Field>
              <Field label={t('Extra pool')} hint={poolInfo ? t('{free} free of {total}.', { free: formatBytes(poolInfo.free_bytes), total: formatBytes(poolInfo.total_bytes) }) : undefined}>
                <select className={fieldInput('w-full')} value={pool} onChange={(e) => setPool(e.target.value)}>
                  {pools.map((p) => <option key={p.name} value={p.name}>{p.name} ({p.profile})</option>)}
                </select>
              </Field>
              <Field label={t('Size (GiB)')} hint={t('The file is sparse: it only takes space when the client writes. It cannot be made smaller later.')}>
                <input type="number" min={1} className={fieldInput('w-28')} value={gib} onChange={(e) => setGib(Math.floor(Number(e.target.value)))} />
              </Field>
              <Field label={t('Use for')} hint={t('Sets the block size of the disk.')}>
                <select className={fieldInput('w-full')} value={platform} onChange={(e) => setPlatform(e.target.value)}>
                  {info.platforms.map((p) => <option key={p.id} value={p.id}>{platformLabel(p.id)}</option>)}
                </select>
              </Field>
              <div className="md:col-span-2 2xl:col-span-3">
                <label className="flex items-center gap-2 text-sm text-slate-200">
                  <input type="checkbox" checked={safe} onChange={(e) => setSafe(e.target.checked)} />
                  {t('Safe writes (slower)')}
                </label>
                <Hint>{t('By default the volume uses a write cache, like other iSCSI targets: the client flushes it when its file system asks to, which is fast. With safe writes every write waits for the disk: safest, but several times slower. It cannot be changed later.')}</Hint>
              </div>
            </div>
          )}
          {step === 3 && (
            <>
              <fieldset>
                <legend className="text-xs font-medium text-slate-400">{t('Listen on')}</legend>
                <div className="mt-1.5 flex flex-wrap gap-3">
                  {info.addresses.map((a) => (
                    <label key={a} className="flex items-center gap-2 text-sm text-slate-200">
                      <input type="checkbox" checked={portals.includes(a)} onChange={(e) => setPortals(e.target.checked ? [...portals, a] : portals.filter((x) => x !== a))} />
                      {a}:{info.port}
                    </label>
                  ))}
                </div>
                <Hint>{t('The addresses of this NAS a client can use. Use the one on your storage network.')}</Hint>
              </fieldset>
              <Field label={t('Clients that may connect (initiator names, one per line)')} hint={t('On Linux it is in /etc/iscsi/initiatorname.iscsi, on Windows in the iSCSI Initiator, on VMware on the software iSCSI adapter.')}>
                <textarea className={fieldInput('w-full max-w-xl') + ' font-mono'} rows={3} value={clientsText} onChange={(e) => setClientsText(e.target.value)} placeholder="iqn.1993-08.org.debian:01:a72bde6eb89e" />
              </Field>
              <label className="flex items-center gap-2 text-sm text-slate-200">
                <input type="checkbox" checked={chap} onChange={(e) => setChap(e.target.checked)} />
                {t('Ask for a CHAP password')}
              </label>
              {chap ? (
                <Field label={t('CHAP user')} hint={t('The password is made for you when you confirm and shown once.')}>
                  <input className={fieldInput('w-48')} value={chapUser} onChange={(e) => setChapUser(e.target.value)} />
                </Field>
              ) : (
                <p className="text-xs text-amber-300">{t('Without CHAP, anyone who can reach this NAS and uses a listed initiator name can connect. Only do this on a network you fully control.')}</p>
              )}
            </>
          )}
          {stepErr && <p className="text-xs text-amber-400">{stepErr}</p>}
          <div className="flex gap-2 pt-1">
            {step > 1 && <button className={btnGhost} onClick={() => setStep(step - 1)}><ChevronLeft size={12} className="mr-1 inline" />{t('Back')}</button>}
            {step < last ? (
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

export function IscsiManager() {
  const { data, refresh } = usePolling(api.getIscsi, 8000, []);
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
              <button className={btn} onClick={() => setWizard(true)}><Plus size={12} className="mr-1 inline" />{t('New iSCSI volume')}</button>
            </div>
          )}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <TargetsCard info={data} onChanged={refresh} />
            <VolumesCard info={data} onChanged={refresh} />
          </div>
        </>
      )}
    </div>
  );
}
