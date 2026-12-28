// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import Link from 'next/link';
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Camera, ChevronRight, File as FileIcon, Folder, Link2, Loader2, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import { AdminChannelGate } from '@/components/AdminChannelGate';
import { ConfirmActionPanel } from '@/components/ConfirmActionPanel';
import { ExtraPoolSnapshotsTab } from '@/components/ExtraPools';
import { OperationProgress } from '@/components/OperationProgress';
import { TabDef, Tabs } from '@/components/Tabs';
import { XfsNote } from '@/components/XfsNote';
import { useConfirmAction } from '@/hooks/useConfirmAction';
import { useOperation } from '@/hooks/useOperation';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { announceOperation } from '@/lib/events';
import { formatBytes } from '@/lib/format';
import { L, locale, t, tp } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';
import type { SnapshotBrowseResponse, SnapshotConfig, SnapshotDeleteManyResponse, SnapshotDeleteResponse, SnapshotEntry, SnapshotPoolInfo, SnapshotSet, SnapshotUnitResponse } from '@/lib/types';
import { Help } from '@/components/Help';

function errMsg(e: unknown): string {
  if (e instanceof ApiError) return e.detail || e.code;
  return e instanceof Error ? e.message : t('Unknown error');
}

const btn = 'rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 transition hover:border-cyan-500 hover:text-cyan-400 disabled:opacity-40';
const card = 'rounded-2xl border border-slate-800 bg-slate-900/50 p-5';
const input = 'w-20 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-slate-200 focus:border-cyan-500 focus:outline-none';

/** The numbers of snapshots per day on offer, and the hours at which they are made (the same rule as the backend: snapshots.PerDayHours). */
const PER_DAY = [1, 2, 3, 4, 6, 8, 12, 24];
function perDayHours(n: number): number[] {
  if (n === 2) return [6, 18];
  return Array.from({ length: n }, (_, i) => i * (24 / n));
}
function perDayLabel(n: number): string {
  if (n === 24) return t('Every hour');
  const times = perDayHours(n).map((h) => `${String(h).padStart(2, '0')}:00`).join(', ');
  return t('{n} per day ({times})', { n, times });
}

function fmtTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' });
}

function fmtUnix(s: number): string {
  return new Date(s * 1000).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' });
}

function Notice({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <p className={`rounded-lg border px-4 py-2 text-sm ${ok ? 'border-emerald-900/50 bg-emerald-950/20 text-emerald-300' : 'border-red-900/50 bg-red-950/20 text-red-300'}`}>
      {children}
    </p>
  );
}

// ── schema en bewaarbeleid ──────────────────────────────────────────────

/** In plain words how far back the policy reaches: the longest of the counts, cut off by the maximum age. */
function horizonText(p: SnapshotConfig['policy']): string {
  const countDays = Math.max(Math.ceil(p.hourly / 24), p.daily, p.weekly * 7, p.monthly * 31);
  const days = p.max_age_days > 0 ? Math.min(countDays, p.max_age_days) : countDays;
  const lead = tp('With this policy you can go back about {n} day', 'With this policy you can go back about {n} days', days, { n: days });
  if (p.max_age_days > 0 && p.max_age_days < countDays) return t('{lead}: the maximum age takes precedence over the counts. The newest automatic snapshot always stays.', { lead });
  if (p.max_age_days > 0) return t('{lead}. The maximum age ({n} days) only kicks in when the counts reach further.', { lead, n: p.max_age_days });
  return t('{lead}. Without a maximum age only the counts decide how long snapshots stay.', { lead });
}

