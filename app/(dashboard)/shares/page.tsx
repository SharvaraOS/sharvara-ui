// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import Link from 'next/link';
import { FormEvent, ReactNode, useState } from 'react';
import { FolderOpen, Loader2, Plus, Trash2 } from 'lucide-react';
import { AdminChannelGate } from '@/components/AdminChannelGate';
import { FolderPicker } from '@/components/FolderPicker';
import { FolderPermissions } from '@/components/FolderPermissions';
import { GroupManagement } from '@/components/GroupManagement';
import { IscsiManager } from '@/components/IscsiManager';
import { NvmeofManager } from '@/components/NvmeofManager';
import { RecycleBin } from '@/components/RecycleBin';
import { Modal } from '@/components/Modal';
import { TabDef, Tabs, useTabHash } from '@/components/Tabs';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { t } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';
import { Help } from '@/components/Help';

const input =
  'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none placeholder:text-slate-600 focus:border-cyan-500 disabled:opacity-50';
const TAB_IDS = ['smb', 'nfs', 'iscsi', 'nvmeof', 'users', 'groups', 'recycle'];

function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-medium text-slate-950 transition hover:bg-cyan-400">
      <Plus size={14} /> {label}
    </button>
  );
}

const primary =
  'rounded-lg bg-cyan-500 px-4 py-2 text-sm font-medium text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40';

function errMsg(e: unknown): string {
  if (e instanceof ApiError) return e.detail || e.code;
  return e instanceof Error ? e.message : t('Unknown error');
}

function Card({ title, hint, action, children }: { title: string; hint?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-sm font-medium text-slate-200">{title}</h2>
        <div className="flex items-center gap-3">
          {hint && <span className="text-xs text-slate-500">{hint}</span>}
          {action}
        </div>
      </div>
      {children}
    </div>
  );
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm text-slate-300">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="accent-cyan-500" />
      {label}
    </label>
  );
}

function DelButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button onClick={onClick} aria-label={label} title={label} className="text-slate-500 hover:text-red-400">
      <Trash2 size={15} />
    </button>
  );
}

