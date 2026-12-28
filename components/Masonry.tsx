// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

// Cards of different heights in columns. A grid makes every row as tall as its tallest card and leaves holes under the short ones; here
// every column stacks its own cards, so nothing is left open. The cards go over the columns in turn (first, second, third, first again…),
// which keeps each card in its column when one opens or closes: only that column grows.

import { Children, useEffect, useState, type ReactNode } from 'react';

// the same widths as Tailwind's sm (640 px) and xl (1280 px)
function columnsFor(width: number): number {
  return width >= 1280 ? 3 : width >= 640 ? 2 : 1;
}

export function Masonry({ children }: { children: ReactNode }) {
  const [n, setN] = useState(3);
  useEffect(() => {
    const update = () => setN(columnsFor(window.innerWidth));
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  const columns: ReactNode[][] = Array.from({ length: n }, () => []);
  Children.toArray(children).forEach((child, i) => columns[i % n]!.push(child));
  return (
    <div className="flex items-start gap-4">
      {columns.map((col, i) => (
        <div key={i} className="flex min-w-0 flex-1 flex-col gap-4">
          {col}
        </div>
      ))}
    </div>
  );
}
