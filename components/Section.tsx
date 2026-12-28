// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';

/**
 * A part of a form that is rarely needed: closed by default with a one-line summary, open when something in it is set.
 * Native <details>, so it works with the keyboard and without anything to keep in sync.
 */
export function Section({ title, summary, defaultOpen = false, children }: { title: string; summary?: ReactNode; defaultOpen?: boolean; children: ReactNode }) {
  return (
    <details className="group rounded-lg border border-slate-800 bg-slate-900/30" open={defaultOpen}>
      <summary className="flex cursor-pointer list-none items-center gap-2 p-3 text-sm font-medium text-slate-200 [&::-webkit-details-marker]:hidden">
        <ChevronRight size={14} className="shrink-0 text-slate-500 transition-transform group-open:rotate-90" />
        <span>{title}</span>
        {summary && <span className="ml-auto text-xs font-normal text-slate-500">{summary}</span>}
      </summary>
      <div className="space-y-3 px-3 pb-3">{children}</div>
    </details>
  );
}
