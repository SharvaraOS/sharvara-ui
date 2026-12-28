// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { locale, t } from '@/lib/i18n';
import type { HistoryRange } from '@/lib/types';

// A hand-written SVG time-series chart for the Reporting page: no chart library (the project ships none, and the ISO
// build is offline). It follows the dataviz method: 2px lines, a ~10% wash under the average, the peak as a thin
// faint line, hairline grid, text in text tokens (never the series colour), a crosshair that snaps to the nearest
// bucket with one tooltip for every series, keyboard access (arrow keys), a legend for two or more series and a
// summary table (Max / Gemiddeld / Min) that also makes every value reachable without hovering.
//
// The dashboard is dark-only (slate-950), so the colours are the DARK steps of the categorical palette, in the fixed
// slot order, validated with the dataviz validator (worst adjacent colour-blind distance dE 9.4, contrast >= 3:1).

/** Slot 1 blue, slot 2 orange, slot 3 aqua. Colour follows the entity: reads/received are always blue, writes/sent orange. */
export const SERIES_COLORS = ['#3987e5', '#d95926', '#199e70'] as const;

export interface ChartSeries {
  key: string;
  label: string;
  color: string;
  avg: (number | null)[];
  max: (number | null)[];
}

interface Props {
  title: string;
  subtitle?: string;
  series: ChartSeries[];
  start: number; // unix seconds of the first bucket
  step: number; // seconds per bucket
  count: number;
  range: HistoryRange;
  /** Full value with unit, for the tooltip and the summary table. */
  format: (v: number) => string;
  /** Short value for the y axis (defaults to format). */
  axisFormat?: (v: number) => string;
  /** Fixed top of the axis (e.g. 100 for a percentage); otherwise rounded up from the data. */
  yMax?: number;
  /** 1024 for bytes, so the axis rounds to 1 / 2 / 5 x 2^10n. */
  base?: 1000 | 1024;
  showPeak: boolean;
  /** Text when no series has any data at all. */
  empty: string;
  /** Data is being refreshed: keep the frame, dim it. */
  busy?: boolean;
}

const HEIGHT = 190;
const M = { l: 56, r: 12, t: 10, b: 24 };
// Divisible by 4, so the four steps between the five axis lines are clean numbers as well (0 / 1 / 2 / 3 / 4, never 1.25).
const NICE = [1, 2, 4, 8, 10, 20, 40, 80, 100, 200, 400, 800, 1000];

/** Round `max` up to a clean number: 1 / 2 / 4 / 8 x a power of the base (10 or 1024 for bytes). */
export function niceCeil(max: number, base: 1000 | 1024): number {
  if (!(max > 0)) return 1;
  const unit = base === 1024 ? 1024 ** Math.floor(Math.log(max) / Math.log(1024)) : 10 ** Math.floor(Math.log10(max) / 1) / 10;
  const u = base === 1024 && unit < 1 ? 1 : unit;
  const m = max / u;
  for (const n of NICE) if (m <= n) return n * u;
  return Math.ceil(m) * u;
}

