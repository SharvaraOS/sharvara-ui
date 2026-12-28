// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import * as api from '@/lib/api';
import { setUnauthorizedHandler } from '@/lib/api';
import { clearPollingCache } from '@/hooks/usePolling';
import { LoginResponse } from '@/lib/types';

/** login()'s result — either a real session was established, or a
 * TOTP-enabled account's password checked out and a second step is
 * needed. Never both. */
export type LoginResult = { totpRequired: false } | { totpRequired: true; pendingToken: string };

interface AuthState {
  user: LoginResponse | null;
  /** True while the initial /auth/me check (on load / hard refresh) is in flight. */
  loading: boolean;
  login: (username: string, password: string) => Promise<LoginResult>;
  /** Second step for a TOTP-enabled account — exchanges login()'s pendingToken + a code for a real session. */
  verifyTotp: (pendingToken: string, code: string) => Promise<void>;
  logout: () => Promise<void>;
  /** Re-fetches /auth/me — e.g. after enrolling/disabling TOTP, whose own responses don't carry a fresh totp_enabled. */
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<LoginResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    // Any 401 from anywhere in the app (session expired mid-use, revoked,
    // etc.) drops local auth state and sends the user back to /login —
    // registered once, here, so no individual page has to handle it.
    setUnauthorizedHandler(() => {
      clearPollingCache();
      setUser(null);
      router.replace('/login/');
    });
  }, [router]);

  useEffect(() => {
    let cancelled = false;
    fetchMe()
      .then((u) => {
        if (!cancelled) {
          setUser(u);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const refreshUser = useCallback(async () => {
    const u = await fetchMe();
    setUser(u);
  }, []);

  const login = useCallback(async (username: string, password: string): Promise<LoginResult> => {
    const res = await api.login(username, password);
    if (res.totp_required) {
      // No session yet — do NOT touch `user` — the pending_token is only
      // good for one VerifyTOTP exchange (internal/auth/totp.go).
      return { totpRequired: true, pendingToken: res.pending_token ?? '' };
    }
    setUser(res);
    return { totpRequired: false };
  }, []);

  const verifyTotp = useCallback(async (pendingToken: string, code: string) => {
    const res = await api.verifyTotp(pendingToken, code);
    setUser(res);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } finally {
      clearPollingCache();
      setUser(null);
      router.replace('/login/');
    }
  }, [router]);

  const value = useMemo(
    () => ({ user, loading, login, verifyTotp, logout, refreshUser }),
    [user, loading, login, verifyTotp, logout, refreshUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

async function fetchMe(): Promise<LoginResponse | null> {
  const res = await fetch('/api/v1/auth/me', { headers: { 'Content-Type': 'application/json' } });
  if (!res.ok) return null;
  return (await res.json()) as LoginResponse;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within <AuthProvider>');
  return ctx;
}
