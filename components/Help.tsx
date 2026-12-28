// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { ReactNode, useState, useSyncExternalStore } from 'react';
import { HelpCircle } from 'lucide-react';
import { t } from '@/lib/i18n';

// One global preference: show the explanations (the default, for people who are new to the system) or
// hide them behind a small "?" next to the text. It lives in localStorage (a convenience, never needed).
const KEY = 'sharvara.help';
const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return window.localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener('storage', cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener('storage', cb);
  };
}

export function useHelpPref(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribe, read, () => true);
  const set = (v: boolean) => {
    try {
      window.localStorage.setItem(KEY, v ? 'on' : 'off');
    } catch {
      /* without storage the preference lasts until the next reload */
    }
    listeners.forEach((l) => l());
  };
  return [on, set];
}

/** The switch for the header. */
export function HelpToggle() {
  const [on, set] = useHelpPref();
  return (
    <button
      type="button"
      onClick={() => set(!on)}
      aria-pressed={on}
      title={on ? t('Hide explanations (behind a ?)') : t('Show explanations for every item')}
      className={`flex items-center gap-1.5 rounded-md px-2 py-1 text-xs transition-colors ${on ? 'text-cyan-400 hover:bg-slate-900' : 'text-slate-500 hover:bg-slate-900 hover:text-slate-300'}`}
    >
      <HelpCircle size={14} />
      <span className="max-sm:sr-only">{on ? t('Explanations on') : t('Explanations off')}</span>
    </button>
  );
}

/**
 * An explanation. With explanations on it is the paragraph it always was; with them off it is a small "?"
 * that opens just this one. Use it for text that explains how something works, never for a state or a warning.
 */
export function Help({ children, className = '' }: { children: ReactNode; className?: string }) {
  const [on] = useHelpPref();
  const [open, setOpen] = useState(false);
  if (on) return <p className={className}>{children}</p>;
  return (
    <div className="mb-2 mt-1">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-cyan-400"
      >
        <HelpCircle size={13} /> {open ? t('Hide explanation') : t('Explanation')}
      </button>
      {open && <p className={className}>{children}</p>}
    </div>
  );
}
