// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { t } from '@/lib/i18n';
import { useApplyResult } from '@/lib/applyResult';
import type { AccessNetworksStatus } from '@/lib/types';

const btn = 'rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40';
const btnPrimary = 'rounded-lg bg-cyan-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-40';

function errText(e: unknown): string {
  return e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error');
}

/**
 * The confirmation window of a change to the allowed networks or the firewall: the countdown, Confirm, Roll back now, and
 * the result of a change that was rolled back or failed. Both pages (Access and Firewall) apply through the same flow, so
 * they show the same banner.
 */
export function AccessApplyBanner({ data, error, refresh }: { data: AccessNetworksStatus | null; error: unknown; refresh: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // null until the countdown has ticked: until then the time the server reports is shown, not a flash of 0
  const [left, setLeft] = useState<number | null>(null);
  const seen = useRef<{ remaining: number; at: number } | null>(null);

  const applying = data?.apply.state === 'applying';
  // Confirming is only possible once the new settings are in force. After a "yes" the panel goes; an error of an earlier change
  // does not stay under a new one.
  const ready = applying && data?.apply.ready === true;
  const [confirmed, setConfirmed] = useState(0);
  const round = data?.apply.started ?? 0;
  useEffect(() => setMsg(null), [round]);
  const { show: showResult, dismiss: dismissResult } = useApplyResult('access', data?.apply ?? { state: 'idle', message: '' }, data?.now ?? 0);

  // Countdown from the server's clock, like Netwerk.
  useEffect(() => {
    if (!data || !applying) {
      seen.current = null;
      setLeft(null);
      return;
    }
    seen.current = { remaining: Math.max(0, data.apply.deadline - data.now), at: Date.now() };
  }, [data, applying]);
  useEffect(() => {
    if (!applying) return;
    const timer = setInterval(() => {
      const s = seen.current;
      if (s) setLeft(Math.max(0, Math.round(s.remaining - (Date.now() - s.at) / 1000)));
    }, 500);
    return () => clearInterval(timer);
  }, [applying]);

  if (!data) return null;

  async function act(fn: () => Promise<{ message: string }>, okText: string) {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      if (fn === api.confirmAccessNetworks) setConfirmed(round);
      setMsg({ ok: true, text: okText });
      refresh();
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  const result = data.apply;

  return (
    <>
      {applying && confirmed !== round && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4">
          <p className="flex items-center gap-2 text-sm font-medium text-amber-200">
            <AlertTriangle size={16} /> {ready ? t('Change applied: confirm within {n} seconds', { n: left ?? Math.max(0, Math.round(data.apply.deadline - data.now)) }) : t('Applying the change…')}
          </p>
          <p className="mt-1 text-sm text-amber-100/80">
            {ready ? t('If you can read this, the connection still works. Then confirm. If you do nothing, the previous list is restored automatically.') : t('You can confirm as soon as the new settings are active.')}
            {error != null && ` ${t('The connection is briefly gone because Caddy restarts; that takes about ten seconds.')}`}
          </p>
          <div className="mt-3 flex gap-2">
            <button className={btnPrimary} disabled={busy || !ready} onClick={() => void act(api.confirmAccessNetworks, t('Confirmed'))}>
              {t('Confirm')}
            </button>
            <button className={btn} disabled={busy} onClick={() => void act(api.revertAccessNetworks, t('Rolled back'))}>
              {t('Roll back now')}
            </button>
          </div>
        </div>
      )}
      {showResult && (
        <div className={['flex items-start justify-between gap-3 rounded-lg border px-3 py-2 text-sm', result.state === 'failed' ? 'border-red-500/30 bg-red-500/10 text-red-300' : 'border-amber-500/30 bg-amber-500/10 text-amber-200'].join(' ')}>
          <span>{result.state === 'failed' ? t('Change failed: ') : t('Rolled back: ')}{result.message}</span>
          <button className="text-xs underline" onClick={dismissResult}>
            {t('close')}
          </button>
        </div>
      )}
      {msg && <p className={['text-sm', msg.ok ? 'text-emerald-400' : 'text-red-300'].join(' ')}>{msg.text}</p>}
    </>
  );
}
