// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { t } from '@/lib/i18n';
import { VMImportJob } from '@/lib/types';

const btn = 'rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-40';

/** Disk imports (a .qcow2 becoming the vdisk of a new VM): running ones with a progress bar and a cancel button, finished ones for an hour. */
export function VmImports({ jobs, onChanged }: { jobs: VMImportJob[]; onChanged: () => void }) {
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  if (!jobs || jobs.length === 0) return null;

  async function cancel(id: string) {
    setBusy(id);
    setMsg('');
    try {
      await api.cancelVMImport(id);
    } catch (err) {
      setMsg(err instanceof ApiError ? err.detail || err.code : t('Failed'));
    } finally {
      setBusy('');
      onChanged();
    }
  }

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
      <h2 className="mb-2 text-sm font-medium text-slate-200">{t('Disk imports')}</h2>
      {jobs.map((j) => {
        const running = j.phase === 'converting' || j.phase === 'finishing';
        const pct = Math.max(0, Math.min(100, j.percent || 0));
        return (
          <div key={j.id} className="border-t border-slate-800/70 py-3 first:border-t-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm text-slate-100">
                {t('{vm} from {file}', { vm: j.name, file: j.file })}
                <span className="ml-2 text-xs text-slate-500">{t('{n} GiB', { n: j.virtual_gib })}</span>
              </div>
              {running && (
                <button className={btn} disabled={busy === j.id} onClick={() => void cancel(j.id)}>{t('Cancel')}</button>
              )}
            </div>
            {running && (
              <div className="mt-2">
                <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                  <div className="h-full bg-cyan-500 transition-all" style={{ width: `${pct}%` }} />
                </div>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-cyan-300">
                  <Loader2 size={12} className="animate-spin" />
                  {j.phase === 'finishing' ? t('Finishing: the VM is being set up…') : t('Converting: {pct}%', { pct: pct.toFixed(1) })}
                </p>
              </div>
            )}
            {j.phase === 'done' && (
              <p className="mt-1 flex items-center gap-1.5 text-xs text-emerald-400"><CheckCircle2 size={13} /> {t('Done: the VM {name} has been created.', { name: j.name })}</p>
            )}
            {j.phase === 'cancelled' && <p className="mt-1 text-xs text-slate-400">{t('Cancelled. Nothing was created; the image file is untouched.')}</p>}
            {j.phase === 'failed' && (
              <p className="mt-1 flex items-start gap-1.5 whitespace-pre-line text-xs text-red-300"><XCircle size={13} className="mt-0.5 shrink-0" /> {j.error || t('Failed')}</p>
            )}
          </div>
        );
      })}
      {msg && <p className="mt-1 text-xs text-slate-400">{msg}</p>}
    </div>
  );
}
