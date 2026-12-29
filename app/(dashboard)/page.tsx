// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { DiskArea, DiskLink } from '@/components/DiskPanel';
import { useState } from 'react';
import { Cpu, MemoryStick, ArrowDownToLine, ArrowUpFromLine, Database, Thermometer, WifiOff } from 'lucide-react';
import { ControllersCard } from '@/components/ControllersCard';
import { CoreBars } from '@/components/CoreBars';
import { DiskHealthCard } from '@/components/DiskHealthCard';
import { DiskUsageCard } from '@/components/DiskUsageCard';
import { ProtectionCard } from '@/components/ProtectionCard';
import { levelColor, levelFor, RING, RingGauge, Severity } from '@/components/RingGauge';
import { StorageHealthCard } from '@/components/StorageHealthCard';
import { useWebSocket } from '@/hooks/useWebSocket';
import { usePolling } from '@/hooks/usePolling';
import { getStorageDisks } from '@/lib/api';
import { DiskRole, SystemMetrics } from '@/lib/types';
import { formatBytes, formatBytesPerSec, formatPercent } from '@/lib/format';
import { L, t, tp } from '@/lib/i18n';

// Virtual interfaces (loopback, containers, bridges, VMs) are noise for most people.
const VIRTUAL_IFACE = /^(lo|docker\d*|br-.*|veth.*|virbr.*|vnet.*|tap.*|tun.*|cni.*|flannel.*|cali.*)$/;
const ROLE_LABEL: Record<DiskRole, string> = { boot: L('System'), data: L('Data'), parity: L('Parity'), cache: L('Cache'), pool: L('Extra pool') };

function formatUptime(sec: number): string {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return d > 0 ? t('{d}d {h}h', { d, h }) : h > 0 ? t('{h}h {m}m', { h, m }) : t('{m}m', { m });
}

function Tile({ title, icon: Icon, children }: { title: string; icon: typeof Cpu; children: React.ReactNode }) {
  return (
    <section className="flex flex-col rounded-xl border border-slate-800 bg-slate-900/50 p-4" aria-label={title}>
      <h2 className="mb-3 flex items-center gap-2 text-sm font-medium text-slate-300">
        <Icon size={15} className="text-cyan-400" />
        {title}
      </h2>
      {children}
    </section>
  );
}

/** A legend row: a swatch in the colour of the ring part, the name, and the value. */
function LegendRow({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 text-xs">
      <span className="flex items-center gap-2 text-slate-400">
        <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color }} aria-hidden />
        {label}
      </span>
      <span className="tabular-nums text-slate-200">{value}</span>
    </div>
  );
}

/** "Package id 0" -> "Pkg", "Core 3" -> "3", "Tctl" -> "Tctl": a short label under the bar. */
function shortSensor(label: string): string {
  const core = /core\s*(\d+)/i.exec(label);
  if (core) return core[1] ?? label;
  if (/package|tdie|tctl/i.test(label)) return /tctl/i.test(label) ? 'Tctl' : 'Pkg';
  return label.slice(0, 4);
}

