// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useRef, useState } from 'react';

interface UseSSEOptions {
  /** Skip connecting entirely (e.g. no unit_name yet). */
  enabled?: boolean;
}

type SSEHandlers = Record<string, (data: unknown) => void>;

interface UseSSEResult {
  connected: boolean;
  /** Closes the connection early — e.g. once a terminal event arrives and further retries would be pointless. */
  close: () => void;
}

/**
 * Connects to a same-origin Server-Sent Events path (e.g.
 * "/api/v1/operations/<unit>/stream") and dispatches each NAMED event in
 * `handlers` (JSON-parsed) — e.g. `{ status: (d) => ..., log: (d) => ... }`,
 * matching the two event types internal/api/operations.go emits.
 *
 * Unlike useWebSocket, this does NOT implement its own reconnect-with-
 * backoff: EventSource already retries a dropped connection natively.
 * This hook's job is wiring named-event listeners and cleaning up on
 * unmount/path change/enabled toggle. The session cookie rides along
 * automatically, same as fetch and useWebSocket — no token to pass here.
 *
 * `handlers`' KEYS (the event names to subscribe to) must stay stable
 * across renders — only the callback VALUES are read fresh each time (via
 * a ref, same footgun-avoidance usePolling.ts uses for its fetcher).
 */
export function useSSE(path: string | null, handlers: SSEHandlers, options: UseSSEOptions = {}): UseSSEResult {
  const { enabled = true } = options;
  const [connected, setConnected] = useState(false);
  const esRef = useRef<EventSource | null>(null);
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    if (!enabled || !path || typeof window === 'undefined') {
      setConnected(false);
      return;
    }

    const es = new EventSource(path);
    esRef.current = es;

    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);

    const listeners: Array<[string, (event: Event) => void]> = [];
    for (const eventName of Object.keys(handlersRef.current)) {
      const listener = (event: Event) => {
        try {
          const parsed = JSON.parse((event as MessageEvent).data);
          handlersRef.current[eventName]?.(parsed);
        } catch {
          // Malformed frame — drop it, keep the connection.
        }
      };
      es.addEventListener(eventName, listener);
      listeners.push([eventName, listener]);
    }

    return () => {
      for (const [eventName, listener] of listeners) {
        es.removeEventListener(eventName, listener);
      }
      es.close();
      if (esRef.current === es) esRef.current = null;
      setConnected(false);
    };
  }, [enabled, path]);

  function close() {
    esRef.current?.close();
    esRef.current = null;
    setConnected(false);
  }

  return { connected, close };
}