function PolicyCard({ config, defaults, pools, onSaved }: { config: SnapshotConfig; defaults: SnapshotConfig; pools: SnapshotPoolInfo[]; onSaved: () => void }) {
  const [draft, setDraft] = useState<SnapshotConfig>(config);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(config);

  // Update the form values when the server reports a new state (after saving).
  useEffect(() => setDraft(config), [config]);

  const num = (v: string) => Math.max(0, Math.min(1000, Number.parseInt(v, 10) || 0));
  type CountKey = 'hourly' | 'daily' | 'weekly' | 'monthly';
  const setP = (k: CountKey, v: string) => setDraft({ ...draft, policy: { ...draft.policy, [k]: num(v) } });
  const allZero = draft.policy.hourly + draft.policy.daily + draft.policy.weekly + draft.policy.monthly === 0;
  // Rules that reach back further than the maximum age: the age wins, so they keep less than their number says.
  const cutRules: string[] = [];
  if (draft.policy.max_age_days > 0) {
    const pl = draft.policy;
    if (pl.hourly > 0 && Math.ceil(pl.hourly / 24) > pl.max_age_days) cutRules.push(t('hours'));
    if (pl.daily > pl.max_age_days) cutRules.push(t('days'));
    if (pl.weekly * 7 > pl.max_age_days) cutRules.push(t('weeks'));
    if (pl.monthly * 31 > pl.max_age_days) cutRules.push(t('months'));
  }

  async function save() {
    setBusy(true);
    setNotice(null);
    try {
      await api.saveSnapshotConfig(draft);
      setNotice({ ok: true, text: t('Saved.') });
      onSaved();
    } catch (e) {
      setNotice({ ok: false, text: errMsg(e) });
    } finally {
      setBusy(false);
    }
  }

  // Each field is a sentence with its unit: "24" next to "Per hour" read as 24 snapshots per hour, while it is the number of periods kept.
  const fields: [CountKey, string][] = [
    ['hourly', L('Keep the newest snapshot of each of the last {n} hours')],
    ['daily', L('Keep the newest snapshot of each of the last {n} days')],
    ['weekly', L('Keep the newest snapshot of each of the last {n} weeks')],
    ['monthly', L('Keep the newest snapshot of each of the last {n} months')],
  ];

  return (
    <div className={card}>
      <h2 className="mb-1 text-sm font-medium text-slate-200">{t('Schedule and retention policy')}</h2>
      <Help className="mb-4 text-xs text-slate-500">
        {tx('At the times set below a read-only snapshot is made of the pools ticked below (the main pool: all data disks and the cache; an extra pool: the whole pool). Of each period (hour, day, week, month) the newest is kept, as many as stated below. With a maximum age you also delete everything older than that number of days. Manual snapshots stay until you delete them yourself, unless you turn that on at the maximum age. For SMB shares the automatic snapshots appear in Windows Explorer under {path}, so users can retrieve a file themselves. Manual snapshots are not in there.', { path: <em>{t('Properties > Previous Versions')}</em> })}
      </Help>
      <label className="mb-4 flex items-center gap-2 text-sm text-slate-300">
        <input type="checkbox" checked={draft.enabled} onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })} />
        {t('Automatic snapshots on')}
      </label>
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-slate-300">
        <label htmlFor="snap-per-day">{t('Snapshots per day')}</label>
        <select
          id="snap-per-day"
          className={input.replace('w-20 ', '')}
          value={draft.per_day ?? 24}
          disabled={!draft.enabled}
          onChange={(e) => setDraft({ ...draft, per_day: Number(e.target.value) })}
        >
          {PER_DAY.map((n) => (
            <option key={n} value={n}>{perDayLabel(n)}</option>
          ))}
        </select>
        <span className="text-xs text-slate-500">{t('Local time of the NAS. A change applies at once.')}</span>
      </div>
      {pools.length > 0 && (
        <fieldset className="mb-4">
          <legend className="text-xs font-medium text-slate-400">{t('Which pools get an automatic snapshot?')}</legend>
          <div className="mt-1.5 space-y-1">
            {pools.map((p) => (
              <label key={p.key} className="flex items-center gap-2 text-sm text-slate-300">
                <input
                  type="checkbox"
                  checked={!draft.excluded_pools.includes(p.key)}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      excluded_pools: e.target.checked ? draft.excluded_pools.filter((k) => k !== p.key) : [...draft.excluded_pools, p.key],
                    })
                  }
                />
                {p.label}
              </label>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            {t('A pool without a tick gets no new automatic snapshots. Its existing automatic snapshots are still cleaned up by the rules below, and you can always make a snapshot by hand. A new extra pool takes part by default.')}
          </p>
        </fieldset>
      )}
      <div className="space-y-2">
        {fields.map(([k, label]) => (
          <label key={k} className="flex flex-wrap items-center gap-2 text-sm text-slate-300">
            {/* i18n-dynamic */}
            {tx(label, { n: <input type="number" min={0} max={1000} className={input} value={draft.policy[k]} onChange={(e) => setP(k, e.target.value)} /> })}
          </label>
        ))}
        <p className="text-xs text-slate-500">{t('A snapshot stays as long as at least one of these rules keeps it. The count is of hours, days, weeks or months in which a snapshot was made, so a NAS that was off for a day reaches back a bit further.')}</p>
        <label
          className="flex flex-wrap items-center gap-2 text-sm text-slate-300"
          title={t('Automatic snapshots older than this number of days are always deleted, even if the count above would still keep them. 0 = off.')}
        >
          {tx('Delete everything older than {n} days (0 = no limit; this goes above the rules above)', {
            n: (
              <input
                type="number"
                min={0}
                max={3650}
                className={input}
                value={draft.policy.max_age_days}
                onChange={(e) => setDraft({ ...draft, policy: { ...draft.policy, max_age_days: Math.max(0, Math.min(3650, Number.parseInt(e.target.value, 10) || 0)) } })}
              />
            ),
          })}
        </label>
        <label className="flex flex-wrap items-center gap-2 text-sm text-slate-300">
          {tx('Skip a disk with less than {n} % free space', {
            n: (
              <input
                type="number"
                min={1}
                max={50}
                className={input}
                value={draft.min_free_pct}
                onChange={(e) => setDraft({ ...draft, min_free_pct: Math.max(0, Math.min(50, Number.parseInt(e.target.value, 10) || 0)) })}
              />
            ),
          })}
        </label>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button onClick={save} disabled={busy || !dirty || allZero || draft.min_free_pct < 1} className={btn}>
          {busy ? t('Saving…') : t('Save')}
        </button>
        <button onClick={() => setDraft({ ...defaults, enabled: draft.enabled, excluded_pools: draft.excluded_pools })} className={btn}>
          {t('Defaults')}
        </button>
      </div>
      {allZero && <p className="mt-2 text-xs text-amber-400">{t('At least one period must be above 0, otherwise nothing remains.')}</p>}
      {draft.policy.max_age_days > 0 && (
        <label className="mt-3 flex items-center gap-2 text-xs text-slate-300">
          <input type="checkbox" checked={draft.policy.age_includes_manual} onChange={(e) => setDraft({ ...draft, policy: { ...draft.policy, age_includes_manual: e.target.checked } })} />
          {t('Also delete manual snapshots older than this limit')}
        </label>
      )}
      <p className="mt-2 text-xs text-slate-400">{horizonText(draft.policy)}</p>
      {cutRules.length > 0 && (
        <p className="mt-2 text-xs text-amber-400">
          {t('The maximum age of {n} days is shorter than what these rules reach back: {rules}. They keep nothing older than that.', { n: draft.policy.max_age_days, rules: cutRules.join(', ') })}
        </p>
      )}
      <Help className="mt-2 text-xs text-slate-500">
        {t('A disk with less free space than this percentage is skipped: a snapshot holds on to deleted files and must never let a disk fill up.')}
      </Help>
      {notice && <div className="mt-3"><Notice ok={notice.ok}>{notice.text}</Notice></div>}
    </div>
  );
}

