// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { FormEvent, useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { t } from '@/lib/i18n';
import { SystemSettings as Settings } from '@/lib/types';

const btn = 'rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40';
const input = 'mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 outline-none focus:border-cyan-500 disabled:opacity-50';
const HOSTNAME_RE = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

function errText(e: unknown): string {
  return e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error');
}

/** Hostname, time zone and NTP. Admin channel only (the caller decides). */
export function SystemSettings() {
  const { data, error, refresh } = usePolling(api.getSystemSettings, 15_000, []);
  const [hostname, setHostname] = useState('');
  const [tz, setTz] = useState('');
  const [ntp, setNtp] = useState(true);
  const [servers, setServers] = useState('');
  const [loadedFor, setLoadedFor] = useState('');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Fill the form once per server-side change, so polling never clobbers typing.
  useEffect(() => {
    if (!data) return;
    const key = JSON.stringify([data.hostname, data.timezone, data.ntp_enabled, data.ntp_servers]);
    if (key === loadedFor) return;
    setLoadedFor(key);
    setHostname(data.hostname);
    setTz(data.timezone);
    setNtp(data.ntp_enabled);
    setServers(data.ntp_servers.join('\n'));
  }, [data, loadedFor]);

  if (!data) {
    return error ? <p className="text-sm text-red-300">{t('Cannot fetch the system settings: {message}', { message: error.message })}</p> : null;
  }

  async function run(what: string, fn: () => Promise<Settings>, okText: string) {
    setBusy(what);
    setMsg(null);
    try {
      await fn();
      setMsg({ ok: true, text: okText });
      refresh();
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy('');
    }
  }

  const hostOK = HOSTNAME_RE.test(hostname);
  const serverList = servers.split(/[\s,]+/).filter(Boolean);
  const tzOK = data.timezones.includes(tz);
  // "Europe/Amsterdam" -> region "Europe"; zones without a slash (UTC) go under "Other".
  const groups = new Map<string, string[]>();
  for (const z of data.timezones) {
    const region = z.includes('/') ? z.slice(0, z.indexOf('/')) : t('Other');
    groups.set(region, [...(groups.get(region) ?? []), z]);
  }
  const tzGroups = [...groups.entries()];

  function saveHostname(e: FormEvent) {
    e.preventDefault();
    void run('host', () => api.setHostname(hostname), t('Hostname saved. The SMB name follows after a restart of the SMB service.'));
  }
  function saveTime(e: FormEvent) {
    e.preventDefault();
    void run('time', () => api.configureTime({ timezone: tz, ntp_enabled: ntp, ntp_servers: serverList }), t('Time settings saved.'));
  }

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
      <h2 className="mb-4 flex items-center gap-2 text-sm font-medium text-slate-300">
        <Clock size={15} className="text-cyan-400" />
        {t('System')}
      </h2>

      <form onSubmit={saveHostname} className="mb-6">
        <label className="text-xs text-slate-500" htmlFor="hostname">{t('Hostname')}</label>
        <div className="flex gap-2">
          <input id="hostname" className={input} value={hostname} onChange={(e) => setHostname(e.target.value.toLowerCase())} maxLength={63} autoComplete="off" spellCheck={false} />
          <button type="submit" className={`${btn} mt-1.5 shrink-0`} disabled={!!busy || !hostOK || hostname === data.hostname}>
            {busy === 'host' ? '…' : t('Save')}
          </button>
        </div>
        <p className={`mt-1 text-xs ${hostname && !hostOK ? 'text-red-400' : 'text-slate-500'}`}>
          {t('Lowercase letters, digits and ‘-’, not starting or ending with ‘-’ (at most 63 characters).')}
        </p>
      </form>

      <form onSubmit={saveTime}>
        <div className="mb-3 flex items-baseline justify-between text-sm">
          <span className="text-xs text-slate-500">{t('System time')}</span>
          <span className="text-slate-200">{data.time || '—'}</span>
        </div>

        <label className="text-xs text-slate-500" htmlFor="tz">{t('Time zone')}</label>
        <select id="tz" className={input} value={tz} onChange={(e) => setTz(e.target.value)}>
          {!tzOK && <option value={tz}>{tz || t('Choose a time zone')}</option>}
          {tzGroups.map(([region, zones]) => (
            <optgroup key={region} label={region}>
              {zones.map((z) => <option key={z} value={z}>{z}</option>)}
            </optgroup>
          ))}
        </select>

        <div className="mt-4 flex items-center justify-between gap-4">
          <div>
            <p className="text-sm text-slate-200">{t('Synchronise time automatically (NTP)')}</p>
            <p className="text-xs text-slate-500">
              {!data.ntp_available
                ? t('Not available: systemd-timesyncd is not installed.')
                : data.ntp_enabled
                  ? data.ntp_synchronized ? (data.ntp_server ? t('Synchronised with {server}.', { server: data.ntp_server }) : t('Synchronised.')) : t('On, not synchronised yet.')
                  : t('Off — the clock drifts by itself. Turning it on is recommended.')}
            </p>
          </div>
          <input type="checkbox" className="h-4 w-4 accent-cyan-500" checked={ntp} disabled={!data.ntp_available} onChange={(e) => setNtp(e.target.checked)} aria-label={t('NTP on')} />
        </div>

        <label className="mt-4 block text-xs text-slate-500" htmlFor="ntp-servers">{t('NTP servers (one per line, at most 4)')}</label>
        <textarea id="ntp-servers" rows={3} className={`${input} font-mono`} value={servers} onChange={(e) => setServers(e.target.value)} disabled={!data.ntp_available || !ntp} placeholder={t('empty = default Debian pool')} spellCheck={false} />
        {data.ntp_available && !ntp && <p className="mt-1 text-xs text-slate-500">{t('Turn NTP on to set servers.')}</p>}

        <button type="submit" className={`${btn} mt-4`} disabled={!!busy || !tzOK || serverList.length > 4}>
          {busy === 'time' ? '…' : t('Save time settings')}
        </button>
      </form>

      {msg && <p className={`mt-3 text-sm ${msg.ok ? 'text-emerald-400' : 'text-red-400'}`}>{msg.text}</p>}
    </section>
  );
}
