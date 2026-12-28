// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { DiskArea, DiskLink } from '@/components/DiskPanel';
import { useEffect, useMemo, useState } from 'react';
import { HardDrive } from 'lucide-react';
import { ConfirmActionPanel } from '@/components/ConfirmActionPanel';
import { Help } from '@/components/Help';
import { canWipe, WipeDisks } from '@/components/WipeDisks';
import { useConfirmAction } from '@/hooks/useConfirmAction';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { formatBytes, formatPercent } from '@/lib/format';
import { L, locale, t, tp } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';
import { SnapshotDeleteManyResponse, ExtraPoolSnapshotResponse, ExtraSnapshot, ExtraSnapshotBrowse, DiskHealthLevel, DiskMemberHealth, ExtraPoolCreateResponse, ExtraPoolDegradedResponse, ExtraPoolDeleteResponse, ExtraPoolInfo, ExtraPoolMemberResponse, ExtraProfileInfo, PoolCandidate } from '@/lib/types';

const PROFILE_TEXT: Record<string, string> = {
  raid1: L('Every block on 2 disks; 1 disk may fail. The best choice from 2 disks, also of different sizes.'),
  raid1c3: L('Every block on 3 disks; 2 disks may fail at the same time.'),
  raid1c4: L('Every block on 4 disks; 3 disks may fail at the same time.'),
  raid10: L('Speed (striping) over mirrored pairs; 1 disk may fail. For fast SSDs from 4 disks.'),
  single: L('All disks together as one space, without a copy. If one disk fails, the files on it are gone.'),
};

const NAME_RE = /^[a-z][a-z0-9]{0,15}$/;
const RESERVED = ['storage', 'pools', 'boot', 'root', 'system', 'swap', 'tmp', 'mnt'];

const NAME_FIRST = () => t('Give the pool a name.');

function nameProblem(name: string): string {
  if (name === '') return '';
  if (!NAME_RE.test(name)) return t('Use 1 to 16 lowercase letters and digits, starting with a letter (no hyphen or space).');
  if (RESERVED.includes(name) || /^(disk|parity|cache)/.test(name)) return t('This name is reserved for the main pool.');
  return '';
}

function profileLabel(p: ExtraProfileInfo): string {
  const label = p.name === 'single' ? t('Single (no redundancy)') : p.name.toUpperCase();
  return tp('{label} — from {n} disk', '{label} — from {n} disks', p.min_disks, { label, n: p.min_disks });
}