function timeLabel(sec: number, range: HistoryRange, long: boolean): string {
  const d = new Date(sec * 1000);
  if (long) return d.toLocaleString(locale(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: range === '1h' ? '2-digit' : undefined });
  if (range === '7d') return d.toLocaleString(locale(), { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  return d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
}

/** Consecutive non-null runs as [index, value] lists, so a gap is a break in the line, not a line drawn across it. */
function runs(values: (number | null)[]): [number, number][][] {
  const out: [number, number][][] = [];
  let cur: [number, number][] = [];
  values.forEach((v, i) => {
    if (v === null || v === undefined) {
      if (cur.length) out.push(cur);
      cur = [];
    } else cur.push([i, v]);
  });
  if (cur.length) out.push(cur);
  return out;
}

function stats(s: ChartSeries): { max: number; mean: number; min: number } | null {
  const avg = s.avg.filter((v): v is number => v !== null && v !== undefined);
  if (!avg.length) return null;
  const peaks = s.max.filter((v): v is number => v !== null && v !== undefined);
  return {
    max: Math.max(...(peaks.length ? peaks : avg)),
    mean: avg.reduce((a, b) => a + b, 0) / avg.length,
    min: Math.min(...avg),
  };
}

export function LineChart({ title, subtitle, series, start, step, count, range, format, axisFormat, yMax, base = 1000, showPeak, empty, busy }: Props) {
  const uid = useId();
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const measure = () => setWidth(Math.max(280, Math.floor(el.clientWidth)));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const plotH = HEIGHT - M.t - M.b;
  const hasData = series.some((s) => s.avg.some((v) => v !== null && v !== undefined));

  const top = useMemo(() => {
    if (yMax !== undefined && yMax > 0) return yMax;
    let m = 0;
    for (const s of series) for (const arr of [s.avg, showPeak ? s.max : []]) for (const v of arr) if (v !== null && v !== undefined && v > m) m = v;
    return niceCeil(m, base);
  }, [series, yMax, base, showPeak]);

  const fmtAxis = axisFormat ?? format;
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * top);
  // The left margin follows the widest axis label ('20.0 MB/s' needs more room than '50%'), so a label is never cut off.
  const ml = Math.max(44, Math.ceil(Math.max(...yTicks.map((v) => fmtAxis(v).length)) * 6.6) + 14);
  const plotW = width - ml - M.r;
  const x = (i: number) => ml + (count <= 1 ? 0 : (i / (count - 1)) * plotW);
  const y = (v: number) => M.t + plotH * (1 - Math.min(Math.max(v / top, 0), 1));
  const xTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * (count - 1)));

  function indexAt(clientX: number, rect: DOMRect): number {
    const px = clientX - rect.left - ml;
    return Math.min(count - 1, Math.max(0, Math.round((px / plotW) * (count - 1))));
  }

  function onKey(e: React.KeyboardEvent) {
    if (e.key === 'ArrowLeft') setHover((h) => Math.max(0, (h ?? count - 1) - 1));
    else if (e.key === 'ArrowRight') setHover((h) => Math.min(count - 1, (h ?? count - 1) + 1));
    else if (e.key === 'Escape') setHover(null);
    else return;
    e.preventDefault();
  }

  const tipRows = hover === null ? [] : series.map((s) => ({ s, avg: s.avg[hover], max: s.max[hover] }));
  const tipLeft = hover === null ? 0 : Math.min(Math.max(x(hover) - 90, 4), width - 190);
  const multi = series.length > 1;

  return (
    <section className={`rounded-2xl border border-slate-800 bg-slate-900/50 p-4 transition-opacity ${busy ? 'opacity-60' : ''}`} aria-label={title}>
      <header className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="text-sm font-medium text-slate-200">{title}</h2>
        {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
      </header>

      <div ref={wrap} className="relative">
        {!hasData ? (
          <div className="flex items-center justify-center rounded-lg border border-dashed border-slate-800 px-4 text-center text-sm text-slate-500" style={{ height: HEIGHT }}>
            {empty}
          </div>
        ) : (
          <>
            <svg
              width={width}
              height={HEIGHT}
              role="img"
              tabIndex={0}
              aria-label={`${title}. ${t('Use the arrow keys to read the values per moment; the table below gives the maximum, average and minimum.')}`}
              className="block touch-none select-none rounded-md outline-none focus-visible:ring-1 focus-visible:ring-cyan-500"
              onPointerMove={(e) => setHover(indexAt(e.clientX, e.currentTarget.getBoundingClientRect()))}
              onPointerLeave={() => setHover(null)}
              onFocus={() => setHover((h) => h ?? count - 1)}
              onBlur={() => setHover(null)}
              onKeyDown={onKey}
            >
              {yTicks.map((v, i) => (
                <g key={i}>
                  <line x1={ml} x2={width - M.r} y1={y(v)} y2={y(v)} className="stroke-slate-800" strokeWidth={1} />
                  <text x={ml - 8} y={y(v) + 4} textAnchor="end" className="fill-slate-400" fontSize={11}>
                    {fmtAxis(v)}
                  </text>
                </g>
              ))}
              {xTicks.map((i, k) => (
                <text key={i} x={x(i)} y={HEIGHT - 6} textAnchor={k === 0 ? 'start' : k === xTicks.length - 1 ? 'end' : 'middle'} className="fill-slate-400" fontSize={11}>
                  {timeLabel(start + i * step, range, false)}
                </text>
              ))}

              {series.map((s) => (
                <g key={s.key}>
                  {runs(s.avg).map((run, ri) => {
                    const first = run[0];
                    const last = run[run.length - 1];
                    if (!first || !last) return null;
                    if (run.length === 1) return <circle key={`d${ri}`} cx={x(first[0])} cy={y(first[1])} r={3} fill={s.color} />;
                    const line = run.map(([i, v], k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');
                    const area = `${line}L${x(last[0]).toFixed(1)} ${y(0).toFixed(1)}L${x(first[0]).toFixed(1)} ${y(0).toFixed(1)}Z`;
                    return (
                      <g key={`r${ri}`}>
                        <path d={area} fill={s.color} fillOpacity={0.1} />
                        <path d={line} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                      </g>
                    );
                  })}
                  {showPeak &&
                    runs(s.max).map((run, ri) =>
                      run.length < 2 ? null : (
                        <path
                          key={`p${ri}`}
                          d={run.map(([i, v], k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('')}
                          fill="none"
                          stroke={s.color}
                          strokeOpacity={0.4}
                          strokeWidth={1}
                        />
                      ),
                    )}
                </g>
              ))}

              {hover !== null && (
                <g pointerEvents="none">
                  <line x1={x(hover)} x2={x(hover)} y1={M.t} y2={M.t + plotH} className="stroke-slate-500" strokeWidth={1} />
                  {tipRows.map(({ s, avg }) =>
                    avg === null || avg === undefined ? null : <circle key={s.key} cx={x(hover)} cy={y(avg)} r={4} fill={s.color} className="stroke-slate-950" strokeWidth={2} />,
                  )}
                </g>
              )}
            </svg>

            {hover !== null && (
              <div
                className="pointer-events-none absolute top-2 z-10 w-[186px] rounded-lg border border-slate-700 bg-slate-950/95 px-3 py-2 text-xs shadow-lg"
                style={{ left: tipLeft }}
                role="status"
                id={`${uid}-tip`}
              >
                <p className="mb-1 text-slate-400">{timeLabel(start + hover * step, range, true)}</p>
                {tipRows.every((r) => r.avg === null || r.avg === undefined) ? (
                  <p className="text-slate-500">{t('No data')}</p>
                ) : (
                  tipRows.map(({ s, avg, max }) => (
                    <p key={s.key} className="flex items-center gap-2 py-0.5">
                      <span className="inline-block h-[2px] w-3 shrink-0 rounded" style={{ background: s.color }} aria-hidden />
                      <span className="font-medium text-slate-100">{avg === null || avg === undefined ? '—' : format(avg)}</span>
                      <span className="truncate text-slate-400">{s.label}</span>
                      {showPeak && max !== null && max !== undefined && avg !== null && avg !== undefined && max > avg && (
                        <span className="ml-auto shrink-0 text-slate-500">{t('peak {value}', { value: format(max) })}</span>
                      )}
                    </p>
                  ))
                )}
              </div>
            )}
          </>
        )}
      </div>

      {hasData && (
        <table className="mt-2 w-full text-xs">
          <thead>
            <tr className="text-left text-slate-500">
              <th className="py-1 pr-2 font-normal">{multi ? t('Series') : ''}</th>
              <th className="py-1 pr-2 text-right font-normal">{t('Max')}</th>
              <th className="py-1 pr-2 text-right font-normal">{t('Average')}</th>
              <th className="py-1 text-right font-normal">{t('Min')}</th>
            </tr>
          </thead>
          <tbody>
            {series.map((s) => {
              const st = stats(s);
              return (
                <tr key={s.key} className="border-t border-slate-800/70 text-slate-300">
                  <td className="py-1 pr-2">
                    <span className="flex items-center gap-2">
                      {multi && <span className="inline-block h-[2px] w-3 shrink-0 rounded" style={{ background: s.color }} aria-hidden />}
                      <span className={multi ? 'text-slate-300' : 'text-slate-500'}>{s.label}</span>
                    </span>
                  </td>
                  <td className="py-1 pr-2 text-right tabular-nums">{st ? format(st.max) : '—'}</td>
                  <td className="py-1 pr-2 text-right tabular-nums">{st ? format(st.mean) : '—'}</td>
                  <td className="py-1 text-right tabular-nums">{st ? format(st.min) : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
