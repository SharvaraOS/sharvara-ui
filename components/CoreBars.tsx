// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { t } from '@/lib/i18n';
import { useState } from 'react';

// One column per item (a CPU core, a temperature sensor): a quiet track with the value filled from the bottom, as in
// a row of per-core meters. Columns are at most 24px wide and have a rounded top (the data end); with many items they get
// narrower and the labels thin out, so 32 cores stay readable. The value of the column under the pointer (or focus) is read
// out above the bars, and every column has an accessible name, so nothing depends on colour or on hovering alone.

export interface Bar {
  label: string; // "CPU 3", "Package id 0"
  short: string; // under the bar: "3"
  value: number;
}

interface Props {
  bars: Bar[];
  max?: number;
  format: (v: number) => string;
  color: string;
  height?: number;
  ariaLabel: string;
}

export function CoreBars({ bars, max = 100, format, color, height = 96, ariaLabel }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const many = bars.length > 16;
  const every = bars.length > 32 ? 8 : bars.length > 16 ? 4 : 1;
  const active = hover !== null ? bars[hover] : undefined;
  return (
    <div role="group" aria-label={ariaLabel}>
      <p className="mb-1 h-4 text-xs text-slate-400" aria-live="polite">
        {active ? (
          <>
            <span className="text-slate-400">{active.label}: </span>
            <span className="font-medium text-slate-100">{format(active.value)}</span>
          </>
        ) : (
          <span className="text-slate-600">{t('Hover over a column for the value')}</span>
        )}
      </p>
      <div className="flex items-end gap-[3px]" style={{ height }} onPointerLeave={() => setHover(null)}>
        {bars.map((b, i) => {
          const pct = Math.min(Math.max((b.value / max) * 100, 0), 100);
          return (
            <div
              key={b.label}
              className="group relative flex h-full min-w-[4px] max-w-[24px] flex-1 items-end rounded-t-[4px] bg-slate-800/70 outline-none focus-visible:ring-1 focus-visible:ring-cyan-500"
              tabIndex={0}
              role="img"
              aria-label={`${b.label}: ${format(b.value)}`}
              onPointerEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
            >
              <div className="w-full rounded-t-[4px] transition-[height,filter] duration-300 group-hover:brightness-125" style={{ height: `${Math.max(pct, b.value > 0 ? 2 : 0)}%`, background: color }} />
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex gap-[3px] text-[10px] text-slate-500" aria-hidden>
        {bars.map((b, i) => (
          <span key={b.label} className="min-w-[4px] max-w-[24px] flex-1 text-center">
            {!many || i % every === 0 ? b.short : ''}
          </span>
        ))}
      </div>
    </div>
  );
}
