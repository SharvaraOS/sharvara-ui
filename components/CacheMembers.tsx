// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { DiskArea, DiskLink } from '@/components/DiskPanel';
import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { ConfirmActionPanel } from '@/components/ConfirmActionPanel';
import { ConfirmState, useConfirmAction } from '@/hooks/useConfirmAction';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { formatBytes } from '@/lib/format';
import { t, tp } from '@/lib/i18n';
import { CacheMemberInfo, CacheOpResponse, CacheStatusResponse, PoolCandidate, PoolInfoResponse } from '@/lib/types';

const btn = 'rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:border-cyan-500 hover:text-cyan-400 disabled:cursor-not-allowed disabled:opacity-40';
const select = 'rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-slate-100 disabled:opacity-50';

function errText(e: unknown): string {
  return e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error');
}

function label(c: PoolCandidate): string {
  return `${c.device} — ${formatBytes(c.size_bytes)}${c.model ? ` ${c.model}` : ''}${c.serial ? ` #${c.serial}` : ''}${c.warnings.length ? ` (${t('holds data: will be erased')})` : ''}`;
}

/** Hands the unit of a finished confirm action to the progress view, once. */
function useUnitOnDone(state: ConfirmState<CacheOpResponse>, onUnit: (u: string) => void) {
  const sent = useRef(false);
  useEffect(() => {
    if (state.kind === 'done' && !sent.current) {
      sent.current = true;
      onUnit(state.response.unit_name);
    }
    if (state.kind !== 'done') sent.current = false;
  }, [state, onUnit]);
}

/** A disk to pick: one of the candidates that may join. */
function DiskPicker({ candidates, value, onChange, disabled }: { candidates: PoolCandidate[]; value: string; onChange: (d: string) => void; disabled: boolean }) {
  if (candidates.length === 0) {
    return <p className="text-xs text-slate-500">{t('No disk available. Connect an empty disk and refresh the page.')}</p>;
  }
  return (
    <select className={select} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
      <option value="">{t('Choose a disk…')}</option>
      {candidates.map((c) => (
        <option key={c.device} value={c.device}>{label(c)}</option>
      ))}
    </select>
  );
}

function AddMember({ candidates, onUnit, onClose }: { candidates: PoolCandidate[]; onUnit: (u: string) => void; onClose: () => void }) {
  const [dev, setDev] = useState('');
  const c = candidates.find((x) => x.device === dev);
  const { state, preview, confirm, reset } = useConfirmAction<CacheOpResponse>((d, tok) => api.addCacheMember(c ?? { device: '', serial: '', size_bytes: 0 }, d, tok));
  useUnitOnDone(state, onUnit);
  const locked = state.kind !== 'idle' && state.kind !== 'error';
  return (
    <div className="mt-3 rounded-lg border border-slate-800 bg-slate-950/40 p-3">
      <p className="mb-2 text-xs text-slate-400">{t('The disk is erased and added to the cache; then everything is put on two disks.')}</p>
      <DiskPicker candidates={candidates} value={dev} onChange={setDev} disabled={locked} />
      {(state.kind === 'idle' || state.kind === 'error') && (
        <div className="mt-2 flex gap-2">
          <button className={btn} disabled={!c} onClick={() => void preview()}>{t('Show preview')}</button>
          <button className={btn} onClick={onClose}>{t('Cancel')}</button>
        </div>
      )}
      <ConfirmActionPanel
        state={state}
        onConfirm={(p) => void confirm(p)}
        onReset={() => { reset(); onClose(); }}
        confirmButtonLabel={t('Erase and add disk')}
        renderResult={() => <p className="text-emerald-400">{t('Started: the cache is being converted to two disks. Progress below.')}</p>}
      />
    </div>
  );
}

