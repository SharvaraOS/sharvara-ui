// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

// Which calls count as a change (and so refresh the pages on screen at once), without importing anything.

/**
 * Every successful call that is not a plain read makes the pages on screen fetch again at once and keep a close eye on
 * what it set in motion. Not for the calls that only look or only prepare: a preview (dry run), a status question asked
 * with POST, and the login and password steps.
 */
export function changesState(path: string, init?: { method?: string; body?: unknown }): boolean {
  const method = (init?.method ?? 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD') return false;
  if (path.startsWith('/auth/')) return false;
  const body = typeof init?.body === 'string' ? init.body : '';
  return !(body.includes('"dry_run":true') || body.includes('"status":true'));
}
