// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useState } from 'react';
import { t } from '@/lib/i18n';

export interface TabDef {
  id: string;
  label: string;
  /** a dot on the tab: something in it needs attention (warn) or is broken (bad) */
  badge?: 'warn' | 'bad';
}

/**
 * Which tab is open, kept in the URL hash (#cache): a refresh or a shared link lands on the same tab.
 * The first render uses the default (static export: no window yet); the hash is read once mounted.
 */
export function useTabHash(ids: string[], fallback: string): [string, (id: string) => void] {
  const [active, setActive] = useState(fallback);
  useEffect(() => {
    const read = () => {
      const h = window.location.hash.replace('#', '');
      if (ids.includes(h)) setActive(h);
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const change = (id: string) => {
    setActive(id);
    try {
      window.history.replaceState(null, '', `#${id}`);
    } catch {
      /* a hash that cannot be set only costs the deep link */
    }
  };
  return [active, change];
}

export function Tabs({ tabs, active, onChange }: { tabs: TabDef[]; active: string; onChange: (id: string) => void }) {
  return (
    <div role="tablist" className="flex flex-wrap gap-1 border-b border-slate-800">
      {tabs.map((tab) => {
        const on = tab.id === active;
        return (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={on}
            onClick={() => onChange(tab.id)}
            className={[
              '-mb-px flex items-center gap-2 border-b-2 px-4 py-2 text-sm transition-colors',
              on ? 'border-cyan-500 font-medium text-cyan-400' : 'border-transparent text-slate-400 hover:text-slate-200',
            ].join(' ')}
          >
            {tab.label}
            {tab.badge && <span className={`h-2 w-2 rounded-full ${tab.badge === 'bad' ? 'bg-red-500' : 'bg-amber-400'}`} aria-label={tab.badge === 'bad' ? t('attention') : t('needs a look')} />}
          </button>
        );
      })}
    </div>
  );
}
