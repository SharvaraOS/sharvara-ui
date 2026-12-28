// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { t } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';

// The pool page has become tabs of Opslag (/storage/#schijven, #extra, #cache, #onderhoud). This keeps old links and bookmarks
// working: /pool/ and /pool/#cache go to the same tab there.
export default function PoolMoved() {
  const router = useRouter();
  useEffect(() => {
    const tab = window.location.hash.replace('#', '');
    router.replace(`/storage/#${['schijven', 'extra', 'cache', 'onderhoud'].includes(tab) ? tab : 'schijven'}`);
  }, [router]);
  return (
    <p className="text-sm text-slate-500">
      {tx('The pool is now under {link}…', { link: <Link href="/storage/#schijven" className="text-cyan-400 underline">{t('Storage')}</Link> })}
    </p>
  );
}
