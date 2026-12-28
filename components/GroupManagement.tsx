// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { FormEvent, useState } from 'react';
import { Trash2, UsersRound } from 'lucide-react';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { ShareGroup } from '@/lib/types';
import { Help } from '@/components/Help';
import { t } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';

const input = 'mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 outline-none focus:border-cyan-500 disabled:opacity-50';
const btn = 'rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:border-cyan-500 hover:text-cyan-400 disabled:cursor-not-allowed disabled:opacity-40';
const dangerBtn = 'rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:border-red-500 hover:text-red-400 disabled:cursor-not-allowed disabled:opacity-40';

function errText(e: unknown): string {
  return e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error');
}

function MemberPicker({ users, selected, onChange, disabled }: { users: string[]; selected: string[]; onChange: (m: string[]) => void; disabled?: boolean }) {
  if (users.length === 0) return <p className="text-xs text-slate-500">{t('There are no SMB users yet. Create them on the SMB users tab.')}</p>;
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5">
      {users.map((u) => (
        <label key={u} className="flex items-center gap-1.5 text-sm text-slate-300">
          <input
            type="checkbox"
            disabled={disabled}
            checked={selected.includes(u)}
            onChange={(e) => onChange(e.target.checked ? [...selected, u] : selected.filter((x) => x !== u))}
          />
          {u}
        </label>
      ))}
    </div>
  );
}

/**
 * Groups of SMB users. A share can list "@groupname" under allowed users.
 * Members are the SMB accounts from the Shares page, not dashboard accounts.
 */
export function GroupManagement() {
  const { data, error, refresh } = usePolling(api.getShares, 20_000, []);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [newName, setNewName] = useState('');
  const [newMembers, setNewMembers] = useState<string[]>([]);
  const [edit, setEdit] = useState<ShareGroup | null>(null);

  async function run(fn: () => Promise<unknown>, okText: string): Promise<boolean> {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      setMsg({ ok: true, text: okText });
      refresh();
      return true;
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function create(e: FormEvent) {
    e.preventDefault();
    if (await run(() => api.setShareGroup(newName.trim(), newMembers), t("Group '{name}' created.", { name: newName.trim() }))) {
      setNewName('');
      setNewMembers([]);
    }
  }

  async function saveEdit() {
    if (!edit) return;
    if (await run(() => api.setShareGroup(edit.name, edit.members), t("Group '{name}' saved.", { name: edit.name }))) setEdit(null);
  }

  function remove(g: ShareGroup) {
    if (!window.confirm(t("Remove group '{name}'?", { name: g.name }))) return;
    void run(() => api.removeShareGroup(g.name), t("Group '{name}' removed.", { name: g.name }));
  }

  const users = data?.smb_users ?? [];
  const groups = data?.groups ?? [];

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
      <h2 className="mb-1 flex items-center gap-2 text-sm font-medium text-slate-300">
        <UsersRound size={15} className="text-cyan-400" />
        {t('SMB groups')}
      </h2>
      <Help className="mb-4 text-xs text-slate-500">
        {tx('Collect SMB users in a group and give that group access to a share by filling in {name} under “Allowed users”.', { name: <span className="font-mono">@{t('groupname')}</span> })}
      </Help>

      {msg && <p className={`mb-3 text-sm ${msg.ok ? 'text-emerald-400' : 'text-red-400'}`}>{msg.text}</p>}
      {error && <p className="mb-3 text-sm text-red-400">{t('Could not load groups.')}</p>}

      <div className="mb-5 divide-y divide-slate-800">
        {groups.length === 0 && <p className="text-sm text-slate-500">{t('No groups yet.')}</p>}
        {groups.map((g) => (
          <div key={g.name} className="py-3 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="font-mono text-slate-200">{g.name}</span>
              <span className="flex gap-2">
                {edit?.name === g.name ? (
                  <>
                    <button className={btn} disabled={busy} onClick={saveEdit}>{t('Save')}</button>
                    <button className={btn} onClick={() => setEdit(null)}>{t('Cancel')}</button>
                  </>
                ) : (
                  <>
                    <button className={btn} disabled={busy} onClick={() => setEdit({ name: g.name, members: [...g.members] })}>{t('Edit members')}</button>
                    <button className={dangerBtn} disabled={busy} onClick={() => remove(g)} aria-label={t('Remove {name}', { name: g.name })}>
                      <Trash2 size={12} />
                    </button>
                  </>
                )}
              </span>
            </div>
            {edit?.name === g.name ? (
              <div className="mt-2">
                <MemberPicker users={users} selected={edit.members} onChange={(m) => setEdit({ ...edit, members: m })} disabled={busy} />
              </div>
            ) : (
              <p className="mt-1 text-xs text-slate-400">{g.members.length ? g.members.join(', ') : t('No members')}</p>
            )}
          </div>
        ))}
      </div>

      <form onSubmit={create} className="space-y-3 border-t border-slate-800 pt-4">
        <h3 className="text-xs font-medium uppercase tracking-wide text-slate-500">{t('New group')}</h3>
        <label className="block text-sm text-slate-400">
          {t('Name')}
          <input className={input} value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={t('family')} disabled={busy} autoComplete="off" />
        </label>
        <div>
          <p className="mb-1.5 text-sm text-slate-400">{t('Members')}</p>
          <MemberPicker users={users} selected={newMembers} onChange={setNewMembers} disabled={busy} />
        </div>
        <button type="submit" className={btn} disabled={busy || newName.trim() === ''}>{t('Create group')}</button>
      </form>
    </section>
  );
}
