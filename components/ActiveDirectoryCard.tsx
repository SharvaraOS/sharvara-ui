// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

// Active Directory: make the NAS a member of a Windows domain, so domain users and groups can be given
// access to folders (Rechten) like local ones. The password of the account that adds the computer is used once.

import { useState } from 'react';
import { Building2, ChevronDown, ChevronRight } from 'lucide-react';
import { ConfirmActionPanel } from '@/components/ConfirmActionPanel';
import { Help } from '@/components/Help';
import { useConfirmAction } from '@/hooks/useConfirmAction';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { locale, t } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';
import type { ADJoinInput, ADStatus, ShareOKResponse } from '@/lib/types';

const input = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 outline-none focus:border-cyan-500 disabled:opacity-50';
const btn = 'rounded-md border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:border-cyan-500 hover:text-cyan-400 disabled:cursor-not-allowed disabled:opacity-40';
const label = 'mb-1 block text-xs text-slate-400';

export function ActiveDirectoryCard({ alwaysOpen = false }: { alwaysOpen?: boolean }) {
  const { data, error, refresh } = usePolling(api.getAD, 15_000, [], { refreshOnChange: true });
  // Most NAS owners have no Windows domain: the card stays folded until the NAS is a member (or the owner opens it).
  const [chosen, setChosen] = useState<boolean | null>(null);
  if (error && !data) return null; // the page's own error panel already says why
  if (!data) return null;
  const open = alwaysOpen || (chosen ?? data.joined);
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
      <button
        type="button"
        onClick={() => !alwaysOpen && setChosen(!open)}
        aria-expanded={open}
        className={`flex w-full items-center justify-between gap-2 text-left ${alwaysOpen ? 'cursor-default' : ''}`}
      >
        <h2 className="flex items-center gap-2 text-sm font-medium text-slate-200">
          <Building2 size={15} /> Active Directory
          {data.joined && (
            <span className={`rounded-full px-2 py-0.5 text-xs font-normal ${data.checking ? 'bg-slate-800 text-slate-400' : data.healthy ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-300'}`}>
              {data.checking ? t('checking…') : data.healthy ? t('connected') : t('connection failed')}
            </span>
          )}
        </h2>
        {!alwaysOpen && (open ? <ChevronDown size={15} className="text-slate-500" /> : <ChevronRight size={15} className="text-slate-500" />)}
      </button>
      {!open && <p className="mt-1 text-xs text-slate-500">{data.joined ? t('Member of {realm}.', { realm: data.config.realm }) : t('For a Windows domain at the office. Not needed for home use.')}</p>}
      {open && (
        <>
          <Help className="mt-1 text-xs text-slate-500">
            {tx('Make the NAS a member of a Windows domain, so domain users and groups can reach the shares with their own password. You give them permissions per folder under {perm}, just like local users. Local SMB users keep working as usual.', { perm: <em>{t('Permissions')}</em> })}
          </Help>
          {data.joined ? <Joined status={data} onChanged={refresh} /> : <JoinForm onChanged={refresh} />}
        </>
      )}
    </div>
  );
}

function Joined({ status, onChanged }: { status: ADStatus; onChanged: () => void }) {
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [open, setOpen] = useState(false);
  const { state, preview, confirm, reset } = useConfirmAction<ShareOKResponse>((dry, token) => api.leaveAD(user.trim(), password, dry, token));
  const locked = state.kind !== 'idle' && state.kind !== 'error';
  return (
    <div className="mt-3 text-sm">
      <p className="flex flex-wrap items-center gap-2 text-slate-300">
        {tx('Member of {realm}', { realm: <span className="font-mono text-cyan-400">{status.config.realm}</span> })}
        <span className="text-xs text-slate-500">({t('domain {name}', { name: status.config.workgroup })})</span>
        <span className={`rounded-full px-2 py-0.5 text-xs ${status.checking ? 'bg-slate-800 text-slate-400' : status.healthy ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-300'}`}>
          {status.checking ? t('checking the connection…') : status.healthy ? t('connection works') : t('connection failed')}
        </span>
      </p>
      {!status.checking && !status.healthy && status.message && <p className="mt-1 text-xs text-red-300">{status.message}</p>}
      {status.config.joined_at && <p className="mt-1 text-xs text-slate-500">{t('Added on {time}.', { time: new Date(status.config.joined_at).toLocaleString(locale()) })}</p>}
      {status.shares_using_ad.length > 0 && <p className="mt-1 text-xs text-slate-500">{t('Shares with domain users: {list}.', { list: status.shares_using_ad.join(', ') })}</p>}
      <p className="mt-2 text-xs text-slate-500">{t('Give a domain user or group access via Permissions at a folder (choose under “Domain (Active Directory)”).')}</p>

      {!open ? (
        <button className={`${btn} mt-3`} onClick={() => setOpen(true)}>{t('Remove from the domain…')}</button>
      ) : (
        <div className="mt-3 rounded-lg border border-red-900/50 bg-red-950/10 p-3">
          <p className="text-xs text-red-300">{t('Domain users can then no longer reach the shares.')}</p>
          <p className="mt-1 text-xs text-slate-400">{t('Enter a domain administrator to also delete the computer account in the domain; leave empty to only detach the NAS.')}</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <input className={input} placeholder={t('administrator (optional)')} value={user} disabled={locked} onChange={(e) => setUser(e.target.value)} autoComplete="off" />
            <input className={input} type="password" placeholder={t('password')} value={password} disabled={locked} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
          </div>
          {(state.kind === 'idle' || state.kind === 'error') && (
            <div className="mt-3 flex gap-2">
              <button className={btn} onClick={() => void preview()}>{t('Show preview')}</button>
              <button className={btn} onClick={() => { setOpen(false); reset(); }}>{t('Cancel')}</button>
            </div>
          )}
          <ConfirmActionPanel
            state={state}
            onConfirm={(p) => void confirm(p).then(() => { setPassword(''); onChanged(); })}
            onReset={() => { reset(); setPassword(''); setOpen(false); onChanged(); }}
            confirmButtonLabel={t('Remove from the domain')}
            renderResult={(r) => <p className="mt-1 text-emerald-400">{r.message}</p>}
          />
        </div>
      )}
    </div>
  );
}

