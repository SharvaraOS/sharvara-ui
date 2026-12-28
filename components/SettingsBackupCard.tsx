// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

// Backup and restore of the settings. The file is always encrypted with a password that only you
// know; without that password it cannot be opened, not even by us.

import { useRef, useState } from 'react';
import { Archive, KeyRound, Loader2 } from 'lucide-react';
import { Help } from '@/components/Help';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { L, locale, t } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';
import type { SettingsCategory, SettingsLine, SettingsPreviewResponse, SettingsRestoreResult } from '@/lib/types';

const input = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 outline-none focus:border-cyan-500 disabled:opacity-50';
const btn = 'rounded-md border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:border-cyan-500 hover:text-cyan-400 disabled:cursor-not-allowed disabled:opacity-40';
const primary = 'rounded-lg bg-cyan-500 px-4 py-1.5 text-sm font-medium text-slate-950 hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40';
const label = 'mb-1 block text-xs text-slate-400';

const CATEGORIES: { id: SettingsCategory; label: string; hint: string; restoreDefault: boolean }[] = [
  { id: 'access', label: L('Users and access'), hint: L('dashboard users with their TOTP, client certificates, access settings'), restoreDefault: true },
  { id: 'shares', label: L('Shares and permissions'), hint: L('shares, SMB users and groups with their password'), restoreDefault: true },
  { id: 'schedules', label: L('Schedules and notifications'), hint: L('snapshots, maintenance, notifications, UPS, replication'), restoreDefault: true },
  { id: 'tasks', label: L('Backup tasks'), hint: L('rsync and cloud tasks with their keys'), restoreDefault: true },
  { id: 'stacks', label: L('Docker stacks'), hint: L('the compose files (not the appdata)'), restoreDefault: true },
  { id: 'pool', label: L('Pool layout'), hint: L('can only be restored if all disks are present with the same UUID'), restoreDefault: false },
  { id: 'network', label: L('Network settings'), hint: L('only on the same hardware: interface names differ per machine'), restoreDefault: false },
];

function errText(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.code === 'wrong_passphrase') return t('Wrong password, or the file is damaged.');
    return e.detail || e.code;
  }
  return e instanceof Error ? e.message : t('Unknown error');
}

function readAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(new Error(t('The file could not be read.')));
    r.readAsDataURL(file);
  });
}

const ACTION_STYLE: Record<SettingsLine['action'], string> = {
  replace: 'bg-emerald-500/10 text-emerald-400',
  action: 'bg-amber-500/10 text-amber-300',
  skip: 'bg-slate-800 text-slate-400',
};
const ACTION_LABEL: Record<SettingsLine['action'], string> = { replace: L('will be replaced'), action: L('restore, take care'), skip: L('skipped') };

