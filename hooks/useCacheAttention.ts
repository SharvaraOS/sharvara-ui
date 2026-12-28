// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';

/**
 * What must not hide behind a tab: the state of the cache (a missing disk, a half-mirrored cache, a move that failed).
 * `bad` is something broken, `note` something that needs a look. Admin only (the cache status is an admin call).
 */
export function useCacheAttention() {
  const { data: cache } = usePolling(api.getCacheStatus, 10_000, []);
  const bad = !!cache?.has_cache && (cache.health === 'degraded' || cache.health === 'unmirrored');
  const note = !!cache?.has_cache && (!!cache.member_op_unit || (!!cache.last_pin && !cache.last_pin.ok));
  return { cache, bad, note };
}
