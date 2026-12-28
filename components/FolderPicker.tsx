// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useCallback, useEffect, useState } from 'react';
import { ChevronRight, Folder, FolderPlus, Loader2, X } from 'lucide-react';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { t } from '@/lib/i18n';
import { ShareBrowseResponse } from '@/lib/types';

interface FolderPickerProps {
  root: string; // pool root, e.g. /mnt/storage
  /** extra Btrfs pools: whoever passes them can also pick a folder in them */
  extraRoots?: { name: string; path: string }[];
  onSelect: (path: string) => void;
  onClose: () => void;
}

function errMsg(e: unknown): string {
  if (e instanceof ApiError) return e.detail || e.code;
  return e instanceof Error ? e.message : t('Unknown error');
}

/** Modal folder browser limited to the pool (the backend enforces the limit). */
export function FolderPicker({ root: mainRoot, extraRoots, onSelect, onClose }: FolderPickerProps) {
  const [root, setRoot] = useState(mainRoot);
  const [current, setCurrent] = useState(mainRoot);
  const [listing, setListing] = useState<ShareBrowseResponse | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');

  const load = useCallback(async (path: string) => {
    setLoading(true);
    setError('');
    try {
      setListing(await api.browseShares(path));
      setCurrent(path);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(root);
  }, [load, root]);

  const rel = current === root ? [] : current.slice(root.length + 1).split('/');

  async function create() {
    if (!newName) return;
    try {
      await api.mkdirShare(`${current}/${newName}`);
      setNewName('');
      setCreating(false);
      await load(current);
    } catch (e) {
      setError(errMsg(e));
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="flex max-h-[80vh] w-full max-w-lg flex-col rounded-2xl border border-slate-700 bg-slate-900 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3">
          <h3 className="text-sm font-medium text-slate-100">{t('Choose a folder in the pool')}</h3>
          <button onClick={onClose} aria-label={t('Close')} className="text-slate-400 hover:text-slate-200">
            <X size={16} />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1 border-b border-slate-800 px-5 py-2 text-xs text-slate-400">
          {(extraRoots?.length ?? 0) > 0 ? (
            <span className="mr-2 flex items-center gap-1">
              {[{ name: t('Pool'), path: mainRoot }, ...(extraRoots ?? [])].map((r) => (
                <button key={r.path} onClick={() => setRoot(r.path)} className={`rounded px-1.5 py-0.5 ${root === r.path ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400 hover:text-slate-200'}`}>
                  {r.name}
                </button>
              ))}
            </span>
          ) : null}
          <button onClick={() => void load(root)} className="text-cyan-400 hover:underline">
            {root === mainRoot ? t('Pool') : root.split('/').pop()}
          </button>
          {rel.map((seg, i) => (
            <span key={i} className="flex items-center gap-1">
              <ChevronRight size={12} />
              <button onClick={() => void load(`${root}/${rel.slice(0, i + 1).join('/')}`)} className="hover:text-slate-200">
                {seg}
              </button>
            </span>
          ))}
        </div>

        <div className="min-h-40 flex-1 overflow-y-auto px-2 py-2">
          {loading && (
            <div className="flex items-center gap-2 p-3 text-sm text-cyan-400">
              <Loader2 size={14} className="animate-spin" /> {t('Loading…')}
            </div>
          )}
          {error && <p className="p-3 text-sm text-red-400">{error}</p>}
          {!loading && listing && listing.entries.length === 0 && <p className="p-3 text-sm text-slate-500">{t('No subfolders.')}</p>}
          {!loading &&
            listing?.entries.map((e) => (
              <button
                key={e.path}
                onClick={() => void load(e.path)}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-300 hover:bg-slate-800"
              >
                <Folder size={15} className="text-cyan-500" />
                <span className="flex-1 truncate">{e.name}</span>
                {e.is_share && <span className="rounded bg-emerald-500/10 px-1.5 text-[10px] text-emerald-400">{t('share')}</span>}
                <span className="text-xs text-slate-500">{t('{n} items', { n: e.items })}</span>
              </button>
            ))}
        </div>

        <div className="space-y-3 border-t border-slate-800 px-5 py-3">
          {creating ? (
            <div className="flex gap-2">
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder={t('folder name')}
                pattern="[A-Za-z0-9_][A-Za-z0-9_.\-]*"
                maxLength={64}
                className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 outline-none focus:border-cyan-500"
              />
              <button onClick={() => void create()} className="rounded-lg bg-cyan-500 px-3 py-1.5 text-sm font-medium text-slate-950">
                {t('Create')}
              </button>
              <button onClick={() => setCreating(false)} className="rounded-lg px-3 py-1.5 text-sm text-slate-400">
                {t('Cancel')}
              </button>
            </div>
          ) : (
            <button onClick={() => setCreating(true)} className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200">
              <FolderPlus size={14} /> {t('New folder')}
            </button>
          )}
          <div className="flex items-center justify-between">
            <code className="truncate text-xs text-slate-500">{current}</code>
            <button
              disabled={current === root}
              onClick={() => onSelect(current)}
              title={current === root ? t('Choose a folder IN the pool, not the pool itself') : ''}
              className="rounded-lg bg-cyan-500 px-4 py-1.5 text-sm font-medium text-slate-950 hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {t('Choose this folder')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
