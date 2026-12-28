// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Loader2, RefreshCw, Search } from 'lucide-react';
import { AdminChannelGate } from '@/components/AdminChannelGate';
import { ConfirmActionPanel } from '@/components/ConfirmActionPanel';
import { useConfirmAction } from '@/hooks/useConfirmAction';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { locale, t } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';
import type { UPSConfig, UPSResponse, UPSSimulateResponse, UPSStatus } from '@/lib/types';
import { Help } from '@/components/Help';

function errMsg(e: unknown): string {
  if (e instanceof ApiError) return e.detail || e.code;
  return e instanceof Error ? e.message : t('Unknown error');
}

const btn = 'rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 transition hover:border-cyan-500 hover:text-cyan-400 disabled:opacity-40';
const card = 'rounded-2xl border border-slate-800 bg-slate-900/50 p-5';
const input = 'w-24 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-slate-200 focus:border-cyan-500 focus:outline-none';

const TONE: Record<UPSStatus['level'], string> = {
  ok: 'border-emerald-900/50 bg-emerald-950/20 text-emerald-300',
  warn: 'border-amber-900/50 bg-amber-950/20 text-amber-300',
  critical: 'border-red-900/50 bg-red-950/20 text-red-300',
  unknown: 'border-slate-700 bg-slate-900/40 text-slate-300',
};
const BAR: Record<UPSStatus['level'], string> = { ok: 'bg-emerald-500', warn: 'bg-amber-500', critical: 'bg-red-500', unknown: 'bg-slate-500' };

function Notice({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <p className={`rounded-lg border px-4 py-2 text-sm ${ok ? 'border-emerald-900/50 bg-emerald-950/20 text-emerald-300' : 'border-red-900/50 bg-red-950/20 text-red-300'}`}>
      {children}
    </p>
  );
}

function fmtTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleTimeString(locale(), { timeStyle: 'medium' });
}

function minutes(sec: number): string {
  const m = Math.round(sec / 60);
  return m < 1 ? t('less than a minute') : t('about {n} min', { n: m });
}

function StatusCard({ data }: { data: UPSResponse }) {
  const f = data.status;
  if (!data.config.enabled) {
    return (
      <div className={card}>
        <h2 className="text-sm font-medium text-slate-200">{t('State')}</h2>
        <p className="mt-2 text-sm text-slate-500">{t('UPS support is off. Turn it on below to see the state and shut down cleanly on a power failure.')}</p>
      </div>
    );
  }
  if (!f) {
    return (
      <div className={card}>
        <h2 className="text-sm font-medium text-slate-200">{t('State')}</h2>
        <p className="mt-2 flex items-center gap-2 text-sm text-slate-500"><Loader2 size={14} className="animate-spin" /> {t('Waiting for the first measurement (it comes every 15 seconds)…')}</p>
      </div>
    );
  }
  const s = f.status;
  const pct = Math.max(0, Math.min(100, s.battery_pct ?? 0));
  return (
    <div className={card}>
      <h2 className="mb-3 text-sm font-medium text-slate-200">{t('State')}</h2>
      <p className={`rounded-lg border px-4 py-3 text-sm font-medium ${TONE[s.level]}`}>{s.summary}</p>
      {s.advice && <p className="mt-2 text-xs text-slate-500">{s.advice}</p>}
      {s.available && (
        <div className="mt-4 space-y-3">
          {s.battery_pct !== undefined && (
            <div>
              <div className="mb-1 flex justify-between text-xs text-slate-400">
                <span>{t('Battery')}</span>
                <span>{s.battery_pct.toFixed(0)}%{s.runtime_sec !== undefined ? ` · ${t('{time} left', { time: minutes(s.runtime_sec) })}` : ''}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-800" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
                <div className={`h-full ${BAR[s.level]}`} style={{ width: `${pct}%` }} />
              </div>
            </div>
          )}
          <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs sm:grid-cols-4">
            {s.load_pct !== undefined && <div><dt className="text-slate-500">{t('Load')}</dt><dd className="text-slate-200">{s.load_pct.toFixed(0)}%</dd></div>}
            {s.input_voltage !== undefined && <div><dt className="text-slate-500">{t('Mains voltage')}</dt><dd className="text-slate-200">{s.input_voltage.toFixed(0)} V</dd></div>}
            {(s.manufacturer || s.model) && <div className="col-span-2"><dt className="text-slate-500">{t('Device')}</dt><dd className="text-slate-200">{[s.manufacturer, s.model].filter(Boolean).join(' ')}</dd></div>}
          </dl>
        </div>
      )}
      <p className="mt-3 text-[11px] text-slate-600">{t('Measured at {time}', { time: fmtTime(f.time) })}{s.flags.length > 0 ? ` · ${t('status {flags}', { flags: s.flags.join(' ') })}` : ''}</p>
    </div>
  );
}