function CreateExtraPoolCard({ profiles, candidates, existing, onDone }: { profiles: ExtraProfileInfo[]; candidates: PoolCandidate[]; existing: string[]; onDone: () => void }) {
  // Disks with an existing filesystem are not selectable: they are wiped first (WipeDisks).
  const usable = useMemo(() => candidates.filter((c) => c.eligible && c.warnings.length === 0), [candidates]);
  const blocked = candidates.filter((c) => !usable.includes(c));
  const [name, setName] = useState('');
  const [profile, setProfile] = useState('raid1');
  const [picked, setPicked] = useState<string[]>([]);
  const chosen = usable.filter((c) => picked.includes(c.device));
  const prof = profiles.find((p) => p.name === profile);

  const errs: string[] = [];
  const np = nameProblem(name);
  if (np) errs.push(np);
  if (name !== '' && existing.includes(name)) errs.push(t('An extra pool with this name already exists.'));
  if (prof && chosen.length < prof.min_disks) errs.push(t('Profile {profile} needs at least {min} disks; you chose {n}.', { profile, min: prof.min_disks, n: chosen.length }));
  if (name === '') errs.push(NAME_FIRST());

  const disks = chosen.map((c) => ({ device: c.device, serial: c.serial, size_bytes: c.size_bytes }));
  const { state, preview, confirm, reset } = useConfirmAction<ExtraPoolCreateResponse>((dryRun, token) => api.createExtraPool(name, profile, disks, dryRun, token));
  const locked = state.kind !== 'idle' && state.kind !== 'error';

  return (
    <div className="rounded-2xl border border-cyan-900/50 bg-cyan-950/10 p-5">
      <h2 className="text-sm font-medium text-cyan-300">{t('Create extra Btrfs pool')}</h2>
      <Help className="mt-1 text-xs text-slate-400">
        {tx('A separate pool next to the main pool, for example fast SSDs for VMs and Docker. All chosen disks are wiped and made Btrfs. This pool falls {outside}: there is no parity, only the redundancy of the profile you choose.', { outside: <strong className="text-slate-300">{t('outside SnapRAID')}</strong> })}
      </Help>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-slate-400">
          {t('Name')}
          <input
            value={name}
            disabled={locked}
            onChange={(e) => setName(e.target.value.trim())}
            placeholder={t('e.g. ssd')}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono text-sm text-slate-100 disabled:opacity-50"
          />
          <span className="mt-1 block text-[11px] text-slate-500">{tx('Goes to {path}', { path: <code>/mnt/pools/{name || t('name')}</code> })}</span>
        </label>
        <label className="text-xs text-slate-400">
          {t('Profile')}
          <select
            value={profile}
            disabled={locked}
            onChange={(e) => setProfile(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm text-slate-100 disabled:opacity-50"
          >
            {profiles.map((p) => (
              <option key={p.name} value={p.name}>{profileLabel(p)}</option>
            ))}
          </select>
          {/* i18n-dynamic */}
          <span className="mt-1 block text-[11px] text-slate-500">{PROFILE_TEXT[profile] ? t(PROFILE_TEXT[profile]) : ''}</span>
        </label>
      </div>

      {profile === 'single' && (
        <p className="mt-3 rounded-lg border border-red-900/60 bg-red-950/20 px-3 py-2 text-xs text-red-300">
          {tx('Note: {strong}. If one disk fails, the files that were on it are gone, and SnapRAID does not protect this pool. Only for temporary data.', { strong: <strong>{t('no redundancy')}</strong> })}
        </p>
      )}

      <p className="mt-4 text-xs font-medium text-slate-400">{t('Disks')}</p>
      {usable.length === 0 ? (
        <p className="mt-1 text-sm text-slate-500">{t('No empty disks found. Connect disks and refresh the page.')}</p>
      ) : (
        <div className="mt-1 space-y-1">
          {usable.map((c) => (
            <label key={c.device} className="flex items-center gap-3 rounded-lg border border-slate-800 px-3 py-1.5 text-sm">
              <input
                type="checkbox"
                disabled={locked}
                checked={picked.includes(c.device)}
                onChange={(e) => setPicked(e.target.checked ? [...picked, c.device] : picked.filter((d) => d !== c.device))}
              />
              <span className="font-mono text-xs text-slate-200">{c.device}</span>
              <span className="text-slate-300">{formatBytes(c.size_bytes)}</span>
              <span className="text-xs text-slate-500">{[c.rotational ? 'HDD' : 'SSD', c.model, c.serial && `#${c.serial}`].filter(Boolean).join(' · ')}</span>
            </label>
          ))}
        </div>
      )}
      {blocked.length > 0 && (
        <p className="mt-2 text-xs text-slate-500">
          {t('Not selectable: {list}.', { list: blocked.map((c) => `${c.device}${canWipe(c) ? ` (${t('holds old data, see below')})` : c.reason ? ` (${c.reason})` : ''}`).join(', ') })}
        </p>
      )}
      <WipeDisks candidates={candidates} onDone={onDone} />

      {usable.length > 0 && errs.filter((m) => m !== NAME_FIRST() || chosen.length > 0).map((m) => <p key={m} className="mt-2 text-xs text-amber-400">{m}</p>)}
      {(state.kind === 'idle' || state.kind === 'error') && (
        <button
          disabled={errs.length > 0 || locked}
          onClick={() => void preview()}
          className="mt-4 rounded-lg bg-cyan-500 px-4 py-2 text-sm font-medium text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {t('Show preview')}
        </button>
      )}
      <ConfirmActionPanel
        state={state}
        onConfirm={(p) => void confirm(p).then(onDone)}
        onReset={() => { reset(); onDone(); }}
        confirmButtonLabel={t('Create pool and format')}
        renderResult={(res) => (
          <div className="mt-1 text-emerald-400">
            <p>{tx('The pool {name} has been created and mounted.', { name: <code>{res.name}</code> })}</p>
            <pre className="mt-2 whitespace-pre-wrap text-xs text-slate-500">{res.output}</pre>
          </div>
        )}
      />
    </div>
  );
}

function DeleteExtraPoolCard({ pool, onClose, onDone }: { pool: ExtraPoolInfo; onClose: () => void; onDone: () => void }) {
  const [typed, setTyped] = useState('');
  const [wipe, setWipe] = useState(false);
  const { state, preview, confirm, reset } = useConfirmAction<ExtraPoolDeleteResponse>((dryRun, token) => api.deleteExtraPool(pool.name, typed, wipe, dryRun, token));
  const locked = state.kind !== 'idle' && state.kind !== 'error';
  return (
    <div className="mt-3 rounded-xl border border-red-900/50 bg-red-950/10 p-4">
      <p className="text-sm text-red-300">{tx('Delete extra pool {name}', { name: <code>{pool.name}</code> })}</p>
      <label className="mt-2 flex items-center gap-2 text-xs text-slate-300">
        <input type="checkbox" checked={wipe} disabled={locked} onChange={(e) => setWipe(e.target.checked)} />
        {t('Also wipe the disks. Without this the data stays on the disks (the pool is only forgotten).')}
      </label>
      <label className="mt-2 block text-xs text-slate-400">
        {t('Type the name of the pool to confirm')}
        <input value={typed} disabled={locked} onChange={(e) => setTyped(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono text-sm text-slate-100 disabled:opacity-50" />
      </label>
      {(state.kind === 'idle' || state.kind === 'error') && (
        <div className="mt-3 flex gap-2">
          <button disabled={typed !== pool.name} onClick={() => void preview()} className="rounded-lg bg-red-500 px-3 py-1.5 text-sm font-medium text-slate-950 hover:bg-red-400 disabled:cursor-not-allowed disabled:opacity-40">{t('Show preview')}</button>
          <button onClick={onClose} className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800">{t('Cancel')}</button>
        </div>
      )}
      <ConfirmActionPanel
        state={state}
        onConfirm={(p) => void confirm(p).then(onDone)}
        onReset={() => { reset(); onDone(); onClose(); }}
        confirmButtonLabel={t('Delete pool')}
        renderResult={(res) => <pre className="mt-1 whitespace-pre-wrap text-xs text-emerald-400">{res.output}</pre>}
      />
    </div>
  );
}


const HEALTH_CLASS: Record<DiskHealthLevel, string> = {
  ok: 'bg-emerald-500/10 text-emerald-400',
  warn: 'bg-amber-500/10 text-amber-400',
  critical: 'bg-red-500/10 text-red-400',
  unknown: 'bg-slate-800 text-slate-500',
};
const HEALTH_LABEL: Record<DiskHealthLevel, string> = { ok: L('Healthy'), warn: L('Attention'), critical: L('Critical'), unknown: L('SMART unknown') };

type MemberMode = { kind: 'add' } | { kind: 'replace'; devid: string } | { kind: 'remove'; devid: string } | { kind: 'repair' } | { kind: 'degraded' } | null;

const ACTION_TEXT = {
  add: { title: L('Add disk'), button: L('Add disk and convert'), needsDisk: true },
  replace: { title: L('Replace disk'), button: L('Replace disk'), needsDisk: true },
  remove: { title: L('Remove disk'), button: L('Take disk out of the pool'), needsDisk: false },
  repair: { title: L('Repair pool'), button: L('Repair and scrub'), needsDisk: false },
} as const;

/** Adds a disk, replaces or removes one, or repairs the pool: one confirmed operation. */
function MemberActionCard({ pool, mode, candidates, onClose, onDone }: { pool: ExtraPoolInfo; mode: Exclude<MemberMode, null | { kind: 'degraded' }>; candidates: PoolCandidate[]; onClose: () => void; onDone: () => void }) {
  const act = ACTION_TEXT[mode.kind];
  const usable = candidates.filter((c) => c.eligible && c.warnings.length === 0);
  const [dev, setDev] = useState('');
  const c = usable.find((x) => x.device === dev);
  const devid = 'devid' in mode ? mode.devid : '';
  const { state, preview, confirm, reset } = useConfirmAction<ExtraPoolMemberResponse>((dryRun, token) =>
    api.memberExtraPool(pool.name, mode.kind, { device: c?.device, serial: c?.serial, size_bytes: c?.size_bytes, devid }, dryRun, token),
  );
  const locked = state.kind !== 'idle' && state.kind !== 'error';
  return (
    <div className="mt-3 rounded-xl border border-cyan-900/50 bg-cyan-950/10 p-4">
      {/* i18n-dynamic */}
      <p className="text-sm text-cyan-300">{t(act.title)}{devid && ` (devid ${devid})`}</p>
      {act.needsDisk && (
        usable.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">{t('No empty disks available.')}</p>
        ) : (
          <label className="mt-2 block text-xs text-slate-400">
            {t('New disk')}
            <select value={dev} disabled={locked} onChange={(e) => setDev(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm text-slate-100 disabled:opacity-50">
              <option value="">{t('Choose a disk…')}</option>
              {usable.map((x) => <option key={x.device} value={x.device}>{x.device} — {formatBytes(x.size_bytes)} {x.model} {x.serial && `#${x.serial}`}</option>)}
            </select>
          </label>
        )
      )}
      {(state.kind === 'idle' || state.kind === 'error') && (
        <div className="mt-3 flex gap-2">
          <button disabled={act.needsDisk && !c} onClick={() => void preview()} className="rounded-lg bg-cyan-500 px-3 py-1.5 text-sm font-medium text-slate-950 hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40">{t('Show preview')}</button>
          <button onClick={onClose} className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800">{t('Cancel')}</button>
        </div>
      )}
      <ConfirmActionPanel
        state={state}
        onConfirm={(p) => void confirm(p).then(onDone)}
        onReset={() => { reset(); onDone(); onClose(); }}
        // i18n-dynamic
        confirmButtonLabel={t(act.button)}
        renderResult={() => <p className="mt-1 text-emerald-400">{t('The operation has started and runs in the background; the progress is shown at the pool. This can take a long time.')}</p>}
      />
    </div>
  );
}

/** Mounts a pool without the missing disk, so the files are reachable again. */
function DegradedCard({ pool, onClose, onDone }: { pool: ExtraPoolInfo; onClose: () => void; onDone: () => void }) {
  const { state, preview, confirm, reset } = useConfirmAction<ExtraPoolDegradedResponse>((dryRun, token) => api.degradedExtraPool(pool.name, dryRun, token));
  return (
    <div className="mt-3 rounded-xl border border-amber-900/50 bg-amber-950/10 p-4">
      <p className="text-sm text-amber-300">{t('Mount degraded')}</p>
      <p className="mt-1 text-xs text-slate-400">{t('The pool is mounted without the missing disk. Your files are reachable again, with less redundancy than the profile promises.')}</p>
      {(state.kind === 'idle' || state.kind === 'error') && (
        <div className="mt-3 flex gap-2">
          <button onClick={() => void preview()} className="rounded-lg bg-amber-500 px-3 py-1.5 text-sm font-medium text-slate-950 hover:bg-amber-400">{t('Show preview')}</button>
          <button onClick={onClose} className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800">{t('Cancel')}</button>
        </div>
      )}
      <ConfirmActionPanel
        state={state}
        onConfirm={(p) => void confirm(p).then(onDone)}
        onReset={() => { reset(); onDone(); onClose(); }}
        confirmButtonLabel={t('Mount degraded')}
        renderResult={(res) => <p className="mt-1 text-emerald-400">{res.output}</p>}
      />
    </div>
  );
}

function ScrubLine({ pool, onChanged }: { pool: ExtraPoolInfo; onChanged: () => void }) {
  const [msg, setMsg] = useState('');
  const busy = pool.op_unit !== '';
  const running = pool.scrub.status === 'running';
  async function act(a: 'start' | 'cancel') {
    setMsg('');
    try {
      setMsg((await api.scrubExtraPool(pool.name, a)).message);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : t('Failed'));
    }
    onChanged();
  }
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-400">
      <span>
        {t('Scrub:')} {running ? t('running…') : pool.scrub.status === 'never' ? t('never yet') : `${pool.scrub.status}${pool.scrub.started ? ` (${pool.scrub.started})` : ''}`}
        {pool.scrub.summary && ` — ${pool.scrub.summary}`}
      </span>
      {pool.mounted && (running ? (
        <button onClick={() => void act('cancel')} className="rounded-lg border border-slate-700 px-2 py-0.5 text-slate-300 hover:bg-slate-800">{t('Cancel')}</button>
      ) : (
        <button disabled={busy} onClick={() => void act('start')} className="rounded-lg border border-slate-700 px-2 py-0.5 text-slate-300 hover:bg-slate-800 disabled:opacity-40">{t('Start scrub')}</button>
      ))}
      {msg && <span className="text-slate-500">{msg}</span>}
    </div>
  );
}

function PoolHealth({ pool, members, candidates, onChanged }: { pool: ExtraPoolInfo; members: DiskMemberHealth[]; candidates: PoolCandidate[]; onChanged: () => void }) {
  const [mode, setMode] = useState<MemberMode>(null);
  const busy = pool.op_unit !== '';
  const byName = new Map(members.map((m) => [m.device, m]));
  const btn = 'rounded-lg border border-slate-700 px-2 py-0.5 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-40';
  const close = () => setMode(null);
  return (
    <div className="mt-3 border-t border-slate-800 pt-3">
      {pool.degraded && <p className="mb-2 rounded-lg border border-amber-900/60 bg-amber-950/20 px-3 py-2 text-xs text-amber-300">{t('This pool is running degraded. Replace the missing disk and then choose Repair.')}</p>}
      {pool.errors > 0 && <p className="mb-2 rounded-lg border border-amber-900/60 bg-amber-950/20 px-3 py-2 text-xs text-amber-300">{t('Btrfs counted {n} errors on the disks ({list}). Run a scrub and check SMART.', { n: pool.errors, list: Object.entries(pool.counters).filter(([, n]) => n > 0).map(([k, n]) => `${k}: ${n}`).join(', ') })}</p>}
      {busy && <p className="mb-2 text-xs text-cyan-400">{t('An operation is running ({name}). Other actions wait until it is done.', { name: pool.op_unit.replace(/^sharvara-op-/, '').replace(/\.service$/, '') })}</p>}
      <table className="w-full text-xs">
        <tbody>
          {pool.devs.map((d) => {
            const name = d.path.replace('/dev/', '');
            const h = byName.get(name);
            return (
              <DiskArea as="tr" key={d.devid} device={d.missing ? '' : d.path} className="border-t border-slate-800/60 first:border-t-0">
                <td className="py-1 pr-2 font-mono text-slate-400">{`devid ${d.devid}`}</td>
                <td className="py-1 pr-2 font-mono text-slate-200">{d.missing ? t('missing') : <DiskLink device={d.path}>{d.path}</DiskLink>}</td>
                <td className="py-1 pr-2 text-slate-400">{d.size_bytes > 0 ? formatBytes(d.size_bytes) : ''}</td>
                <td className="py-1 pr-2">
                  {d.missing ? <span className="rounded-full bg-red-500/10 px-2 py-0.5 text-red-300">{t('Missing')}</span> : h ? (
                    <span className={`rounded-full px-2 py-0.5 ${HEALTH_CLASS[h.health.level]}`} title={h.health.reasons[0]?.message}>
                      {/* i18n-dynamic */}
                      {h.standby ? t('asleep') : `${t(HEALTH_LABEL[h.health.level])}${h.health.temp_c !== undefined ? ` · ${Math.round(h.health.temp_c)}°C` : ''}`}
                    </span>
                  ) : null}
                </td>
                <td className="py-1 text-right">
                  {pool.mounted && (
                    <span className="inline-flex gap-1">
                      <button disabled={busy} className={btn} onClick={() => setMode({ kind: 'replace', devid: String(d.devid) })}>{t('Replace')}</button>
                      <button disabled={busy} className={btn} onClick={() => setMode({ kind: 'remove', devid: String(d.devid) })}>{t('Remove')}</button>
                    </span>
                  )}
                </td>
              </DiskArea>
            );
          })}
        </tbody>
      </table>
      <ScrubLine pool={pool} onChanged={onChanged} />
      <div className="mt-2 flex flex-wrap gap-2">
        {pool.mounted && <button disabled={busy} className={btn} onClick={() => setMode({ kind: 'add' })}>{t('Add disk')}</button>}
        {pool.mounted && <button disabled={busy} className={btn} onClick={() => setMode({ kind: 'repair' })}>{t('Repair')}</button>}
        {!pool.mounted && pool.redundant && pool.missing > 0 && <button className={btn} onClick={() => setMode({ kind: 'degraded' })}>{t('Mount degraded')}</button>}
      </div>
      {mode && mode.kind === 'degraded' && <DegradedCard pool={pool} onClose={close} onDone={onChanged} />}
      {mode && mode.kind !== 'degraded' && <MemberActionCard key={JSON.stringify(mode)} pool={pool} mode={mode} candidates={candidates} onClose={close} onDone={onChanged} />}
    </div>
  );
}

function DeleteSnapshotLine({ pool, snap, onDone }: { pool: string; snap: ExtraSnapshot; onDone: () => void }) {
  const { state, preview, confirm, reset } = useConfirmAction<ExtraPoolSnapshotResponse>((dryRun, token) => api.deleteExtraSnapshot(pool, snap.name, dryRun, token));
  return (
    <div className="mt-1">
      {(state.kind === 'idle' || state.kind === 'error') && <button onClick={() => void preview()} className="rounded-lg border border-slate-700 px-2 py-0.5 text-xs text-slate-300 hover:bg-slate-800">{t('Remove')}</button>}
      <ConfirmActionPanel state={state} onConfirm={(p) => void confirm(p).then(onDone)} onReset={() => { reset(); onDone(); }} confirmButtonLabel={t('Delete snapshot')} renderResult={(r) => <p className="text-emerald-400">{r.message}</p>} />
    </div>
  );
}

/** Browses a snapshot and restores a file or folder as a copy (overwrites nothing). */
function SnapshotBrowser({ pool, snap, onClose }: { pool: string; snap: ExtraSnapshot; onClose: () => void }) {
  const [path, setPath] = useState('');
  const [data, setData] = useState<ExtraSnapshotBrowse | null>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    let cancelled = false;
    api.browseExtraSnapshot(pool, snap.name, path).then((d) => { if (!cancelled) { setData(d); setErr(''); } }).catch((e) => { if (!cancelled) setErr(e instanceof Error ? e.message : t('Failed')); });
    return () => { cancelled = true; };
  }, [pool, snap.name, path]);
  const up = () => setPath(path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');
  async function restore(name: string) {
    setMsg('');
    try {
      const rel = path ? `${path}/${name}` : name;
      const r = await api.restoreExtraSnapshotCopy(pool, snap.name, rel);
      setMsg(t('{message}: {rel} will appear as a copy next to the original (…restored-<time>).', { message: r.message, rel }));
    } catch (e) {
      setMsg(e instanceof Error ? e.message : t('Failed'));
    }
  }
  return (
    <div className="mt-2 rounded-lg border border-slate-800 bg-slate-950/40 p-3 text-xs">
      <div className="flex items-center justify-between">
        <span className="font-mono text-slate-300">{snap.name} / {path}</span>
        <button onClick={onClose} className="text-slate-500 hover:text-slate-300">{t('Close')}</button>
      </div>
      {err && <p className="mt-1 text-red-300">{err}</p>}
      {path !== '' && <button onClick={up} className="mt-1 text-cyan-400 hover:underline">{t('.. (up)')}</button>}
      <div className="mt-1 space-y-0.5">
        {data?.entries.map((en) => (
          <div key={en.name} className="flex items-center justify-between gap-2">
            {en.type === 'dir' ? (
              <button onClick={() => setPath(path ? `${path}/${en.name}` : en.name)} className="truncate text-left text-cyan-300 hover:underline">{en.name}/</button>
            ) : (
              <span className="truncate text-slate-300">{en.name}</span>
            )}
            <span className="flex shrink-0 items-center gap-2 text-slate-500">
              {en.type === 'file' && formatBytes(en.size)}
              {(en.type === 'file' || en.type === 'dir') && <button onClick={() => void restore(en.name)} className="rounded border border-slate-700 px-1.5 py-0.5 text-slate-300 hover:bg-slate-800">{t('Restore as copy')}</button>}
            </span>
          </div>
        ))}
        {data && data.entries.length === 0 && <p className="text-slate-500">{t('Empty folder.')}</p>}
      </div>
      {msg && <p className="mt-2 text-slate-400">{msg}</p>}
    </div>
  );
}

/** The rows of an extra pool's snapshots: browse, restore as a copy, remove. Used by the pool card and by the Snapshots page. */
function ExtraSnapshotRows({ pool, snaps, refresh, picked, onToggle }: { pool: string; snaps: ExtraSnapshot[]; refresh: () => void; picked?: string[]; onToggle?: (name: string) => void }) {
  const [browsing, setBrowsing] = useState('');
  return (
    <>
      {snaps.length === 0 && <p className="text-slate-500">{t('No snapshots yet.')}</p>}
      {snaps.map((sn) => (
        <div key={sn.name} className="border-t border-slate-800/60 py-1.5 first:border-t-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-slate-200">
              {onToggle && <input type="checkbox" aria-label={t('Select snapshot {name}', { name: new Date(sn.time).toLocaleString(locale()) })} checked={picked?.includes(sn.name) ?? false} onChange={() => onToggle(sn.name)} />}
              <span>{new Date(sn.time).toLocaleString(locale())} {sn.manual && <span className="ml-1 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase text-slate-400">{t('manual')}</span>} {sn.update && <span className="ml-1 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase text-slate-400">{t('app update')}</span>}</span>
            </span>
            <span className="flex gap-1">
              <button onClick={() => setBrowsing(browsing === sn.name ? '' : sn.name)} className="rounded-lg border border-slate-700 px-2 py-0.5 text-slate-300 hover:bg-slate-800">{t('Browse')}</button>
            </span>
          </div>
          {browsing === sn.name && <SnapshotBrowser pool={pool} snap={sn} onClose={() => setBrowsing('')} />}
          <DeleteSnapshotLine pool={pool} snap={sn} onDone={refresh} />
        </div>
      ))}
    </>
  );
}

/** Removes the ticked snapshots of one pool under a single confirmation; one that fails does not stop the rest. */
function DeleteExtraMany({ pool, names, onDone, onCancel }: { pool: string; names: string[]; onDone: () => void; onCancel: () => void }) {
  const del = useConfirmAction<SnapshotDeleteManyResponse>((dry, tok) => api.deleteExtraSnapshots(pool, names, dry, tok));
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

/** One extra pool's snapshots as a tab of the Snapshots page: the same list as on the pool card, always open. */
export function ExtraPoolSnapshotsTab({ name }: { name: string }) {
  const { data, refresh } = usePolling(() => api.listExtraSnapshots(name), 15_000, [name]);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    if (!msg) return;
    const id = window.setTimeout(() => setMsg(''), 6000); // a result line does not stay on the page
    return () => window.clearTimeout(id);
  }, [msg]);
  const [picked, setPicked] = useState<string[]>([]);
  const [bulk, setBulk] = useState<string[] | null>(null);
  const entry = data?.pools[0];
  const snaps = entry?.snapshots ?? [];
  // The selection only holds snapshots that still exist: the list refreshes by itself and a removed one is gone.
  const pickedNames = snaps.filter((x) => picked.includes(x.name)).map((x) => x.name);
  const allPicked = snaps.length > 0 && pickedNames.length === snaps.length;
  const toggle = (n: string) => setPicked((p) => (p.includes(n) ? p.filter((x) => x !== n) : [...p, n]));
  const lineBtn = 'rounded-lg border border-slate-700 px-2 py-0.5 text-xs text-slate-300 hover:bg-slate-800';
  async function create() {
    setMsg('');
    try {
      setMsg((await api.createExtraSnapshot(name)).message);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : t('Failed'));
    }
    refresh();
  }
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-medium text-slate-200">{t('Snapshots')} ({snaps.length})</h2>
        {entry?.mounted && <button onClick={() => void create()} className="rounded-lg border border-slate-700 px-2 py-0.5 text-xs text-slate-300 hover:bg-slate-800">{t('Take a snapshot now')}</button>}
      </div>
      <div className="text-xs">
        <Help className="mb-2 text-[11px] text-slate-500">
          {t('A snapshot of an extra pool is a read-only moment-in-time copy of the whole pool, almost free in space. The schedule and the retention policy above are the same as for the main pool; manual snapshots are never removed automatically.')}
        </Help>
        {entry && !entry.mounted && <p className="mb-1 text-amber-400">{t('The pool is not mounted, so its snapshots cannot be read.')}</p>}
        {msg && <p className="mb-1 text-slate-400">{msg}</p>}
        {snaps.length > 0 && (
          <div className="mb-2 flex flex-wrap items-center gap-2 text-slate-400">
            <button className={lineBtn} onClick={() => setPicked(allPicked ? [] : snaps.map((x) => x.name))}>{allPicked ? t('Clear selection') : t('Select all')}</button>
            <button className={lineBtn} onClick={() => setPicked(snaps.filter((x) => !x.manual).map((x) => x.name))}>{t('Select all automatic')}</button>
            {pickedNames.length > 0 && (
              <>
                <span>{t('{n} selected', { n: pickedNames.length })}</span>
                <button className={`${lineBtn} hover:border-red-500 hover:text-red-400`} onClick={() => setBulk(pickedNames)}>{t('Remove selected')}</button>
              </>
            )}
          </div>
        )}
        {bulk && (
          <div className="mb-2">
            <DeleteExtraMany pool={name} names={bulk} onCancel={() => setBulk(null)} onDone={() => { setPicked([]); refresh(); }} />
          </div>
        )}
        <ExtraSnapshotRows pool={name} snaps={snaps} refresh={refresh} picked={pickedNames} onToggle={toggle} />
      </div>
    </div>
  );
}

