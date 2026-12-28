// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';
import { usePolling } from '@/hooks/usePolling';
import { useConfirmAction } from '@/hooks/useConfirmAction';
import { ConfirmActionPanel } from '@/components/ConfirmActionPanel';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { L, t } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';
import type { SafetyThresholds, SafetyThresholdsInfo } from '@/lib/types';

type Row = { key: string; label: string; hint: string; pct: boolean; warn: keyof SafetyThresholds; block: keyof SafetyThresholds };

const ROWS: Row[] = [
  { key: 'removed_abs', label: L('Deleted files'), hint: L('count'), pct: false, warn: 'removed_abs_warn', block: 'removed_abs_block' },
  { key: 'removed_pct', label: L('Deleted files'), hint: L('% of the pool'), pct: true, warn: 'removed_pct_warn', block: 'removed_pct_block' },
  { key: 'updated_abs', label: L('Changed files'), hint: L('count'), pct: false, warn: 'updated_abs_warn', block: 'updated_abs_block' },
  { key: 'updated_pct', label: L('Changed files'), hint: L('% of the pool'), pct: true, warn: 'updated_pct_warn', block: 'updated_pct_block' },
  { key: 'combined_pct', label: L('Deleted + changed'), hint: L('% of the pool'), pct: true, warn: 'combined_pct_warn', block: 'combined_pct_block' },
  { key: 'net_shrink_pct', label: L('Net shrink of the pool'), hint: L('% of the bytes'), pct: true, warn: 'net_shrink_pct_warn', block: 'net_shrink_pct_block' },
];

const input = 'w-24 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none';

function looserThan(a: SafetyThresholds, b: SafetyThresholds): boolean {
  return ROWS.some((r) => a[r.warn] > b[r.warn] || a[r.block] > b[r.block]);
}

function validate(th: SafetyThresholds): string {
  for (const r of ROWS) {
    const w = th[r.warn], b = th[r.block];
    const name = `${t(r.label)} (${t(r.hint)})`; // i18n-dynamic
    if (!Number.isFinite(w) || !Number.isFinite(b)) return t('{name}: enter a number', { name });
    if (w < 0 || b < 0) return t('{name}: a threshold cannot be negative', { name });
    if (w > b) return t('{name}: the warning must not be above the blocking', { name });
    if (r.pct && b > 100) return t('{name}: a percentage cannot be above 100', { name });
    if (!r.pct && b > 1e9) return t('{name}: too big', { name });
  }
  return '';
}

