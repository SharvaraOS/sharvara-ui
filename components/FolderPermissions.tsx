// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2, Plus, ShieldCheck, Trash2, X } from 'lucide-react';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { L, t } from '@/lib/i18n';
import { ACLEntry, ACLLevel, FolderACL, FolderACLResponse } from '@/lib/types';

const select = 'rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm text-slate-100 outline-none focus:border-cyan-500 disabled:opacity-50';
const btn = 'rounded-md border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:border-cyan-500 hover:text-cyan-400 disabled:cursor-not-allowed disabled:opacity-40';

const LEVELS: { value: ACLLevel; label: string }[] = [
  { value: 'none', label: L('No access') },
  { value: 'read', label: L('Read') },
  { value: 'modify', label: L('Read and modify') },
];

function errMsg(e: unknown): string {
  return e instanceof ApiError ? e.detail || e.code : e instanceof Error ? e.message : t('Unknown error');
}

function LevelSelect({ value, onChange, disabled, noNone }: { value: ACLLevel; onChange: (l: ACLLevel) => void; disabled?: boolean; noNone?: boolean }) {
  return (
    <select className={select} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as ACLLevel)}>
      {LEVELS.filter((l) => !(noNone && l.value === 'none')).map((l) => (
        /* i18n-dynamic */
        <option key={l.value} value={l.value}>{t(l.label)}</option>
      ))}
    </select>
  );
}

/**
 * Folder permissions: owner, owning group, everyone else, plus
 * any number of extra users or groups. The same permissions apply to SMB and
 * NFS; a share only points at the folder.
 */
