// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { DEFAULT_LANG, isLang, setLang as setCatalogue, type Lang } from '@/lib/i18n';

const KEY = 'sharvara.lang';

interface LangState {
  lang: Lang;
  setLang: (l: Lang) => void;
}
const LangContext = createContext<LangState>({ lang: DEFAULT_LANG, setLang: () => {} });

function apply(l: Lang) {
  setCatalogue(l);
  document.documentElement.lang = l;
}

/**
 * Knows the language before anything is drawn. The pages are exported as static HTML, so the first render has to be the same
 * on the server and in the browser: until the saved choice has been read it draws only the spinner (nothing with text to
 * mismatch, and no flash of English for somebody who chose Dutch). Changing the language remounts the page below it (the
 * key), because the text is looked up while rendering and a component that does not re-render would keep the old language.
 * The choice is kept per browser; a setting per user can follow. Without a choice the language of the machine applies (first-boot wizard, /api/v1/system/language), and English if that is unknown; nothing guesses from the browser.
 */
export function LangProvider({ children }: { children: React.ReactNode }) {
  const [lang, setL] = useState<Lang | null>(null);

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(KEY);
    } catch {
      /* private window or blocked storage: the machine default below is fine */
    }
    if (isLang(saved)) {
      apply(saved);
      setL(saved);
      return;
    }
    // Nobody in this browser has chosen yet: start in the language picked in the first-boot wizard (English if that fails).
    // The choice is not stored, so a later change of the machine language still shows up here.
    let gone = false;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 2000);
    fetch('/api/v1/system/language', { signal: ctl.signal, cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { language?: unknown } | null) => (isLang(j?.language) ? j.language : DEFAULT_LANG))
      .catch(() => DEFAULT_LANG)
      .then((l) => {
        clearTimeout(timer);
        if (gone) return;
        apply(l);
        setL(l);
      });
    return () => {
      gone = true;
      clearTimeout(timer);
      ctl.abort();
    };
  }, []);

  const setLang = useCallback((l: Lang) => {
    apply(l);
    try {
      localStorage.setItem(KEY, l);
    } catch {
      /* the choice then lasts until the page is closed */
    }
    setL(l);
  }, []);

  const value = useMemo(() => ({ lang: lang ?? DEFAULT_LANG, setLang }), [lang, setLang]);
  if (lang === null) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950" aria-hidden>
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-cyan-500 border-t-transparent" />
      </div>
    );
  }
  return (
    <LangContext.Provider value={value}>
      <div key={lang} className="contents">
        {children}
      </div>
    </LangContext.Provider>
  );
}

export function useLang(): LangState {
  return useContext(LangContext);
}
