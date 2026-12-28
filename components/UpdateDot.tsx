// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { t } from '@/lib/i18n';

/**
 * A small dot next to the Updates entry of the menu when a new version of Sharvara is out. Only for administrators (the status is an
 * admin call). It asks only once in a while, and a failed call simply shows no dot.
 */
export function UpdateDot() {
  const { data } = usePolling(api.getRelease, 300_000, [], { slow: true, refreshOnChange: false });
  if (!data || (!data.update && !data.ready)) return null;
  const security = data.update?.security ?? data.ready?.security ?? false;
  return (
    <span
      className={`ml-auto inline-block h-2 w-2 rounded-full ${security ? 'bg-red-400' : 'bg-cyan-400'}`}
      role="img"
      aria-label={t('A new version of Sharvara is available')}
      title={t('A new version of Sharvara is available')}
    />
  );
}
