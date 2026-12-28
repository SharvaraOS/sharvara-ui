// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { OperationProgress } from '@/components/OperationProgress';
import { t } from '@/lib/i18n';
import type { OperationStatusEvent } from '@/lib/types';

/**
 * A pop-up for an operation that disrupts things (moving Docker takes the apps offline): the progress bar in the middle of the
 * screen, with a note on what to expect. Closing it does not stop the operation: it runs on, and the task list in the header keeps
 * following it. It stays open after the end, so the result (or the reason it failed) is seen before it is closed.
 */
export function OperationModal({
  title,
  unitName,
  note,
  onClose,
  onDone,
}: {
  title: string;
  unitName: string;
  note?: string;
  onClose: () => void;
  onDone?: (status: OperationStatusEvent) => void;
}) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-100">{title}</h2>
          <button onClick={onClose} aria-label={t('Close')} className="text-slate-500 hover:text-slate-200">
            <X size={18} />
          </button>
        </div>
        {note && <p className="mt-2 text-sm text-slate-400">{note}</p>}
        <OperationProgress
          unitName={unitName}
          onDone={(s) => {
            setDone(true);
            onDone?.(s);
          }}
        />
        <div className="mt-4 flex justify-end">
          <button onClick={onClose} className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-200 hover:border-slate-500">
            {done ? t('Close') : t('Let it run in the background')}
          </button>
        </div>
      </div>
    </div>
  );
}