function SnapshotsPanel({ pool }: { pool: ExtraPoolInfo }) {
  const { data, refresh } = usePolling(() => api.listExtraSnapshots(pool.name), 15_000, [pool.name]);
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    if (!msg) return;
    const id = window.setTimeout(() => setMsg(''), 6000);
    return () => window.clearTimeout(id);
  }, [msg]);
  const snaps = data?.pools[0]?.snapshots ?? [];
  async function create() {
    setMsg('');
    try {
      setMsg((await api.createExtraSnapshot(pool.name)).message);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : t('Failed'));
    }
    refresh();
  }
  return (
    <div className="mt-3 border-t border-slate-800 pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button onClick={() => setOpen(!open)} className="text-xs text-slate-300 hover:text-slate-100">{open ? '▾' : '▸'} {t('Snapshots')} ({snaps.length})</button>
        {open && pool.mounted && <button onClick={() => void create()} className="rounded-lg border border-slate-700 px-2 py-0.5 text-xs text-slate-300 hover:bg-slate-800">{t('Take a snapshot now')}</button>}
      </div>
      {open && (
        <div className="mt-2 text-xs">
          <Help className="mb-2 text-[11px] text-slate-500">
            {t('A snapshot is a read-only moment-in-time copy of the whole pool, almost free in space. The schedule and the retention policy are the same as for the main pool (Snapshots page); manual snapshots are never cleaned up automatically. A snapshot does not protect against disk failure.')}
          </Help>
          {msg && <p className="mb-1 text-slate-400">{msg}</p>}
          <ExtraSnapshotRows pool={pool.name} snaps={snaps} refresh={refresh} />
        </div>
      )}
    </div>
  );
}

