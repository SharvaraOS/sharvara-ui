// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { FormEvent, useState } from 'react';
import { KeyRound, ShieldOff, Trash2, Users } from 'lucide-react';
import { usePolling } from '@/hooks/usePolling';
import { useAuth } from '@/hooks/useAuth';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { L, t } from '@/lib/i18n';
import { Role, UserInfo } from '@/lib/types';

const input = 'mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 outline-none focus:border-cyan-500 disabled:opacity-50';
const btn = 'rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:border-cyan-500 hover:text-cyan-400 disabled:cursor-not-allowed disabled:opacity-40';
const dangerBtn = 'rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:border-red-500 hover:text-red-400 disabled:cursor-not-allowed disabled:opacity-40';

const ROLES: { value: Role; label: string }[] = [
  { value: 'viewer', label: L('Viewer — view only') },
  { value: 'operator', label: L('Operator — operate SnapRAID and Docker') },
  { value: 'admin', label: L('Admin — everything, including formatting and administration') },
];

function errText(e: unknown): string {
  return e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error');
}

/**
 * Dashboard accounts (admin channel only). Every change needs a recently
 * confirmed password: when the server says so, we ask for it and retry the
 * same action. These are NOT the SMB users — those live on the Shares page.
 */
export function UserManagement() {
  const { user: me } = useAuth();
  const { data, error, refresh } = usePolling(api.listUsers, 20_000, []);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<(() => Promise<void>) | null>(null);
  const [reconfirmPw, setReconfirmPw] = useState('');
  const [resetFor, setResetFor] = useState<UserInfo | null>(null);
  const [resetPw, setResetPw] = useState('');

  // create form
  const [newName, setNewName] = useState('');
  const [newPw, setNewPw] = useState('');
  const [newRole, setNewRole] = useState<Role>('viewer');

  async function run(fn: () => Promise<void>, okText: string) {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      setMsg({ ok: true, text: okText });
      setPending(null);
      refresh();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'password_reconfirmation_required') {
        setPending(() => async () => run(fn, okText));
      } else {
        setMsg({ ok: false, text: errText(e) });
      }
    } finally {
      setBusy(false);
    }
  }

  async function confirmAndRetry(e: FormEvent) {
    e.preventDefault();
    const retry = pending;
    setBusy(true);
    try {
      await api.reconfirmPassword(reconfirmPw);
      setReconfirmPw('');
      setPending(null);
      setBusy(false);
      if (retry) await retry();
    } catch (err) {
      setBusy(false);
      setMsg({ ok: false, text: err instanceof ApiError && err.code === 'invalid_credentials' ? t('That password is not right.') : errText(err) });
    }
  }

  function create(e: FormEvent) {
    e.preventDefault();
    void run(async () => {
      await api.createUser(newName, newPw, newRole);
      setNewName('');
      setNewPw('');
      setNewRole('viewer');
    }, t('User {name} created. An admin must then set up 2FA themselves and have a device certificate before the admin channel works.', { name: newName }));
  }

  function saveReset(e: FormEvent) {
    e.preventDefault();
    const u = resetFor;
    if (!u) return;
    void run(async () => {
      await api.setUserPassword(u.id, resetPw);
      setResetFor(null);
      setResetPw('');
    }, t('Password of {name} changed; they have been signed out everywhere.', { name: u.username }));
  }

  if (!data) {
    return error ? <p className="text-sm text-red-300">{t('Cannot fetch the users: {message}', { message: error.message })}</p> : null;
  }

  const nameOK = /^[a-z0-9][a-z0-9._-]{0,31}$/.test(newName);
  const pwOK = newPw.length >= 12;

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
      <h2 className="mb-1 flex items-center gap-2 text-sm font-medium text-slate-300">
        <Users size={15} className="text-cyan-400" />
        {t('Users')}
      </h2>
      <p className="mb-4 text-xs text-slate-500">
        {t('Accounts for this dashboard. Users for file sharing (SMB) you manage on the Shares page.')}
      </p>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="text-slate-500">
            <tr>
              <th className="py-1.5 pr-3 font-medium">{t('User')}</th>
              <th className="py-1.5 pr-3 font-medium">{t('Role')}</th>
              <th className="py-1.5 pr-3 font-medium">2FA</th>
              <th className="py-1.5 font-medium" />
            </tr>
          </thead>
          <tbody>
            {data.users.map((u) => {
              const self = me?.id === u.id;
              return (
                <tr key={u.id} className="border-t border-slate-800">
                  <td className="py-2 pr-3 font-mono text-cyan-400">{u.username}{self && <span className="ml-2 font-sans text-slate-500">({t('you')})</span>}</td>
                  <td className="py-2 pr-3">
                    <select
                      className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200 disabled:opacity-40"
                      value={u.role}
                      disabled={busy || self}
                      aria-label={t('Role of {name}', { name: u.username })}
                      onChange={(e) => void run(() => api.setUserRole(u.id, e.target.value as Role), t('Role of {name} changed.', { name: u.username }))}
                    >
                      {/* i18n-dynamic */}
                      {ROLES.map((r) => <option key={r.value} value={r.value}>{t(r.label)}</option>)}
                    </select>
                  </td>
                  <td className="py-2 pr-3 text-slate-400">{u.totp_enabled ? t('on') : t('off')}</td>
                  <td className="py-2 text-right">
                    <div className="flex justify-end gap-1.5">
                      <button className={btn} disabled={busy || self} title={t('Set a new password')} onClick={() => { setResetFor(u); setResetPw(''); }}>
                        <KeyRound size={12} className="inline" /> {t('Password')}
                      </button>
                      <button
                        className={btn}
                        disabled={busy || self || !u.totp_enabled}
                        title={t('Turn 2FA off, for example if the phone is lost')}
                        onClick={() => { if (window.confirm(t('Turn off the 2FA of {name}? They are signed out everywhere.', { name: u.username }))) void run(() => api.resetUserTotp(u.id), t('2FA of {name} has been turned off.', { name: u.username })); }}
                      >
                        <ShieldOff size={12} className="inline" /> 2FA
                      </button>
                      <button
                        className={dangerBtn}
                        disabled={busy || self}
                        title={t('Remove user')}
                        onClick={() => { if (window.confirm(t('Remove user {name}? This cannot be undone.', { name: u.username }))) void run(() => api.deleteUser(u.id), t('User {name} removed.', { name: u.username })); }}
                      >
                        <Trash2 size={12} className="inline" /> {t('Remove')}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {resetFor && (
        <form onSubmit={saveReset} className="mt-4 rounded-lg border border-slate-800 p-3">
          <label htmlFor="reset-pw" className="text-xs text-slate-500">{t('New password for {name} (at least 12 characters)', { name: resetFor.username })}</label>
          <input id="reset-pw" type="password" autoComplete="new-password" className={input} value={resetPw} onChange={(e) => setResetPw(e.target.value)} />
          <div className="mt-2 flex gap-2">
            <button type="submit" className={btn} disabled={busy || resetPw.length < 12}>{t('Save')}</button>
            <button type="button" className={btn} onClick={() => { setResetFor(null); setResetPw(''); }}>{t('Cancel')}</button>
          </div>
        </form>
      )}

      <form onSubmit={create} className="mt-5 border-t border-slate-800 pt-4">
        <h3 className="mb-2 text-xs font-medium text-slate-400">{t('Add user')}</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="new-name" className="text-xs text-slate-500">{t('Username')}</label>
            <input id="new-name" className={input} value={newName} onChange={(e) => setNewName(e.target.value)} autoComplete="off" spellCheck={false} maxLength={32} />
            <p className={`mt-1 text-xs ${newName && !nameOK ? 'text-red-400' : 'text-slate-500'}`}>{t('Lowercase letters, digits, ‘.’, ‘_’ or ‘-’.')}</p>
          </div>
          <div>
            <label htmlFor="new-pw" className="text-xs text-slate-500">{t('Password')}</label>
            <input id="new-pw" type="password" className={input} value={newPw} onChange={(e) => setNewPw(e.target.value)} autoComplete="new-password" />
            <p className={`mt-1 text-xs ${newPw && !pwOK ? 'text-red-400' : 'text-slate-500'}`}>{t('At least 12 characters.')}</p>
          </div>
        </div>
        <label htmlFor="new-role" className="mt-3 block text-xs text-slate-500">{t('Role')}</label>
        <select id="new-role" className={input} value={newRole} onChange={(e) => setNewRole(e.target.value as Role)}>
          {/* i18n-dynamic */}
          {ROLES.map((r) => <option key={r.value} value={r.value}>{t(r.label)}</option>)}
        </select>
        <button type="submit" className={`${btn} mt-3`} disabled={busy || !nameOK || !pwOK}>{t('Add')}</button>
      </form>

      {pending && (
        <form onSubmit={confirmAndRetry} className="mt-4 rounded-lg border border-amber-900/50 bg-amber-950/20 p-3">
          <label htmlFor="reconfirm-pw" className="text-xs text-amber-300">{t('Confirm with your own password to continue')}</label>
          <input id="reconfirm-pw" type="password" autoComplete="current-password" className={input} value={reconfirmPw} onChange={(e) => setReconfirmPw(e.target.value)} />
          <div className="mt-2 flex gap-2">
            <button type="submit" className={btn} disabled={busy || reconfirmPw === ''}>{t('Confirm')}</button>
            <button type="button" className={btn} onClick={() => { setPending(null); setReconfirmPw(''); }}>{t('Cancel')}</button>
          </div>
        </form>
      )}

      {msg && <p className={`mt-3 text-sm ${msg.ok ? 'text-emerald-400' : 'text-red-400'}`}>{msg.text}</p>}
    </section>
  );
}
