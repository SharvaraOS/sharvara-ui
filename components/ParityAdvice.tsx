// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

import { Info } from 'lucide-react';
import { t, tp } from '@/lib/i18n';

/** From how many data disks Sharvara recommends 2 or 3 parity disks. Our own guideline (not from the SnapRAID manual); adjustable here. */
const ADVICE_TWO_AT = 6;
const ADVICE_THREE_AT = 12;

/** How much parity suits how many data disks? A Sharvara guideline, not a SnapRAID rule: the manual gives no ratio. */
export function parityAdvice(data: number, parity: number): string | null {
  if (data === 0) return null;
  const want = data >= ADVICE_THREE_AT ? 3 : data >= ADVICE_TWO_AT ? 2 : 1;
  if (parity >= want || want === 1) return null;
  const have = parity === 0 ? t('no parity disk yet') : tp('{n} parity disk', '{n} parity disks', parity, { n: parity });
  return t('You have {data} data disks with {have}. With this many disks the chance grows that another one fails while one disk is being restored. Sharvara recommends {want} parity disks here.', { data, have, want });
}

export function ParityAdvice({ data, parity }: { data: number; parity: number }) {
  const text = parityAdvice(data, parity);
  if (!text) return null;
  return (
    <p className="flex items-start gap-2 rounded-lg border border-cyan-900/50 bg-cyan-950/20 p-3 text-xs text-cyan-200">
      <Info size={14} className="mt-0.5 shrink-0" />
      <span>{text} {t('This is a Sharvara guideline, not a SnapRAID requirement. An extra parity disk costs a whole disk (at least as big as your biggest data disk).')}</span>
    </p>
  );
}