/** When does the Safety Engine ask for confirmation (warn) or block a sync (block)? */
export function SafetyThresholdsCard() {
  const { data: info, refresh } = usePolling(api.getSafetyThresholds, 60_000, [], { slow: true });
  const [form, setForm] = useState<SafetyThresholds | null>(null);
  const [saved, setSaved] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  // the table the confirmation is for: the preview and the confirm must send exactly the same one
  const [pending, setPending] = useState<SafetyThresholds | null | undefined>(undefined);
  const { state, preview, confirm, reset } = useConfirmAction<SafetyThresholdsInfo>((d, tok) => api.setSafetyThresholds(pending ?? null, d, tok));

  useEffect(() => {
    if (info && !form) setForm(info.thresholds);
  }, [info, form]);

  useEffect(() => {
    if (state.kind === 'done') {
      setSaved(t('Saved.'));
      setPending(undefined);
      setForm(state.response.thresholds);
      refresh();
    }
  }, [state, refresh]);

  // run the preview once the table to confirm has been set
  useEffect(() => {
    if (pending !== undefined && state.kind === 'idle') void preview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending]);

  if (!info || !form) return null;
  const def = info.defaults;
  const dirty = ROWS.some((r) => form[r.warn] !== info.thresholds[r.warn] || form[r.block] !== info.thresholds[r.block]);
  const looserThanDefault = ROWS.filter((r) => form[r.warn] > def[r.warn] || form[r.block] > def[r.block]);

  const set = (k: keyof SafetyThresholds, v: string) => {
    setSaved('');
    setProblem('');
    setForm({ ...form, [k]: v === '' ? NaN : Number(v) });
  };

  async function save(next: SafetyThresholds | null) {
    setSaved('');
    setProblem('');
    if (next) {
      const err = validate(next);
      if (err) return setProblem(err);
    }
    const target = next ?? def;
    // looser than what is saved now needs the preview and the confirmation (the server insists as well)
    if (looserThan(target, info!.thresholds)) {
      reset();
      setPending(next);
      return;
    }
    setBusy(true);
    try {
      const res = (await api.setSafetyThresholds(next, false)) as SafetyThresholdsInfo;
      setForm(res.thresholds);
      setSaved(t('Saved.'));
      refresh();
    } catch (e) {
      setProblem(e instanceof ApiError ? e.detail || e.code : e instanceof Error ? e.message : t('Saving failed'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
      <h2 className="mb-1 flex items-center gap-2 text-sm font-medium text-slate-200">
        <ShieldCheck size={16} className="text-cyan-400" /> {t('Thresholds of the Safety Engine')}
      </h2>
      <p className="mb-3 text-xs text-slate-500">
        {tx('Before every sync the Safety Engine compares what changes with these thresholds. Above {warn} it asks for confirmation, above {block} the sync stops until you approve it (quarantine). Handy to adjust if your pool legitimately changes a lot (for example an office with many working files) or if you want it stricter. The ransomware heuristics and the check for empty disks always stay on.', { warn: <b>{t('warn')}</b>, block: <b>{t('block')}</b> })}
      </p>
      {info.problem && (
        <p className="mb-3 flex items-start gap-2 text-xs text-amber-300"><AlertTriangle size={13} className="mt-0.5 shrink-0" /> {info.problem}</p>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="text-xs text-slate-500">
              <th className="py-1 pr-4 font-normal">{t('What changes')}</th>
              <th className="py-1 pr-4 font-normal">{t('Warn from')}</th>
              <th className="py-1 pr-4 font-normal">{t('Block from')}</th>
              <th className="py-1 font-normal">{t('Default')}</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map((r) => {
              const loose = form[r.warn] > def[r.warn] || form[r.block] > def[r.block];
              return (
                <tr key={r.key} className="border-t border-slate-800/70">
                  {/* i18n-dynamic */}
                  <td className="py-2 pr-4 text-slate-300">{t(r.label)} <span className="text-xs text-slate-500">({t(r.hint)})</span></td>
                  {([r.warn, r.block] as const).map((k) => (
                    <td key={k} className="py-2 pr-4">
                      {/* i18n-dynamic */}
                      <input type="number" min={0} step={r.pct ? 0.1 : 1} value={Number.isFinite(form[k]) ? form[k] : ''} onChange={(e) => set(k, e.target.value)}
                        // i18n-dynamic
                        className={`${input} ${loose && form[k] > def[k] ? 'border-amber-600' : ''}`} aria-label={`${t(r.label)} ${k.endsWith('warn') ? t('warn') : t('block')}`} />
                    </td>
                  ))}
                  <td className="py-2 text-xs text-slate-500">{def[r.warn]} / {def[r.block]}{r.pct ? ' %' : ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {looserThanDefault.length > 0 && (
        <p className="mt-3 flex items-start gap-2 text-xs text-amber-300">
          <AlertTriangle size={13} className="mt-0.5 shrink-0" />
          <span>{t('Looser than the default: {list}. A large deletion or encryption then only stands out at larger numbers, and parity adjusts afterwards: restoring is then no longer possible.', { list: Array.from(new Set(looserThanDefault.map((r) => `${t(r.label)} (${t(r.hint)})`))).join(', ') })}</span> {/* i18n-dynamic */}
        </p>
      )}
      {problem && <p className="mt-3 text-xs text-red-300">{problem}</p>}
      {saved && <p className="mt-3 flex items-center gap-1.5 text-xs text-emerald-400"><CheckCircle2 size={13} /> {saved}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button disabled={!dirty || busy} onClick={() => save(form)} className="flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-medium text-slate-950 hover:bg-cyan-400 disabled:opacity-40">
          {busy && <Loader2 size={13} className="animate-spin" />} {t('Save')}
        </button>
        <button disabled={info.is_default && !dirty} onClick={() => { setForm(def); save(null); }} className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:border-cyan-500 hover:text-cyan-300 disabled:opacity-40">
          {t('Back to default')}
        </button>
        {!info.is_default && <span className="text-xs text-slate-500">{t('You are using your own thresholds.')}</span>}
      </div>
      <ConfirmActionPanel
        state={state}
        onConfirm={confirm}
        onReset={() => { reset(); setPending(undefined); }}
        confirmButtonLabel={t('Yes, widen the thresholds')}
      />
    </div>
  );
}
