// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { LineChart, SERIES_COLORS, niceCeil, type ChartSeries } from '@/components/LineChart';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { formatBytes, formatBytesPerSec } from '@/lib/format';
import { L, locale, t } from '@/lib/i18n';
import type { HistoryRange, MetricsHistory } from '@/lib/types';

// Reporting: a week of history of the machine. The numbers are recorded by
// sharvara-api itself (one sample a second, folded into 10 s / 1 min / 10 min buckets) and kept in /var/lib/sharvara/metrics.

const RANGES: { id: HistoryRange; label: string; hint: string }[] = [
  { id: '1h', label: L('Last hour'), hint: L('per 10 seconds') },
  { id: '24h', label: L('24 hours'), hint: L('per minute') },
  { id: '7d', label: L('7 days'), hint: L('per 10 minutes') },
];

const btn = 'rounded-lg border px-3 py-1.5 text-xs transition';
const select = 'rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-cyan-500';

function names(h: MetricsHistory | null, prefix: string): string[] {
  if (!h) return [];
  return Object.keys(h.series)
    .filter((k) => k.startsWith(prefix + ':'))
    .map((k) => k.slice(prefix.length + 1))
    .sort();
}

function pick(h: MetricsHistory, key: string, label: string, color: string): ChartSeries | null {
  const s = h.series[key];
  return s ? { key, label, color, avg: s.avg, max: s.max } : null;
}

function compact<T>(items: (T | null)[]): T[] {
  return items.filter((i): i is T => i !== null);
}

const pct = (v: number) => `${v.toFixed(v < 10 ? 1 : 0)}%`;
const celsius = (v: number) => `${v.toFixed(0)} °C`;
const load = (v: number) => v.toFixed(2);

/** First bucket in which anything was recorded, to say honestly when the history starts. */
function firstData(h: MetricsHistory): number | null {
  let first = Infinity;
  for (const s of Object.values(h.series)) {
    const i = s.avg.findIndex((v) => v !== null);
    if (i >= 0 && i < first) first = i;
  }
  return Number.isFinite(first) ? h.start + first * h.step_seconds : null;
}

