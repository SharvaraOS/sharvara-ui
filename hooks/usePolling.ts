// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useRef, useState } from 'react';
import { onChanged, pollDelay } from '@/lib/events';

// The last result per fetcher, so going back to a page shows the previous numbers at once while a fresh
// fetch runs in the background (no empty spinner). Only for fetchers with a stable identity and no deps
// (the api.getX functions); an inline arrow gets a new identity each render and is simply not cached.
// Memory only, and wiped at logout so one account's data never shows for the next.
const lastResult = new WeakMap<object, unknown>();
const cacheEpoch = { n: 0 };
let cachedEpoch = new WeakMap<object, number>();
export function clearPollingCache(): void {
  cacheEpoch.n++;
  cachedEpoch = new WeakMap();
}

interface UsePollingResult<T> {
  data: T | null;
  error: Error | null;
  loading: boolean;
  /** Re-run the fetcher immediately, outside the normal interval (e.g. after a mutation). */
  refresh: () => void;
}

/**
 * The general-purpose REST data hook used across the dashboard: calls
 * `fetcher` immediately, then again every `intervalMs`, until unmount.
 * A failed fetch keeps the previous `data` on screen (a dashboard
 * flickering to empty on one missed poll is worse than showing slightly
 * stale numbers) and surfaces the failure via `error`.
 */
export function usePolling<T>(
  fetcher: () => Promise<T>,
  intervalMs: number,
  deps: unknown[] = [],
  opts?: { refreshOnChange?: boolean; slow?: boolean },
): UsePollingResult<T> {
  const slow = opts?.slow ?? false;
  const cacheable = deps.length === 0;
  const cached = cacheable && cachedEpoch.get(fetcher) === cacheEpoch.n ? (lastResult.get(fetcher) as T | undefined) : undefined;
  const [data, setData] = useState<T | null>(cached ?? null);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(cached === undefined);
  const [nonce, setNonce] = useState(0);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function tick() {
      // A hidden tab does not need fresh numbers: skip the request, and fetch the moment the tab is shown again.
      if (typeof document !== 'undefined' && document.hidden) {
        if (!cancelled) timer = setTimeout(tick, pollDelay(intervalMs, slow));
        return;
      }
      try {
        const result = await fetcherRef.current();
        if (cacheable) {
          lastResult.set(fetcherRef.current, result);
          cachedEpoch.set(fetcherRef.current, cacheEpoch.n);
        }
        if (!cancelled) {
          setData(result);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err : new Error(String(err)));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
      if (!cancelled) timer = setTimeout(tick, pollDelay(intervalMs, slow));
    }

    tick();
    const onVisible = () => {
      if (!document.hidden) setNonce((n) => n + 1);
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    const unsubscribe = opts?.refreshOnChange === false ? undefined : onChanged(() => setNonce((n) => n + 1));
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      unsubscribe?.();
    };
    // deps are caller-controlled (usually []); fetcherRef sidesteps the
    // "fetcher changes identity every render" footgun without needing
    // callers to useCallback everything they pass in. `nonce` is bumped
    // by refresh() to force an immediate re-fetch outside the interval.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intervalMs, slow, nonce, ...deps]);

  function refresh() {
    setNonce((n) => n + 1);
  }

  return { data, error, loading, refresh };
}
