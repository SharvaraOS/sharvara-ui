// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useRef, useState } from 'react';
import { t } from '@/lib/i18n';

// noVNC's RFB class (Debian package novnc, served by Caddy at /novnc/). Loaded dynamically
// from the same origin: the CSP only allows script-src 'self'. The library is not part
// of this bundle, so webpack must not try to resolve the import.
type RFBInstance = {
  scaleViewport: boolean;
  resizeSession: boolean;
  viewOnly: boolean;
  focusOnClick: boolean;
  sendCtrlAltDel: () => void;
  disconnect: () => void;
  focus: () => void;
  addEventListener: (ev: string, fn: (e: CustomEvent) => void) => void;
};
type RFBClass = new (target: HTMLElement, url: string, opts?: object) => RFBInstance;

type Status = { kind: 'connecting' } | { kind: 'connected' } | { kind: 'closed'; clean: boolean } | { kind: 'error'; message: string };

export default function ConsolePage() {
  const screen = useRef<HTMLDivElement>(null);
  const rfb = useRef<RFBInstance | null>(null);
  const [status, setStatus] = useState<Status>({ kind: 'connecting' });
  const [name, setName] = useState('');

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const token = q.get('token') ?? '';
    setName(q.get('name') ?? '');
    if (!/^[0-9a-f]{32}$/.test(token)) {
      setStatus({ kind: 'error', message: t('No valid console token. Open the console again via Virtual machines.') });
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const lib = '/novnc/core/rfb.js'; // variable: TypeScript and webpack leave the import alone
        const mod = (await import(/* webpackIgnore: true */ lib)) as { default: RFBClass };
        if (cancelled || !screen.current) return;
        const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
        const url = `${proto}://${window.location.host}/vnc/websockify?token=${token}`;
        const r = new mod.default(screen.current, url);
        r.scaleViewport = true;
        r.resizeSession = false;
        r.focusOnClick = true;
        r.addEventListener('connect', () => { setStatus({ kind: 'connected' }); r.focus(); });
        r.addEventListener('disconnect', (e) => setStatus({ kind: 'closed', clean: Boolean(e.detail?.clean) }));
        r.addEventListener('securityfailure', (e) => setStatus({ kind: 'error', message: t('Security failure: {reason}', { reason: e.detail?.reason ?? '' }) }));
        rfb.current = r;
      } catch (err) {
        setStatus({ kind: 'error', message: t('The console could not be loaded: {message}', { message: err instanceof Error ? err.message : String(err) }) });
      }
    })();
    return () => {
      cancelled = true;
      rfb.current?.disconnect();
    };
  }, []);

  const text =
    status.kind === 'connecting' ? t('Connecting…') :
    status.kind === 'connected' ? t('Connected') :
    status.kind === 'closed' ? (status.clean ? t('Connection closed') : t('Connection lost (the token is valid for 60 seconds: open the console again if this happens at once)')) :
    status.message;

  return (
    <div className="flex h-screen flex-col bg-black">
      <div className="flex items-center gap-4 border-b border-slate-800 bg-slate-950 px-4 py-2 text-xs text-slate-300">
        <span className="font-medium text-slate-100">{name || t('Console')}</span>
        <span className={status.kind === 'error' ? 'text-red-400' : status.kind === 'connected' ? 'text-emerald-400' : 'text-slate-400'}>{text}</span>
        <span className="flex-1" />
        <button disabled={status.kind !== 'connected'} onClick={() => rfb.current?.sendCtrlAltDel()} className="rounded-lg border border-slate-700 px-3 py-1 hover:bg-slate-800 disabled:opacity-40">
          Ctrl+Alt+Del
        </button>
      </div>
      <div ref={screen} className="min-h-0 flex-1" />
    </div>
  );
}