export default function ReportingPage() {
  const [range, setRange] = useState<HistoryRange>('1h');
  const [showPeak, setShowPeak] = useState(true);
  const [auto, setAuto] = useState(true);
  const [nicSel, setNicSel] = useState('');
  const [diskSel, setDiskSel] = useState('');
  const [ctlSel, setCtlSel] = useState('');
  const [ctlDiskSel, setCtlDiskSel] = useState('');
  const { data: ctl } = usePolling(api.getControllerReadings, 60_000);

  // 10 s buckets need a fresh look every so often; the longer ranges change slowly. Off = only when asked.
  const interval = !auto ? 3_600_000 : range === '1h' ? 15_000 : 60_000;
  const { data, error, loading, refresh } = usePolling(() => api.getMetricsHistory(range), interval, [range, auto], { refreshOnChange: false });
  // Keep the previous frame while another range loads (the hook keeps `data`), but never show the wrong range as if it were current.
  const current = data && data.step_seconds === { '1h': 10, '24h': 60, '7d': 600 }[range] ? data : null;

  const nics = useMemo(() => names(current, 'net_rx'), [current]);
  const disks = useMemo(() => names(current, 'disk_r'), [current]);
  const nic = nics.includes(nicSel) ? nicSel : nics[0] ?? '';
  const disk = disks.includes(diskSel) ? diskSel : disks[0] ?? '';

  // the Controllers plugin: its graphs are only there while it is installed
  const ctls = useMemo(() => names(current, 'ctl_temp'), [current]);
  const ctlDisks = useMemo(() => names(current, 'ctl_disk'), [current]);
  const ctlNr = ctls.includes(ctlSel) ? ctlSel : ctls[0] ?? '';
  const ctlDisk = ctlDisks.includes(ctlDiskSel) ? ctlDiskSel : ctlDisks[0] ?? '';
  const ctlName = (n: string) => ctl?.controllers.find((c) => String(c.number) === n)?.name || t('Controller {number}', { number: n });
  const ctlEmpty = ctl?.measuring ? t('No data in this period yet.') : t('Measuring is off. Switch it on on the page of the plugin.');

  const since = current ? firstData(current) : null;
  const late = current && since !== null && since - current.start > current.step_seconds * 3;
  const common = current ? { start: current.start, step: current.step_seconds, count: current.count, range, showPeak, busy: loading && !!data } : null;

  const memTotal = current?.series.mem_total ? Math.max(...current.series.mem_total.max.filter((v): v is number => v !== null)) : undefined;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-slate-100">{t('Reporting')}</h1>
        <p className="mt-1 text-sm text-slate-400">
          {t('The course of CPU, memory, network and disks. The thick line is the average, the thin line the peak. The history is kept for 7 days and survives a restart.')}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('Period and display')}>
        {RANGES.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => setRange(r.id)}
            aria-pressed={range === r.id}
            title={t(r.hint)} // i18n-dynamic
            className={`${btn} ${range === r.id ? 'border-cyan-500 bg-cyan-500/10 text-cyan-300' : 'border-slate-700 text-slate-300 hover:border-cyan-500 hover:text-cyan-400'}`}
          >
            {/* i18n-dynamic */}
            {t(r.label)}
          </button>
        ))}
        <span className="mx-1 h-4 w-px bg-slate-800" aria-hidden />
        <label className="flex items-center gap-1.5 text-xs text-slate-300">
          <input type="checkbox" checked={showPeak} onChange={(e) => setShowPeak(e.target.checked)} className="accent-cyan-500" />
          {t('Peaks')}
        </label>
        <label className="flex items-center gap-1.5 text-xs text-slate-300">
          <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} className="accent-cyan-500" />
          {t('Refresh automatically')}
        </label>
        <button type="button" onClick={refresh} className={`${btn} border-slate-700 text-slate-300 hover:border-cyan-500 hover:text-cyan-400`} aria-label={t('Refresh now')}>
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      {error && !data && (
        <p className="rounded-lg border border-red-900/50 bg-red-950/20 px-4 py-2 text-sm text-red-300">{t('The history could not be fetched: {message}', { message: error.message })}</p>
      )}
      {late && since !== null && (
        <p className="rounded-lg border border-slate-800 bg-slate-900/40 px-4 py-2 text-xs text-slate-400">
          {t('Data is available from {time}. Nothing was recorded before that: the history has just started or the service was off. An empty stretch stays empty, nothing is made up.', {
            time: new Date(since * 1000).toLocaleString(locale(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
          })}
        </p>
      )}

      {!current && !error && <p className="text-sm text-slate-500">{t('Loading history…')}</p>}

      {current && common && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <LineChart
            {...common}
            title="CPU"
            subtitle={t('usage in %')}
            series={compact([pick(current, 'cpu', t('CPU usage'), SERIES_COLORS[0])])}
            format={pct}
            axisFormat={(v) => `${v.toFixed(0)}%`}
            yMax={100}
            empty={t('No data in this period yet.')}
          />
          <LineChart
            {...common}
            title={t('CPU temperature')}
            subtitle={t('hottest sensor')}
            series={compact([pick(current, 'temp', t('Temperature'), SERIES_COLORS[0])])}
            format={celsius}
            axisFormat={(v) => `${v.toFixed(0)}°`}
            empty={t('No temperature sensors found. That is normal in a virtual machine; on real hardware the hottest CPU sensor appears here.')}
          />
          <LineChart
            {...common}
            title={t('Memory')}
            subtitle={memTotal ? t('total {size}', { size: formatBytes(memTotal) }) : undefined}
            series={compact([pick(current, 'mem_used', t('In use'), SERIES_COLORS[0]), pick(current, 'mem_cache', t('Cache (can be freed at once)'), SERIES_COLORS[1])])}
            format={(v) => formatBytes(v)}
            // Top of the axis = the next clean number above the total (4 GB for 3.8 GB), so the lines read 1 / 2 / 3 / 4 GB.
            yMax={memTotal ? niceCeil(memTotal, 1024) : undefined}
            base={1024}
            empty={t('No data in this period yet.')}
          />
          <LineChart
            {...common}
            title={t('System load')}
            subtitle={t('average number of waiting processes (1 min)')}
            series={compact([pick(current, 'load1', t('Load'), SERIES_COLORS[0])])}
            format={load}
            axisFormat={(v) => v.toFixed(v < 10 ? 1 : 0)}
            empty={t('No data in this period yet.')}
          />

          <div className="space-y-2">
            {nics.length > 1 && (
              <label className="flex items-center gap-2 text-xs text-slate-400">
                {t('Network card')}
                <select value={nic} onChange={(e) => setNicSel(e.target.value)} className={select}>
                  {nics.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <LineChart
              {...common}
              title={nic ? t('Network {nic}', { nic }) : t('Network')}
              subtitle={t('per second')}
              series={compact([pick(current, `net_rx:${nic}`, t('Received'), SERIES_COLORS[0]), pick(current, `net_tx:${nic}`, t('Sent'), SERIES_COLORS[1])])}
              format={formatBytesPerSec}
              axisFormat={(v) => formatBytes(v)}
              base={1024}
              empty={t('No network card found or no traffic recorded yet.')}
            />
          </div>

          <div className="space-y-2">
            {disks.length > 1 && (
              <label className="flex items-center gap-2 text-xs text-slate-400">
                {t('Disk')}
                <select value={disk} onChange={(e) => setDiskSel(e.target.value)} className={select}>
                  {disks.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <LineChart
              {...common}
              title={disk ? t('Disk I/O {disk}', { disk }) : t('Disk I/O')}
              subtitle={t('per second')}
              series={compact([pick(current, `disk_r:${disk}`, t('Read'), SERIES_COLORS[0]), pick(current, `disk_w:${disk}`, t('Write'), SERIES_COLORS[1])])}
              format={formatBytesPerSec}
              axisFormat={(v) => formatBytes(v)}
              base={1024}
              empty={t('No disks found or no activity recorded yet.')}
            />
            {!ctl?.installed && (
              <p className="text-xs text-slate-500">{t('The temperature per disk is not in the history yet: that needs a SMART read-out, and that wakes sleeping disks.')}</p>
            )}
          </div>

          {ctl?.installed && (
            <>
              <div className="space-y-2">
                {ctls.length > 1 && (
                  <label className="flex items-center gap-2 text-xs text-slate-400">
                    {t('Controller')}
                    <select value={ctlNr} onChange={(e) => setCtlSel(e.target.value)} className={select}>
                      {ctls.map((n) => (
                        <option key={n} value={n}>
                          {ctlName(n)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <LineChart
                  {...common}
                  title={t('Controller temperature')}
                  subtitle={ctlNr ? ctlName(ctlNr) : undefined}
                  series={compact([pick(current, `ctl_temp:${ctlNr}`, t('Temperature'), SERIES_COLORS[0])])}
                  format={celsius}
                  axisFormat={(v) => `${v.toFixed(0)}°`}
                  empty={ctlEmpty}
                />
              </div>

              <div className="space-y-2">
                {ctlDisks.length > 1 && (
                  <label className="flex items-center gap-2 text-xs text-slate-400">
                    {t('Disk')}
                    <select value={ctlDisk} onChange={(e) => setCtlDiskSel(e.target.value)} className={select}>
                      {ctlDisks.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <LineChart
                  {...common}
                  title={ctlDisk ? t('Disk temperature {disk}', { disk: ctlDisk }) : t('Disk temperature')}
                  subtitle={t('from the controller')}
                  series={compact([pick(current, `ctl_disk:${ctlDisk}`, t('Temperature'), SERIES_COLORS[0])])}
                  format={celsius}
                  axisFormat={(v) => `${v.toFixed(0)}°`}
                  empty={ctlEmpty}
                />
                <p className="text-xs text-slate-500">{t('Only disks behind the controller. SATA hard disks are not read out one by one, because those can be asleep.')}</p>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