function JoinForm({ onChanged }: { onChanged: () => void }) {
  const [f, setF] = useState<ADJoinInput>({ realm: '', workgroup: '', dc: '', user: '', password: '', ou: '' });
  const set = (patch: Partial<ADJoinInput>) => setF((x) => ({ ...x, ...patch }));
  const { state, preview, confirm, reset } = useConfirmAction<ShareOKResponse>((dry, token) => api.joinAD(f, dry, token));
  const locked = state.kind !== 'idle' && state.kind !== 'error';
  const ready = f.realm.trim() !== '' && f.user.trim() !== '' && f.password !== '';
  return (
    <div className="mt-3">
      <div className="grid grid-cols-6 gap-2">
        <div className="col-span-6 sm:col-span-3">
          <label className={label}>{t('Domain name')}</label>
          <input className={input} value={f.realm} disabled={locked} onChange={(e) => set({ realm: e.target.value.trim() })} placeholder={t('e.g. office.local')} autoComplete="off" />
        </div>
        <div className="col-span-3 sm:col-span-1">
          <label className={label} title={t('Empty = the first part of the domain name')}>{t('NetBIOS name')}</label>
          <input className={input} value={f.workgroup} disabled={locked} onChange={(e) => set({ workgroup: e.target.value.trim() })} placeholder={t('OFFICE')} autoComplete="off" />
        </div>
        <div className="col-span-3 sm:col-span-2">
          <label className={label} title={t('Optional: via which domain controller the NAS is added')}>{t('Domain controller')}</label>
          <input className={input} value={f.dc} disabled={locked} onChange={(e) => set({ dc: e.target.value.trim() })} placeholder={t('e.g. dc1.office.local')} autoComplete="off" />
        </div>
        <div className="col-span-3">
          <label className={label}>{t('Account that may add computers')}</label>
          <input className={input} value={f.user} disabled={locked} onChange={(e) => set({ user: e.target.value.trim() })} placeholder="Administrator" autoComplete="off" />
        </div>
        <div className="col-span-3">
          <label className={label}>{t('Password')}</label>
          <input className={input} type="password" value={f.password} disabled={locked} onChange={(e) => set({ password: e.target.value })} autoComplete="new-password" />
        </div>
        <div className="col-span-6">
          <label className={label}>{t('Location of the computer account (optional)')}</label>
          <input className={input} value={f.ou} disabled={locked} onChange={(e) => set({ ou: e.target.value.trim() })} placeholder={t('e.g. OU=NAS,OU=Servers')} autoComplete="off" />
        </div>
      </div>
      <p className="mt-3 text-xs text-slate-500">
        {t('Beforehand: set the DNS server of this NAS to the domain controller (otherwise it does not find the domain) and make sure the clock does not differ by more than 5 minutes. The password is used once and not stored.')}
      </p>
      {(state.kind === 'idle' || state.kind === 'error') && (
        <button className={`${btn} mt-3`} disabled={!ready} onClick={() => void preview()}>{t('Show preview')}</button>
      )}
      <ConfirmActionPanel
        state={state}
        onConfirm={(p) => void confirm(p).then(() => { set({ password: '' }); onChanged(); })}
        onReset={() => { reset(); set({ password: '' }); onChanged(); }}
        confirmButtonLabel={t('Add to the domain')}
        renderResult={(r) => <p className="mt-1 text-emerald-400">{r.message}</p>}
      />
    </div>
  );
}
