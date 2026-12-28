// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useState } from 'react';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { CertStatus } from '@/lib/types';
import { Help } from '@/components/Help';
import { locale, t } from '@/lib/i18n';

const btn = 'rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800';

function errText(e: unknown): string {
  return e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error');
}

function date(unix: number): string {
  return new Date(unix * 1000).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' });
}

/** Whole days left; negative once expired. `now` is the server clock. */
function daysLeft(until: number, now: number): number {
  return Math.floor((until - now) / 86400);
}

function Expiry({ until, now }: { until: number; now: number }) {
  const d = daysLeft(until, now);
  const tone = d < 0 ? 'text-red-400' : d < 30 ? 'text-amber-300' : 'text-slate-500';
  const text = d < 0 ? t('expired on {date}', { date: date(until) }) : t('valid until {date} ({n} days)', { date: date(until), n: d });
  return <span className={`text-xs ${tone}`}>{text}</span>;
}

/** Leaf certificates live about 12 hours and Caddy renews them by itself: only an expired one is a problem. */
function LeafExpiry({ until, now }: { until: number; now: number }) {
  const when = new Date(until * 1000).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return until < now ? (
    <span className="text-xs text-red-400">{t('expired on {date}', { date: when })}</span>
  ) : (
    <span className="text-xs text-slate-500">{t('valid until {date}, renewed automatically', { date: when })}</span>
  );
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/x-pem-file' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** Read-only view of the local CA and the certificates issued for this NAS' addresses. */
export function AccessCerts() {
  const [data, setData] = useState<CertStatus | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.getCertStatus().then(setData, (e) => setError(errText(e)));
  }, []);

  if (error) return <p className="text-sm text-red-400">{t('Cannot fetch the certificates: {message}', { message: error })}</p>;
  if (!data) return <p className="text-sm text-slate-500">{t('Loading…')}</p>;
  const ca = data.ca;

  return (
    <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/50 p-4">
      <div>
        <h2 className="text-sm font-medium text-slate-200">{t('Certificates')}</h2>
        <Help className="mt-1 text-xs text-slate-500">
          {t('The dashboard uses its own certificate authority (CA). Import the CA once on your computer or phone, and the browser no longer gives a warning. View only; changing is not possible here.')}
        </Help>
      </div>

      {!ca ? (
        <p className="text-sm text-slate-400">{t('No CA has been created yet. It appears as soon as the dashboard has been visited over https for the first time.')}</p>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm text-slate-200">{ca.subject.replace(/^CN=/, '')}</p>
              <Expiry until={ca.not_after} now={data.now} />
            </div>
            <button className={btn} onClick={() => download('sharvara-ca.crt', ca.pem)}>
              {t('Download CA')}
            </button>
          </div>
          <div>
            <p className="text-xs text-slate-500">{t('Fingerprint (SHA-256)')}</p>
            <p className="break-all font-mono text-xs text-slate-300">{ca.fingerprint}</p>
          </div>
        </div>
      )}

      <div>
        <h3 className="text-xs font-medium uppercase tracking-wide text-slate-500">{t('Certificates per address')}</h3>
        {data.leaves.length === 0 ? (
          <p className="mt-2 text-sm text-slate-400">{t('None yet. A certificate is made on the first visit via an address.')}</p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-800">
            {data.leaves.map((l) => (
              <li key={l.name} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="font-mono text-sm text-slate-200">{l.name}</span>
                <LeafExpiry until={l.not_after} now={data.now} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