function PoolRow({ pool, members, candidates, onChanged }: { pool: ExtraPoolInfo; members: DiskMemberHealth[]; candidates: PoolCandidate[]; onChanged: () => void }) {
  const [deleting, setDeleting] = useState(false);
  const pct = pool.total_bytes > 0 ? (pool.used_bytes / pool.total_bytes) * 100 : 0;
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm text-slate-100">{pool.name}</span>
          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] uppercase tracking-wide text-slate-400">{pool.profile}</span>
          <span className={`rounded-full px-2 py-0.5 text-xs ${pool.mounted ? 'bg-emerald-500/10 text-emerald-400' : 'bg-amber-500/10 text-amber-400'}`}>
            {pool.mounted ? t('Mounted') : t('Not mounted')}
          </span>
          {!pool.redundant && <span className="rounded-full bg-red-500/10 px-2 py-0.5 text-xs text-red-300">{t('No redundancy')}</span>}
        </div>
        <button onClick={() => setDeleting(true)} disabled={deleting} className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-40">{t('Remove')}</button>
      </div>
      <p className="mt-1 font-mono text-xs text-slate-500">{pool.mount_point} · {pool.devices.length > 0 ? pool.devices.join(' + ') : t('{n} disks', { n: pool.members.length })}</p>
      {pool.missing > 0 && <p className="mt-1 text-xs text-red-300">{t('{n} disk(s) missing. The pool is only mounted again when they are back.', { n: pool.missing })}</p>}
      {!pool.mounted && pool.missing === 0 && <p className="mt-1 text-xs text-amber-400">{t('The pool is not mounted. Are all disks connected?')}</p>}
      {pool.mounted && pool.total_bytes > 0 && (
        <>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-800" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={t('{name} used', { name: pool.name })}>
            <div className={`h-full ${pct >= 90 ? 'bg-red-500' : pct >= 75 ? 'bg-amber-500' : 'bg-cyan-500'}`} style={{ width: `${Math.min(pct, 100)}%` }} />
          </div>
          <p className="mt-1 text-xs text-slate-400">{t('{pct} · {used} used · {free} free · {total}', { pct: formatPercent(pct, 0), used: formatBytes(pool.used_bytes), free: formatBytes(pool.free_bytes), total: formatBytes(pool.total_bytes) })}</p>
        </>
      )}
      <p className="mt-1 text-[11px] text-slate-500">
        {pool.redundant ? tp('Protected by its own redundancy ({n} disk may fail), not by SnapRAID.', 'Protected by its own redundancy ({n} disks may fail), not by SnapRAID.', pool.survives, { n: pool.survives }) : t('Unprotected: no redundancy and no SnapRAID.')}
      </p>
      <PoolHealth pool={pool} members={members} candidates={candidates} onChanged={onChanged} />
      {pool.mounted && <SnapshotsPanel pool={pool} />}
      {deleting && <DeleteExtraPoolCard pool={pool} onClose={() => setDeleting(false)} onDone={onChanged} />}
    </div>
  );
}

