// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { t } from '@/lib/i18n';

/** On pages about snapshots and replication: which data disks have neither, because they are imported XFS disks. */
export function XfsNote() {
  const { data } = usePolling(api.getPoolInfo, 60_000, []);
  const disks = (data?.data_slots ?? []).filter((s) => s.fs === 'xfs').map((s) => s.name);
  if (disks.length === 0) return null;
  return (
    <p className="rounded-lg border border-amber-900/50 bg-amber-950/30 px-4 py-2.5 text-sm text-amber-300">
      {t('Imported XFS disks ({disks}) have parity only: no snapshots, Previous Versions or replication for the files on them.', { disks: disks.join(', ') })}
    </p>
  );
}
