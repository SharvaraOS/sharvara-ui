// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertOctagon, AlertTriangle, Bell, Info, Settings as SettingsIcon } from 'lucide-react';
import Link from 'next/link';
import { TabLink } from '@/components/TabLink';
import { useAuth } from '@/hooks/useAuth';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { alertLink, SEVERITY_LABEL, worst, type AlertSeverity } from '@/lib/alerts';
import type { NotifyEntry } from '@/lib/types';
import { locale, t } from '@/lib/i18n';

const SHOWN = 30;
const FIRST_TIME_WINDOW_MS = 3 * 24 * 3600 * 1000; // a first visit does not flag the whole history, only the last days

const ICON: Record<AlertSeverity, typeof Info> = { info: Info, warning: AlertTriangle, critical: AlertOctagon };
const TONE: Record<AlertSeverity, string> = { info: 'text-cyan-400', warning: 'text-amber-400', critical: 'text-red-400' };
const BADGE: Record<AlertSeverity, string> = { info: 'bg-cyan-500', warning: 'bg-amber-500', critical: 'bg-red-500' };

function when(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/**
 * The bell in the header: what the system told the owner (the notification history, newest first), with the ones that are new since
 * the last time marked. A number on the bell, in the colour of the most severe. "Alles gelezen" (or closing the list) marks them as
 * seen, on this device. Admin only, like the notifications themselves; invisible when they cannot be read.
 */
export function NotificationBell() {
  const { user } = useAuth();
  const { data } = usePolling(api.getNotifications, 60_000, [], { slow: true });
  const key = `sharvara.alerts.seen.${user?.username ?? ''}`;
  const [seen, setSeen] = useState<number | null>(null); // ms; null until read from this browser
  const [open, setOpen] = useState(false);
  const [markAt, setMarkAt] = useState<number | null>(null); // what the unread marks are measured against while the list is open
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const v = localStorage.getItem(key);
      setSeen(v ? Number(v) : Date.now() - FIRST_TIME_WINDOW_MS);
    } catch {
      setSeen(Date.now() - FIRST_TIME_WINDOW_MS);
    }
  }, [key]);

  const entries: NotifyEntry[] = useMemo(() => (data?.history ?? []).slice(0, SHOWN), [data]);
  const newest = entries.length > 0 ? new Date(entries[0]!.time).getTime() : 0;
  const reference = open && markAt !== null ? markAt : seen;
  // An entry with nothing left to do (an update that is installed, a restart that has happened) stays in the list but is not new.
  const isUnread = (e: NotifyEntry) => reference !== null && !e.resolved && new Date(e.time).getTime() > reference;
  const unread = entries.filter(isUnread);
  const tone = worst(unread.map((e) => e.severity));
  const classLabel = useMemo(() => Object.fromEntries((data?.classes ?? []).map((c) => [c.id, c.label])), [data]);

  function markSeen() {
    if (newest <= 0) return;
    setSeen(newest);
    try {
      localStorage.setItem(key, String(newest));
    } catch {
      /* the marks come back, no harm */
    }
  }
  function close() {
    setOpen(false);
    markSeen();
  }

  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) close();
    };
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('mousedown', h);
    document.addEventListener('keydown', k);
    return () => {
      document.removeEventListener('mousedown', h);
      document.removeEventListener('keydown', k);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, newest]);

  if (user?.role !== 'admin' || !data) return null;

  return (
    <div ref={box} className="relative">
      <button
        onClick={() => {
          if (open) close();
          else {
            setMarkAt(seen);
            setOpen(true);
          }
        }}
        aria-label={unread.length > 0 ? t('Notifications, {n} new@@bell', { n: unread.length }) : t('Notifications@@bell')}
        title={t('Notifications@@bell')}
        className="relative flex items-center rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
      >
        <Bell size={18} />
        {tone && unread.length > 0 && (
          <span className={`absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold text-slate-950 ${BADGE[tone]}`}>
            {unread.length > 9 ? '9+' : unread.length}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full z-30 mt-2 w-[26rem] max-w-[92vw] max-sm:fixed max-sm:inset-x-2 max-sm:top-16 max-sm:mt-0 max-sm:w-auto max-sm:max-w-none overflow-hidden rounded-xl border border-slate-800 bg-slate-950 shadow-2xl">
          <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5">
            <span className="text-sm font-medium text-slate-200">{t('Notifications@@bell')}</span>
            <span className="flex items-center gap-3 text-xs">
              {unread.length > 0 && (
                <button onClick={() => { markSeen(); setMarkAt(newest); }} className="text-slate-400 hover:text-slate-200">
                  {t('Mark all as read')}
                </button>
              )}
              <Link href="/settings/notifications/" onClick={close} aria-label={t('Notification settings')} title={t('Notification settings')} className="text-slate-500 hover:text-slate-200">
                <SettingsIcon size={14} />
              </Link>
            </span>
          </div>
          {entries.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-slate-500">{t('No notifications. As soon as the system has something to report, it will appear here.')}</p>
          ) : (
            <ul className="max-h-[70vh] divide-y divide-slate-800/70 overflow-y-auto">
              {entries.map((e, i) => {
                const sev = (e.severity in ICON ? e.severity : 'info') as AlertSeverity;
                const Icon = ICON[sev];
                const isNew = isUnread(e);
                const link = alertLink(e.class);
                return (
                  <li key={`${e.time}-${i}`} className={`flex gap-3 px-4 py-3 ${isNew ? 'bg-cyan-500/5' : ''}`}>
                    <Icon size={16} className={`mt-0.5 shrink-0 ${TONE[sev]}`} />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 text-sm text-slate-200">
                        <span className="min-w-0 flex-1 truncate font-medium">{e.title}</span>
                        {isNew && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-400" aria-label={t('new')} />}
                      </p>
                      {e.body && <p className="mt-0.5 line-clamp-2 text-xs text-slate-400">{e.body}</p>}
                      <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500">
                        {/* i18n-dynamic: SEVERITY_LABEL holds L() keys */}
                        <span className={TONE[sev]}>{t(SEVERITY_LABEL[sev])}</span>
                        <span>{when(e.time)}</span>
                        {classLabel[e.class] && <span className="truncate">{classLabel[e.class]!.split(':')[0]}</span>}
                        {e.resolved && <span className="text-emerald-400">{e.resolved === 'restarted' ? t('Restarted@@notification') : t('Installed@@update')}</span>}
                      </p>
                      {e.skipped && <p className="mt-0.5 text-[11px] text-slate-600">{t('Not sent: {reason}', { reason: e.skipped })}</p>}
                      {link && (
                        <TabLink href={link.href} onClick={close} className="mt-1 inline-block text-xs text-cyan-400 hover:text-cyan-300">
                          {/* i18n-dynamic: link.label is an L() key from lib/alerts.ts */}
                          {t('Go to {page}', { page: t(link.label) })}
                        </TabLink>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
