// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { ReactNode } from 'react';
import { useState } from 'react';
import { HelpCircle } from 'lucide-react';
import { useHelpPref } from '@/components/Help';
import { t } from '@/lib/i18n';

// A form field: label, control, and an explanation that goes away with the "Explanations" switch in the header.
// The control brings its own width: a number needs 7rem, not the width of the page.

export const fieldLabel = 'block text-xs font-medium text-slate-400';

/** Class for an input or select; `width` defaults to the whole cell, pass a narrow one (w-28) for a number. */
export const fieldInput = (width = 'w-full') =>
  `mt-1.5 block ${width} rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-cyan-500 disabled:opacity-50`;

/** An explanation under a field: the text, or with explanations off a small "?" that opens just this one (keeps rows level). */
export function Hint({ children }: { children: ReactNode }) {
  const [on] = useHelpPref();
  const [open, setOpen] = useState(false);
  const text = 'mt-1 text-xs font-normal text-slate-500';
  if (on) return <p className={text}>{children}</p>;
  return (
    <div className="mt-1">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} title={t('Explanation')} className="text-slate-600 hover:text-cyan-400">
        <HelpCircle size={13} />
      </button>
      {open && <p className={text}>{children}</p>}
    </div>
  );
}

export function Field({ label, hint, children, className = '' }: { label: ReactNode; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label className={fieldLabel}>
        {label}
        {children}
      </label>
      {hint && <Hint>{hint}</Hint>}
    </div>
  );
}

/** Fields that flow into as many columns as fit (one on a phone, two on a tablet, at most three). */
export const fieldGrid = 'grid grid-cols-1 gap-x-4 gap-y-3 md:grid-cols-2 2xl:grid-cols-3';