export function SettingsBackupCard() {
  // password confirmation (the same 15 minute rule as every destructive action)
  const [needPw, setNeedPw] = useState<null | (() => Promise<void>)>(null);
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // export
  const [expPass, setExpPass] = useState('');
  const [expPass2, setExpPass2] = useState('');
  const [expCats, setExpCats] = useState<Record<string, boolean>>(() => Object.fromEntries(CATEGORIES.map((c) => [c.id, true])));

  // restore
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ name: string; b64: string } | null>(null);
  const [resPass, setResPass] = useState('');
  const [resCats, setResCats] = useState<Record<string, boolean>>(() => Object.fromEntries(CATEGORIES.map((c) => [c.id, c.restoreDefault])));
  const [preview, setPreview] = useState<SettingsPreviewResponse | null>(null);
  const [result, setResult] = useState<SettingsRestoreResult | null>(null);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMsg(null);
    try {
      await action();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'password_reconfirmation_required') {
        setNeedPw(() => () => run(action));
      } else {
        setMsg({ ok: false, text: errText(e) });
      }
    } finally {
      setBusy(false);
    }
  }

  async function reconfirm() {
    const again = needPw;
    setBusy(true);
    try {
      await api.reconfirmPassword(pw);
      setPw('');
      setNeedPw(null);
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
      setBusy(false);
      return;
    }
    setBusy(false);
    if (again) await again();
  }

  const chosen = (m: Record<string, boolean>) => CATEGORIES.filter((c) => m[c.id]).map((c) => c.id);

  const doExport = () =>
    run(async () => {
      const blob = await api.exportSettings(expPass, chosen(expCats));
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sharvara-${new Date().toISOString().slice(0, 10)}.sharvara-config`;
      a.click();
      URL.revokeObjectURL(url);
      setMsg({ ok: true, text: t('The backup has been downloaded. Keep the file and the password in a safe place outside the NAS: without that password it cannot be opened.') });
    });

  const doPreview = () =>
    run(async () => {
      if (!file) return;
      setResult(null);
      setPreview(await api.previewSettingsRestore(file.b64, resPass, chosen(resCats)));
    });

  const doConfirm = () =>
    run(async () => {
      if (!file || !preview) return;
      setResult(await api.confirmSettingsRestore(file.b64, resPass, chosen(resCats), preview.preview.token));
      setPreview(null);
      setResPass('');
    });

  const expOK = expPass.length >= 12 && expPass === expPass2 && chosen(expCats).length > 0;

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
      <h2 className="mb-1 flex items-center gap-2 text-sm font-medium text-slate-200"><Archive size={15} /> {t('Backup of the settings')}</h2>
      <Help className="text-xs text-slate-500">
        {t('All settings in one encrypted file: users, shares, schedules, tasks and more. With it you put everything back after a defective boot disk or on a new machine. The files themselves (your data) are not in it. The file is encrypted with a password only you know.')}
      </Help>

      {needPw && (
        <div className="mt-3 flex flex-wrap items-end gap-2 rounded-lg border border-amber-900/50 bg-amber-950/20 p-3">
          <label className="text-xs text-amber-200">
            <span className="mb-1 flex items-center gap-1"><KeyRound size={12} /> {t('Confirm your password to continue')}</span>
            <input type="password" className={input} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" />
          </label>
          <button className={btn} disabled={busy || pw === ''} onClick={() => void reconfirm()}>{t('Confirm')}</button>
          <button className={btn} onClick={() => { setNeedPw(null); setPw(''); }}>{t('Cancel')}</button>
        </div>
      )}

      <h3 className="mt-5 text-sm font-medium text-slate-200">{t('Make a backup')}</h3>
      <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {CATEGORIES.map((c) => (
          <label key={c.id} className="flex items-start gap-2 text-xs text-slate-300">
            <input type="checkbox" className="mt-0.5" checked={!!expCats[c.id]} onChange={(e) => setExpCats({ ...expCats, [c.id]: e.target.checked })} />
            {/* i18n-dynamic */}
            <span>{t(c.label)}<span className="block text-slate-500">{t(c.hint)}</span></span>
          </label>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div>
          <label className={label}>{t('Password for the backup (at least 12 characters)')}</label>
          <input type="password" className={input} value={expPass} onChange={(e) => setExpPass(e.target.value)} autoComplete="new-password" />
        </div>
        <div>
          <label className={label}>{t('Repeat the password')}</label>
          <input type="password" className={input} value={expPass2} onChange={(e) => setExpPass2(e.target.value)} autoComplete="new-password" />
        </div>
      </div>
      {expPass2 !== '' && expPass !== expPass2 && <p className="mt-1 text-xs text-amber-300">{t('The two passwords are not equal.')}</p>}
      <button className={`${primary} mt-3`} disabled={busy || !expOK} onClick={() => void doExport()}>{t('Download backup')}</button>

      <h3 className="mt-6 border-t border-slate-800 pt-4 text-sm font-medium text-slate-200">{t('Restore from a backup')}</h3>
      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div>
          <label className={label}>{t('Backup file (.sharvara-config)')}</label>
          <input
            ref={fileInput}
            type="file"
            accept=".sharvara-config"
            className="block w-full text-xs text-slate-300 file:mr-3 file:rounded-md file:border file:border-slate-700 file:bg-slate-900 file:px-3 file:py-1.5 file:text-slate-300"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              setPreview(null);
              setResult(null);
              if (!f) return setFile(null);
              if (f.size > 3 * 1024 * 1024) return setMsg({ ok: false, text: t('This file is too big for a settings backup.') });
              setFile({ name: f.name, b64: await readAsBase64(f) });
            }}
          />
        </div>
        <div>
          <label className={label}>{t('Password of the backup')}</label>
          <input type="password" className={input} value={resPass} disabled={!!preview} onChange={(e) => setResPass(e.target.value)} autoComplete="off" />
        </div>
      </div>
      <div className="mt-3 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {CATEGORIES.map((c) => (
          <label key={c.id} className="flex items-start gap-2 text-xs text-slate-300">
            <input type="checkbox" className="mt-0.5" checked={!!resCats[c.id]} disabled={!!preview} onChange={(e) => setResCats({ ...resCats, [c.id]: e.target.checked })} />
            {/* i18n-dynamic */}
            <span>{t(c.label)}<span className="block text-slate-500">{t(c.hint)}</span></span>
          </label>
        ))}
      </div>
      {!preview && (
        <button className={`${btn} mt-3`} disabled={busy || !file || resPass === '' || chosen(resCats).length === 0} onClick={() => void doPreview()}>{t('Show preview')}</button>
      )}

      {preview && (
        <div className="mt-4 rounded-lg border border-amber-900/50 bg-amber-950/20 p-4">
          <p className="text-sm text-amber-200">
            {tx('Backup of {host}, made on {time}', { host: <b>{preview.backup.host}</b>, time: new Date(preview.backup.created).toLocaleString(locale()) })}
          </p>
          <ul className="mt-2 space-y-1.5 text-xs">
            {preview.preview.lines.map((l) => (
              <li key={l.category} className="flex flex-wrap items-start gap-2">
                {/* i18n-dynamic */}
                <span className={`shrink-0 rounded-full px-2 py-0.5 ${ACTION_STYLE[l.action]}`}>{t(ACTION_LABEL[l.action])}</span>
                <span className="text-slate-200">{l.label}</span>
                {l.summary && <span className="text-slate-400">({l.summary})</span>}
                {l.reason && <span className="basis-full pl-1 text-slate-500">{l.reason}</span>}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-amber-200/80">{t('Every replaced file is first kept in /etc/sharvara/backups. Sessions are not touched.')}</p>
          <div className="mt-3 flex gap-2">
            <button className="rounded-lg bg-red-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-red-500 disabled:opacity-40" disabled={busy} onClick={() => void doConfirm()}>{t('Restore settings')}</button>
            <button className={btn} onClick={() => setPreview(null)}>{t('Cancel')}</button>
          </div>
        </div>
      )}

      {result && (
        <div className="mt-4 rounded-lg border border-emerald-900/50 bg-emerald-950/20 p-4 text-xs text-emerald-300">
          <p className="text-sm font-medium">{t('Restored: {n} file(s)', { n: result.result.written })}{result.users_restored ? `, ${t('{n} dashboard user(s)', { n: result.users_restored })}` : ''}.</p>
          {(result.result.notes ?? []).map((n, i) => <p key={i} className="mt-1 text-slate-300">• {n}</p>)}
          {result.backup.ad_realm && <p className="mt-1 text-amber-300">• {t('The NAS was a member of {realm}: add it again under Shares > Active Directory.', { realm: result.backup.ad_realm })}</p>}
          <p className="mt-2 text-slate-500">{t('The replaced files are in {dir}.', { dir: result.result.backup_dir })}</p>
        </div>
      )}

      {(busy) && <p className="mt-3 flex items-center gap-2 text-xs text-cyan-400"><Loader2 size={13} className="animate-spin" /> {t('Working…')}</p>}
      {msg && <p className={`mt-3 text-xs ${msg.ok ? 'text-emerald-400' : 'text-red-300'}`}>{msg.text}</p>}
    </div>
  );
}
