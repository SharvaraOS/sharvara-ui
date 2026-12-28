// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

import { LucideIcon } from 'lucide-react';

interface StatCardProps {
  icon: LucideIcon;
  label: string;
  value: string;
  subtext?: string;
  accent?: 'cyan' | 'blue' | 'emerald' | 'amber';
  /** 0-100; renders a thin fill bar under the value when provided. */
  progress?: number;
}

const ACCENTS: Record<NonNullable<StatCardProps['accent']>, string> = {
  cyan: 'bg-cyan-500/10 text-cyan-400 ring-cyan-500/20',
  blue: 'bg-blue-500/10 text-blue-400 ring-blue-500/20',
  emerald: 'bg-emerald-500/10 text-emerald-400 ring-emerald-500/20',
  amber: 'bg-amber-500/10 text-amber-400 ring-amber-500/20',
};

const BAR_ACCENTS: Record<NonNullable<StatCardProps['accent']>, string> = {
  cyan: 'bg-cyan-500',
  blue: 'bg-blue-500',
  emerald: 'bg-emerald-500',
  amber: 'bg-amber-500',
};

export function StatCard({ icon: Icon, label, value, subtext, accent = 'cyan', progress }: StatCardProps) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3.5">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-xs text-slate-400">{label}</span>
        <div className={`flex h-6 w-6 items-center justify-center rounded-md ring-1 ${ACCENTS[accent]}`}>
          <Icon size={13} />
        </div>
      </div>
      <p className="text-xl font-semibold tracking-tight text-slate-100">{value}</p>
      {subtext && <p className="mt-0.5 text-xs text-slate-500">{subtext}</p>}
      {progress !== undefined && (
        <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className={`h-full rounded-full transition-all duration-500 ${BAR_ACCENTS[accent]}`}
            style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
          />
        </div>
      )}
    </div>
  );
}