function ReplaceMember({ member, candidates, onUnit, onClose }: { member: CacheMemberInfo; candidates: PoolCandidate[]; onUnit: (u: string) => void; onClose: () => void }) {
  const [dev, setDev] = useState('');
  // btrfs replace needs a disk at least as large as the one it takes over
  const fit = candidates.filter((x) => x.size_bytes >= member.size_bytes);
  const c = fit.find((x) => x.device === dev);
  const { state, preview, confirm, reset } = useConfirmAction<CacheOpResponse>((d, tok) => api.replaceCacheMember(member.serial, c ?? { device: '', serial: '', size_bytes: 0 }, d, tok));
  useUnitOnDone(state, onUnit);
  const locked = state.kind !== 'idle' && state.kind !== 'error';
  return (
    <div className="mt-3 rounded-lg border border-slate-800 bg-slate-950/40 p-3">
      <p className="mb-2 text-xs text-slate-400">
        {t('Replaces {disk} ({serial}) with a disk of at least {size}. The new disk is erased.', { disk: member.present ? member.device : t('the missing disk'), serial: member.serial || t('no serial number'), size: formatBytes(member.size_bytes) })}
      </p>
      <DiskPicker candidates={fit} value={dev} onChange={setDev} disabled={locked} />
      {candidates.length > fit.length && <p className="mt-1 text-xs text-slate-500">{t('{n} disk(s) are smaller than {size} and are not shown.', { n: candidates.length - fit.length, size: formatBytes(member.size_bytes) })}</p>}
      {(state.kind === 'idle' || state.kind === 'error') && (
        <div className="mt-2 flex gap-2">
          <button className={btn} disabled={!c} onClick={() => void preview()}>{t('Show preview')}</button>
          <button className={btn} onClick={onClose}>{t('Cancel')}</button>
        </div>
      )}
      <ConfirmActionPanel
        state={state}
        onConfirm={(p) => void confirm(p)}
        onReset={() => { reset(); onClose(); }}
        confirmButtonLabel={t('Replace disk')}
        renderResult={() => <p className="text-emerald-400">{t('Started. Progress below.')}</p>}
      />
    </div>
  );
}

function RemoveMember({ member, last, onUnit, onClose }: { member: CacheMemberInfo; last: boolean; onUnit: (u: string) => void; onClose: () => void }) {
  const { state, preview, confirm, reset } = useConfirmAction<CacheOpResponse>((d, tok) => api.removeCacheMember(member.serial, d, tok));
  useUnitOnDone(state, onUnit);
  return (
    <div className="mt-3 rounded-lg border border-amber-900/50 bg-amber-950/10 p-3">
      <p className="mb-2 text-xs text-amber-300">
        {t('Takes {disk} out of the cache.', { disk: member.present ? member.device : t('the missing disk') })}
        {last && ` ${t('One disk remains: the cache is no longer mirrored afterwards.')}`}
      </p>
      {(state.kind === 'idle' || state.kind === 'error') && (
        <div className="flex gap-2">
          <button className={btn} onClick={() => void preview()}>{t('Show preview')}</button>
          <button className={btn} onClick={onClose}>{t('Cancel')}</button>
        </div>
      )}
      <ConfirmActionPanel
        state={state}
        onConfirm={(p) => void confirm(p)}
        onReset={() => { reset(); onClose(); }}
        confirmButtonLabel={t('Take disk out of the cache')}
        renderResult={() => <p className="text-emerald-400">{t('Started. Progress below.')}</p>}
      />
    </div>
  );
}

/**
 * The disks of the cache filesystem: health at a glance, the members with their
 * error counters, and add / replace / remove / repair. The cache is one Btrfs filesystem; with
 * two or more disks everything on it is stored twice.
 */
