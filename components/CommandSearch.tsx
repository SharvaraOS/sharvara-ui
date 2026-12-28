// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { CornerDownLeft, Search } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { t } from '@/lib/i18n';
import { normalize } from '@/lib/nav';
import * as api from '@/lib/api';
import { pluginPageEntries, search, searchIndex } from '@/lib/search';
import type { PluginPageEntry } from '@/lib/types';

/**
 * Search in the header (Ctrl+/ or just "/"): type what you look for, arrow keys and Enter jump there. It finds pages, tabs and
 * settings by name and by what they are about ("wachtwoord" finds Account), for the pages this role may open.
 */
export function CommandSearch() {
  const router = useRouter();
  const pathname = usePathname();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  // the pages of plugins are only known at run time: asked once, quietly (an error just means there are none to find)
  const [pluginPages, setPluginPages] = useState<PluginPageEntry[]>([]);
  useEffect(() => {
    if (!isAdmin) return;
    api.getPluginPages().then((r) => setPluginPages(r.pages.filter((p) => !p.problem))).catch(() => undefined);
  }, [isAdmin]);
  const entries = useMemo(() => [...searchIndex(isAdmin), ...pluginPageEntries(pluginPages)], [isAdmin, pluginPages]);
  const results = useMemo(() => search(entries, query), [entries, query]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT' || e.target.isContentEditable);
      if (((e.ctrlKey || e.metaKey) && e.key === '/') || (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey)) {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActive(0);
      setTimeout(() => input.current?.focus(), 0);
    }
  }, [open]);
  useEffect(() => setActive(0), [query]);

  function go(href: string) {
    setOpen(false);
    const [path, hash] = href.split('#');
    // a tab of the page you are on: set the hash (a Next link that only changes it does not tell the tabs)
    if (hash && normalize(path || pathname) === normalize(pathname)) window.location.hash = hash;
    else router.push(href);
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        aria-label={t('Search')}
        title={t('Search (Ctrl+/)')}
        className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/60 px-2.5 py-1.5 text-xs text-slate-500 hover:border-slate-700 hover:text-slate-300"
      >
        <Search size={14} />
        <span className="hidden md:inline">{t('Search…')}</span>
        <kbd className="hidden rounded border border-slate-700 px-1 text-[10px] text-slate-500 md:inline">Ctrl+/</kbd>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 pt-[14vh]" role="dialog" aria-modal="true" aria-label={t('Search')} onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
            <div className="flex items-center gap-2 border-b border-slate-800 px-4">
              <Search size={16} className="shrink-0 text-slate-500" />
              <input
                ref={input}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setOpen(false);
                  else if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setActive((a) => Math.min(a + 1, Math.max(results.length - 1, 0)));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setActive((a) => Math.max(a - 1, 0));
                  } else if (e.key === 'Enter' && results[active]) go(results[active]!.href);
                }}
                placeholder={t('Find a page or setting…')}
                aria-label={t('Find a page or setting')}
                className="w-full bg-transparent py-3.5 text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none"
              />
            </div>
            {query.trim() === '' ? (
              <p className="px-4 py-6 text-center text-xs text-slate-500">{t('Type a name or what it is about, for example “password”, “cache” or “snapshot”.')}</p>
            ) : results.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-slate-500">{t('Nothing found for “{query}”.', { query })}</p>
            ) : (
              <ul className="max-h-[50vh] overflow-y-auto py-1">
                {results.map((r, i) => (
                  <li key={r.href}>
                    <button
                      onClick={() => go(r.href)}
                      onMouseEnter={() => setActive(i)}
                      className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm ${i === active ? 'bg-cyan-500/10 text-cyan-200' : 'text-slate-300'}`}
                    >
                      <span className="min-w-0 truncate">{r.label}</span>
                      <span className="flex shrink-0 items-center gap-2 text-xs text-slate-500">
                        {r.group}
                        {i === active && <CornerDownLeft size={12} />}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </>
  );
}
