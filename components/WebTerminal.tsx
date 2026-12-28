// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { t } from '@/lib/i18n';

type Phase = 'idle' | 'connecting' | 'open' | 'closed';

/** Why the server closed the terminal (the close reason of shelld), in words. */
function closeText(code: number, reason: string): string {
  if (code === 4401) return t('The terminal was refused: the one-time token was not accepted. Open it again.');
  switch (reason) {
    case 'idle': return t('The terminal was closed because nobody used it for a while.');
    case 'max-duration': return t('The terminal was closed: the longest session time was reached.');
    case 'stopping': return t('The terminal was closed because the service is stopping.');
    case 'exited': return t('The session has ended.');
    default: return reason || t('The connection was closed.');
  }
}

/**
 * The terminal itself. One connection = one login: asks agentd for a one-time token (admin API; the client-certificate policy still applies), opens the
 * WebSocket of sharvara-shelld and sends the token as its first message. `login` then asks for the Linux account.
 */
export function WebTerminal() {
  const host = useRef<HTMLDivElement>(null);
  const term = useRef<Terminal | null>(null);
  const fit = useRef<FitAddon | null>(null);
  const ws = useRef<WebSocket | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [note, setNote] = useState('');

  const sendResize = useCallback(() => {
    const s = ws.current;
    const tm = term.current;
    if (s && s.readyState === WebSocket.OPEN && tm) s.send(JSON.stringify({ type: 'resize', cols: tm.cols, rows: tm.rows }));
  }, []);

  // The terminal object lives as long as the page; connections come and go.
  useEffect(() => {
    if (!host.current) return;
    const tm = new Terminal({ cursorBlink: true, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: 14, scrollback: 5000, theme: { background: '#020617' } });
    const fa = new FitAddon();
    tm.loadAddon(fa);
    tm.open(host.current);
    fa.fit();
    term.current = tm;
    fit.current = fa;
    const enc = new TextEncoder();
    const d1 = tm.onData((data) => {
      const s = ws.current;
      if (s && s.readyState === WebSocket.OPEN) s.send(enc.encode(data));
    });
    const d2 = tm.onBinary((data) => {
      const s = ws.current;
      if (s && s.readyState === WebSocket.OPEN) s.send(Uint8Array.from(data, (c) => c.charCodeAt(0)));
    });
    const ro = new ResizeObserver(() => {
      fa.fit();
      sendResize();
    });
    ro.observe(host.current);
    return () => {
      ro.disconnect();
      d1.dispose();
      d2.dispose();
      ws.current?.close();
      tm.dispose();
      term.current = null;
    };
  }, [sendResize]);

  const connect = useCallback(async () => {
    const tm = term.current;
    if (!tm) return;
    ws.current?.close();
    tm.reset();
    setNote('');
    setPhase('connecting');
    let token: string;
    try {
      token = (await api.shellToken()).token;
    } catch (e) {
      setNote(e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error'));
      setPhase('closed');
      return;
    }
    fit.current?.fit();
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const s = new WebSocket(`${proto}://${window.location.host}/shell/ws`);
    s.binaryType = 'arraybuffer';
    ws.current = s;
    s.onopen = () => {
      s.send(JSON.stringify({ token, cols: tm.cols, rows: tm.rows }));
      setPhase('open');
      tm.focus();
    };
    s.onmessage = (ev) => {
      if (ev.data instanceof ArrayBuffer) tm.write(new Uint8Array(ev.data));
    };
    s.onclose = (ev) => {
      if (ws.current !== s) return; // a newer connection replaced this one
      setNote(closeText(ev.code, ev.reason));
      setPhase('closed');
    };
    s.onerror = () => {
      if (ws.current === s) setNote(t('The terminal could not be reached. Is the web terminal turned on?'));
    };
  }, []);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <button
          onClick={() => void connect()}
          disabled={phase === 'connecting'}
          className="rounded-lg bg-cyan-600 px-3 py-1.5 font-medium text-white hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {phase === 'open' ? t('Reconnect') : phase === 'closed' ? t('Open again') : t('Open terminal')}
        </button>
        {phase === 'open' && (
          <button onClick={() => ws.current?.close()} className="rounded-lg border border-slate-700 px-3 py-1.5 text-slate-300 hover:bg-slate-800">
            {t('Close terminal')}
          </button>
        )}
        <span className={phase === 'open' ? 'text-emerald-400' : 'text-slate-400'}>
          {phase === 'idle' ? t('Not connected') : phase === 'connecting' ? t('Connecting…') : phase === 'open' ? t('Connected: log in with a Linux account') : note || t('Connection closed')}
        </span>
      </div>
      {/* The frame (border + padding) is a separate element: the fit addon sizes the terminal to the full height of its host, so a host
          with padding or a border made the terminal taller than the visible area and cut off the last line. */}
      <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
        <div ref={host} className="h-[calc(65vh-1rem)]" />
      </div>
    </div>
  );
}
