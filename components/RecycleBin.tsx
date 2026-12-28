// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useState } from 'react';
import { ChevronRight, File, Folder, Loader2 } from 'lucide-react';
import { ConfirmActionPanel } from '@/components/ConfirmActionPanel';
import { Modal } from '@/components/Modal';
import { useConfirmAction } from '@/hooks/useConfirmAction';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { ago, formatBytes } from '@/lib/format';
import { t } from '@/lib/i18n';
import { Preview, RecycleActResponse, RecycleEntry } from '@/lib/types';

const btn = 'rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:border-cyan-500 hover:text-cyan-400 disabled:cursor-not-allowed disabled:opacity-40';
const dangerBtn = 'rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:border-red-500 hover:text-red-400 disabled:cursor-not-allowed disabled:opacity-40';
const th = 'py-2 pr-4 font-medium';

function errText(e: unknown): string {
  return e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error');
}

/** What an action did, with the files it had to skip. */
function Outcome({ r }: { r: RecycleActResponse }) {
  return (
    <div className={`rounded-lg border px-4 py-2 text-sm ${r.partial || (r.skipped?.length ?? 0) > 0 ? 'border-amber-900/50 bg-amber-950/20 text-amber-300' : 'border-emerald-900/50 bg-emerald-950/20 text-emerald-300'}`}>
      <p>{r.message}</p>
      {(r.skipped?.length ?? 0) > 0 && (
        <ul className="mt-1 list-disc pl-5 text-xs">
          {r.skipped!.map((s) => (
            <li key={s} className="break-all">{s}</li>
          ))}
        </ul>
      )}
      {(r.made?.length ?? 0) > 0 && (
        <>
          <p className="mt-1 text-xs">{t('These folders did not exist any more and were made again, with the owner and rights of the folder above them:')}</p>
          <ul className="list-disc pl-5 text-xs">
            {r.made!.map((s) => (
              <li key={s} className="break-all font-mono">{s}</li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/**
 * Before a whole user folder is put back: what is in it goes back at the same place in the share, and the user chose that place when
 * he deleted (or made) it. The administrator sees where it goes first.
 */
function RestorePlan({ plan, busy, onGo, onCancel }: { plan: RecycleActResponse; busy: boolean; onGo: () => void; onCancel: () => void }) {
  return (
    <div className="space-y-2 rounded-lg border border-amber-900/50 bg-amber-950/20 px-4 py-3 text-sm text-amber-200">
      <p>{t('Putting back a whole folder of a user puts everything in it back at the same place in the share. {n} file(s) would be put back into:', { n: plan.files })}</p>
      <ul className="list-disc pl-5 text-xs">
        {plan.into_root && <li>{t('the top of the share')}</li>}
        {(plan.into ?? []).map((f) => (
          <li key={f} className="break-all font-mono">{f}</li>
        ))}
        {(plan.into_more ?? 0) > 0 && <li>{t('and {n} more folder(s)', { n: plan.into_more ?? 0 })}</li>}
      </ul>
      {plan.partial && <p className="text-xs">{t('It took too long to look at everything: this is the first part.')}</p>}
      <div className="flex gap-2">
        <button type="button" className={btn} disabled={busy || plan.files === 0} onClick={onGo}>{t('Put back')}</button>
        <button type="button" className={btn} disabled={busy} onClick={onCancel}>{t('Cancel')}</button>
      </div>
    </div>
  );
}

/**
 * Removing for good, or emptying a bin: a preview of what goes, then a confirm that asks for the password again when the session is
 * not fresh (the same flow as removing a snapshot). The request of the preview is the one that is confirmed.
 */
function RemovalPanel({ call, onClose, onChanged }: {
  call: (dryRun: boolean, token?: string) => Promise<Preview | RecycleActResponse>;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { state, preview, confirm, reset } = useConfirmAction<RecycleActResponse>(call);
  // The preview is asked for once, when the panel opens.
  useEffect(() => {
    void preview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (state.kind === 'done') onChanged();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.kind]);
  return (
    <ConfirmActionPanel
      state={state}
      onConfirm={(p) => void confirm(p)}
      onReset={() => { reset(); onClose(); }}
      confirmButtonLabel={t('Remove for good')}
      renderResult={(r) => <Outcome r={r} />}
    />
  );
}

/** One folder of one bin: pick files or folders, put them back or remove them for good. */
function BinBrowser({ share, onClose, onChanged }: { share: string; onClose: () => void; onChanged: () => void }) {
  const [dir, setDir] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [result, setResult] = useState<RecycleActResponse | null>(null);
  const [removing, setRemoving] = useState<string[] | null>(null);
  const [plan, setPlan] = useState<{ paths: string[]; res: RecycleActResponse } | null>(null);
  const { data, error, loading, refresh } = usePolling(() => api.getRecycle(share, dir), 30_000, [share, dir]);
  const listing = data?.listing;
  const parts = dir === '' ? [] : dir.split('/');
  const join = (name: string) => (dir === '' ? name : `${dir}/${name}`);

  function go(next: string) {
    setDir(next);
    setPicked([]);
    setResult(null);
    setErr('');
    setRemoving(null);
    setPlan(null);
  }

  // The first level is the folders of the users: a whole one goes back where its content says, so show where first.
  async function putBack() {
    const paths = picked.map(join);
    if (dir !== '') {
      await run(() => api.restoreRecycle(share, paths));
      return;
    }
    setBusy(true);
    setErr('');
    setResult(null);
    try {
      setPlan({ paths, res: await api.restoreRecycle(share, paths, true) });
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  }

  async function run(fn: () => Promise<RecycleActResponse>) {
    setBusy(true);
    setErr('');
    setResult(null);
    try {
      setPlan(null);
      setResult(await fn());
      setPicked([]);
      refresh();
      onChanged();
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  }

  const toggle = (name: string) => setPicked((p) => (p.includes(name) ? p.filter((x) => x !== name) : [...p, name]));
  const all = listing?.entries ?? [];

  return (
    <Modal title={t('Recycle bin of "{name}"', { name: share })} onClose={onClose}>
      <div className="space-y-3">
        <nav className="flex flex-wrap items-center gap-1 text-xs text-slate-400" aria-label={t('Folder')}>
          <button type="button" onClick={() => go('')} className="hover:text-cyan-400">{dir === '' ? t('All users') : t('Users')}</button>
          {parts.map((p, i) => (
            <span key={`${i}-${p}`} className="flex items-center gap-1">
              <ChevronRight size={12} />
              <button type="button" onClick={() => go(parts.slice(0, i + 1).join('/'))} className="font-mono hover:text-cyan-400">{p}</button>
            </span>
          ))}
        </nav>
        {dir === '' && <p className="text-xs text-slate-500">{t('The first level shows the person who deleted the files. Open a folder to see what is in it.')}</p>}
        {error && !data && <p className="text-sm text-red-400">{errText(error)}</p>}
        {loading && !data && <Loader2 size={16} className="animate-spin text-slate-500" />}
        {listing && (
          <>
            {listing.foreign && (
              <p className="rounded border border-amber-800 bg-amber-950/60 px-3 py-2 text-xs text-amber-300">
                {t('This folder was not made by the user it is named after. What is in it may not be what that user deleted, so nothing can be put back from it. You can remove it.')}
              </p>
            )}
            {all.length === 0 ? (
              <p className="text-sm text-slate-500">{t('Nothing here.')}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs text-slate-500">
                    <tr>
                      <th className="w-8 py-2 pr-2">
                        <input
                          type="checkbox"
                          aria-label={t('Select all')}
                          checked={picked.length === all.length && all.length > 0}
                          onChange={(e) => setPicked(e.target.checked ? all.map((x) => x.name) : [])}
                        />
                      </th>
                      <th className={th}>{t('Name')}</th>
                      <th className={th}>{t('Size')}</th>
                      <th className={th}>{t('Deleted')}</th>
                    </tr>
                  </thead>
                  <tbody className="text-slate-300">
                    {all.map((e: RecycleEntry) => (
                      <tr key={e.name} className="border-t border-slate-800">
                        <td className="py-1.5 pr-2">
                          <input type="checkbox" aria-label={e.name} checked={picked.includes(e.name)} onChange={() => toggle(e.name)} />
                        </td>
                        <td className="py-1.5 pr-4">
                          {e.folder ? (
                            <button type="button" onClick={() => go(join(e.name))} className="flex items-center gap-1.5 text-cyan-400 hover:underline">
                              <Folder size={14} /> {e.name}
                              {e.foreign ? (
                                <span className="rounded bg-amber-950 px-1.5 text-xs text-amber-300">
                                  {e.name.startsWith('.squatted-') ? t('set aside: made by somebody else') : t('not made by this user')}
                                </span>
                              ) : null}
                            </button>
                          ) : (
                            <span className="flex flex-wrap items-center gap-1.5">
                              <File size={14} className="text-slate-500" />
                              <span className="break-all">{e.orig ?? e.name}</span>
                              {e.version ? <span className="rounded bg-slate-800 px-1.5 text-xs text-slate-400">{t('older copy {n}', { n: e.version })}</span> : null}
                              {e.other ? <span className="rounded bg-amber-950 px-1.5 text-xs text-amber-300">{t('link or special file: cannot be put back')}</span> : null}
                            </span>
                          )}
                        </td>
                        <td className="py-1.5 pr-4 text-xs">{e.folder || e.other ? '' : formatBytes(e.size)}</td>
                        <td className="py-1.5 pr-4 text-xs" title={e.deleted}>{ago(e.deleted)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {listing.truncated && (
              <p className="text-xs text-amber-400">{t('Showing the first {n} of {total} items.', { n: all.length, total: listing.total })}</p>
            )}
          </>
        )}
        {err && <p className="text-sm text-red-400">{err}</p>}
        {result && <Outcome r={result} />}
        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            className={btn}
            disabled={busy || picked.length === 0}
            onClick={() => void putBack()}
          >
            {t('Put back')}
          </button>
          <button
            type="button"
            className={dangerBtn}
            disabled={busy || picked.length === 0 || removing !== null}
            onClick={() => { setResult(null); setErr(''); setRemoving(picked.map(join)); }}
          >
            {t('Remove for good')}
          </button>
          {busy && <Loader2 size={14} className="animate-spin self-center text-slate-500" />}
        </div>
        {plan && (
          <RestorePlan
            plan={plan.res}
            busy={busy}
            onGo={() => void run(() => api.restoreRecycle(share, plan.paths))}
            onCancel={() => setPlan(null)}
          />
        )}
        {removing && (
          <RemovalPanel
            key={removing.join('\n')}
            call={(dry, token) => api.deleteRecycle(share, removing, dry, token)}
            onClose={() => setRemoving(null)}
            onChanged={() => { setPicked([]); refresh(); onChanged(); }}
          />
        )}
        <p className="text-xs text-slate-500">
          {t('Put back returns a file to the folder it was deleted from in the share. A file whose name is taken is not overwritten: it comes back as "name (restored)". Links and special files cannot be put back.')}
          {' '}
          {t('A folder that no longer exists is made again, with the owner and rights of the folder above it.')}
        </p>
      </div>
    </Modal>
  );
}

/** The overview of the recycle bins of the SMB shares, with the retention. */
export function RecycleBin() {
  const { data, error, refresh } = usePolling(() => api.getRecycle(), 30_000, []);
  const [open, setOpen] = useState<string | null>(null);
  const [days, setDays] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [emptying, setEmptying] = useState<string | null>(null);

  async function saveDays() {
    if (days === null) return;
    const n = days.trim() === '' ? 0 : Number(days);
    if (!Number.isInteger(n) || n < 0 || n > 3650) {
      setMsg({ ok: false, text: t('Enter a whole number of days between 1 and 3650 (empty for the standard {n}).', { n: data?.default_days ?? 30 }) });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const r = await api.setRecycleDays(n);
      setMsg({ ok: true, text: r.message });
      setDays(null);
      refresh();
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  const withBin = (data?.shares ?? []).filter((s) => s.has_bin || s.enabled);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
        <h2 className="text-sm font-medium text-slate-100">{t('Recycle bin')}</h2>
        <p className="mt-1 text-xs text-slate-500">
          {t('A safety net for mistakes, not a backup: it only holds files that were deleted over SMB. Switch it on per share on the SMB tab. What is in a bin counts as used space.')}
        </p>
        {error && !data && <p className="mt-3 text-sm text-red-400">{errText(error)}</p>}
        {data && (
          <>
            <div className="mt-4 flex flex-wrap items-end gap-3">
              <label className="text-xs text-slate-400">
                {t('Keep deleted files for (days)')}
                <input
                  type="number"
                  min={1}
                  max={3650}
                  value={days ?? (data.setting_days === 0 ? '' : data.setting_days)}
                  placeholder={String(data.default_days)}
                  onChange={(e) => setDays(e.target.value)}
                  className="mt-1.5 block w-28 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 outline-none focus:border-cyan-500"
                />
              </label>
              <button type="button" className={btn} disabled={busy || days === null} onClick={() => void saveDays()}>{t('Save')}</button>
              <p className="text-xs text-slate-500">
                {t('Now {n} days. The bins of a pool together stay under half of the pool; above 90% full the oldest files go first.', { n: data.days })}
              </p>
            </div>
            {msg && <p className={`mt-3 text-sm ${msg.ok ? 'text-emerald-400' : 'text-red-400'}`}>{msg.text}</p>}
          </>
        )}
      </div>
      {emptying && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
          <RemovalPanel
            key={emptying}
            call={(dry, token) => api.emptyRecycle(emptying, dry, token)}
            onClose={() => setEmptying(null)}
            onChanged={refresh}
          />
        </div>
      )}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
        {!data ? (
          <Loader2 size={16} className="animate-spin text-slate-500" />
        ) : withBin.length === 0 ? (
          <p className="text-sm text-slate-500">{t('No share has a recycle bin yet.')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-slate-500">
                <tr>
                  <th className={th}>{t('Share')}</th>
                  <th className={th}>{t('Recycle bin')}</th>
                  <th className={th}>{t('Files')}</th>
                  <th className={th}>{t('Size')}</th>
                  <th className={th}>{t('Oldest')}</th>
                  <th />
                </tr>
              </thead>
              <tbody className="text-slate-300">
                {withBin.map((s) => (
                  <tr key={s.name} className="border-t border-slate-800">
                    <td className="py-2 pr-4 font-mono text-xs text-cyan-400">{s.name}</td>
                    <td className="py-2 pr-4 text-xs">{s.enabled ? t('on') : t('off')}</td>
                    <td className="py-2 pr-4 text-xs">{s.summary ? `${s.summary.files}${s.summary.partial ? '+' : ''}` : '–'}</td>
                    <td className="py-2 pr-4 text-xs">{s.summary ? `${formatBytes(s.summary.bytes)}${s.summary.partial ? '+' : ''}` : '–'}</td>
                    <td className="py-2 pr-4 text-xs" title={s.summary?.oldest}>{s.summary?.oldest ? ago(s.summary.oldest) : '–'}</td>
                    <td className="space-x-2 py-2 text-right">
                      {s.has_bin && (
                        <>
                          <button type="button" className={btn} onClick={() => setOpen(s.name)}>{t('Open')}</button>
                          <button type="button" className={dangerBtn} disabled={busy || !s.summary || s.summary.files === 0 || emptying !== null} onClick={() => setEmptying(s.name)}>{t('Empty')}</button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {withBin.some((s) => (s.summary?.foreign?.length ?? 0) > 0) && (
              <p className="mt-2 rounded border border-amber-800 bg-amber-950/60 px-3 py-2 text-xs text-amber-300">
                {t('Somebody made the folder of another user in a recycle bin before that user did. Open the bin to see which folders; nothing is put back from them.')}
              </p>
            )}
          </div>
        )}
      </div>
      {open && <BinBrowser share={open} onClose={() => setOpen(null)} onChanged={refresh} />}
    </div>
  );
}