function Settings({ data, onSaved }: { data: UPSResponse; onSaved: (d: UPSResponse) => void }) {
  const [draft, setDraft] = useState<UPSConfig>(data.config);
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [found, setFound] = useState<UPSResponse['devices'] | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => setDraft(data.config), [data.config]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(data.config);
  const valid = draft.low_battery_pct >= 5 && draft.low_battery_pct <= 90 && draft.low_runtime_sec >= 120 && draft.low_runtime_sec <= 3600;
  const sim = draft.driver === 'dummy-ups';

  async function save() {
    setBusy(true);
    setNotice(null);
    try {
      onSaved(await api.saveUPS(draft));
      setNotice({ ok: true, text: draft.enabled ? t('Applied. The UPS services have been (re)started.') : t('UPS support is off.') });
    } catch (e) {
      setNotice({ ok: false, text: errMsg(e) });
    } finally {
      setBusy(false);
    }
  }

  async function scan() {
    setScanning(true);
    setNotice(null);
    try {
      const r = await api.scanUPS();
      setFound(r.devices);
    } catch (e) {
      setNotice({ ok: false, text: errMsg(e) });
    } finally {
      setScanning(false);
    }
  }

  return (
    <div className={card}>
      <h2 className="mb-1 text-sm font-medium text-slate-200">{t('Settings')}</h2>
      <Help className="mb-4 text-xs text-slate-500">
        {tx('On a power failure the NAS runs on the battery of the UPS. If the battery is almost empty, the NAS {shuts} (Docker, shares and the pool are stopped), so no data is lost and the pool is not damaged. Connect the UPS to the NAS with a USB cable.', { shuts: <strong>{t('shuts down cleanly')}</strong> })}
      </Help>
      <label className="mb-4 flex items-center gap-2 text-sm text-slate-300">
        <input type="checkbox" checked={draft.enabled} onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })} />
        {t('UPS support on')}
      </label>

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="w-full min-w-0 text-xs text-slate-400 sm:w-auto">
          <span className="mb-1 block">{t('Type of UPS')}</span>
          <select className={`${input} w-96 max-w-full`} value={draft.driver} onChange={(e) => setDraft({ ...draft, driver: e.target.value })}>
            {data.drivers.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
          </select>
        </label>
        {!sim && (
          <button onClick={scan} disabled={scanning} className={`${btn} flex items-center gap-1.5`}>
            <Search size={13} /> {scanning ? t('Searching…') : t('Search for a connected UPS')}
          </button>
        )}
      </div>
      {found && (
        found.length === 0 ? (
          <p className="mb-4 text-xs text-amber-400">{t('No USB UPS found. Check the cable and that the UPS is on.')}</p>
        ) : (
          <ul className="mb-4 space-y-1 text-xs text-slate-300">
            {found.map((d, i) => (
              <li key={i} className="flex items-center gap-2">
                <span>{t('Found: {name}', { name: [d.vendor, d.product].filter(Boolean).join(' ') || t('unknown device') })}</span>
                {data.drivers.some((x) => x.id === d.driver) && draft.driver !== d.driver && (
                  <button className={btn} onClick={() => setDraft({ ...draft, driver: d.driver })}>{t('Use {driver}', { driver: d.driver })}</button>
                )}
              </li>
            ))}
          </ul>
        )
      )}
      {sim && (
        <p className="mb-4 rounded-lg border border-amber-900/50 bg-amber-950/20 px-3 py-2 text-xs text-amber-300">
          {t('Simulation: there is no real UPS. With this you test the notifications and the shutdown. For a real UPS choose a USB driver.')}
        </p>
      )}

      {!sim && (
        <div className="flex flex-wrap items-end gap-4">
          <label className="text-xs text-slate-400">
            <span className="mb-1 block">{t('Shut down when battery below (%)')}</span>
            <input type="number" min={5} max={90} className={input} value={draft.low_battery_pct}
              onChange={(e) => setDraft({ ...draft, low_battery_pct: Number.parseInt(e.target.value, 10) || 0 })} />
          </label>
          <label className="text-xs text-slate-400">
            <span className="mb-1 block">{t('…or when less than (seconds) is left')}</span>
            <input type="number" min={120} max={3600} className={input} value={draft.low_runtime_sec}
              onChange={(e) => setDraft({ ...draft, low_runtime_sec: Number.parseInt(e.target.value, 10) || 0 })} />
          </label>
        </div>
      )}
      {!sim && <Help className="mt-2 text-xs text-slate-500">{t('Default 20% or 5 minutes. A NAS with Docker and a pool needs at least 2 minutes to stop cleanly.')}</Help>}
      {!valid && <p className="mt-2 text-xs text-amber-400">{t('Percentage 5–90 and runtime 120–3600 seconds.')}</p>}

      <div className="mt-4 flex items-center gap-3">
        <button onClick={save} disabled={busy || !dirty || !valid} className={btn}>{busy ? t('Applying…') : t('Apply')}</button>
        {busy && <span className="text-xs text-slate-500">{t('The UPS services are being restarted; that takes a few seconds.')}</span>}
      </div>
      {notice && <div className="mt-3"><Notice ok={notice.ok}>{notice.text}</Notice></div>}
    </div>
  );
}