export default function OverviewPage() {
  const [allIfaces, setAllIfaces] = useState(false);
  const [allDisks, setAllDisks] = useState(false);
  const { data: metrics, connected } = useWebSocket<SystemMetrics>('/api/v1/ws/metrics', {
    fallbackPath: '/api/v1/system',
  });
  const { data: storage } = usePolling(getStorageDisks, 15_000, [], { refreshOnChange: true });

  const memUsedPct = metrics ? (metrics.memory.used_bytes / metrics.memory.total_bytes) * 100 : 0;
  // The totals count the real network cards only: docker bridges and veths carry the same bytes again.
  const physical = (metrics?.net_ifaces ?? []).filter((i) => !VIRTUAL_IFACE.test(i.name));
  const totalRx = physical.reduce((sum, i) => sum + i.rx_bytes_per_sec, 0);
  const totalTx = physical.reduce((sum, i) => sum + i.tx_bytes_per_sec, 0);

  const ifaces = (metrics?.net_ifaces ?? []).filter((i) => allIfaces || !VIRTUAL_IFACE.test(i.name));
  const hiddenIfaces = (metrics?.net_ifaces ?? []).length - ifaces.length;

  // Disk I/O: name each physical disk by its role in the pool (kernel name -> role/slot).
  const roleOf = new Map<string, { label: string; role: DiskRole }>();
  for (const d of storage?.disks ?? []) {
    for (const dev of d.devices ?? []) {
      const prev = roleOf.get(dev);
      roleOf.set(dev, { label: prev ? `${prev.label}, ${d.name}` : d.name, role: d.role });
    }
  }
  const allIo = metrics?.disks ?? [];
  const ioRows = allIo.filter((x) => allDisks || roleOf.has(x.name));
  const hiddenDisks = allIo.length - ioRows.length;

  const poolTotal = storage?.pool.total_bytes ?? 0;
  const poolFree = storage?.pool.free_bytes ?? 0;
  const poolUsedPct = poolTotal > 0 ? ((poolTotal - poolFree) / poolTotal) * 100 : 0;

  // Memory = in use + cache (available but holding cache) + free. These three add up to the total.
  const mem = metrics?.memory;
  const memCache = mem ? Math.max(mem.available_bytes - mem.free_bytes, 0) : 0;
  const memFree = mem ? Math.max(mem.total_bytes - mem.used_bytes - memCache, 0) : 0;

  const cpuPct = metrics?.cpu_percent ?? 0;
  const cpuLevel = levelFor(cpuPct, 80, 95);
  const poolLevel = levelFor(poolUsedPct, 75, 90);
  const cores = [...(metrics?.cpu_cores ?? [])].sort((a, b) => a.id - b.id);
  const topo = metrics?.cpu_topology;
  const sensors = metrics?.cpu_temps ?? [];
  const hottestCpu = sensors.length > 0 ? Math.max(...sensors.map((t) => t.celsius)) : null;

  return (
    <div className="space-y-4">
      {!connected && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-900/50 bg-amber-950/30 px-4 py-2.5 text-sm text-amber-300">
          <WifiOff size={15} />
          {t('Live telemetry connection lost — reconnecting…')}
        </div>
      )}

      <ProtectionCard />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile title={t('CPU')} icon={Cpu}>
          <div className="flex items-center gap-4">
            <RingGauge parts={[{ value: cpuPct, color: levelColor(cpuLevel), label: t('Usage') }]} total={100} track={levelColor(cpuLevel)} ariaLabel={t('CPU usage {value}', { value: formatPercent(cpuPct, 0) })}>
              <span className="text-2xl font-semibold tracking-tight text-slate-100">{metrics ? formatPercent(cpuPct, 0) : '—'}</span>
              <span className="text-[11px] text-slate-500">{t('average')}</span>
            </RingGauge>
            <div className="min-w-0 space-y-1.5 text-xs">
              {metrics && metrics.load1 !== undefined && (
                <>
                  <p className="text-slate-400">{t('Load')}</p>
                  <p className="tabular-nums text-slate-200">{metrics.load1.toFixed(2)} · {(metrics.load5 ?? 0).toFixed(2)} · {(metrics.load15 ?? 0).toFixed(2)}</p>
                  <p className="text-slate-600">{t('1 · 5 · 15 min')}</p>
                </>
              )}
              <Severity level={cpuLevel} warn={t('High load')} critical={t('Overloaded')} />
            </div>
          </div>
          {metrics?.cpu_model && <p className="mt-3 truncate text-xs text-slate-500" title={metrics.cpu_model}>{metrics.cpu_model}</p>}
        </Tile>

        <Tile title={t('Memory')} icon={MemoryStick}>
          <div className="flex items-center gap-4">
            <RingGauge
              parts={[
                { value: mem?.used_bytes ?? 0, color: RING.blue, label: t('In use') },
                { value: memCache, color: RING.aqua, label: t('Cache') },
              ]}
              total={mem?.total_bytes ?? 0}
              ariaLabel={mem ? t('Memory: {used} in use of {total}', { used: formatBytes(mem.used_bytes), total: formatBytes(mem.total_bytes) }) : t('Memory')}
            >
              <span className="text-2xl font-semibold tracking-tight text-slate-100">{mem ? formatPercent(memUsedPct, 0) : '—'}</span>
              <span className="text-[11px] text-slate-500">{t('in use')}</span>
            </RingGauge>
            <div className="min-w-0 flex-1 space-y-1.5">
              <LegendRow color={RING.blue} label={t('In use')} value={mem ? formatBytes(mem.used_bytes) : '—'} />
              <LegendRow color={RING.aqua} label={t('Cache')} value={mem ? formatBytes(memCache) : '—'} />
              <LegendRow color={RING.free} label={t('Free')} value={mem ? formatBytes(memFree) : '—'} />
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-500">
            {mem ? t('total {size}', { size: formatBytes(mem.total_bytes) }) : ''}
            {metrics?.uptime_seconds ? ` · ${t('uptime {time}', { time: formatUptime(metrics.uptime_seconds) })}` : ''}
          </p>
        </Tile>

        <Tile title={t('Storage pool')} icon={Database}>
          {storage?.pool.mounted && poolTotal > 0 ? (
            <>
              <div className="flex items-center gap-4">
                <RingGauge
                  parts={[{ value: poolTotal - poolFree, color: levelColor(poolLevel), label: t('Used') }]}
                  total={poolTotal}
                  track={levelColor(poolLevel)}
                  ariaLabel={t('Pool {pct} used: {used} of {total}', { pct: formatPercent(poolUsedPct, 0), used: formatBytes(poolTotal - poolFree), total: formatBytes(poolTotal) })}
                >
                  <span className="text-2xl font-semibold tracking-tight text-slate-100">{formatPercent(poolUsedPct, 0)}</span>
                  <span className="text-[11px] text-slate-500">{t('used')}</span>
                </RingGauge>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <LegendRow color={levelColor(poolLevel)} label={t('Used')} value={formatBytes(poolTotal - poolFree)} />
                  <LegendRow color={RING.free} label={t('Free')} value={formatBytes(poolFree)} />
                  <Severity level={poolLevel} warn={t('Almost full')} critical={t('Full')} />
                </div>
              </div>
              <p className="mt-3 text-xs text-slate-500">{t('total {size}', { size: formatBytes(poolTotal) })}</p>
            </>
          ) : (
            <p className={`text-sm ${storage ? 'text-amber-300' : 'text-slate-500'}`}>{storage ? t('The pool is not mounted.') : t('Loading…')}</p>
          )}
        </Tile>

        <Tile title={t('Network')} icon={ArrowDownToLine}>
          <div className="space-y-3">
            <div>
              <p className="flex items-center gap-1.5 text-xs text-slate-400">
                <ArrowDownToLine size={12} className="text-cyan-400" aria-hidden /> {t('Download')}
              </p>
              <p className="text-2xl font-semibold tracking-tight text-slate-100">{metrics ? formatBytesPerSec(totalRx) : '—'}</p>
            </div>
            <div>
              <p className="flex items-center gap-1.5 text-xs text-slate-400">
                <ArrowUpFromLine size={12} className="text-blue-400" aria-hidden /> {t('Upload')}
              </p>
              <p className="text-2xl font-semibold tracking-tight text-slate-100">{metrics ? formatBytesPerSec(totalTx) : '—'}</p>
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-500">{t('all network cards together, without Docker and bridges')}</p>
        </Tile>
      </div>

      {/* as many columns as there are panels: the Controllers one is only there with its plugin */}
      <div className="grid grid-cols-1 gap-3 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none">
        <section className="min-w-0 rounded-xl border border-slate-800 bg-slate-900/50 p-4" aria-label={t('CPU usage per thread')}>
          <h2 className="mb-1 flex items-center gap-2 text-sm font-medium text-slate-300">
            <Cpu size={15} className="text-cyan-400" />
            {t('CPU usage per thread')}
          </h2>
          <p className="mb-3 text-xs text-slate-500">
            {cores.length === 0
              ? t('usage per thread')
              : topo && topo.threads > 0
                ? t('{topology}, usage in %', {
                    topology: [
                      tp('{n} CPU', '{n} CPUs', topo.sockets),
                      tp('{n} core', '{n} cores', topo.cores),
                      tp('{n} thread', '{n} threads', topo.threads),
                    ].join(' · '),
                  })
                : t('{n} threads, usage in %', { n: cores.length })}
          </p>
          {cores.length === 0 ? (
            <p className="text-sm text-slate-500">{metrics ? t('This version of the telemetry does not give figures per core yet.') : t('Waiting for data…')}</p>
          ) : (
            <CoreBars bars={cores.map((c) => ({ label: t('Thread {id}', { id: c.id }), short: String(c.id), value: c.percent }))} format={(v) => formatPercent(v, 0)} color={RING.blue} ariaLabel={t('Usage per thread')} />
          )}
        </section>

        <ControllersCard />

        <section className="min-w-0 rounded-xl border border-slate-800 bg-slate-900/50 p-4" aria-label={t('CPU temperature')}>
          <h2 className="mb-1 flex items-center gap-2 text-sm font-medium text-slate-300">
            <Thermometer size={15} className="text-cyan-400" />
            {t('CPU temperature')}
          </h2>
          <p className="mb-3 text-xs text-slate-500">{t('per CPU sensor, in °C')}</p>
          {sensors.length === 0 ? (
            <p className="text-sm text-slate-500">{t('No temperature sensors available (for example in a virtual machine).')}</p>
          ) : (
            <>
              <CoreBars bars={sensors.map((t) => ({ label: t.label, short: shortSensor(t.label), value: t.celsius }))} format={(v) => `${Math.round(v)} °C`} color={RING.blue} ariaLabel={t('Temperature per sensor')} />
              {hottestCpu !== null && <div className="mt-2"><Severity level={levelFor(hottestCpu, 70, 85)} warn={t('Warm: {n} °C', { n: Math.round(hottestCpu) })} critical={t('Hot: {n} °C', { n: Math.round(hottestCpu) })} /></div>}
            </>
          )}
        </section>
      </div>

      {/* disk I/O between the two health cards; its list scrolls so that it does not stretch the row */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <StorageHealthCard data={storage} />
        <div className="min-w-0 rounded-xl border border-slate-800 bg-slate-900/50 p-4">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-medium text-slate-300">
            <Database size={15} className="text-cyan-400" />
            {t('Disk I/O')}
          </h2>
          <div className="-mx-1 max-h-[17rem] space-y-2 overflow-y-auto px-1">
            {ioRows.length === 0 && <p className="text-sm text-slate-500">{t('No data.')}</p>}
            {ioRows.map((disk) => (
              <DiskArea key={disk.name} device={disk.name} name={roleOf.get(disk.name)?.label ?? disk.name} className="-mx-1 flex flex-wrap items-center justify-between gap-x-3 rounded px-1 text-sm">
                <span>
                  {roleOf.has(disk.name) ? (
                    <>
                      <span className="font-mono text-slate-200"><DiskLink device={disk.name} name={roleOf.get(disk.name)!.label}>{roleOf.get(disk.name)!.label}</DiskLink></span>
                      <span className="ml-2 rounded bg-slate-800 px-1.5 py-0.5 text-[11px] uppercase tracking-wide text-slate-400">{/* i18n-dynamic: ROLE_LABEL holds L() keys */}
                      {t(ROLE_LABEL[roleOf.get(disk.name)!.role])}</span>
                      <span className="ml-2 font-mono text-[11px] text-slate-500">{disk.name}</span>
                    </>
                  ) : (
                    <span className="font-mono text-slate-400"><DiskLink device={disk.name}>{disk.name}</DiskLink></span>
                  )}
                </span>
                <span className="ml-auto text-xs tabular-nums text-slate-300">
                  R: {formatBytesPerSec(disk.read_bytes_per_sec)}
                  <span className="mx-1 text-slate-700">·</span>
                  W: {formatBytesPerSec(disk.write_bytes_per_sec)}
                </span>
              </DiskArea>
            ))}
          </div>
          {(hiddenDisks > 0 || allDisks) && (
            <button className="mt-3 text-xs text-slate-500 hover:text-slate-300" onClick={() => setAllDisks((v) => !v)}>
              {allDisks ? t('Show pool disks only') : t('Show all disks ({n} hidden)', { n: hiddenDisks })}
            </button>
          )}
        </div>
        <DiskHealthCard disks={storage?.disks} />
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <DiskUsageCard disks={storage?.disks ?? []} />
        <div className="min-w-0 rounded-xl border border-slate-800 bg-slate-900/50 p-4">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-medium text-slate-300">
            <ArrowUpFromLine size={15} className="text-cyan-400" />
            {t('Network interfaces')}
          </h2>
          <div className="-mx-1 max-h-[36rem] space-y-2 overflow-y-auto px-1">
            {ifaces.length === 0 && <p className="text-sm text-slate-500">{t('No data.')}</p>}
            {ifaces.map((iface) => (
              <div key={iface.name} className="flex flex-wrap items-center justify-between gap-x-3 text-sm">
                <span className="font-mono text-slate-400">{iface.name}</span>
                <span className="ml-auto text-slate-300">
                  <ArrowDownToLine size={11} className="mr-1 inline text-cyan-400" />
                  {formatBytesPerSec(iface.rx_bytes_per_sec)}
                  <span className="mx-2 text-slate-700">·</span>
                  <ArrowUpFromLine size={11} className="mr-1 inline text-blue-400" />
                  {formatBytesPerSec(iface.tx_bytes_per_sec)}
                </span>
              </div>
            ))}
          </div>
          {(hiddenIfaces > 0 || allIfaces) && (
            <button className="mt-3 text-xs text-slate-500 hover:text-slate-300" onClick={() => setAllIfaces((v) => !v)}>
              {allIfaces ? t('Hide virtual interfaces') : t('Show all interfaces ({n} virtual hidden)', { n: hiddenIfaces })}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
