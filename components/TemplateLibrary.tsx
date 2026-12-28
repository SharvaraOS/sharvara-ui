// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, ChevronLeft, ChevronRight, Loader2, Rocket, Search, X } from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import { Help } from '@/components/Help';
import { OperationProgress } from '@/components/OperationProgress';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { L, t } from '@/lib/i18n';
import type { GPUVendor, StackPortConflict, StackTemplate } from '@/lib/types';

const PAGE_SIZE = 5;

const input =
  'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-cyan-500 disabled:opacity-50';

// Category ids come from the backend (English); the shop shows translated labels.
const CATEGORY_LABEL: Record<string, string> = {
  files: L('Files'),
  security: L('Security'),
  media: L('Media'),
  downloaders: L('Downloaders'),
  photos: L('Photos'),
  video: L('Video'),
  'smart-home': L('Smart home'),
  network: L('Network'),
  monitoring: L('Monitoring'),
  development: L('Development'),
  database: L('Database'),
  backup: L('Backup'),
  automation: L('Automation'),
  storage: L('Storage'),
  ai: L('AI'),
};
const categoryLabel = (c: string) => t(CATEGORY_LABEL[c] ?? c); // i18n-dynamic

/** App shop: browse templates (5 per page), filter by category or search, install with one form. */
export function TemplateLibrary({ onCreated, reloadKey = 0 }: { onCreated: () => void; reloadKey?: number }) {
  const tpls = usePolling(api.getStackTemplates, 60_000, [], { slow: true });
  // another card changed what the defaults are (the app-data location): fetch the templates again
  useEffect(() => {
    if (reloadKey > 0) tpls.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey]);
  const gpus = usePolling(api.getGPUStatus, 60_000, [], { slow: true });
  const running = usePolling(api.getDockerContainers, 15_000, []);
  const [sel, setSel] = useState<StackTemplate | null>(null);
  const [name, setName] = useState('');
  const [paths, setPaths] = useState<Record<string, string>>({});
  const [tz, setTz] = useState('Europe/Amsterdam');
  const [gpu, setGpu] = useState<'none' | 'intel' | 'amd' | 'nvidia'>('none');
  // host ports as typed (text, so a half-typed number is allowed) and what the check says about them
  const [ports, setPorts] = useState<Record<string, string>>({});
  const [portConflicts, setPortConflicts] = useState<StackPortConflict[]>([]);
  const [page, setPage] = useState(0);
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  // Installations in progress, one per stack: you can install the next app while the first is still downloading.
  const [installs, setInstalls] = useState<{ name: string; unit: string }[]>([]);
  const closeInstall = (unit: string) => setInstalls((l) => l.filter((i) => i.unit !== unit));
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const vendors = Array.from(new Set((gpus.data?.gpus ?? []).map((g) => g.vendor)));
  const installed = useMemo(() => new Set((running.data?.containers ?? []).map((c) => c.stack).filter((s): s is string => !!s)), [running.data]);

  const tdata = tpls.data;
  const categories = useMemo(() => Array.from(new Set((tdata?.templates ?? []).map((x) => x.category))), [tdata]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (tdata?.templates ?? []).filter(
      (x) => (category === 'all' || x.category === category) && (q === '' || `${x.name} ${x.description} ${categoryLabel(x.category)}`.toLowerCase().includes(q)),
    );
  }, [tdata, category, query]);
  const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const cur = Math.min(page, pages - 1);

  // A new filter starts at the first page.
  useEffect(() => setPage(0), [category, query]);

  function pick(x: StackTemplate) {
    setSel(x);
    setName(x.id);
    setPaths(Object.fromEntries(x.paths.map((p) => [p.key, p.default])));
    const usable = vendors.filter((v) => x.gpu_vendors?.includes(v as GPUVendor));
    setGpu(x.gpu_service && usable.length === 1 ? (usable[0] as 'intel' | 'amd' | 'nvidia') : 'none');
    setPorts(Object.fromEntries((x.port_specs ?? []).map((s) => [s.key, String(s.host)])));
    setPortConflicts([]);
    setNotice(null);
  }

  // The chosen ports as numbers; null while one of them is not a valid port yet.
  const chosenPorts = useMemo((): Record<string, number> | null => {
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(ports)) {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 1 || n > 65535) return null;
      out[k] = n;
    }
    return out;
  }, [ports]);
  const portsKey = JSON.stringify(chosenPorts);

  // Ask the NAS (a moment after the last keystroke) which of these ports are taken: by a running program, by another app
  // that is stopped right now, or by Sharvara itself.
  useEffect(() => {
    if (!sel || chosenPorts === null) {
      setPortConflicts([]);
      return;
    }
    let live = true;
    const h = setTimeout(() => {
      api.checkStackPorts(sel.id, chosenPorts).then(
        (r) => live && setPortConflicts(r.conflicts ?? []),
        () => live && setPortConflicts([]),
      );
    }, 350);
    return () => {
      live = false;
      clearTimeout(h);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, portsKey]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!sel) return;
    setBusy(true);
    setNotice(null);
    try {
      const r = await api.createStack({ template: sel.id, name, paths, tz, gpu, ports: chosenPorts ?? undefined });
      setNotice(null);
      if (r.unit_name) setInstalls((l) => [...l, { name: r.name, unit: r.unit_name }]);
      else setNotice({ ok: true, text: r.message });
      setSel(null);
      onCreated();
      running.refresh();
    } catch (err) {
      setNotice({ ok: false, text: err instanceof ApiError ? (err.detail ?? err.code) : t('Unknown error') });
    } finally {
      setBusy(false);
    }
  }

  const chip = (active: boolean) =>
    `rounded-full border px-3 py-1 text-xs transition ${active ? 'border-cyan-500 bg-cyan-500/10 text-cyan-300' : 'border-slate-700 text-slate-400 hover:border-slate-500 hover:text-slate-200'}`;

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
      <div className="mb-1 flex items-baseline justify-between">
        <h2 className="text-sm font-medium text-slate-200">{t('App store')}</h2>
        <span className="text-xs text-slate-500">{t('installs into /opt/stacks, manageable in Dockge')}</span>
      </div>
      <Help className="mb-4 text-xs text-slate-500">
        {t('Pick an app and it is installed and started right away. A GPU can be chosen here or assigned later per container.')}
      </Help>

      {installs.map((i) => (
        <InstallProgress key={i.unit} name={i.name} unit={i.unit} onChanged={() => { onCreated(); running.refresh(); }} onClose={() => closeInstall(i.unit)} />
      ))}

      {notice && (
        <p className={`mb-3 rounded-lg border px-4 py-2 text-sm ${notice.ok ? 'border-emerald-900/50 bg-emerald-950/20 text-emerald-300' : 'border-red-900/50 bg-red-950/20 text-red-300'}`}>
          {notice.text}
        </p>
      )}
      {tpls.loading && !tdata && (
        <div className="flex items-center gap-2 text-sm text-cyan-400"><Loader2 size={15} className="animate-spin" /> {t('Loading…')}</div>
      )}
      {tdata && !tdata.docker_running && (
        <p className="mb-3 text-xs text-amber-400">{t('Docker is not running (waiting for a healthy pool) — installing is possible once Docker is active.')}</p>
      )}

      {tdata && !sel && (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="relative min-w-[12rem] flex-1">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input className={`${input} !pl-8`} placeholder={t('Search apps…')} value={query} onChange={(e) => setQuery(e.target.value)} aria-label={t('Search apps')} />
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" className={chip(category === 'all')} onClick={() => setCategory('all')}>{t('All')}</button>
              {categories.map((c) => (
                <button key={c} type="button" className={chip(category === c)} onClick={() => setCategory(c)}>{categoryLabel(c)}</button>
              ))}
            </div>
          </div>

          {shown.length === 0 && <p className="py-6 text-center text-sm text-slate-500">{t('No apps match your search.')}</p>}
          <ul className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-950/30">
            {shown.slice(cur * PAGE_SIZE, (cur + 1) * PAGE_SIZE).map((x) => {
              const have = installed.has(x.id);
              return (
                <li key={x.id} className="flex flex-wrap items-center gap-4 p-4">
                  <AppIcon id={x.id} name={x.name} />
                  <div className="min-w-0 flex-1 basis-60">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-slate-100">{x.name}</span>
                      <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] text-slate-400">{categoryLabel(x.category)}</span>
                      {x.gpu_service && <span className="rounded-full bg-cyan-500/10 px-2 py-0.5 text-[11px] text-cyan-300">GPU</span>}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-400">{x.description}</p>
                    {x.ports.length > 0 && <p className="mt-1 font-mono text-[11px] text-slate-600">{t('ports {list}', { list: x.ports.join(', ') })}</p>}
                  </div>
                  {have ? (
                    <span className="flex items-center gap-1.5 text-xs text-emerald-400"><CheckCircle2 size={14} /> {t('Installed')}</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => pick(x)}
                      className="rounded-lg bg-cyan-500 px-4 py-1.5 text-sm font-medium text-slate-950 hover:bg-cyan-400"
                    >
                      {t('Install')}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>

          {pages > 1 && (
            <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
              <button
                type="button"
                onClick={() => setPage(cur - 1)}
                disabled={cur === 0}
                className="flex items-center gap-1 rounded-md border border-slate-700 px-3 py-1.5 text-slate-300 hover:border-cyan-500 hover:text-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft size={14} /> {t('Previous')}
              </button>
              <span>{t('Page {page} of {pages} · {n} apps', { page: cur + 1, pages, n: shown.length })}</span>
              <button
                type="button"
                onClick={() => setPage(cur + 1)}
                disabled={cur >= pages - 1}
                className="flex items-center gap-1 rounded-md border border-slate-700 px-3 py-1.5 text-slate-300 hover:border-cyan-500 hover:text-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {t('Next')} <ChevronRight size={14} />
              </button>
            </div>
          )}
        </>
      )}

      {tdata && sel && (
        <form onSubmit={submit} className="space-y-4">
          <button type="button" onClick={() => setSel(null)} className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-200">
            <ArrowLeft size={13} /> {t('Back to the store')}
          </button>
          <div className="flex items-center gap-4">
            <AppIcon id={sel.id} name={sel.name} size={72} />
            <div>
              <h3 className="text-base font-medium text-slate-100">{sel.name}</h3>
              <p className="text-xs text-slate-400">{sel.description}</p>
              {sel.ports.length > 0 && <p className="mt-1 font-mono text-[11px] text-slate-600">{t('ports {list}', { list: sel.ports.join(', ') })}</p>}
            </div>
          </div>
          {sel.notes && (
            <p className="rounded-lg border border-amber-900/50 bg-amber-950/10 px-3 py-2 text-xs text-amber-300">{sel.notes}</p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs text-slate-400">
              {t('Stack name')}
              <input className={input} value={name} onChange={(e) => setName(e.target.value)} pattern="[a-z0-9][a-z0-9_\-]{0,31}" required />
            </label>
            <label className="text-xs text-slate-400">
              {t('Time zone')}
              <input className={input} value={tz} onChange={(e) => setTz(e.target.value)} required />
            </label>
            {sel.paths.map((p) => (
              <label key={p.key} className="text-xs text-slate-400 sm:col-span-2">
                {p.label} {p.media && <span className="text-slate-600">{t('(existing data, never modified)')}</span>}
                <input className={`${input} font-mono`} value={paths[p.key] ?? ''} onChange={(e) => setPaths({ ...paths, [p.key]: e.target.value })} required />
              </label>
            ))}
            {sel.port_specs && sel.port_specs.length > 0 && (
              <fieldset className="sm:col-span-2">
                <legend className="text-xs text-slate-400">{t('Ports on the NAS')}</legend>
                <div className="mt-1.5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {sel.port_specs.map((s) => {
                    const bad = portConflicts.filter((c) => c.key === s.key);
                    const invalid = ports[s.key] !== undefined && (!Number.isInteger(Number(ports[s.key])) || Number(ports[s.key]) < 1 || Number(ports[s.key]) > 65535);
                    return (
                      <label key={s.key} className="text-xs text-slate-400">
                        {t('Port {port}', { port: s.host })} <span className="text-slate-600">({t('{protos}, in the app {port}', { protos: s.protos.join('/'), port: s.container })})</span>
                        <input
                          className={`${input} font-mono ${bad.length > 0 || invalid ? 'border-red-700' : ''}`}
                          inputMode="numeric"
                          value={ports[s.key] ?? ''}
                          onChange={(e) => setPorts({ ...ports, [s.key]: e.target.value.trim() })}
                          aria-label={t('Port on the NAS for {port}', { port: s.host })}
                        />
                        {s.bind === 'loopback' && <span className="mt-0.5 block text-slate-600">{t('only reachable on the NAS itself')}</span>}
                        {s.bind === 'host' && <span className="mt-0.5 block text-slate-600">{t('only on the address of the NAS')}</span>}
                        {invalid && <span className="mt-0.5 block text-red-300">{t('Not a valid port (1 to 65535).')}</span>}
                        {bad.map((c) => (
                          <span key={c.proto} className="mt-0.5 block text-red-300">{c.reason}.</span>
                        ))}
                      </label>
                    );
                  })}
                </div>
                <p className="mt-1.5 text-[11px] text-slate-600">{t('Only the port on the NAS changes; the port inside the app stays as it is.')}</p>
              </fieldset>
            )}
            {(!sel.port_specs || sel.port_specs.length === 0) && sel.ports.length > 0 && (
              <p className="text-xs text-slate-500 sm:col-span-2">
                {t('This app uses the network of the NAS itself: the ports ({list}) are fixed.', { list: sel.ports.join(', ') })}
                {portConflicts.length > 0 && <span className="mt-1 block text-red-300">{portConflicts.map((c) => c.reason).join('; ')}. {t('First stop whatever uses that port.')}</span>}
              </p>
            )}
            {sel.gpu_service && (
              <label className="text-xs text-slate-400">
                {t('GPU for {service}', { service: sel.gpu_service })}
                <select className={input} value={gpu} onChange={(e) => setGpu(e.target.value as typeof gpu)}>
                  <option value="none">{t('None')}</option>
                  {vendors.filter((v) => sel.gpu_vendors?.includes(v as GPUVendor)).map((v) => (
                    <option key={v} value={v}>{v}</option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <p className="text-xs text-slate-500">
            {t('Missing folders are created (owner 1000:1000). Passwords the app needs are generated at random and stored in its compose.yaml.')}
          </p>
          <button
            type="submit"
            disabled={busy || !tdata.docker_running || chosenPorts === null || portConflicts.length > 0}
            className="flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {busy ? <Loader2 size={15} className="animate-spin" /> : <Rocket size={15} />}
            {t('Install and start')}
          </button>
        </form>
      )}
    </div>
  );
}

// One installation: downloading the images, starting the containers, checking that they run. A successful one tidies itself up.
function InstallProgress({ name, unit, onChanged, onClose }: { name: string; unit: string; onChanged: () => void; onClose: () => void }) {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    if (ok !== true) return;
    const timer = setTimeout(onClose, 12000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ok]);
  return (
    <div className={`mb-3 rounded-lg border px-4 py-3 ${ok === false ? 'border-red-900/50 bg-red-950/10' : ok ? 'border-emerald-900/50 bg-emerald-950/10' : 'border-cyan-900/50 bg-cyan-950/10'}`}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-slate-200">
          {ok === null ? t('Installing') : ok ? t('Installed') : t('Installation failed')}: {name}
        </p>
        <button onClick={onClose} aria-label={t('Close')} className="text-slate-500 hover:text-slate-200">
          <X size={15} />
        </button>
      </div>
      <OperationProgress
        unitName={unit}
        onDone={(s) => {
          setOk(s.result === 'success');
          onChanged();
        }}
      />
    </div>
  );
}
