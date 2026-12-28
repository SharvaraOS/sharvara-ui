// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

import { AlertTriangle, ShieldCheck, ShieldOff } from 'lucide-react';
import { L, t, tp } from '@/lib/i18n';
import { SafetyDecision } from '@/lib/types';

const VERDICT_STYLES: Record<SafetyDecision['verdict'], string> = {
  ok: 'border-emerald-900/50 bg-emerald-950/30 text-emerald-300',
  warn: 'border-amber-900/50 bg-amber-950/30 text-amber-300',
  quarantine: 'border-red-900/50 bg-red-950/30 text-red-300',
};

const VERDICT_ICON: Record<SafetyDecision['verdict'], typeof ShieldCheck> = {
  ok: ShieldCheck,
  warn: AlertTriangle,
  quarantine: ShieldOff,
};

const VERDICT_LABEL: Record<SafetyDecision['verdict'], string> = {
  ok: L('Safe to synchronise'),
  warn: L('Warning — check before you confirm'),
  quarantine: L('QUARANTINE — sync blocked by the Safety Engine'),
};

/** Renders a safety.Decision — thresholds + S1-S5 heuristics. */
export function GuardrailPanel({ decision }: { decision: SafetyDecision }) {
  const Icon = VERDICT_ICON[decision.verdict];
  return (
    <div className={`rounded-xl border p-4 ${VERDICT_STYLES[decision.verdict]}`}>
      <div className="mb-2 flex items-center gap-2 text-sm font-medium">
        <Icon size={16} />
        {/* i18n-dynamic */}
        {t(VERDICT_LABEL[decision.verdict])}
      </div>

      {decision.seeding_active && (
        <p className="mb-2 text-xs opacity-80">
          {t('Seeding mode active — thresholds for deleted/changed files have been widened.')}
        </p>
      )}

      {(decision.threshold_blocks?.length ?? 0) > 0 && (
        <GuardrailList title={t('Blocked thresholds')} items={decision.threshold_blocks!} />
      )}
      {(decision.threshold_warnings?.length ?? 0) > 0 && (
        <GuardrailList title={t('Warnings')} items={decision.threshold_warnings!} />
      )}
      {(decision.heuristic_hits?.length ?? 0) > 0 && (
        <GuardrailList
          title={tp('Ransomware heuristics ({n} point)', 'Ransomware heuristics ({n} points)', decision.heuristic_points, { n: decision.heuristic_points })}
          items={decision.heuristic_hits!}
        />
      )}
    </div>
  );
}

function GuardrailList({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="mt-2">
      <p className="text-xs font-medium uppercase tracking-wide opacity-70">{title}</p>
      <ul className="mt-1 list-inside list-disc space-y-0.5 text-xs opacity-90">
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </div>
  );
}
