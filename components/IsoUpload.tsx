// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useRef, useState } from 'react';
import { Disc3, Loader2, Trash2 } from 'lucide-react';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { formatBytes, formatBytesPerSec } from '@/lib/format';
import { t } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';
import { ISOUpload, VMInfoResponse } from '@/lib/types';
import { Help } from '@/components/Help';
import { ConfirmActionPanel } from '@/components/ConfirmActionPanel';
import { useConfirmAction } from '@/hooks/useConfirmAction';
import type { ISODeleteResponse } from '@/lib/types';

const btn = 'rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-40';
// Same rule as the backend (internal/vm isoRe): only lowercase letters in ".iso".
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9 ._()+-]{0,127}\.iso$/;
const RETRIES = 4;

interface Progress {
  id: string;
  name: string;
  size: number;
  done: number;
  speed: number; // bytes/s, averaged over the last chunks
}

function errText(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === 'network_error') return t('Connection lost');
    return err.detail || err.code;
  }
  return t('Failed');
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Deleting a finished ISO: confirmation first. The server refuses while a VM has the ISO attached and names that VM.
function DeleteIso({ name, onDone, onCancel }: { name: string; onDone: () => void; onCancel: () => void }) {
  const del = useConfirmAction<ISODeleteResponse>((dry, tok) => api.deleteISO(name, dry, tok));
  useEffect(() => {
    void del.preview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Only a real success counts: confirm() itself never fails, an error stays in the panel for the reader.
  useEffect(() => {
    if (del.state.kind === 'done') onDone();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [del.state.kind]);
  return (
    <ConfirmActionPanel
      state={del.state}
      onConfirm={(p) => {
        void del.confirm(p);
      }}
      onReset={() => {
        del.reset();
        onCancel();
      }}
      confirmButtonLabel={t('Delete ISO')}
      renderResult={() => <p className="text-sm text-slate-300">{t('ISO {name} has been deleted.', { name })}</p>}
    />
  );
}

export function IsoUploadCard({ info, onChanged }: { info: VMInfoResponse; onChanged: () => void }) {
  const [prog, setProg] = useState<Progress | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const cancelled = useRef(false);
  const handle = useRef<{ abort?: () => void }>({});
  const fileInput = useRef<HTMLInputElement>(null);
  const running = prog !== null;
  const maxBytes = info.max_iso_bytes || 50 * 1024 ** 3;

  // A running upload must not be closed by accident: the browser asks first.
  useEffect(() => {
    if (!running) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [running]);

  function check(file: File): string {
    if (!info.pool_ready) return t('The pool is not mounted; ISOs are kept on the pool.');
    if (!NAME_RE.test(file.name) || file.name.includes('..')) {
      return t('Invalid file name: use letters, digits, space and . _ ( ) + -, ending in .iso (lowercase, max 128 characters).');
    }
    if (file.size <= 0) return t('The file is empty.');
    if (file.size > maxBytes) return t('Too big: {size}. At most {max} per ISO.', { size: formatBytes(file.size, 2), max: formatBytes(maxBytes, 0) });
    return '';
  }

  async function pick(file: File) {
    setMsg(null);
    const bad = check(file);
    if (bad) {
      setMsg({ ok: false, text: bad });
      return;
    }
    // The same file as a paused upload on the server: carry on from where it stopped.
    const resume = info.uploads.find((u) => u.name === file.name && u.size === file.size);
    if (!resume && info.isos.some((i) => i.name === file.name)) {
      setMsg({ ok: false, text: t('{name} is already in the ISO folder. Rename the file or delete the existing one.', { name: file.name }) });
      return;
    }
    cancelled.current = false;
    let id = '';
    let offset = 0;
    try {
      if (resume) {
        id = resume.id;
        offset = (await api.getISOUpload(id)).offset;
      } else {
        id = (await api.beginISOUpload(file.name, file.size)).id;
      }
    } catch (err) {
      setMsg({ ok: false, text: errText(err) });
      return;
    }
    await run(id, file, offset);
  }

  async function run(id: string, file: File, start: number) {
    let offset = start;
    const t0 = Date.now();
    const base = start;
    let lastT = t0;
    let speed = 0;
    setProg({ id, name: file.name, size: file.size, done: offset, speed: 0 });
    try {
      while (offset < file.size && !cancelled.current) {
        const blob = file.slice(offset, Math.min(offset + api.ISO_CHUNK_BYTES, file.size));
        let attempt = 0;
        for (;;) {
          try {
            const at = offset;
            const r = await api.putISOChunk(id, at, blob, (sent) => setProg((p) => (p ? { ...p, done: at + sent } : p)), handle.current);
            offset = r.offset;
            break;
          } catch (err) {
            if (cancelled.current) throw err;
            const e = err as ApiError;
            // Only a network hiccup or an out-of-step offset is worth another try; ask the server where it is.
            const retryable = e.code === 'network_error' || e.code === 'offset_mismatch' || e.status >= 500;
            if (!retryable || ++attempt > RETRIES) throw err;
            await sleep(1000 * attempt);
            const st = await api.getISOUpload(id);
            if (st.offset !== offset) {
              offset = st.offset;
              throw Object.assign(new Error('resync'), { resync: true });
            }
          }
        }
        const now = Date.now();
        const inst = (blob.size / Math.max(now - lastT, 1)) * 1000;
        speed = speed === 0 ? inst : speed * 0.7 + inst * 0.3;
        lastT = now;
        setProg({ id, name: file.name, size: file.size, done: offset, speed });
      }
      if (cancelled.current) return;
      await api.finishISOUpload(id);
      setMsg({ ok: true, text: t('{name} has been uploaded ({size}, on average {speed}). It is now in the list of the VM wizard.', { name: file.name, size: formatBytes(file.size, 2), speed: formatBytesPerSec(((file.size - base) / Math.max(Date.now() - t0, 1)) * 1000) }) });
    } catch (err) {
      if ((err as { resync?: boolean }).resync) {
        // The server was ahead of or behind the browser: continue from its offset.
        await run(id, file, offset);
        return;
      }
      if (!cancelled.current) {
        setMsg({ ok: false, text: t('Upload failed: {reason}. Choose the same file again to resume.', { reason: errText(err) }) });
      }
    } finally {
      setProg(null);
      if (fileInput.current) fileInput.current.value = '';
      onChanged();
    }
  }

  async function cancel(id: string) {
    cancelled.current = true;
    handle.current.abort?.();
    try {
      await api.abortISOUpload(id);
      setMsg({ ok: true, text: t('Upload cancelled; the partial file has been deleted.') });
    } catch (err) {
      setMsg({ ok: false, text: errText(err) });
    }
    onChanged();
  }

  const paused: ISOUpload[] = info.uploads.filter((u) => u.id !== prog?.id);
  const pct = prog ? Math.min(100, (prog.done / prog.size) * 100) : 0;
  const eta = prog && prog.speed > 0 ? Math.max(0, (prog.size - prog.done) / prog.speed) : 0;

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-medium text-slate-200"><Disc3 size={15} /> {t('ISO files')}</h2>
        <label className={`rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-medium text-slate-950 hover:bg-cyan-400 ${running || !info.pool_ready ? 'pointer-events-none opacity-40' : 'cursor-pointer'}`}>
          {t('Upload ISO')}
          <input ref={fileInput} type="file" accept=".iso" className="hidden" disabled={running || !info.pool_ready} onChange={(e) => { const f = e.target.files?.[0]; if (f) void pick(f); }} />
        </label>
      </div>
      <Help className="text-xs text-slate-500">
        {tx('At most {max} per ISO. The file goes into {dir} on the pool (on one data disk) and can then be chosen when creating a VM. Keep this tab open until the upload is done.', { max: formatBytes(maxBytes, 0), dir: <code className="rounded bg-slate-800 px-1">{info.iso_dir}</code> })}
      </Help>

      {prog && (
        <div className="mt-3 rounded-lg border border-slate-800 bg-slate-950/40 p-3">
          <div className="flex items-center justify-between gap-3 text-xs text-slate-300">
            <span className="flex min-w-0 items-center gap-2"><Loader2 size={13} className="shrink-0 animate-spin text-cyan-400" /><span className="truncate">{prog.name}</span></span>
            <button className={btn} onClick={() => void cancel(prog.id)}>{t('Cancel')}</button>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-800" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full bg-cyan-500 transition-all" style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-1 text-xs text-slate-400">
            {t('{done} of {total} ({pct}%)', { done: formatBytes(prog.done, 2), total: formatBytes(prog.size, 2), pct: pct.toFixed(1) })}
            {prog.speed > 0 && ` · ${formatBytesPerSec(prog.speed)} · ${t('about {n} min left', { n: Math.ceil(eta / 60) })}`}
          </div>
        </div>
      )}

      {paused.map((u) => (
        <div key={u.id} className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-900/50 bg-amber-950/10 p-3 text-xs text-amber-200">
          <span>
            {t('Interrupted upload: {name} ({done} of {total}). Choose the same file to resume; an upload without activity expires after 30 minutes.', { name: u.name, done: formatBytes(u.offset, 2), total: formatBytes(u.size, 2) })}
          </span>
          <button className={btn} disabled={running} onClick={() => void cancel(u.id)}>{t('Cancel')}</button>
        </div>
      ))}

      {msg && <p className={`mt-3 text-xs ${msg.ok ? 'text-emerald-400' : 'text-red-300'}`}>{msg.text}</p>}

      <div className="mt-3">
        {info.isos.length === 0 ? (
          <p className="text-sm text-slate-500">{t('No ISOs on the pool yet.')}</p>
        ) : (
          info.isos.map((i) => (
            <div key={i.name} className="border-t border-slate-800/70 py-1.5 text-sm first:border-t-0">
              <div className="flex items-center justify-between gap-3">
                <span className="truncate text-slate-200">{i.name}</span>
                <span className="flex shrink-0 items-center gap-3">
                  <span className="text-xs text-slate-400">{formatBytes(i.size_bytes, 2)}</span>
                  <button className={btn} disabled={running} aria-expanded={deleting === i.name} onClick={() => setDeleting(deleting === i.name ? null : i.name)} title={t('Delete this ISO')}>
                    <span className="inline-flex items-center gap-1"><Trash2 size={12} /> {t('Delete')}</span>
                  </button>
                </span>
              </div>
              {deleting === i.name && (
                <div className="mt-2">
                  <DeleteIso name={i.name} onCancel={() => setDeleting(null)} onDone={() => { setMsg({ ok: true, text: t('ISO {name} has been deleted.', { name: i.name }) }); setDeleting(null); onChanged(); }} />
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
