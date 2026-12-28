// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { FormEvent, useEffect, useState } from 'react';
import { CalendarClock, CheckCircle2, Loader2, OctagonAlert, TriangleAlert } from 'lucide-react';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { L, locale, t, tp } from '@/lib/i18n';
import { PHASE } from '@/lib/operations';
import { MaintenanceConfig, MaintenanceEntry } from '@/lib/types';
import { Help } from '@/components/Help';

const btn = 'rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:border-cyan-500 hover:text-cyan-400 disabled:cursor-not-allowed disabled:opacity-40';
const input = 'mt-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 outline-none focus:border-cyan-500 disabled:opacity-50';

const DAYS: [string, string][] = [['mon', L('Mon')], ['tue', L('Tue')], ['wed', L('Wed')], ['thu', L('Thu')], ['fri', L('Fri')], ['sat', L('Sat')], ['sun', L('Sun')]];


// The history is long (60 runs kept): show the latest few and let the rest be asked for.
const HISTORY_SHORT = 3;

const VERDICT: Record<string, { label: string; tone: 'ok' | 'warn' | 'bad' | 'idle' }> = {
  ok: { label: L('Succeeded'), tone: 'ok' },
  quarantine: { label: L('Stopped: quarantine'), tone: 'bad' },
  preflight_abort: { label: L('Cancelled before the start'), tone: 'bad' },
  preflight_repair: { label: L('Stopped: repair needed'), tone: 'bad' },
  error: { label: L('Failed'), tone: 'bad' },
  skipped: { label: L('Skipped'), tone: 'idle' },
};

function errText(e: unknown): string {
  return e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error');
}

function fmtDuration(s: number): string {
  if (s < 90) return `${Math.round(s)} ${t('s')}`;
  if (s < 5400) return `${Math.round(s / 60)} ${t('min')}`;
  return `${(s / 3600).toFixed(1)} ${t('h')}`;
}

function fmtWhen(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' });
}

function Badge({ tone, children }: { tone: 'ok' | 'warn' | 'bad' | 'idle'; children: React.ReactNode }) {
  const cls = {
    ok: 'border-emerald-800 bg-emerald-950/40 text-emerald-300',
    warn: 'border-amber-800 bg-amber-950/40 text-amber-300',
    bad: 'border-red-800 bg-red-950/40 text-red-300',
    idle: 'border-slate-700 bg-slate-800/50 text-slate-400',
  }[tone];
  return <span className={`rounded-full border px-2 py-0.5 text-[11px] ${cls}`}>{children}</span>;
}

function entryTone(e: MaintenanceEntry): 'ok' | 'warn' | 'bad' | 'idle' {
  const v = VERDICT[e.verdict]?.tone ?? 'bad';
  if (v === 'ok' && (e.scrub_error || e.array_errors)) return 'warn';
  return v;
}

/**
 * The nightly maintenance (sync, then SnapRAID scrub) and the monthly Btrfs scrub:
 * schedule, "run now" and the history of the runs. The pipeline itself is the
 * maintenance broker; this card only sets the schedule and shows what happened.
 */
const SAVED = () => t('Schedule saved.'); // shown next to the Save button, not below the form

/** Same value as maintsched.ExtendedExtraSyncHours in the backend. */
const MAINT_EXTENDED_HOURS = 2;