/** Extra Btrfs pools next to the main pool: list, create, remove. */
/** Optional second wizard step after the main pool is created: a separate pool, e.g. fast SSDs for VMs and Docker. */
export function ExtraPoolWizardStep({ onFinish }: { onFinish: () => void }) {
  const { data, refresh } = usePolling(api.getExtraPools, 5_000, []);
  return (
    <div className="mt-5 border-t border-slate-800 pt-4">
      <h3 className="text-sm font-medium text-slate-200">{t('Next step (optional): a separate pool')}</h3>
      <p className="mt-1 text-xs text-slate-400">
        {t('Do you also want a separate pool next to the main pool, for example fast SSDs for VMs and Docker? Create it now, or skip this and do it later under Storage → Extra pools.')}
      </p>
      {data && data.candidates.some((c) => c.eligible && c.warnings.length === 0) ? (
        <div className="mt-3">
          <CreateExtraPoolCard profiles={data.profiles} candidates={data.candidates} existing={data.pools.map((p) => p.name)} onDone={refresh} />
        </div>
      ) : data && data.candidates.some(canWipe) ? (
        // only disks with old data left: wiping one brings the form above
        <WipeDisks candidates={data.candidates} onDone={() => void refresh()} />
      ) : (
        <p className="mt-2 text-xs text-slate-500">{t('There are no empty disks left for a separate pool.')}</p>
      )}
      <button onClick={onFinish} className="mt-3 rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800">
        {data && data.pools.length > 0 ? t('Done') : t('Skip')}
      </button>
    </div>
  );
}

export function ExtraPools() {
  const { data, error, loading, refresh } = usePolling(api.getExtraPools, 10_000, []);
  const { data: disks } = usePolling(api.getStorageDisks, 15_000, []);
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-medium text-slate-200"><HardDrive size={15} className="text-cyan-400" /> {t('Extra pools')}</h2>
        {loading && !data && <p className="text-sm text-slate-500">{t('Loading…')}</p>}
        {error && !data && <p className="text-sm text-red-300">{error.message}</p>}
        {data && data.pools.length === 0 && <p className="text-sm text-slate-500">{t('No extra pools yet. Create one below.')}</p>}
        <div className="space-y-3">
          {data?.pools.map((p) => (
            <PoolRow key={p.name} pool={p} members={disks?.disks.find((d) => d.role === 'pool' && d.name === p.name)?.members ?? []} candidates={data.candidates} onChanged={refresh} />
          ))}
        </div>
      </div>
      {data && <CreateExtraPoolCard profiles={data.profiles} candidates={data.candidates} existing={data.pools.map((p) => p.name)} onDone={refresh} />}
    </div>
  );
}
