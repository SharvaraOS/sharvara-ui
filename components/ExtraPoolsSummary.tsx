// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

// Shared bits for showing extra pools on the Storage page: the data hook and the one-line verdicts.

import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { t, tp } from '@/lib/i18n';
import { ExtraPoolInfo } from '@/lib/types';

type Tone = 'ok' | 'warn' | 'bad';

/** One verdict per pool, worst first: what the owner needs to know at a glance. */
export function extraPoolStatus(p: ExtraPoolInfo): { label: string; tone: Tone } {
  if (!p.mounted) return p.missing > 0 ? { label: t('Not mounted · {n} disk missing', { n: p.missing }), tone: 'bad' } : { label: t('Not mounted'), tone: 'bad' };
  if (p.degraded) return { label: t('Degraded'), tone: 'warn' };
  if (p.missing > 0) return { label: t('{n} disk missing', { n: p.missing }), tone: 'bad' };
  if (p.errors > 0) return { label: t('{n} errors', { n: p.errors }), tone: 'warn' };
  return { label: t('Healthy'), tone: 'ok' };
}

export function redundancyText(p: ExtraPoolInfo): string {
  if (!p.redundant) return t('no redundancy: a failed disk means data loss');
  return p.survives === 1 ? t('one disk may fail') : t('{n} disks may fail at the same time', { n: p.survives });
}

export function useExtraPools() {
  const { data } = usePolling(api.getExtraPools, 20_000, []);
  return { pools: data?.pools ?? [], loaded: data !== null };
}