function ServiceSwitch({ label, hint, enabled, running, onToggle }: { label: string; hint: string; enabled: boolean; running: boolean; onToggle: (on: boolean) => void }) {
  const state = !enabled ? t('off') : running ? t('active') : t('waiting for pool');
  const color = !enabled ? 'text-slate-400' : running ? 'text-emerald-400' : 'text-amber-400';
  return (
    <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/40 px-4 py-3">
      <div>
        <div className="text-sm font-medium text-slate-200">
          {label} <span className={`ml-1 text-xs font-normal ${color}`}>{state}</span>
        </div>
        <div className="text-xs text-slate-500">{hint}</div>
      </div>
      <button
        role="switch"
        aria-checked={enabled}
        aria-label={enabled ? t('Turn {name} off', { name: label }) : t('Turn {name} on', { name: label })}
        onClick={() => onToggle(!enabled)}
        className={`relative h-6 w-11 rounded-full transition-colors ${enabled ? 'bg-emerald-500' : 'bg-slate-700'}`}
      >
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${enabled ? 'left-[22px]' : 'left-0.5'}`} />
      </button>
    </div>
  );
}

export default function SharesPage() {
  const { data, loading, error, refresh } = usePolling(api.getShares, 15_000, []);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [picker, setPicker] = useState<'smb' | 'nfs' | null>(null);
  const [tab, setTab] = useTabHash(TAB_IDS, 'smb');
  const [smbOpen, setSmbOpen] = useState(false);
  const [nfsOpen, setNfsOpen] = useState(false);

  // SMB share form
  const [smbName, setSmbName] = useState('');
  const [smbPath, setSmbPath] = useState('');
  const [smbRO, setSmbRO] = useState(false);
  const [smbGuest, setSmbGuest] = useState(false);
  const [smbRecycle, setSmbRecycle] = useState(false);
  const [permsFor, setPermsFor] = useState<string | null>(null);
  // SMB user form
  const [uName, setUName] = useState('');
  const [uPass, setUPass] = useState('');
  // NFS form
  const [nfsPath, setNfsPath] = useState('');
  const [nfsClient, setNfsClient] = useState('');
  const [nfsRO, setNfsRO] = useState(false);
  const [nfsSync, setNfsSync] = useState(true);

  async function act(fn: () => Promise<{ message: string }>, then?: () => void) {
    setNotice(null);
    try {
      const r = await fn();
      setNotice({ ok: true, text: r.message });
      then?.();
      refresh();
    } catch (e) {
      setNotice({ ok: false, text: errMsg(e) });
    }
  }

  function addSmb(e: FormEvent) {
    e.preventDefault();
    void act(
      () => api.addSmbShare({ name: smbName, path: smbPath, read_only: smbRO, guest: smbGuest, valid_users: [], recycle: smbRecycle }),
      () => {
        setSmbName('');
        setSmbPath('');
        setSmbRO(false);
        setSmbGuest(false);
        setSmbRecycle(false);
        setSmbOpen(false);
      }
    );
  }
  function addUser(e: FormEvent) {
    e.preventDefault();
    void act(() => api.setSmbUser(uName, uPass), () => {
      setUName('');
      setUPass('');
    });
  }
  function addNfs(e: FormEvent) {
    e.preventDefault();
    void act(
      () => api.addNfsExport({ path: nfsPath, client: nfsClient, read_only: nfsRO, sync: nfsSync }),
      () => {
        setNfsPath('');
        setNfsClient('');
        setNfsOpen(false);
      }
    );
  }

  const root = data?.pool_root ?? '/mnt/storage';
  const th = 'py-1.5 pr-4 font-medium';

  return (
    <AdminChannelGate>
      <div className="space-y-6">
        <Help className="text-sm text-slate-500">
          {tx('Share folders from the pool via {smb} (Windows, macOS, Linux) and {nfs} (Linux/Unix). Shares only point to folders in {root} or in an extra pool ({extra}; that falls outside SnapRAID). The files themselves are never changed or deleted by this page.', {
            smb: <strong className="text-slate-300">SMB</strong>,
            nfs: <strong className="text-slate-300">NFS</strong>,
            root: <code className="rounded bg-slate-800 px-1 text-xs">{root}</code>,
            extra: <code className="rounded bg-slate-800 px-1 text-xs">{`/mnt/pools/<${t('name')}>`}</code>,
          })}
        </Help>

        {loading && !data && (
          <div className="flex items-center gap-2 text-sm text-cyan-400">
            <Loader2 size={15} className="animate-spin" /> {t('Loading…')}
          </div>
        )}
        {error && !data && (
          <div className="rounded-lg border border-red-900/50 bg-red-950/20 p-4 text-sm text-red-300">
            <p>{t('Cannot fetch the shares: {message}', { message: error.message })}</p>
            {/totp/i.test(error.message) && (
              <p className="mt-2">
                {tx('Admin functions require two-step verification. {link}.', {
                  link: (
                    <Link href="/settings/" className="text-cyan-400 underline">
                      {t('Turn on 2FA in Settings')}
                    </Link>
                  ),
                })}
              </p>
            )}
          </div>
        )}
        {notice && (
          <p className={`rounded-lg border px-4 py-2 text-sm ${notice.ok ? 'border-emerald-900/50 bg-emerald-950/20 text-emerald-300' : 'border-red-900/50 bg-red-950/20 text-red-300'}`}>
            {notice.text}
          </p>
        )}

        {data && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <ServiceSwitch
                label="SMB"
                hint={t('Windows, macOS, Linux (smbd + nmbd)')}
                enabled={!!data.enabled['smb']}
                running={!!data.services['smbd']}
                onToggle={(on) => void act(() => api.setShareService('smb', on))}
              />
              <ServiceSwitch
                label="NFS"
                hint={t('Linux/Unix (nfs-server)')}
                enabled={!!data.enabled['nfs']}
                running={!!data.services['nfs-server']}
                onToggle={(on) => void act(() => api.setShareService('nfs', on))}
              />
            </div>
            {((data.enabled['smb'] && !data.services['smbd']) || (data.enabled['nfs'] && !data.services['nfs-server'])) && (
              <p className="text-xs text-amber-400">
                {t('Turned on but not active: the services only start when the storage pool is healthy (see the Storage page). Without a pool no shares are deliberately served.')}
              </p>
            )}

            <Tabs
              tabs={
                [
                  { id: 'smb', label: 'SMB' },
                  { id: 'nfs', label: 'NFS' },
                  { id: 'iscsi', label: t('iSCSI') },
                  { id: 'nvmeof', label: t('NVMe-oF') },
                  { id: 'users', label: t('SMB users') },
                  { id: 'groups', label: t('SMB groups') },
                  { id: 'recycle', label: t('Recycle bin') },
                ] as TabDef[]
              }
              active={tab}
              onChange={setTab}
            />

            {tab === 'smb' && (
              <>
            {data.smb_users.length === 0 && (
              <p className="rounded-lg border border-amber-900/50 bg-amber-950/20 px-4 py-2 text-xs text-amber-300">
                {t('No SMB users yet: nobody can log in to a share without one (except with guest access).')}{' '}
                <button type="button" onClick={() => setTab('users')} className="underline">{t('Create SMB user')}</button>
              </p>
            )}
            <Card title={t('SMB shares')} hint={t('Windows / macOS / Linux')} action={<AddButton label={t('Add SMB share')} onClick={() => setSmbOpen(true)} />}>
              {data.smb.length === 0 ? (
                <p className="text-sm text-slate-500">{t('No SMB shares yet.')}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="text-xs text-slate-500">
                      <tr>
                        <th className={th}>{t('Name')}</th>
                        <th className={th}>{t('Path')}</th>
                        <th className={th}>{t('Read-only')}</th>
                        <th className={th}>{t('Guest')}</th>
                        <th className={th}>{t('Recycle bin')}</th>
                        <th className={th}>{t('Access')}</th>
                        <th className="py-1.5" />
                      </tr>
                    </thead>
                    <tbody className="text-slate-300">
                      {data.smb.map((s) => (
                        <tr key={s.name} className="border-t border-slate-800">
                          <td className="py-2 pr-4 font-mono text-cyan-400">{s.name}</td>
                          <td className="py-2 pr-4 font-mono text-xs">{s.path}</td>
                          <td className="py-2 pr-4">{s.read_only ? t('yes') : t('no')}</td>
                          <td className="py-2 pr-4">{s.guest ? <span className="text-amber-400">{t('yes')}</span> : t('no')}</td>
                          <td className="py-2 pr-4">
                            <button
                              onClick={() => {
                                if (s.recycle) {
                                  void act(() => api.setSmbRecycle(s.name, false));
                                } else if (window.confirm(t('Turn on the recycle bin for "{name}"? A file that is deleted over SMB is kept in the hidden folder .recycle of the share, in a folder of the user who deleted it. It is a safety net for mistakes, not a backup: files deleted over NFS, by an app or in the terminal are gone for good.', { name: s.name }))) {
                                  void act(() => api.setSmbRecycle(s.name, true));
                                }
                              }}
                              className={s.recycle ? 'text-xs text-emerald-400 hover:text-slate-300' : 'text-xs text-slate-500 hover:text-cyan-400'}
                              title={s.recycle ? t('Turn off the recycle bin') : t('Turn on the recycle bin')}
                            >
                              {s.recycle ? t('on') : t('off')}
                            </button>
                          </td>
                          <td className="py-2 pr-4 text-xs">{s.valid_users?.length ? s.valid_users.join(', ') : <span className="text-slate-500">{t('via Permissions')}</span>}</td>
                          <td className="space-x-3 py-2 text-right">
                            <button onClick={() => setPermsFor(s.path)} className="text-xs text-slate-400 hover:text-cyan-400">{t('Permissions')}</button>
                            <DelButton
                              label={t('Remove share {name}', { name: s.name })}
                              onClick={() => window.confirm(t('Remove share "{name}"? The files stay.', { name: s.name })) && void act(() => api.removeSmbShare(s.name))}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

              </>
            )}

            {tab === 'nfs' && (
              <>
            <Card title={t('NFS exports')} hint={t('Linux / Unix')} action={<AddButton label={t('Add NFS export')} onClick={() => setNfsOpen(true)} />}>
              {data.nfs.length === 0 ? (
                <p className="text-sm text-slate-500">{t('No NFS exports yet.')}</p>
              ) : (
                <table className="w-full text-left text-sm">
                  <thead className="text-xs text-slate-500">
                    <tr>
                      <th className={th}>{t('Path')}</th>
                      <th className={th}>{t('Client')}</th>
                      <th className={th}>{t('Options')}</th>
                      <th className="py-1.5" />
                    </tr>
                  </thead>
                  <tbody className="text-slate-300">
                    {data.nfs.map((x) => (
                      <tr key={x.path + x.client} className="border-t border-slate-800">
                        <td className="py-2 pr-4 font-mono text-xs text-cyan-400">{x.path}</td>
                        <td className="py-2 pr-4 font-mono text-xs">{x.client}</td>
                        <td className="py-2 pr-4 text-xs">
                          {x.read_only ? t('read-only') : t('read/write')}, {x.sync ? 'sync' : 'async'}
                        </td>
                        <td className="space-x-3 py-2 text-right">
                          <button onClick={() => setPermsFor(x.path)} className="text-xs text-slate-400 hover:text-cyan-400">{t('Permissions')}</button>
                          <DelButton label={t('Remove export')} onClick={() => window.confirm(t('Remove export {path} → {client}?', { path: x.path, client: x.client })) && void act(() => api.removeNfsExport(x.path, x.client))} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>

              </>
            )}

            {tab === 'iscsi' && <IscsiManager />}
            {tab === 'nvmeof' && <NvmeofManager />}
            {tab === 'groups' && <GroupManagement />}
            {tab === 'recycle' && <RecycleBin />}

            {tab === 'users' && (
              <>
            <Card title={t('SMB users')} hint={t('separate from dashboard users')}>
              {data.smb_users.length === 0 ? (
                <p className="mb-3 text-sm text-slate-500">{t('No SMB users yet.')}</p>
              ) : (
                <table className="mb-4 w-full text-left text-sm">
                  <tbody className="text-slate-300">
                    {data.smb_users.map((u) => (
                      <tr key={u} className="border-t border-slate-800 first:border-0">
                        <td className="py-2 font-mono text-cyan-400">{u}</td>
                        <td className="py-2 text-right">
                          <DelButton label={t('Remove user {name}', { name: u })} onClick={() => window.confirm(t('Remove SMB user "{name}"?', { name: u })) && void act(() => api.removeSmbUser(u))} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <form onSubmit={addUser} className="flex flex-wrap items-end gap-3">
                <label className="text-xs font-medium text-slate-400">
                  {t('Username')}
                  <input className={`${input} mt-1.5`} value={uName} onChange={(e) => setUName(e.target.value)} required pattern="[a-z_][a-z0-9_\-]{0,31}" placeholder={t('alice')} autoComplete="off" />
                </label>
                <label className="text-xs font-medium text-slate-400">
                  {t('Password (min. 8 characters)')}
                  <input className={`${input} mt-1.5`} type="password" value={uPass} onChange={(e) => setUPass(e.target.value)} required minLength={8} autoComplete="new-password" />
                </label>
                <button type="submit" className={primary}>
                  {t('Add / change password')}
                </button>
              </form>
              <p className="mt-3 text-xs text-slate-500">
                {t('A system account without a login shell and without a home folder is created. Existing system accounts are never taken over.')}
              </p>
            </Card>

              </>
            )}

            {smbOpen && (
              <Modal title={t('New SMB share')} onClose={() => setSmbOpen(false)}>
                <form onSubmit={addSmb} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-medium text-slate-400">
                    {t('Name')}
                    <input className={`${input} mt-1.5`} value={smbName} onChange={(e) => setSmbName(e.target.value)} required pattern="[A-Za-z0-9_\-]{1,32}" placeholder="media" />
                  </label>
                  <div className="text-xs font-medium text-slate-400">
                    {t('Location')}
                    <div className="mt-1.5 flex gap-2">
                      <input className={input} value={smbPath} readOnly required placeholder={t('— choose a folder —')} />
                      <button type="button" onClick={() => setPicker('smb')} className="flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-700 px-3 text-sm text-slate-300 hover:bg-slate-800">
                        <FolderOpen size={14} /> {t('Browse')}
                      </button>
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-5">
                  <Check label={t('Read-only')} checked={smbRO} onChange={setSmbRO} />
                  <Check label={t('Guest access (without logging in)')} checked={smbGuest} onChange={setSmbGuest} />
                  <Check label={t('Recycle bin')} checked={smbRecycle} onChange={setSmbRecycle} />
                </div>
                {smbRecycle && (
                  <p className="text-xs text-slate-400">
                    {t('A file deleted over SMB is kept in the hidden folder .recycle of the share, in a folder of the user who deleted it. A safety net for mistakes, not a backup: files deleted over NFS, by an app or in the terminal are gone for good.')}
                  </p>
                )}
                {smbGuest && (
                  <p className="text-xs text-amber-300">
                    {t('A guest opens this share by its full path, for example {path}. The list of shares is only shown after logging in.', { path: `\\\\${window.location.hostname}\\${smbName || 'media'}` })}
                  </p>
                )}
                {smbGuest && !smbRO && (
                  <p className="text-xs text-amber-300">
                    {t('A guest can only write if the folder allows it for everybody. A folder made here is read-only for others, so guests can read but not write until you change that under “Permissions”.')}
                  </p>
                )}
                <p className="text-xs text-slate-500">{t('Who may access it you set after creating it with “Permissions” at the share (and then also applies to NFS).')}{' '}<button type="button" onClick={() => { setSmbOpen(false); setTab('users'); }} className="text-cyan-400 underline">{t('Create SMB user')}</button></p>
                <button type="submit" disabled={!smbPath} className={primary}>
                  {t('Add share')}
                </button>
              </form>
              </Modal>
            )}
            {nfsOpen && (
              <Modal title={t('New NFS export')} onClose={() => setNfsOpen(false)}>
                <form onSubmit={addNfs} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="text-xs font-medium text-slate-400">
                    {t('Location')}
                    <div className="mt-1.5 flex gap-2">
                      <input className={input} value={nfsPath} readOnly required placeholder={t('— choose a folder —')} />
                      <button type="button" onClick={() => setPicker('nfs')} className="flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-700 px-3 text-sm text-slate-300 hover:bg-slate-800">
                        <FolderOpen size={14} /> {t('Browse')}
                      </button>
                    </div>
                  </div>
                  <label className="text-xs font-medium text-slate-400">
                    {t('Client (CIDR, IP or *)')}
                    <input className={`${input} mt-1.5`} value={nfsClient} onChange={(e) => setNfsClient(e.target.value)} required placeholder="192.168.1.0/24" />
                  </label>
                </div>
                <div className="flex flex-wrap gap-5">
                  <Check label={t('Read-only')} checked={nfsRO} onChange={setNfsRO} />
                  <Check label={t('Sync (off = async: faster, less safe)')} checked={nfsSync} onChange={setNfsSync} />
                </div>
                <button type="submit" disabled={!nfsPath} className={primary}>
                  {t('Add export')}
                </button>
                <p className="text-xs text-slate-500">{t('Only export to trusted networks: NFSv4 without Kerberos has no authentication other than the IP address.')}</p>
              </form>
              </Modal>
            )}
          </>
        )}

        {permsFor && <FolderPermissions path={permsFor} onClose={() => setPermsFor(null)} onCreateUser={() => { setPermsFor(null); setTab('users'); }} />}

        {picker && (
          <FolderPicker
            root={root}
            extraRoots={(data?.extra_roots ?? []).map((r) => ({ name: r.name, path: r.path }))}
            onClose={() => setPicker(null)}
            onSelect={(p) => {
              if (picker === 'smb') setSmbPath(p);
              else setNfsPath(p);
              setPicker(null);
            }}
          />
        )}
      </div>
    </AdminChannelGate>
  );
}
