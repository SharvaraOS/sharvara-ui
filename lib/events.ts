// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

// A tiny "something changed" signal. Any successful change made through the dashboard (see request() in api.ts), a
// finished operation (mover, sync, snapshot...) and every change announced by the server's event stream (other tabs,
// devices, accounts) calls notifyChanged(): every polling hook that is on screen fetches again at once instead of waiting
// for its next tick, and for a while keeps fetching quickly, so that what an action sets in motion (an image that is
// pulled, a disk that is added) shows up as it happens.

const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;
let burstUntil = 0;

/** How often a hook polls while a change is still working its way through, and how often a heavy one does. */
export const BURST_FAST_MS = 1500;
export const BURST_SLOW_MS = 6000;

export function onChanged(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/** True while the dashboard is in the fast-polling window after a change. */
export function inBurst(): boolean {
  return Date.now() < burstUntil;
}

/** Debounced: a burst of calls (an action plus its progress events) refreshes once. */
export function notifyChanged(opts?: { burstMs?: number }): void {
  if (opts?.burstMs) burstUntil = Math.max(burstUntil, Date.now() + opts.burstMs);
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = undefined;
    listeners.forEach((cb) => cb());
  }, 250);
}

// Live by default: an interval of 20 s or less is capped at 8 s, and after any change every hook polls every 1.5 s for a
// while. `slow` marks a heavy fetcher (a diff of the whole pool, a hardware scan): it keeps its own interval and polls
// every 6 s during that window.
export const LIVE_CAP_FROM_MS = 20_000;
export const LIVE_BASE_MS = 8_000;

/** The wait before the next poll of a hook with this interval. */
export function pollDelay(intervalMs: number, slow: boolean, burst: boolean = inBurst()): number {
  if (burst) return slow ? BURST_SLOW_MS : BURST_FAST_MS;
  return !slow && intervalMs <= LIVE_CAP_FROM_MS ? Math.min(intervalMs, LIVE_BASE_MS) : intervalMs;
}

// A long operation that started somewhere on a page announces itself, so the task list in the header follows it from the start
// (also when it finishes before the next time the list asks the server what is running).
const OPERATION_EVENT = 'sharvara:operation';
export function announceOperation(unit: string): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(OPERATION_EVENT, { detail: unit }));
}
export function onOperationAnnounced(cb: (unit: string) => void): () => void {
  const h = (e: Event) => cb((e as CustomEvent<string>).detail);
  window.addEventListener(OPERATION_EVENT, h);
  return () => window.removeEventListener(OPERATION_EVENT, h);
}
