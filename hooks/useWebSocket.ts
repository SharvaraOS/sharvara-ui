// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

interface UseWebSocketOptions {
  /** Skip connecting entirely (e.g. before auth is confirmed). */
  enabled?: boolean;
  /**
   * Same-origin HTTP path returning the same JSON shape as one WS message.
   * Polled every FALLBACK_POLL_MS while the WebSocket is down, so a
   * browser/proxy combination that cannot hold a WebSocket (seen with
   * Chrome + HTTP/2 + mTLS on :9787) still gets live numbers.
   */
  fallbackPath?: string;
}

interface UseWebSocketResult<T> {
  data: T | null;
  connected: boolean;
}

const MAX_BACKOFF_MS = 30_000;
const BASE_BACKOFF_MS = 1_000;
const FALLBACK_POLL_MS = 2_000;

/**
 * Connects to a same-origin WebSocket path (e.g. "/api/v1/ws/metrics"),
 * parses each incoming message as JSON, and auto-reconnects with
 * exponential backoff (capped at 30s) on any close/error. The session
 * cookie rides along on the WS upgrade handshake automatically, same as
 * fetch — no token to pass here.
 */
export function useWebSocket<T>(path: string, options: UseWebSocketOptions = {}): UseWebSocketResult<T> {
  const { enabled = true, fallbackPath } = options;
  const [data, setData] = useState<T | null>(null);
  const [connected, setConnected] = useState(false);
  const [polling, setPolling] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const attemptRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeRef = useRef(false);

  const connect = useCallback(() => {
    if (!activeRef.current || typeof window === 'undefined') return;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}${path}`;
    const ws = new WebSocket(url);
    wsRef.current = ws;

    ws.onopen = () => {
      attemptRef.current = 0;
      setConnected(true);
    };

    ws.onmessage = (event) => {
      try {
        setData(JSON.parse(event.data) as T);
      } catch {
        // Malformed frame — drop it, keep the connection.
      }
    };

    ws.onerror = () => {
      ws.close();
    };

    ws.onclose = () => {
      setConnected(false);
      if (!activeRef.current) return;
      const delay = Math.min(BASE_BACKOFF_MS * 2 ** attemptRef.current, MAX_BACKOFF_MS);
      attemptRef.current += 1;
      timerRef.current = setTimeout(connect, delay);
    };
  }, [path]);

  useEffect(() => {
    if (!enabled) {
      setConnected(false);
      return;
    }
    activeRef.current = true;
    connect();
    return () => {
      activeRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [enabled, connect]);

  // HTTP fallback: only runs while the WebSocket is not connected.
  useEffect(() => {
    if (!enabled || !fallbackPath || connected) {
      setPolling(false);
      return;
    }
    let cancelled = false;
    const tick = async () => {
      try {
        const res = await fetch(fallbackPath, { credentials: 'same-origin' });
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as T;
        if (!cancelled) {
          setData(body);
          setPolling(true);
        }
      } catch {
        if (!cancelled) setPolling(false);
      }
    };
    tick();
    const id = setInterval(tick, FALLBACK_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [enabled, fallbackPath, connected]);

  return { data, connected: connected || polling };
}
