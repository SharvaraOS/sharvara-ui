// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

// Self-test of one physical disk: what the disk's own log says, and buttons to start or stop a test.

import { useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import * as api from '@/lib/api';
import { L, locale, t } from '@/lib/i18n';
import { DiskHealth, DiskTestResult } from '@/lib/types';

const OUTCOME: Record<DiskTestResult['outcome'], { label: string; classes: string }> = {
  ok: { label: L('passed'), classes: 'text-emerald-400' },
  interrupted: { label: L('interrupted'), classes: 'text-amber-300' },
  failed: { label: L('failed'), classes: 'text-red-300' },
};

function age(hours: number): string {
  return hours < 48 ? t('{n} hours ago', { n: hours }) : t('{n} days ago', { n: Math.round(hours / 24).toLocaleString(locale()) });
}

function Result({ label, result }: { label: string; result: DiskTestResult }) {
  return (
    <p className="text-xs text-slate-400">
      {label}:{' '}
      {/* i18n-dynamic */}
      <span className={OUTCOME[result.outcome].classes}>{t(OUTCOME[result.outcome].label)}</span>
      {result.hours_ago !== undefined && <span className="text-slate-500"> · {age(result.hours_ago)}</span>}
    </p>
  );
}

export function DiskSelfTest({ device, health }: { device: string; health?: DiskHealth }) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  if (!health?.available) return null;
  const st = health.self_test;
  if (!st) return <p className="mt-3 border-t border-slate-800 pt-3 text-xs text-slate-500">{t('This disk keeps no self-test log.')}</p>;

  async function act(action: 'short' | 'long' | 'stop') {
    setBusy(true);
    setNote('');
    try {
      await api.diskSelftest(device, action);
      await api.refreshStorageDisks();
      setNote(action === 'stop' ? t('Test stopped. This page updates within a minute.') : t('Test started. This page updates within a minute.'));
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const button = 'rounded-md border border-slate-700 px-2 py-1 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-50';
  return (
    <div className="mt-3 space-y-1 border-t border-slate-800 pt-3">
      {st.running && (
        <p className="text-xs text-cyan-300">
          {st.done_percent !== undefined ? t('Self-test running: {n}% done', { n: st.done_percent }) : t('Self-test running')}
        </p>
      )}
      {!st.running && st.log_busy && (
        <p className="text-xs text-amber-300">
          {t('The log says a test is busy, but the disk is not testing. Sharvara clears this within a few hours.')}
        </p>
      )}
      {st.last ? <Result label={t('Last test')} result={st.last} /> : <p className="text-xs text-slate-500">{t('No finished self-test yet.')}</p>}
      {st.last_long && st.last?.kind !== 'long' && <Result label={t('Last long test')} result={st.last_long} />}
      {user?.role && user.role !== 'viewer' && (
        <div className="flex flex-wrap gap-2 pt-1">
          {st.running ? (
            <button type="button" className={button} disabled={busy} onClick={() => act('stop')}>
              {t('Stop test')}
            </button>
          ) : (
            <>
              <button type="button" className={button} disabled={busy} onClick={() => act('short')}>
                {t('Short test')}
              </button>
              <button
                type="button"
                className={button}
                disabled={busy}
                onClick={() => act('long')}
                title={st.long_seconds ? t('Takes about {n} minutes or more', { n: Math.round(st.long_seconds / 60) }) : undefined}
              >
                {t('Long test')}
              </button>
            </>
          )}
        </div>
      )}
      {note && <p className="text-xs text-slate-500">{note}</p>}
    </div>
  );
}
