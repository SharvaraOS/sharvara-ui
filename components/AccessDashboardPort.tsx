// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { Help } from '@/components/Help';
import { isAdminChannel } from '@/lib/adminChannel';
import { t } from '@/lib/i18n';

const btn = 'rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40';
const btnPrimary = 'rounded-lg bg-cyan-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-40';
const input = 'w-28 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-sm text-slate-100 outline-none focus:border-cyan-500';

function errText(e: unknown): string {
  return e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error');
}

/** The address of the dashboard on this host with this port. */
function dashboardURL(port: number, path = '/'): string {
  const host = window.location.hostname;
  return `https://${host}${port === 443 ? '' : `:${port}`}${path}`;
}

function currentPort(): number {
  return Number(window.location.port || 443);
}

function parsePort(s: string): number {
  return /^\d{1,5}$/.test(s.trim()) ? Number(s) : NaN;
}

/**
 * On which ports the dashboard answers: https (443 by default) and the redirect from http (80 by default). The administration
 * port (9787) and Dockge (9788) do not move. The change goes through the same confirmation as the allowed networks (the banner
 * above): the page that applies it loses the connection, so the new address has to be opened and confirmed from there.
 */
export function AccessDashboardPort() {
  const { data, refresh } = usePolling(api.getAccessNetworks, 4_000, []);
  const [edit, setEdit] = useState<{ https: string; redirect: boolean; http: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [target, setTarget] = useState<number | null>(null);

  if (!data) return null;

  const applying = data.apply.state === 'applying';
  const cur = data.ports;
  const httpsN = edit ? parsePort(edit.https) : NaN;
  const httpN = edit ? (edit.redirect ? parsePort(edit.http) : 0) : NaN;
  const valid = !!edit && httpsN >= 1 && httpsN <= 65535 && httpN >= 0 && httpN <= 65535 && !(edit.redirect && httpN === httpsN);
  const unchanged = valid && httpsN === cur.https && httpN === cur.http;
  const isDefault = cur.https === 443 && cur.http === 80;

  async function apply() {
    if (!edit || !valid || !data) return;
    const moved = httpsN !== currentPort();
    const url = dashboardURL(httpsN, '/settings/access/#netwerk');
    const warn = moved
      ? t('The dashboard moves to port {port}. This page stops working: open {url} within 3 minutes and confirm there, otherwise the change is rolled back. Bookmarks and links to the old address stop working.', { port: String(httpsN), url })
      : t('The redirect port changes. Caddy is restarted (the page is gone for a few seconds). You have 3 minutes to confirm, otherwise the change is rolled back.');
    if (!window.confirm(`${warn}\n\n${t('Apply?')}`)) return;
    setBusy(true);
    setMsg(null);
    try {
      await api.applyDashboardPorts(data.networks, { https: httpsN, http: httpN });
      setEdit(null);
      setTarget(httpsN);
      refresh();
      // On the port for administration (9787) the page stays: that port does not move, and confirming is possible here. On the
      // normal port the old address stops answering, so go to the new one.
      if (moved && !isAdminChannel()) window.setTimeout(() => { window.location.href = url; }, 8_000);
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  const newPort = target ?? (applying ? cur.https : null);
  const away = newPort !== null && newPort !== currentPort();

  return (
    <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/50 p-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-sm font-medium text-slate-200">{t('Dashboard port')}</h2>
          <Help className="mt-1 text-xs text-slate-500">
            {t('The port the dashboard answers on. The default is 443 (https), with a redirect from port 80. Move it when something else, such as a reverse proxy, should have ports 80 and 443. The administration port (9787) and Dockge (9788) keep their ports. Certificates from Let\'s Encrypt through DNS do not depend on this; with a domain the address does get the port (https://nas.example.com:8443).')}
          </Help>
        </div>
        {!edit && !applying && (
          <button
            className={btnPrimary}
            onClick={() => {
              setMsg(null);
              setEdit({ https: String(cur.https), redirect: cur.http > 0, http: String(cur.http || 80) });
            }}
          >
            {t('Edit')}
          </button>
        )}
      </div>

      {msg && <p className={['text-sm', msg.ok ? 'text-emerald-400' : 'text-red-300'].join(' ')}>{msg.text}</p>}

      {applying && (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
          {t('A change is waiting for confirmation (see above).')}
          {away && (
            <>
              {' '}
              <a className="underline" href={dashboardURL(newPort as number, '/settings/access/#netwerk')}>
                {t('Open the dashboard on the new address')}
              </a>
              {isAdminChannel() && ` ${t('Confirm here once it opens.')}`}
            </>
          )}
        </p>
      )}

      {!edit && (
        <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 text-sm">
          <dt className="text-slate-500">{t('Dashboard (https)')}</dt>
          <dd className="font-mono text-slate-200">{cur.https}</dd>
          <dt className="text-slate-500">{t('Redirect to https')}</dt>
          <dd className="font-mono text-slate-200">{cur.http > 0 ? t('from port {port}', { port: String(cur.http) }) : t('off')}</dd>
        </dl>
      )}
      {!edit && isDefault && <p className="text-xs text-slate-500">{t('These are the default ports.')}</p>}

      {edit && (
        <div className="space-y-3">
          <label className="flex items-center gap-3 text-sm text-slate-300">
            <span className="w-44 text-slate-400">{t('Dashboard (https)')}</span>
            <input className={input} inputMode="numeric" value={edit.https} onChange={(e) => setEdit({ ...edit, https: e.target.value })} />
          </label>
          <label className="flex items-center gap-3 text-sm text-slate-300">
            <span className="w-44 text-slate-400">{t('Redirect to https')}</span>
            <input type="checkbox" checked={edit.redirect} onChange={(e) => setEdit({ ...edit, redirect: e.target.checked })} />
            <span className="text-slate-500">{t('from port')}</span>
            <input className={input} inputMode="numeric" disabled={!edit.redirect} value={edit.http} onChange={(e) => setEdit({ ...edit, http: e.target.value })} />
          </label>
          {!valid && <p className="text-xs text-amber-300">{t('Use ports between 1 and 65535, and not the same port twice.')}</p>}
          <p className="text-xs text-slate-500">
            {t('Sharvara refuses ports that something else is using, and the fixed ports (SSH, Cockpit, 9787 and 9788). Afterwards you reach the dashboard at https://<address>:<port>/. A change that you do not confirm in time is rolled back by itself, also after a restart.')}
          </p>
          <div className="flex gap-2">
            <button className={btnPrimary} disabled={busy || !valid || unchanged} onClick={() => void apply()}>
              {t('Apply')}
            </button>
            <button className={btn} disabled={busy} onClick={() => setEdit({ https: '443', redirect: true, http: '80' })}>
              {t('Default')}
            </button>
            <button className={btn} disabled={busy} onClick={() => setEdit(null)}>
              {t('Cancel')}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
