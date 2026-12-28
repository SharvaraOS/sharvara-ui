// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

import { Fragment, type ReactNode } from 'react';
import { t } from '@/lib/i18n';

/** Like t(), for a text that holds elements: tx('Type {name} to confirm', { name: <code>x</code> }). Strings and numbers work too. */
export function tx(key: string, parts: Record<string, ReactNode>): ReactNode {
  const out: ReactNode[] = [];
  t(key).split(/(\{\w+\})/).forEach((piece, i) => {
    const name = /^\{(\w+)\}$/.exec(piece)?.[1];
    if (name !== undefined && name in parts) out.push(<Fragment key={i}>{parts[name]}</Fragment>);
    else if (piece) out.push(piece);
  });
  return out;
}
