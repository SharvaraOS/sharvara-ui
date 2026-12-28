// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

import type { ReactNode } from 'react';
import { AlertTriangle, XCircle } from 'lucide-react';

// A ring for one whole that is split into parts (memory: in use / cache / free) or filled to a level (CPU %, pool usage).
// Hand-written SVG: no chart library. Dataviz rules: the parts are separated by a 2px gap in the surface colour (never a
// stroke), the empty part is a quiet neutral, the text sits in the middle as HTML (never stretched with the drawing), and a
// status colour (warning, critical) never stands alone: it always comes with an icon and a word (see <Severity>).

/** Dark steps of the categorical slots (validated, see LineChart.tsx) and the fixed status palette. */
export const RING = {
  blue: '#3987e5', // slot 1
  aqua: '#199e70', // slot 3
  free: '#334155', // neutral (slate-700): "empty", never a data colour
  warning: '#fab219',
  critical: '#d03b3b',
} as const;

export type Level = 'ok' | 'warn' | 'critical';

/** Level by fill: from `warnAt` on it is a warning, from `critAt` on critical. */
export function levelFor(pct: number, warnAt = 75, critAt = 90): Level {
  return pct >= critAt ? 'critical' : pct >= warnAt ? 'warn' : 'ok';
}

export function levelColor(level: Level, base: string = RING.blue): string {
  return level === 'critical' ? RING.critical : level === 'warn' ? RING.warning : base;
}

/** The word and icon that go with a status colour. `what` completes the sentence: "bijna vol", "hoog", ... */
export function Severity({ level, warn, critical }: { level: Level; warn: string; critical: string }) {
  if (level === 'ok') return null;
  const Icon = level === 'critical' ? XCircle : AlertTriangle;
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-medium ${level === 'critical' ? 'text-red-400' : 'text-amber-400'}`}>
      <Icon size={13} aria-hidden />
      {level === 'critical' ? critical : warn}
    </span>
  );
}

export interface RingPart {
  value: number;
  color: string;
  label: string;
}

interface Props {
  parts: RingPart[];
  /** The whole. Parts that do not add up to it leave the rest as the empty track. */
  total: number;
  /** Colour of the empty track; for a meter the quiet version of the fill colour (same hue), for a split ring a neutral. */
  track?: string;
  size?: number;
  thickness?: number;
  children?: ReactNode; // the middle
  ariaLabel: string;
}

const GAP = 2; // px of surface between parts

export function RingGauge({ parts, total, track = RING.free, size = 128, thickness = 14, children, ariaLabel }: Props) {
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  const cx = size / 2;
  const shown = parts.filter((p) => p.value > 0 && total > 0);
  let offset = 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={ariaLabel}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <circle cx={cx} cy={cx} r={r} fill="none" stroke={track} strokeWidth={thickness} strokeOpacity={track === RING.free ? 1 : 0.22} />
        <g transform={`rotate(-90 ${cx} ${cx})`}>
          {shown.map((p) => {
            const len = Math.min(p.value / total, 1) * c;
            const gap = shown.length > 1 ? GAP : 0;
            const dash = Math.max(len - gap, 0.5);
            const el = <circle key={p.label} cx={cx} cy={cx} r={r} fill="none" stroke={p.color} strokeWidth={thickness} strokeDasharray={`${dash} ${c}`} strokeDashoffset={-offset} />;
            offset += len;
            return el;
          })}
        </g>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}
