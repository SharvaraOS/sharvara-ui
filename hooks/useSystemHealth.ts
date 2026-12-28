// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { usePolling } from './usePolling';
import { getStorageDisks } from '@/lib/api';
import { HealthLevel } from '@/components/StatusBadge';
import { storageVerdict } from '@/lib/health';
import { t } from '@/lib/i18n';

/**
 * There is no single "give me the overall system health" endpoint (yet —
 * branch-guard already tracks HEALTHY/DEGRADED/FAILED in
 * /run/sharvara/pool-state, but the backend didn't expose it over HTTP). This
 * derives a Healthy/Warning/Critical badge client-side from what IS
 * exposed: the pool mount state and each disk's btrfs/SMART status via
 * GET /api/v1/storage/disks. Good enough for a header badge; a dedicated
 * endpoint mirroring branch-guard's own state machine would be more
 * precise and is a natural follow-up.
 */
export function useSystemHealth(): { level: HealthLevel; detail: string } {
  const { data, error } = usePolling(getStorageDisks, 15_000, []);

  if (error && !data) {
    return { level: 'unknown', detail: t('Cannot fetch the storage status') };
  }
  if (!data) {
    return { level: 'unknown', detail: t('Loading…') };
  }

  return storageVerdict(data);
}