export function FolderPermissions({ path, onClose, onCreateUser }: { path: string; onClose: () => void; onCreateUser?: () => void }) {
  const [info, setInfo] = useState<FolderACLResponse | null>(null);
  const [acl, setAcl] = useState<FolderACL | null>(null);
  const [recursive, setRecursive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api.getFolderACL(path);
      setInfo(r);
      return r;
    } catch (e) {
      setMsg({ ok: false, text: errMsg(e) });
      return null;
    }
  }, [path]);

  useEffect(() => {
    void load().then((r) => r && setAcl(r.acl));
  }, [load]);

  // A recursive change runs in the background: follow it until it is done.
  const jobRunning = info?.job?.running ?? false;
  useEffect(() => {
    if (!jobRunning) return;
    const timer = setInterval(() => void load(), 2000);
    return () => clearInterval(timer);
  }, [jobRunning, load]);

  const owners = info ? ['root', ...info.users] : [];
  const groups = info ? ['root', ...info.groups] : [];
  const taken = new Set((acl?.entries ?? []).map((e) => `${e.kind}:${e.name}`));
  const candidates: ACLEntry[] = info
    ? [
        ...info.users.map((u) => ({ kind: 'user' as const, name: u, level: 'read' as ACLLevel })),
        ...info.groups.map((g) => ({ kind: 'group' as const, name: g, level: 'read' as ACLLevel })),
      ].filter((c) => !taken.has(`${c.kind}:${c.name}`))
    : [];
  // Domain accounts (Active Directory): only offered when the NAS is a member. They are added one at a time, never by default.
  const domainCandidates: ACLEntry[] = info
    ? [
        ...(info.domain_groups ?? []).map((g) => ({ kind: 'group' as const, name: g, level: 'read' as ACLLevel })),
        ...(info.domain_users ?? []).map((u) => ({ kind: 'user' as const, name: u, level: 'read' as ACLLevel })),
      ].filter((c) => !taken.has(`${c.kind}:${c.name}`))
    : [];

  async function save() {
    if (!acl) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await api.setFolderACL(path, acl, recursive);
      setMsg({ ok: true, text: r.message });
      await load();
    } catch (e) {
      setMsg({ ok: false, text: errMsg(e) });
    } finally {
      setBusy(false);
    }
  }

  function setEntry(i: number, patch: Partial<ACLEntry>) {
    if (!acl) return;
    setAcl({ ...acl, entries: acl.entries.map((e, j) => (j === i ? { ...e, ...patch } : e)) });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label={t('Permissions')}>
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <div className="mb-1 flex items-start justify-between gap-3">
          <h2 className="flex items-center gap-2 text-sm font-medium text-slate-200">
            <ShieldCheck size={15} className="text-cyan-400" />
            {t('Permissions')}
          </h2>
          <button onClick={onClose} aria-label={t('Close')} className="text-slate-500 hover:text-slate-200"><X size={16} /></button>
        </div>
        <p className="mb-4 font-mono text-xs text-slate-400">{path}</p>
        {onCreateUser && (
          <p className="mb-3 text-xs text-slate-500">
            {t('A person who logs in to a share needs an SMB user.')}{' '}
            <button type="button" onClick={onCreateUser} className="text-cyan-400 underline">{t('Create SMB user')}</button>
          </p>
        )}

        {!acl && !msg && <Loader2 size={16} className="animate-spin text-slate-500" />}
        {msg && <p className={`mb-3 text-sm ${msg.ok ? 'text-emerald-400' : 'text-red-400'}`}>{msg.text}</p>}
        {info?.job?.running && <p className="mb-3 text-sm text-amber-400">{t('Permissions are being applied to all files below…')}</p>}
        {info?.job && !info.job.running && info.job.error && <p className="mb-3 text-sm text-red-400">{t('Last application failed: {message}', { message: info.job.error })}</p>}

        {acl && info && (
          <div className="space-y-4">
            <div className="grid grid-cols-[7rem_1fr_1fr] items-center gap-x-3 gap-y-2 text-sm">
              <span className="text-slate-400">{t('Owner')}</span>
              <select className={select} value={acl.owner} disabled={busy} onChange={(e) => setAcl({ ...acl, owner: e.target.value })}>
                {(owners.includes(acl.owner) ? owners : [acl.owner, ...owners]).map((o) => <option key={o}>{o}</option>)}
              </select>
              <LevelSelect value={acl.owner_level} disabled={busy} onChange={(l) => setAcl({ ...acl, owner_level: l })} />

              <span className="text-slate-400">{t('Group')}</span>
              <select className={select} value={acl.group} disabled={busy} onChange={(e) => setAcl({ ...acl, group: e.target.value })}>
                {(groups.includes(acl.group) ? groups : [acl.group, ...groups]).map((g) => <option key={g}>{g}</option>)}
              </select>
              <LevelSelect value={acl.group_level} disabled={busy} onChange={(l) => setAcl({ ...acl, group_level: l })} />

              <span className="text-slate-400">{t('Everyone')}</span>
              <span className="text-xs text-slate-500">{t('also guests without an account')}</span>
              <LevelSelect value={acl.other_level} disabled={busy} onChange={(l) => setAcl({ ...acl, other_level: l })} />
            </div>

            <div className="border-t border-slate-800 pt-3">
              <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500">{t('Extra users and groups')}</h3>
              {acl.entries.length === 0 && <p className="mb-2 text-sm text-slate-500">{t('None.')}</p>}
              <div className="space-y-2">
                {acl.entries.map((en, i) => (
                  <div key={`${en.kind}:${en.name}`} className="grid grid-cols-[1fr_1fr_auto] items-center gap-3 text-sm">
                    <span className="text-slate-200">
                      <span className="mr-2 rounded bg-slate-800 px-1.5 py-0.5 text-[11px] uppercase text-slate-400">{en.kind === 'user' ? t('user') : t('group')}</span>
                      {en.name}
                    </span>
                    <LevelSelect noNone value={en.level} disabled={busy} onChange={(l) => setEntry(i, { level: l })} />
                    <button aria-label={t('Remove {name}', { name: en.name })} disabled={busy} className="text-slate-500 hover:text-red-400" onClick={() => setAcl({ ...acl, entries: acl.entries.filter((_, j) => j !== i) })}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
              {(candidates.length > 0 || domainCandidates.length > 0) && (
                <div className="mt-3 flex items-center gap-2">
                  <Plus size={14} className="text-slate-500" />
                  <select
                    className={select}
                    value=""
                    disabled={busy}
                    aria-label={t('Add user or group')}
                    onChange={(e) => {
                      const c = [...candidates, ...domainCandidates].find((x) => `${x.kind}:${x.name}` === e.target.value);
                      if (c) setAcl({ ...acl, entries: [...acl.entries, c] });
                    }}
                  >
                    <option value="">{t('Add…')}</option>
                    {candidates.map((c) => <option key={`${c.kind}:${c.name}`} value={`${c.kind}:${c.name}`}>{c.kind === 'user' ? c.name : t('{name} (group)', { name: c.name })}</option>)}
                    {domainCandidates.length > 0 && (
                      <optgroup label={t('Domain (Active Directory)')}>
                        {domainCandidates.map((c) => <option key={`${c.kind}:${c.name}`} value={`${c.kind}:${c.name}`}>{c.kind === 'user' ? c.name : t('{name} (group)', { name: c.name })}</option>)}
                      </optgroup>
                    )}
                  </select>
                </div>
              )}
              {info.users.length === 0 && info.groups.length <= 1 && domainCandidates.length === 0 && (
                <p className="mt-2 text-xs text-slate-500">{t('First create SMB users and groups to add them here.')}</p>
              )}
            </div>

            <label className="flex items-start gap-2 border-t border-slate-800 pt-3 text-sm text-slate-300">
              <input type="checkbox" className="mt-0.5 accent-cyan-500" checked={recursive} disabled={busy} onChange={(e) => setRecursive(e.target.checked)} />
              <span>
                {t('Also apply to all files and folders in here')}
                <span className="block text-xs text-slate-500">{t('Without this the permissions apply to the folder itself and to everything new that comes into it.')}</span>
              </span>
            </label>

            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-500">{info.branches === 1 ? t('Is on {n} disk', { n: info.branches }) : t('Is on {n} disks', { n: info.branches })}</span>
              <div className="flex gap-2">
                <button className={btn} onClick={onClose}>{t('Close')}</button>
                <button className={btn} disabled={busy || jobRunning} onClick={save}>{busy ? t('Saving…') : t('Save')}</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