function Simulation({ onChanged }: { onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const low = useConfirmAction<UPSSimulateResponse>((dry, tok) => api.simulateUPSConfirm('low', dry, tok));

  async function run(scenario: 'online' | 'battery') {
    setBusy(true);
    setNotice(null);
    try {
      const r = await api.simulateUPS(scenario);
      setNotice({ ok: true, text: `${r.message} ${t('The state above refreshes within 15 seconds.')}` });
      onChanged();
    } catch (e) {
      setNotice({ ok: false, text: errMsg(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={card}>
      <h2 className="mb-1 text-sm font-medium text-slate-200">{t('Simulation')}</h2>
      <p className="mb-4 text-xs text-slate-500">{t('Replay a power failure and see whether you get the notification and what the NAS does.')}</p>
      <div className="flex flex-wrap gap-2">
        <button onClick={() => void run('online')} disabled={busy} className={btn}>{t('Power is on')}</button>
        <button onClick={() => void run('battery')} disabled={busy} className={btn}>{t('Power failure (on battery)')}</button>
        {low.state.kind === 'idle' && (
          <button onClick={() => void low.preview()} className={`${btn} hover:border-red-500 hover:text-red-400`}>{t('Battery almost empty…')}</button>
        )}
      </div>
      {notice && <div className="mt-3"><Notice ok={notice.ok}>{notice.text}</Notice></div>}
      <ConfirmActionPanel
        state={low.state}
        onConfirm={(p) => { void low.confirm(p).then(onChanged); }}
        onReset={low.reset}
        confirmButtonLabel={t('Yes, shut down the NAS now')}
        renderResult={(res) => <p className="text-sm text-slate-300">{res.message}</p>}
      />
    </div>
  );
}

export default function UPSPage() {
  const { data, loading, error, refresh } = usePolling(api.getUPS, 10_000, []);
  const [local, setLocal] = useState<UPSResponse | null>(null);
  useEffect(() => setLocal(null), [data]);
  const view = local ?? data;

  return (
    <AdminChannelGate>
      <div className="space-y-6">
        <div className="flex items-start justify-between gap-4">
          <Help className="text-sm text-slate-500">
            {t('A UPS (uninterruptible power supply) keeps the NAS on during a power failure and lets it shut down cleanly before the battery is empty. Without a UPS a power failure during writing can damage the pool.')}
          </Help>
          <button onClick={refresh} className={`${btn} flex shrink-0 items-center gap-1.5`}>
            <RefreshCw size={13} /> {t('Refresh')}
          </button>
        </div>

        {loading && !view && <div className="flex items-center gap-2 text-sm text-cyan-400"><Loader2 size={15} className="animate-spin" /> {t('Loading…')}</div>}
        {error && !view && (
          <div className="rounded-lg border border-red-900/50 bg-red-950/20 p-4 text-sm text-red-300">
            <p>{t('Cannot fetch the data: {message}', { message: error.message })}</p>
            {/totp/i.test(error.message) && (
              <p className="mt-2">
                {tx('Admin functions require two-step verification. {link}.', { link: <Link href="/settings/" className="text-cyan-400 underline">{t('Turn on 2FA in Settings')}</Link> })}
              </p>
            )}
          </div>
        )}

        {view && !view.installed && (
          <Notice ok={false}>{tx('The UPS software (NUT) is not installed on this system. Install {server} and {client}.', { server: <code>nut-server</code>, client: <code>nut-client</code> })}</Notice>
        )}
        {view && view.installed && (
          <>
            <StatusCard data={view} />
            <Settings data={view} onSaved={setLocal} />
            {view.config.enabled && view.config.driver === 'dummy-ups' && <Simulation onChanged={refresh} />}
          </>
        )}
      </div>
    </AdminChannelGate>
  );
}
