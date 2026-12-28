// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useState } from 'react';

/** App logo from /app-icons/<id>.svg (bundled, works offline). Falls back to the first letter. */
export function AppIcon({ id, name, size = 56 }: { id: string; name: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  return (
    <div
      className="flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-slate-100 shadow-sm"
      style={{ width: size, height: size }}
    >
      {failed ? (
        <span className="text-lg font-semibold text-slate-600">{name.slice(0, 1).toUpperCase()}</span>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`/app-icons/${id}.svg`}
          alt=""
          width={size * 0.72}
          height={size * 0.72}
          className="object-contain"
          onError={() => setFailed(true)}
        />
      )}
    </div>
  );
}