export function CacheMembers({ data, info, onUnit, onChanged }: { data: CacheStatusResponse; info: PoolInfoResponse; onUnit: (u: string) => void; onChanged: () => void }) {
  const members = data.members ?? [];
  const health = data.health ?? 'unknown';
  const busy = !!data.member_op_unit || data.running;
  const candidates = (info.candidates ?? []).filter((c) => c.eligible);
  const [panel, setPanel] = useState<{ kind: 'add' } | { kind: 'replace' | 'remove'; serial: string } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const close = () => { setPanel(null); onChanged(); };
  const started = (u: string) => { onUnit(u); setPanel(null); };
  const missing = data.health_missing ?? 0;

  async function repair() {
    setMsg(null);
    try {
      const r = await api.repairCache();
      onUnit(r.unit_name);
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    }
  }

  return (
    <div className="mb-4 rounded-lg border border-slate-800 bg-slate-950/30 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-medium text-slate-300">{t('Cache disks')}</h3>
        <div className="flex gap-2">
          <button className={btn} disabled={busy || members.length >= 6} onClick={() => setPanel({ kind: 'add' })}>{t('Add disk')}</button>
          {data.profile === 'raid1' && (
            <button className={btn} disabled={busy || missing > 0} title={t('Puts everything back on two disks, checks everything (scrub) and resets the error counters')} onClick={() => void repair()}>
              {t('Repair mirror')}
            </button>
          )}
        </div>
      </div>

      {health === 'degraded' && (
        <div className="mt-2 flex items-start gap-2 rounded-lg border border-red-900/60 bg-red-950/20 px-3 py-2 text-xs text-red-300">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span>
            {missing > 0 ? t('{n} cache disk(s) missing', { n: missing }) : t('A cache disk is unreachable')}. {t('The cache runs on one copy and no new files land on it. Replace the disk below; what is on the cache now is not mirrored until that is done.')}
          </span>
        </div>
      )}
      {health === 'unmirrored' && (
        <div className="mt-2 flex items-start gap-2 rounded-lg border border-amber-900/50 bg-amber-950/20 px-3 py-2 text-xs text-amber-300">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span>
            {t('All disks are there, but not everything is on two disks ({list}). Choose “Repair mirror”.', { list: (data.health_not_mirrored ?? []).join(', ') })}
          </span>
        </div>
      )}
      {health === 'single' && (
        <div className="mt-2 flex items-start gap-2 text-xs text-slate-400">
          <Info size={14} className="mt-0.5 shrink-0" />
          <span>{t('One cache disk: no redundancy. Add a second disk to put everything on two disks.')}</span>
        </div>
      )}
      {health === 'ok' && (
        <div className="mt-2 flex items-start gap-2 text-xs text-emerald-400">
          <CheckCircle2 size={14} className="mt-0.5 shrink-0" />
          <span>{t('Mirrored over {n} disks; about {size} usable. Everything on the cache is on two disks.', { n: members.length, size: formatBytes(data.usable_bytes ?? 0) })}</span>
        </div>
      )}

      <table className="mt-3 w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-slate-500">
            <th className="py-1 pr-3 font-medium">{t('Disk')}</th>
            <th className="py-1 pr-3 font-medium">{t('Size')}</th>
            <th className="py-1 pr-3 font-medium">{t('State')}</th>
            <th className="py-1 pr-3 font-medium">{t('Errors')}</th>
            <th className="py-1 font-medium" />
          </tr>
        </thead>
        <tbody>
          {members.map((m) => (
            <DiskArea as="tr" key={m.serial || m.device} device={m.present ? m.device : ''} className="border-t border-slate-800/70">
              <td className="py-1.5 pr-3 text-xs text-slate-300">
                <span className="font-mono text-slate-200">{m.present ? <DiskLink device={m.device}>{m.device}</DiskLink> : '—'}</span> {[m.model, m.serial && `#${m.serial}`].filter(Boolean).join(' ')}
              </td>
              <td className="py-1.5 pr-3 text-slate-300">{formatBytes(m.size_bytes)}</td>
              <td className={`py-1.5 pr-3 text-xs ${m.present ? 'text-emerald-400' : 'text-red-400'}`}>{m.present ? t('present') : t('missing')}</td>
              <td className={`py-1.5 pr-3 text-xs ${m.errors > 0 ? 'text-amber-400' : 'text-slate-500'}`}>{m.present ? m.errors : '—'}</td>
              <td className="py-1.5 text-right">
                <div className="flex justify-end gap-1.5">
                  <button className={btn} disabled={busy} onClick={() => setPanel({ kind: 'replace', serial: m.serial })}>{t('Replace')}</button>
                  {members.length > 1 && (
                    <button className={btn} disabled={busy} onClick={() => setPanel({ kind: 'remove', serial: m.serial })}>{t('Remove')}</button>
                  )}
                </div>
              </td>
            </DiskArea>
          ))}
        </tbody>
      </table>
      {busy && <p className="mt-2 text-xs text-slate-500">{t('An operation is running on the cache (or the Mover); new operations wait for it.')}</p>}
      {msg && <p className={`mt-2 text-xs ${msg.ok ? 'text-emerald-400' : 'text-red-400'}`}>{msg.text}</p>}

      {panel?.kind === 'add' && <AddMember candidates={candidates} onUnit={started} onClose={close} />}
      {panel?.kind === 'replace' && members.find((m) => m.serial === panel.serial) && (
        <ReplaceMember key={panel.serial} member={members.find((m) => m.serial === panel.serial)!} candidates={candidates} onUnit={started} onClose={close} />
      )}
      {panel?.kind === 'remove' && members.find((m) => m.serial === panel.serial) && (
        <RemoveMember key={panel.serial} member={members.find((m) => m.serial === panel.serial)!} last={members.length === 2} onUnit={started} onClose={close} />
      )}
    </div>
  );
}
