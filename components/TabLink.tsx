// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ComponentProps } from 'react';
import { normalize } from '@/lib/nav';

/**
 * A link to a tab of a page (/storage/#cache). From another page it is an ordinary link. On the page itself a Next link that only
 * changes the #part does not tell the tabs anything (no `hashchange`), so the hash is set directly: the tabs follow the URL.
 */
export function TabLink({ href, onClick, ...rest }: ComponentProps<typeof Link>) {
  const pathname = usePathname();
  const target = typeof href === 'string' ? href : '';
  return (
    <Link
      href={href}
      onClick={(e) => {
        onClick?.(e);
        const [path, hash] = target.split('#');
        if (!e.defaultPrevented && hash && normalize(path || pathname) === normalize(pathname)) {
          e.preventDefault();
          window.location.hash = hash;
        }
      }}
      {...rest}
    />
  );
}