// ── removing (with confirmation) ────────────────────────────────────────

function DeleteSet({ set, onDone, onCancel }: { set: SnapshotSet; onDone: () => void; onCancel: () => void }) {
  const del = useConfirmAction<SnapshotDeleteResponse>((dry, tok) => api.deleteSnapshot(set.name, dry, tok));
  useEffect(() => {
    void del.preview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <ConfirmActionPanel
      state={del.state}
      onConfirm={(p) => {
        void del.confirm(p).then(onDone);
      }}
      onReset={() => {
        del.reset();
        onCancel();
      }}
      confirmButtonLabel={t('Delete snapshot')}
      renderResult={() => <p className="text-sm text-slate-300">{t('Snapshot {name} has been deleted.', { name: set.name })}</p>}
    />
  );
}

// ── removing several at once (with one confirmation) ──────────────────

function DeleteMany({ names, onDone, onCancel }: { names: string[]; onDone: () => void; onCancel: () => void }) {
  const del = useConfirmAction<SnapshotDeleteManyResponse>((dry, tok) => api.deleteSnapshots(names, dry, tok));
  useEffect(() => {
    void del.preview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <ConfirmActionPanel
      state={del.state}
      onConfirm={(p) => {
        void del.confirm(p).then(onDone);
      }}
      onReset={() => {
        del.reset();
        onCancel();
      }}
      confirmButtonLabel={t('Delete {n} snapshots', { n: names.length })}
      renderResult={(r) => (
        <div className="space-y-1 text-sm text-slate-300">
          <p>{t('{n} snapshot(s) deleted.', { n: r.deleted.length })}</p>
          {r.failed.length > 0 && (
            <div className="text-red-300">
              <p>{t('{n} could not be deleted:', { n: r.failed.length })}</p>
              <ul className="list-inside list-disc text-xs">
                {r.failed.map((f) => (
                  <li key={f.name}>{f.name}: {f.error}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    />
  );
}

// ── restoring: browsing a snapshot ──────────────────────────────────────

function OverwriteRestore({ name, path, onCancel }: { name: string; path: string; onCancel: () => void }) {
  const r = useConfirmAction<SnapshotUnitResponse>((dry, tok) => api.restoreSnapshotOverwrite(name, path, dry, tok));
  useEffect(() => {
    void r.preview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <ConfirmActionPanel
      state={r.state}
      onConfirm={r.confirm}
      onReset={() => {
        r.reset();
        onCancel();
      }}
      confirmButtonLabel={t('Overwrite file')}
      renderResult={(res) => <OperationProgress unitName={res.unit_name} />}
    />
  );
}

function Browser({ set, onClose }: { set: SnapshotSet; onClose: () => void }) {
  const [path, setPath] = useState('');
  const [data, setData] = useState<SnapshotBrowseResponse | null>(null);
  const [entries, setEntries] = useState<SnapshotEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unit, setUnit] = useState<{ unit: string; label: string } | null>(null);
  const [overwrite, setOverwrite] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(
    async (p: string, offset: number) => {
      setLoading(true);
      setError(null);
      try {
        const res = await api.browseSnapshot(set.name, p, offset);
        setData(res);
        setEntries((prev) => (offset === 0 ? res.entries : [...prev, ...res.entries]));
      } catch (e) {
        setError(errMsg(e));
      } finally {
        setLoading(false);
      }
    },
    [set.name],
  );

  useEffect(() => {
    setPath('');
    setEntries([]);
    setUnit(null);
    setOverwrite(null);
    void load('', 0);
  }, [set.name, load]);

  function go(p: string) {
    setPath(p);
    setEntries([]);
    setOverwrite(null);
    void load(p, 0);
  }

  // opened under its row: bring it into view when that row is near the bottom of the screen
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, []);

  const join = (n: string) => (path ? `${path}/${n}` : n);
  const crumbs = path ? path.split('/') : [];

  async function copyBack(e: SnapshotEntry) {
    const target = join(e.name);
    if (!window.confirm(t('Restore "{target}" as a copy from this snapshot? The original is not touched.', { target }))) return;
    setBusy(target);
    setError(null);
    setOverwrite(null);
    try {
      const r = await api.restoreSnapshotCopy(set.name, target);
      setUnit({ unit: r.unit_name, label: target });
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(null);
    }
  }

  const progress = unit && (
    <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3">
      <p className="mb-2 text-xs text-slate-400">{tx('Restoring {label}', { label: <code>{unit.label}</code> })}</p>
      <OperationProgress key={unit.unit} unitName={unit.unit} onClose={() => setUnit(null)} autoCloseMs={10000} />
    </div>
  );

  return (
    <div ref={box} className="rounded-xl border border-cyan-900/50 bg-slate-950/40 p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-medium text-slate-200">{t('Restore from {time}', { time: fmtTime(set.time) })}</h2>
          <p className="mt-1 text-xs text-slate-500">
            {tx('This is what the pool looked like at that moment. “As copy” puts the file back next to the original with {suffix} after the name and overwrites nothing.', { suffix: <code>.restored-…</code> })}
          </p>
        </div>
        <button onClick={onClose} className={btn}>{t('Close')}</button>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-1 text-sm">
        <button onClick={() => go('')} className="text-cyan-400 hover:underline">{t('pool')}</button>
        {crumbs.map((c, i) => (
          <span key={i} className="flex items-center gap-1">
            <ChevronRight size={13} className="text-slate-600" />
            <button onClick={() => go(crumbs.slice(0, i + 1).join('/'))} className="text-cyan-400 hover:underline">{c}</button>
          </span>
        ))}
      </div>

      {error && <div className="mb-3"><Notice ok={false}>{error}</Notice></div>}
      {unit && !entries.some((e) => join(e.name) === unit.label) && <div className="mb-3">{progress}</div>}

      {loading && entries.length === 0 && (
        <div className="flex items-center gap-2 text-sm text-cyan-400"><Loader2 size={15} className="animate-spin" /> {t('Loading…')}</div>
      )}
      {data && !loading && entries.length === 0 && !error && <p className="text-sm text-slate-500">{t('This folder is empty.')}</p>}

      {entries.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-slate-500">
              <tr>
                <th className="py-1.5 pr-3 font-normal">{t('Name')}</th>
                <th className="py-1.5 pr-3 font-normal">{t('Size')}</th>
                <th className="py-1.5 pr-3 font-normal">{t('Modified')}</th>
                <th className="py-1.5 pr-3 font-normal">{t('Disks')}</th>
                <th className="py-1.5 font-normal" />
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => {
                const target = join(e.name);
                return (
                  <Fragment key={e.name}>
                  <tr className="border-t border-slate-800/70">
                    <td className="py-2 pr-3">
                      {e.type === 'dir' ? (
                        <button onClick={() => go(target)} className="flex items-center gap-2 text-slate-200 hover:text-cyan-400">
                          <Folder size={15} className="text-cyan-500" /> {e.name}
                        </button>
                      ) : (
                        <span className="flex items-center gap-2 text-slate-300">
                          {e.type === 'symlink' ? <Link2 size={15} className="text-slate-500" /> : <FileIcon size={15} className="text-slate-500" />}
                          {e.name}
                        </span>
                      )}
                    </td>
                    <td className="py-2 pr-3 text-slate-400">{e.type === 'file' ? formatBytes(e.size) : '—'}</td>
                    <td className="py-2 pr-3 text-slate-400">{fmtUnix(e.mtime)}</td>
                    <td className="py-2 pr-3 text-xs text-slate-500">{e.disks.join(', ')}</td>
                    <td className="space-x-2 py-2 text-right">
                      {e.type !== 'other' && (
                        <button onClick={() => copyBack(e)} disabled={busy === target} className={btn}>
                          <RotateCcw size={12} className="mr-1 inline" />
                          {t('As copy')}
                        </button>
                      )}
                      {e.type === 'file' && (
                        <button onClick={() => setOverwrite(target)} className={`${btn} hover:border-amber-500 hover:text-amber-400`}>
                          {t('Overwrite')}
                        </button>
                      )}
                    </td>
                  </tr>
                  {(overwrite === target || unit?.label === target) && (
                    <tr>
                      <td colSpan={5} className="pb-3">
                        {unit?.label === target && progress}
                        {overwrite === target && (
                          <div className="mt-1">
                            <p className="text-xs text-slate-400">{tx('Overwriting {path}:', { path: <code>{overwrite}</code> })}</p>
                            <OverwriteRestore key={overwrite} name={set.name} path={overwrite} onCancel={() => setOverwrite(null)} />
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {data && entries.length < data.total && (
        <button onClick={() => load(path, entries.length)} disabled={loading} className={`${btn} mt-3`}>
          {loading ? t('Loading…') : t('Load more ({n} of {total})', { n: entries.length, total: data.total })}
        </button>
      )}
    </div>
  );
}

// ── pagina ──────────────────────────────────────────────────────────────

/** Follows an operation without showing anything: the task list in the header shows it. Calls onDone when it has finished. */
function WatchOperation({ unit, onDone }: { unit: string; onDone: () => void }) {
  useOperation(unit, onDone);
  return null;
}

export default function SnapshotsPage() {
  const { data, loading, error, refresh } = usePolling(api.getSnapshots, 15_000, []);
  const [selected, setSelected] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [bulkNames, setBulkNames] = useState<string[] | null>(null);
  const [now, setNow] = useState<{ unit: string } | null>(null);
  const [nowBusy, setNowBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [pickedPool, setPickedPool] = useState('');

  // One tab per pool that has snapshots: the main pool and each extra pool. With only one pool there is nothing to choose.
  const pools = data?.pools ?? [];
  const poolTabs: TabDef[] = pools.map((p) => ({ id: p.kind === 'main' ? '_main' : p.key, label: p.kind === 'main' ? t('Main pool') : p.key }));
  const poolTab = poolTabs.some((x) => x.id === pickedPool) ? pickedPool : poolTabs[0]?.id ?? '';
  const choosePool = (id: string) => {
    setPickedPool(id);
    try {
      window.history.replaceState(null, '', `#${id}`);
    } catch {
      /* only the deep link is lost */
    }
  };
  // A link such as /snapshots/#docker opens that pool's tab, once the list of pools is there.
  const poolIds = poolTabs.map((x) => x.id).join(',');
  useEffect(() => {
    const h = window.location.hash.replace('#', '');
    if (h && poolIds.split(',').includes(h)) setPickedPool(h);
  }, [poolIds]);

  async function makeNow() {
    setNowBusy(true);
    setNotice(null);
    try {
      const r = await api.snapshotNow(true);
      setNow({ unit: r.unit_name });
      announceOperation(r.unit_name); // the task list in the header shows the progress and says when it is done
    } catch (e) {
      setNotice({ ok: false, text: errMsg(e) });
    } finally {
      setNowBusy(false);
    }
  }

  const last = data?.last;
  // The selection only holds sets that still exist (the list refreshes by itself, and a deleted one is gone).
  const sets = data?.sets ?? [];
  const pickedNames = sets.filter((x) => picked.includes(x.name)).map((x) => x.name);
  const allPicked = sets.length > 0 && pickedNames.length === sets.length;
  const toggle = (name: string) => setPicked((p) => (p.includes(name) ? p.filter((n) => n !== name) : [...p, name]));

  return (
    <AdminChannelGate>
      <div className="space-y-6">
        <div className="flex items-start justify-between gap-4">
          <Help className="text-sm text-slate-500">
            {tx('Snapshots keep how your files used to look, so you can get back something you deleted or overwrote by accident. They are on the same disks as your data: they protect against human error, {not} against a failed disk (that is what SnapRAID does) and not against fire or theft (that is what an off-site backup does).', { not: <strong>{t('not')}</strong> })}
          </Help>
          <div className="flex shrink-0 gap-2">
            <button onClick={refresh} className={`${btn} flex items-center gap-1.5`}>
              <RefreshCw size={13} /> {t('Refresh')}
            </button>
            <button onClick={makeNow} disabled={nowBusy || !!now || !data || pools.length === 0} className={`${btn} flex items-center gap-1.5`}>
              <Camera size={13} /> {nowBusy || now ? t('Working…') : t('Take a snapshot now')}
            </button>
          </div>
        </div>

        {loading && !data && (
          <div className="flex items-center gap-2 text-sm text-cyan-400"><Loader2 size={15} className="animate-spin" /> {t('Loading…')}</div>
        )}
        {error && !data && (
          <div className="rounded-lg border border-red-900/50 bg-red-950/20 p-4 text-sm text-red-300">
            <p>{t('Cannot fetch the snapshots: {message}', { message: error.message })}</p>
            {/totp/i.test(error.message) && (
              <p className="mt-2">
                {tx('Admin functions require two-step verification. {link}.', { link: <Link href="/settings/" className="text-cyan-400 underline">{t('Turn on 2FA in Settings')}</Link> })}
              </p>
            )}
          </div>
        )}
        <XfsNote />
        {notice && <Notice ok={notice.ok}>{notice.text}</Notice>}
        {now && <WatchOperation key={now.unit} unit={now.unit} onDone={() => { setNow(null); void refresh(); }} />}

        {data && pools.length === 0 && (
          <div className="rounded-lg border border-amber-900/50 bg-amber-950/20 p-4 text-sm text-amber-300">
            {t('There are no Btrfs disks in the pool, so there is nothing to snapshot.')}
          </div>
        )}

        {data && (
          <>
            {last && (
              <div className={`${card} text-sm`}>
                <p className="text-slate-300">
                  {tx('Last action: {action} on {time} —', { action: <span className="text-slate-100">{last.action}</span>, time: fmtTime(last.time) })}{' '}
                  <span className={!last.ok ? 'text-red-400' : last.partial ? 'text-amber-400' : 'text-emerald-400'}>
                    {!last.ok ? t('failed') : last.partial ? t('incomplete') : t('succeeded')}
                  </span>
                </p>
                {last.message && <p className="mt-1 text-xs text-slate-500">{last.message}</p>}
                {(last.pruned?.length ?? 0) > 0 && <p className="mt-1 text-xs text-slate-500">{t('Cleaned up: {n} old snapshot(s).', { n: last.pruned!.length })}</p>}
              </div>
            )}

            <PolicyCard config={data.config} defaults={data.defaults} pools={data.pools ?? []} onSaved={refresh} />

            {poolTabs.length > 1 && <Tabs tabs={poolTabs} active={poolTab} onChange={choosePool} />}
            {poolTab !== '' && poolTab !== '_main' && <ExtraPoolSnapshotsTab key={poolTab} name={poolTab} />}

            {poolTab === '_main' && (
            <div className={card}>
              <h2 className="mb-3 text-sm font-medium text-slate-200">{t('Snapshots')} ({data.sets.length})</h2>
              {data.sets.length > 0 && (
                <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <button className={btn} onClick={() => setPicked(allPicked ? [] : sets.map((x) => x.name))}>{allPicked ? t('Clear selection') : t('Select all')}</button>
                  <button className={btn} onClick={() => setPicked(sets.filter((x) => !x.manual).map((x) => x.name))}>{t('Select all automatic')}</button>
                  {pickedNames.length > 0 && (
                    <>
                      <span>{t('{n} selected', { n: pickedNames.length })}</span>
                      <button
                        className={`${btn} hover:border-red-500 hover:text-red-400`}
                        onClick={() => { setBulkNames(pickedNames); setSelected(null); setDeleting(null); }}
                      >
                        <Trash2 size={12} className="mr-1 inline" />
                        {t('Remove selected')}
                      </button>
                    </>
                  )}
                </div>
              )}
              {bulkNames && (
                <div className="mb-3">
                  <DeleteMany names={bulkNames} onCancel={() => setBulkNames(null)} onDone={() => { void refresh(); }} />
                </div>
              )}
              {data.sets.length === 0 ? (
                <p className="text-sm text-slate-500">{t('No snapshots yet. The first appears within an hour, or make one now.')}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="text-xs text-slate-500">
                      <tr>
                        <th className="w-8 py-1.5 pr-2 font-normal">
                          <input type="checkbox" aria-label={t('Select all')} checked={allPicked} onChange={() => setPicked(allPicked ? [] : sets.map((x) => x.name))} />
                        </th>
                        <th className="py-1.5 pr-3 font-normal">{t('Moment')}</th>
                        <th className="py-1.5 pr-3 font-normal">{t('Kind')}</th>
                        <th className="py-1.5 pr-3 font-normal">{t('Disks')}</th>
                        <th className="py-1.5 font-normal" />
                      </tr>
                    </thead>
                    <tbody>
                      {data.sets.map((s) => (
                        <Fragment key={s.name}>
                        <tr className={`border-t border-slate-800/70 ${selected === s.name ? 'bg-slate-800/30' : ''}`}>
                          <td className="w-8 py-2 pr-2">
                            <input type="checkbox" aria-label={t('Select snapshot {name}', { name: fmtTime(s.time) })} checked={pickedNames.includes(s.name)} onChange={() => toggle(s.name)} />
                          </td>
                          <td className="py-2 pr-3 text-slate-200">{fmtTime(s.time)}</td>
                          <td className="py-2 pr-3">
                            <span className={`rounded-full px-2.5 py-0.5 text-xs ring-1 ${s.manual ? 'bg-cyan-500/10 text-cyan-400 ring-cyan-500/20' : 'bg-slate-800 text-slate-400 ring-slate-700'}`}>
                              {s.manual ? t('manual') : s.update ? t('app update') : t('automatic')}
                            </span>
                          </td>
                          <td className="py-2 pr-3 text-xs text-slate-400">
                            {s.disks.join(', ')}
                            {s.partial && (
                              <span className="ml-2 inline-flex items-center gap-1 text-amber-400" title={t('Not present on all disks')}>
                                <AlertTriangle size={12} /> {t('incomplete')}
                              </span>
                            )}
                          </td>
                          <td className="space-x-2 py-2 text-right">
                            <button onClick={() => { setSelected(selected === s.name ? null : s.name); setDeleting(null); }} aria-expanded={selected === s.name} className={btn}>{t('Browse / restore')}</button>
                            <button onClick={() => { setDeleting(s.name); setSelected(null); }} className={`${btn} hover:border-red-500 hover:text-red-400`}>
                              <Trash2 size={12} className="mr-1 inline" />
                              {t('Remove')}
                            </button>
                          </td>
                        </tr>
                        {(selected === s.name || deleting === s.name) && (
                          <tr>
                            <td colSpan={5} className="pb-4">
                              {selected === s.name && <Browser set={s} onClose={() => setSelected(null)} />}
                              {deleting === s.name && <DeleteSet set={s} onCancel={() => setDeleting(null)} onDone={refresh} />}
                            </td>
                          </tr>
                        )}
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            )}
          </>
        )}
      </div>
    </AdminChannelGate>
  );
}
