// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useState } from 'react';
import { Terminal } from 'lucide-react';
import { useReconfirm } from '@/components/ReconfirmPrompt';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { t } from '@/lib/i18n';
import { SshStatus } from '@/lib/types';

const btnPrimary = 'rounded-lg bg-cyan-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-40';

function errText(e: unknown): string {
  return e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error');
}

function Switch({ on, label, disabled, onChange }: { on: boolean; label: string; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${on ? 'bg-emerald-500' : 'bg-slate-700'}`}
    >
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${on ? 'left-[22px]' : 'left-0.5'}`} />
    </button>
  );
}

/** SSH: on/off, password login (off = keys only) and the public keys of the accounts that can log in. */
export function AccessSsh() {
  const [data, setData] = useState<SshStatus | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const { guard, prompt } = useReconfirm();

  function load(d: SshStatus) {
    setData(d);
    setDrafts(Object.fromEntries(d.accounts.map((a) => [a.name, a.keys.join('\n')])));
  }
  useEffect(() => {
    api.getSsh().then(load, (e) => setError(errText(e)));
  }, []);

  if (error) return <p className="text-sm text-red-400">{t('Cannot fetch the settings: {message}', { message: error })}</p>;
  if (!data) return <p className="text-sm text-slate-500">{t('Loading…')}</p>;
  const d = data;

  const on = d.active === 'active' && d.enabled === 'enabled';

  async function run(fn: () => Promise<SshStatus>, ok: string) {
    setBusy(true);
    setMsg(null);
    try {
      await guard(async () => {
        load(await fn());
        setMsg({ ok: true, text: ok });
      });
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/50 p-4">
      <h2 className="flex items-center gap-2 text-sm font-medium text-slate-200">
        <Terminal size={15} /> {t('SSH')}
        <span className={`rounded-full px-2 py-0.5 text-xs font-normal ${on ? 'bg-emerald-500/10 text-emerald-400' : 'bg-slate-800 text-slate-400'}`}>{on ? t('on') : t('off')}</span>
      </h2>
      <p className="text-xs text-slate-500">{t('Log in on this machine over SSH with the Linux account from the first-boot wizard. Root is locked; that account can use sudo.')}</p>

      {!d.installed ? (
        <p className="text-sm text-amber-300">{t('SSH is not installed on this system.')}</p>
      ) : (
        <>
          <div className="flex items-center justify-between gap-4">
            <span className="text-sm text-slate-300">{t('SSH server')}</span>
            <Switch on={on} label={on ? t('Turn SSH off') : t('Turn SSH on')} disabled={busy} onChange={(v) => void run(() => api.saveSsh({ enabled: v, password_auth: d.password_auth }), v ? t('SSH is on.') : t('SSH is off.'))} />
          </div>
          <div className="flex items-start justify-between gap-4">
            <span className="text-sm text-slate-300">
              {t('Allow password login')}
              <span className="block text-xs text-slate-500">{t('Off means keys only: safer, but it needs a public key first (below).')}</span>
            </span>
            <Switch
              on={d.password_auth}
              label={t('Allow password login')}
              disabled={busy}
              onChange={(v) => void run(() => api.saveSsh({ enabled: on, password_auth: v }), v ? t('Password login is on.') : t('Password login is off: keys only.'))}
            />
          </div>

          <div className="space-y-3 border-t border-slate-800 pt-3">
            <h3 className="text-xs font-medium uppercase tracking-wide text-slate-500">{t('Accounts that can log in')}</h3>
            {d.accounts.length === 0 && <p className="text-sm text-slate-500">{t('No account can log in over SSH. Make one in the first-boot wizard, or with useradd.')}</p>}
            {d.accounts.map((a) => (
              <div key={a.name} className="space-y-2">
                <label className="block text-sm text-slate-300">
                  <span className="font-mono text-cyan-400">{a.name}</span> — {t('public keys (one per line)')}
                  <textarea
                    className="mt-1 h-24 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-cyan-500"
                    spellCheck={false}
                    value={drafts[a.name] ?? ''}
                    onChange={(e) => setDrafts({ ...drafts, [a.name]: e.target.value })}
                    placeholder="ssh-ed25519 AAAA… laptop"
                  />
                </label>
                <button className={btnPrimary} disabled={busy || (drafts[a.name] ?? '') === a.keys.join('\n')} onClick={() => void run(() => api.saveSshKeys(a.name, drafts[a.name] ?? ''), t('Keys saved.'))}>
                  {t('Save keys')}
                </button>
              </div>
            ))}
            <p className="text-xs text-slate-500">{t('Paste a public key (ssh-ed25519 AAAA… name), never a private key. Keys with options are not accepted.')}</p>
          </div>
        </>
      )}
      {prompt}
      {msg && <p className={`text-sm ${msg.ok ? 'text-emerald-400' : 'text-red-400'}`}>{msg.text}</p>}
    </section>
  );
}
