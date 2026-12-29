// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import Link from 'next/link';
import { CircuitBoard } from 'lucide-react';
import { CoreBars } from '@/components/CoreBars';
import { RING } from '@/components/RingGauge';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { locale, t } from '@/lib/i18n';
import type { ControllerReadings, MetricsHistory } from '@/lib/types';

// Overview card of the Controllers plugin. It renders nothing when the plugin is not installed.

const PAGE = '/plugin/?id=controllers';

/** Older than this the plugin has stopped measuring; the same limit as the API uses for the graphs. */
export const READINGS_MAX_AGE = 11 * 60;

function tempTone(temp: number, limit: number): string {
  return temp > limit ? 'text-red-400' : temp > limit - 5 ? 'text-amber-400' : 'text-slate-100';
}

/** The last 24 hours as one small line; a gap stays a gap. */
function Spark({ history, series }: { history: MetricsHistory | null; series: string }) {
  const values = history?.series[series]?.avg;
  if (!values) return null;
  const known = values.filter((v): v is number => v !== null);
  if (known.length < 2) return null;
  const lo = Math.min(...known) - 2;
  const hi = Math.max(...known) + 2;
  let path = '';
  let pen = false;
  values.forEach((v, i) => {
    if (v === null) {
      pen = false;
      return;
    }
    path += `${pen ? 'L' : 'M'}${((i / (values.length - 1)) * 100).toFixed(2)},${(22 - ((v - lo) / (hi - lo)) * 20).toFixed(2)}`;
    pen = true;
  });
  return (
    <svg viewBox="0 0 100 24" preserveAspectRatio="none" className="h-6 w-full" role="img" aria-label={t('Temperature over the last 24 hours')}>
      <path d={path} fill="none" stroke="#3987e5" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const day = () => api.getMetricsHistory('24h');

export function ControllersCard() {
  const { data } = usePolling<ControllerReadings>(api.getControllerReadings, 60_000);
  if (!data?.installed) return null;
  return <Card data={data} />;
}

function Card({ data }: { data: ControllerReadings }) {
  const { data: history } = usePolling<MetricsHistory>(day, 300_000);
  const stale = data.at > 0 && Date.now() / 1000 - data.at > READINGS_MAX_AGE;
  const time = data.at ? new Date(data.at * 1000).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) : '';
  return (
    <section className="min-w-0 rounded-xl border border-slate-800 bg-slate-900/50 p-4" aria-label={t('RAID/HBA controllers')}>
      <h2 className="mb-1 flex items-center gap-2 text-sm font-medium text-slate-300">
        <CircuitBoard size={15} className="text-cyan-400" />
        {t('RAID/HBA controllers')}
        <Link href={PAGE} className="ml-auto text-xs font-normal text-cyan-400 hover:underline">{t('Open')}</Link>
      </h2>
      <p className={`mb-3 text-xs ${stale ? 'text-amber-400' : 'text-slate-500'}`}>
        {!data.measuring || !time ? t('temperature in °C') : stale ? t('No measurement since {time}', { time }) : t('Measured at {time}', { time })}
      </p>
      {!data.measuring && <p className="text-sm text-slate-500">{t('Measuring is off. Switch it on on the page of the plugin.')}</p>}
      {data.measuring && !data.at && <p className="text-sm text-slate-500">{t('Waiting for the first measurement. That takes at most five minutes.')}</p>}
      {data.measuring && data.error && <p className="mb-2 text-xs text-amber-400">{data.error}</p>}
      {data.measuring && !stale && data.at > 0 && data.controllers.length === 0 && !data.error && (
        <p className="text-sm text-slate-500">{t('No values yet. The next measurement comes within five minutes; the program of the vendor has to be installed for it.')}</p>
      )}
      {data.measuring && (
        <div className={`space-y-3 ${stale ? 'opacity-50' : ''}`}>
          {data.controllers.map((c) => (
            <div key={c.number} className="min-w-0 space-y-1">
              <div className="flex items-baseline justify-between gap-3">
                <span className="truncate text-sm text-slate-300" title={c.name}>{c.name}</span>
                <span className={`shrink-0 text-2xl font-semibold tabular-nums ${c.temp === null ? 'text-slate-500' : tempTone(c.temp, data.limit)}`}>{c.temp === null ? '—' : `${c.temp} °C`}</span>
              </div>
              {c.status && <p className={`text-xs ${c.tool === 'ssacli' && c.status !== 'OK' ? 'text-red-400' : 'text-slate-500'}`}>{t('Status: {status}', { status: c.status })}</p>}
              <Spark history={history} series={`ctl_temp:${c.number}`} />
            </div>
          ))}
          {data.disks.length > 0 && (
            <CoreBars bars={data.disks.map((d) => ({ label: d.disk, short: d.disk, value: d.temp }))} format={(v) => `${Math.round(v)} °C`} color={RING.blue} ariaLabel={t('Temperature per disk behind the controller')} />
          )}
        </div>
      )}
    </section>
  );
}