export function MaintenanceCard() {
  const { data, error, refresh } = usePolling(api.getMaintenance, 10_000, []);
  const [cfg, setCfg] = useState<MaintenanceConfig | null>(null);
  const [loadedFor, setLoadedFor] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [open, setOpen] = useState<string>('');
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    if (!data) return;
    const key = JSON.stringify(data.config);
    if (key === loadedFor) return;
    setLoadedFor(key);
    setCfg(data.config);
  }, [data, loadedFor]);

  if (!data || !cfg) {
    return error ? <p className="text-sm text-red-300">{t('Cannot fetch the maintenance: {message}', { message: error.message })}</p> : null;
  }

  const edit = (patch: Partial<MaintenanceConfig>) => setCfg({ ...cfg, ...patch });
  const toggleDay = (d: string) => {
    const on = cfg.days.includes(d);
    edit({ days: on ? cfg.days.filter((x) => x !== d) : [...cfg.days, d] });
  };
  const everyDay = cfg.days.length === 0 || cfg.days.length === 7;

  const dirty = JSON.stringify(cfg) !== JSON.stringify(data.config);

  async function save(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    setSaving(true);
    try {
      await api.setMaintenanceSchedule(cfg!);
      setMsg({ ok: true, text: SAVED() });
      refresh();
      setTimeout(() => setMsg((m) => (m?.ok ? null : m)), 4000);
    } catch (err) {
      setMsg({ ok: false, text: errText(err) });
    } finally {
      setSaving(false);
    }
  }
  async function runNow() {
    setMsg(null);
    try {
      const r = await api.runMaintenance();
      setMsg({ ok: true, text: r.message });
      refresh();
    } catch (err) {
      setMsg({ ok: false, text: errText(err) });
    }
  }

  const last = data.history[0];
  const newestOk = data.history.find((h) => h.verdict === 'ok');

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-medium text-slate-200">
          <CalendarClock size={15} className="text-cyan-400" /> {t('Maintenance & schedule')}
        </h2>
        <button className={btn} disabled={data.running || data.extra_running || !!data.blocked} title={data.blocked || (data.extra_running ? t('The extra sync is running') : t('Run sync and scrub now'))} onClick={() => void runNow()}>
          {t('Run now')}
        </button>
      </div>
      <Help className="mb-3 text-xs text-slate-500">
        {t('The maintenance updates the parity (SnapRAID sync) and then checks part of the data (scrub). A sync that sees a remarkable number of changes or deletions is not carried out (quarantine) and you get a notification.')}
      </Help>

      {data.running && (
        <p className="mb-3 flex items-center gap-2 rounded-lg border border-cyan-900/60 bg-cyan-950/20 px-3 py-2 text-sm text-cyan-200">
          <Loader2 size={14} className="animate-spin" />
          {/* i18n-dynamic */}
          {data.run ? `${t(PHASE[data.run.phase] ?? data.run.phase)}${data.run.detail ? ` — ${data.run.detail}` : ''}` : t('The maintenance is running')}
          {data.run?.trigger === 'manual' && <span className="text-xs text-cyan-400/70">({t('started manually')})</span>}
        </p>
      )}
      {!data.running && data.extra_running && (
        <p className="mb-3 flex items-center gap-2 rounded-lg border border-cyan-900/60 bg-cyan-950/20 px-3 py-2 text-sm text-cyan-200">
          <Loader2 size={14} className="animate-spin" />
          {t('The extra sync is running')}
          {/* i18n-dynamic */}
          {data.run?.trigger === 'extra' ? ` — ${t(PHASE[data.run.phase] ?? data.run.phase)}` : ''}
        </p>
      )}
      {!data.running && data.blocked && <p className="mb-3 text-xs text-amber-400">{data.blocked}</p>}
      {data.skipped && (
        <p className="mb-3 flex items-start gap-2 rounded-lg border border-amber-900/60 bg-amber-950/20 px-3 py-2 text-xs text-amber-300">
          <TriangleAlert size={14} className="mt-0.5 shrink-0" />
          <span>
            {data.skipped} ({fmtWhen(data.skipped_at)}). {t('Nothing was synchronised that time.')}
          </span>
        </p>
      )}
      {last && last.verdict !== 'ok' && last.verdict !== 'skipped' && (
        <p className="mb-3 flex items-start gap-2 rounded-lg border border-red-900/60 bg-red-950/20 px-3 py-2 text-xs text-red-300">
          <OctagonAlert size={14} className="mt-0.5 shrink-0" />
          <span>
            {/* i18n-dynamic */}
            {t('The last run ({time}) did not succeed: {verdict}.', { time: fmtWhen(last.started), verdict: t(VERDICT[last.verdict]?.label ?? last.verdict) })}
            {newestOk ? ` ${t('Last successful run: {time}.', { time: fmtWhen(newestOk.started) })}` : ` ${t('There is no successful run yet.')}`}
          </span>
        </p>
      )}

      <dl className="mb-4 grid gap-x-6 gap-y-1 text-xs sm:grid-cols-2">
        <div className="flex gap-2">
          <dt className="text-slate-500">{t('Next sync and scrub:')}</dt>
          <dd className="text-slate-300">{data.timer_on ? t('{time} (up to 15 min later possible)', { time: data.next_run || '—' }) : t('off')}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="text-slate-500">{t('Extra sync in between:')}</dt>
          <dd className="text-slate-300">
            {data.extra_timer_on ? t('next {time}', { time: data.extra_next_run || '—' }) : t('off')}
            {data.extra_last ? ` · ${t('last: {result} ({time})', { result: data.extra_last.verdict === 'ok' ? (data.extra_last.synced ? t('synced') : t('nothing to do')) : data.extra_last.verdict === 'quarantine' ? t('blocked by the Safety Engine') : t('failed'), time: fmtWhen(data.extra_last.at) })}` : ''}
          </dd>
        </div>
        <div className="flex gap-2">
          <dt className="text-slate-500">{t('Next Btrfs scrub:')}</dt>
          <dd className="text-slate-300">{data.btrfs_timer_on ? data.btrfs_next_run || '—' : t('off')}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="text-slate-500">{t('Time zone of the NAS:')}</dt>
          <dd className="text-slate-300">{data.time_zone}</dd>
        </div>
        {last?.unscrubbed_pct !== undefined && (
          <div className="flex gap-2">
            <dt className="text-slate-500">{t('Not scrubbed yet:')}</dt>
            <dd className="text-slate-300">
              {t('{pct}% of the array', { pct: last.unscrubbed_pct })}{last.oldest_scrub_days !== undefined ? `, ${t('oldest check {n} days ago', { n: last.oldest_scrub_days })}` : ''}
            </dd>
          </div>
        )}
      </dl>

      <form onSubmit={save} className="space-y-4 border-t border-slate-800 pt-4">
        <section>
          <h3 className="mb-0.5 text-sm font-medium text-slate-200">{t('Nightly sync and scrub')}</h3>
          <p className="mb-2 text-xs text-slate-500">
            {cfg.enabled
              ? t('At {time}, {days}: first the sync (updating the parity), then the scrub of {pct}% of the array{older}.', {
                  time: cfg.time,
                  days: everyDay ? t('every day') : t('on {days}', { days: DAYS.filter(([d]) => cfg.days.includes(d)).map(([, l]) => t(l)).join(', ') || t('no day at all') }), // i18n-dynamic
                  pct: cfg.scrub_percent,
                  older: cfg.scrub_older_than_days > 0 ? ` (${t('blocks that have not been checked for {n} days or longer', { n: cfg.scrub_older_than_days })})` : '',
                })
              : t('Off: the parity is then only updated when you start a sync yourself or turn on the extra sync below.')}
          </p>
          <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
          <label className="flex items-center gap-2 text-xs text-slate-300">
          <input type="checkbox" checked={cfg.enabled} onChange={(e) => edit({ enabled: e.target.checked })} /> {t('On')}
          </label>

        <label className="text-xs font-medium text-slate-400">
          {t('At')}
          <input type="time" value={cfg.time} onChange={(e) => edit({ time: e.target.value })} disabled={!cfg.enabled} className={`${input} block`} />
        </label>
        <fieldset disabled={!cfg.enabled} className="text-xs font-medium text-slate-400">
          <legend className="mb-1.5">{t('On')}</legend>
          <div className="flex gap-1">
            {DAYS.map(([d, l]) => {
              const on = everyDay || cfg.days.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  onClick={() => (everyDay ? edit({ days: DAYS.map(([x]) => x).filter((x) => x !== d) }) : toggleDay(d))}
                  className={`h-8 w-8 rounded-md border text-xs ${on ? 'border-cyan-600 bg-cyan-950/40 text-cyan-200' : 'border-slate-700 text-slate-500'} disabled:opacity-40`}
                >
                  {/* i18n-dynamic */}
                  {t(l)}
                </button>
              );
            })}
          </div>
        </fieldset>
        <label className="text-xs font-medium text-slate-400" title={t('How much of the array one run checks (snapraid scrub -p)')}>
          {t('Scrub per run (%)')}
          <input type="number" min={1} max={100} value={cfg.scrub_percent} onChange={(e) => edit({ scrub_percent: Number(e.target.value) })} disabled={!cfg.enabled} className={`${input} block w-24`} />
        </label>
        <label className="text-xs font-medium text-slate-400" title={t('Only blocks that were checked longer ago (0 = any age)')}>
          {t('Blocks older than (days)')}
          <input type="number" min={0} max={365} value={cfg.scrub_older_than_days} onChange={(e) => edit({ scrub_older_than_days: Number(e.target.value) })} disabled={!cfg.enabled} className={`${input} block w-28`} />
        </label>
          </div>
        </section>

        <section>
          <h3 className="mb-0.5 text-sm font-medium text-slate-200">{t('Protection level')}</h3>
          <p className="mb-2 text-xs text-slate-500">{t('How quickly do new and changed files get parity (protection against a broken disk)? That decides whether there is also a sync in between next to the nightly run.')}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {([
              { v: 0, title: t('Standard'), text: t('Only the nightly run. New files wait until that night for their parity. Suits a NAS that mostly keeps media and archive.') },
              { v: MAINT_EXTENDED_HOURS, title: t('Extended'), text: t('Also a sync in between, every {n} hours if there are changes. New files wait hours instead of a night. Suits a NAS that is worked on a lot during the day, at home or in the office.', { n: MAINT_EXTENDED_HOURS }) },
            ] as const).map((o) => {
              const on = o.v === 0 ? (cfg.extra_sync_hours ?? 0) === 0 : (cfg.extra_sync_hours ?? 0) > 0;
              return (
                <button key={o.title} type="button" aria-pressed={on}
                  onClick={() => edit({ extra_sync_hours: o.v === 0 ? 0 : (cfg.extra_sync_hours ?? 0) > 0 ? cfg.extra_sync_hours : o.v })}
                  className={`rounded-lg border p-3 text-left ${on ? 'border-cyan-500 bg-cyan-500/10' : 'border-slate-700 hover:border-slate-500'}`}>
                  <div className={`text-sm font-medium ${on ? 'text-cyan-300' : 'text-slate-200'}`}>{o.title}</div>
                  <div className="mt-1 text-xs text-slate-400">{o.text}</div>
                </button>
              );
            })}
          </div>
          {(cfg.extra_sync_hours ?? 0) > 0 && (
            <label className="mt-3 block text-xs font-medium text-slate-400" title={t('Between the nightly runs this synchronises new and changed files sooner. Only if there are changes; the same Safety Engine check; the load check applies too.')}>
              {t('Interval of the extra sync')}
              <select value={cfg.extra_sync_hours ?? 0} onChange={(e) => edit({ extra_sync_hours: Number(e.target.value) })} className={`${input} block`}>
                {[1, 2, 3, 4, 6, 8, 12].map((h) => (
                  <option key={h} value={h}>{h === 1 ? t('every hour') : t('every {n} hours', { n: h })}</option>
                ))}
              </select>
            </label>
          )}
          <p className="mt-2 text-xs text-slate-500">{t('A new pool starts on Extended. Every sync goes through the same Safety Engine check, with the thresholds below.')}</p>
        </section>

        <section>
          <h3 className="mb-0.5 text-sm font-medium text-slate-200">{t('Monthly Btrfs scrub')}</h3>
          <p className="mb-2 text-xs text-slate-500">{t('Checks the filesystems of all disks of the main pool and of every extra pool for damaged blocks, one pool after the other (separate from the SnapRAID scrub above, which only covers the main pool).')}</p>
          <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input type="checkbox" checked={cfg.btrfs_scrub} onChange={(e) => edit({ btrfs_scrub: e.target.checked })} /> {t('Monthly Btrfs scrub (all pools)')}
          </label>
          <label className="text-xs font-medium text-slate-400">
            {t('Day of the month')}
            <input type="number" min={1} max={28} value={cfg.btrfs_scrub_day} onChange={(e) => edit({ btrfs_scrub_day: Number(e.target.value) })} disabled={!cfg.btrfs_scrub} className={`${input} block w-24`} />
          </label>
          <label className="text-xs font-medium text-slate-400">
            {t('At')}
            <input type="time" value={cfg.btrfs_scrub_time} onChange={(e) => edit({ btrfs_scrub_time: e.target.value })} disabled={!cfg.btrfs_scrub} className={`${input} block`} />
          </label>
          </div>
        </section>

        <div className="flex flex-wrap items-center gap-3">
          <button
            className="rounded-lg bg-cyan-500 px-4 py-1.5 text-sm font-medium text-slate-950 hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
            type="submit"
            disabled={saving || !dirty}
          >
            {saving ? t('Working…') : t('Save')}
          </button>
          {!dirty && !saving && msg?.text === SAVED() && <span className="text-xs text-emerald-400">✓ {msg.text}</span>}
          {dirty && <span className="text-xs text-amber-300">{t('Unsaved changes')}</span>}
        </div>
      </form>
      {msg && msg.text !== SAVED() && <p className={`mt-2 text-xs ${msg.ok ? 'text-emerald-400' : 'text-red-400'}`}>{msg.text}</p>}
      <Help className="mt-2 text-xs text-slate-500">
        {t('Schedule the Mover before the maintenance: what is moved then is protected the same night. During a disk replacement or when the pool is not healthy the maintenance does not run. A Btrfs scrub takes the same slot as the maintenance: a long scrub can make the maintenance of that night be skipped.')}
      </Help>

      <h3 className="mb-2 mt-5 text-xs font-medium uppercase tracking-wide text-slate-400">{t('History')}</h3>
      {data.history.length === 0 ? (
        <p className="text-xs text-slate-500">{t('No maintenance has run yet.')}</p>
      ) : (
        <ul className="divide-y divide-slate-800 rounded-lg border border-slate-800">
          {(showAll ? data.history : data.history.slice(0, HISTORY_SHORT)).map((h) => {
            const v = VERDICT[h.verdict] ?? { label: h.verdict, tone: 'bad' as const };
            const details = [...(h.reasons ?? []), ...(h.error ? [h.error] : []), ...(h.scrub_error ? [`${t('Scrub')}: ${h.scrub_error}`] : []), ...(h.warnings ?? [])];
            const isOpen = open === h.started;
            return (
              <li key={h.started} className="px-3 py-2 text-xs">
                <button type="button" className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 text-left" onClick={() => setOpen(isOpen ? '' : h.started)}>
                  <span className="text-slate-300">{fmtWhen(h.started)}</span>
                  {/* i18n-dynamic */}
                  <Badge tone={entryTone(h)}>{t(v.label)}</Badge>
                  {h.trigger === 'manual' && <span className="text-slate-500">{t('manual')}</span>}
                  {h.trigger === 'extra' && <span className="text-slate-500">{t('extra sync')}</span>}
                  <span className="text-slate-500">{fmtDuration(h.duration_seconds)}</span>
                  {h.counts && (
                    <span className="text-slate-500">
                      {t('{added} new · {updated} changed · {removed} removed', { added: h.counts.added, updated: h.counts.updated, removed: h.counts.removed })}
                    </span>
                  )}
                  {h.verdict === 'ok' && (
                    <span className="flex items-center gap-1 text-slate-500">
                      <CheckCircle2 size={12} className="text-emerald-500" /> {h.trigger === 'extra' ? t('sync') : h.scrubbed ? t('sync + scrub') : h.scrub_empty ? t('sync, nothing to check yet') : t('sync, scrub failed')}
                    </span>
                  )}
                  {h.array_errors && <Badge tone="bad">{t('errors in the array')}</Badge>}
                </button>
                {isOpen && (
                  <div className="mt-2 space-y-1 pl-1 text-slate-400">
                    {details.length === 0 && <p>{t('Nothing special.')}</p>}
                    {details.map((d, i) => (
                      <p key={i} className="break-words">{d}</p>
                    ))}
                    {h.unscrubbed_pct !== undefined && <p>{t('Not scrubbed yet: {pct}% of the array.', { pct: h.unscrubbed_pct })}</p>}
                    {!!h.defers && <p>{t('Postponed because of load: {n}×.', { n: h.defers })}</p>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {data.history.length > HISTORY_SHORT && (
        <button type="button" className="mt-2 text-xs text-cyan-400 hover:text-cyan-300" onClick={() => setShowAll(!showAll)}>
          {showAll ? t('Show less') : t('Show full history ({n})', { n: data.history.length })}
        </button>
      )}
    </div>
  );
}
