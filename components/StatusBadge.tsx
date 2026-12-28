// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

import { L, t } from '@/lib/i18n';
import { AlertTriangle, CheckCircle2, HelpCircle, XCircle } from 'lucide-react';

export type HealthLevel = 'ok' | 'warn' | 'critical' | 'unknown';

const STYLES: Record<HealthLevel, { label: string; classes: string; Icon: typeof CheckCircle2 }> = {
  ok: {
    label: L('Healthy'),
    classes: 'bg-emerald-500/10 text-emerald-400 ring-emerald-500/30',
    Icon: CheckCircle2,
  },
  warn: {
    label: L('Warning'),
    classes: 'bg-amber-500/10 text-amber-400 ring-amber-500/30',
    Icon: AlertTriangle,
  },
  critical: {
    label: L('Critical'),
    classes: 'bg-red-500/10 text-red-400 ring-red-500/30',
    Icon: XCircle,
  },
  unknown: {
    label: L('Unknown'),
    classes: 'bg-slate-500/10 text-slate-400 ring-slate-500/30',
    Icon: HelpCircle,
  },
};

/** compact: on a phone only the icon is shown; the text stays there for a screen reader. */
export function StatusBadge({ level, label, compact }: { level: HealthLevel; label?: string; compact?: boolean }) {
  const { label: defaultLabel, classes, Icon } = STYLES[level];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ${classes}`}>
      <Icon size={13} />
      {/* i18n-dynamic: defaultLabel is one of the L() keys above */}
      <span className={compact ? 'max-sm:sr-only' : undefined}>{label ?? t(defaultLabel)}</span>
    </span>
  );
}
