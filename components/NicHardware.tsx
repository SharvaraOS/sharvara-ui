// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { locale, t } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';
import { FirmwareInstall, NetInterface } from '@/lib/types';

function n(v: number): string {
  return v.toLocaleString(locale());
}

function errText(e: unknown): string {
  return e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error');
}

/** The firmware package a card's driver needs: install it with one click (from the Debian archive). */
function FirmwareCard({ i, fw, busy, onChanged }: { i: NetInterface; fw: FirmwareInstall; busy: boolean; onChanged: () => void }) {
  const need = i.firmware_need;
  const [working, setWorking] = useState(false);
  const [err, setErr] = useState('');
  if (!need) return null;

  if (need.installed) {
    return need.reboot_needed ? (
      <p className="mb-3 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs text-cyan-200">
        {tx('The firmware ({package}) is installed. {restart} so the card loads it.', { package: need.package, restart: <strong>{t('Restart the machine')}</strong> })}
      </p>
    ) : (
      <p className="mb-3 text-xs text-emerald-400">{t('Firmware package {package} is installed.', { package: need.package })}</p>
    );
  }

  const failed = fw.state === 'failed' && fw.package === need.package;
  const running = busy || working;
  async function install() {
    if (!window.confirm(`${t('The Debian package {package} is downloaded and installed (internet connection needed).', { package: need!.package })}\n\n${need!.why}\n\n${t('The machine must then restart. Continue?')}`)) return;
    setWorking(true);
    setErr('');
    try {
      await api.installNetFirmware(need!.package);
      onChanged();
    } catch (e) {
      setErr(errText(e));
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="mb-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
      <p className="flex items-start gap-2">
        <AlertTriangle size={14} className="mt-0.5 shrink-0" />
        <span>
          <strong>{t('Firmware is missing.')}</strong> {need.why}
        </span>
      </p>
      {running ? (
        <p className="mt-2 flex items-center gap-2 text-cyan-200">
          <RefreshCw size={13} className="animate-spin" /> {t('Installing {package}…', { package: need.package })}
        </p>
      ) : (
        <button className="mt-2 rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-cyan-500" onClick={() => void install()}>
          {t('Install firmware ({package})', { package: need.package })}
        </button>
      )}
      {(err || failed) && <p className="mt-2 text-red-300">{err || fw.message}</p>}
    </div>
  );
}

/** Hardware details of one network card: driver, firmware, PCIe link, queues and error counters. */
export function NicHardware({ i, fw, busy, onChanged }: { i: NetInterface; fw: FirmwareInstall; busy: boolean; onChanged: () => void }) {
  const h = i.hardware;
  if (!h) return null;
  const card = [h.vendor, h.model].filter(Boolean).join(' ');
  const driver = [h.driver, h.driver_version].filter(Boolean).join(' ');
  const fwVersion = h.firmware && h.firmware !== 'N/A' ? h.firmware : '';
  const pcie =
    h.pcie_width > 0
      ? `${h.pcie_speed || '?'} ×${h.pcie_width}${h.pcie_gbps > 0 ? ` (≈${Math.round(h.pcie_gbps)} Gbit/s)` : ''}` +
        (h.pcie_max_width > 0 && (h.pcie_max_width !== h.pcie_width || (h.pcie_max_speed && h.pcie_max_speed !== h.pcie_speed))
          ? `, ${t('card can do {speed} ×{width}', { speed: h.pcie_max_speed || '?', width: h.pcie_max_width })}`
          : '')
      : '';
  const s = h.stats;
  const problems: string[] = [];
  if (s.rx_errors) problems.push(t('{n} receive errors', { n: n(s.rx_errors) }));
  if (s.tx_errors) problems.push(t('{n} send errors', { n: n(s.tx_errors) }));
  if (s.rx_dropped) problems.push(t('{n} dropped (rx)', { n: n(s.rx_dropped) }));
  if (s.tx_dropped) problems.push(t('{n} dropped (tx)', { n: n(s.tx_dropped) }));
  if (s.rx_missed_errors) problems.push(t('{n} missed (card buffer full)', { n: n(s.rx_missed_errors) }));

  // [id, label, value]: the id (not the translated label) decides the monospace look
  const rows: [string, string, string][] = [];
  if (card) rows.push(['card', t('Card'), card]);
  if (driver) rows.push(['driver', t('Driver'), driver]);
  if (fwVersion) rows.push(['firmware', t('Firmware'), fwVersion]);
  if (h.bus && h.bus !== 'N/A') rows.push(['bus', t('PCI address'), h.bus]);
  if (pcie) rows.push(['pcie', t('PCIe link'), pcie]);
  if (h.duplex) rows.push(['duplex', t('Duplex'), h.duplex === 'full' ? t('full duplex') : h.duplex]);
  if (h.rx_queues || h.tx_queues) rows.push(['queues', t('Queues'), `rx ${h.rx_queues} / tx ${h.tx_queues}`]);
  if (h.numa_node >= 0) rows.push(['numa', t('NUMA node'), String(h.numa_node)]);
  rows.push(['errors', t('Errors'), problems.length ? problems.join(', ') : t('none')]);
  if (s.carrier_changes > 2) rows.push(['carrier', t('Link changes'), t('{n} (an unstable link points to a cable, DAC or module)', { n: n(s.carrier_changes) })]);

  return (
    <div className="mt-3 border-t border-slate-800 pt-3">
      <FirmwareCard i={i} fw={fw} busy={busy} onChanged={onChanged} />
      {h.warnings.length > 0 && (
        <ul className="mb-3 space-y-1.5">
          {h.warnings.map((w) => (
            <li key={w} className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              <span>{w}</span>
            </li>
          ))}
        </ul>
      )}
      <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-y-1 break-words text-xs sm:grid-cols-[9rem_minmax(0,1fr)]">
        {rows.map(([id, k, v]) => (
          <div key={id} className="contents">
            <dt className="text-slate-500">{k}</dt>
            <dd className={['text-slate-300', id === 'driver' || id === 'firmware' || id === 'bus' ? 'font-mono' : ''].join(' ')}>{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
