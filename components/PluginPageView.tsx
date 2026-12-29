// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

// The page of a plugin. The plugin sends a DESCRIPTION, never HTML or script: this file draws it with the dashboard's own
// parts, and every text of the plugin goes in as plain text (a React text node, never innerHTML). The parts are a closed list: status,
// field, action, note, link, table and upload. Secrets only ever go in; the page never receives one, only whether it is set.

import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, CircleDashed, ExternalLink, KeyRound, Loader2, Play, XCircle } from 'lucide-react';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { formatBytes } from '@/lib/format';
import { L, locale, t } from '@/lib/i18n';
import type { PluginActionStateName, PluginPageData, PluginUIItem, PluginUISection } from '@/lib/types';
import { Help } from '@/components/Help';
import { pluginBtn, pluginCard, pluginText as pick } from '@/components/PluginBits';
import { Tabs } from '@/components/Tabs';
import { PluginZones } from '@/components/PluginZones';
import { usePolling } from '@/hooks/usePolling';

const input = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 outline-none focus:border-cyan-500 disabled:opacity-50';
const primary = 'rounded-lg bg-cyan-500 px-4 py-1.5 text-sm font-medium text-slate-950 hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40';

type Draft = Record<string, string | number | boolean>;

function errText(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === 'network_error') return t('Connection lost');
    return err.detail || err.code;
  }
  return t('Failed');
}

/** What a field holds before the owner has touched it: the saved value, else its default, else off for a toggle. */
function initial(page: PluginPageData): Draft {
  const d: Draft = {};
  for (const sec of page.ui.sections) {
    for (const it of sec.items) {
      if (it.type !== 'field' || !it.key || it.kind === 'secret') continue;
      const v = page.values[it.key];
      if (v !== undefined) d[it.key] = v;
      else if (it.default !== undefined) d[it.key] = it.default;
      else if (it.kind === 'toggle') d[it.key] = false;
    }
  }
  return d;
}

/** The same rule agentd uses: it shows when the field it looks at has exactly that value (an unset toggle is off). */
function shows(it: PluginUIItem, d: Draft, toggles: Set<string>): boolean {
  const v = it.visible_if;
  if (!v) return true;
  const cur = d[v.field] ?? (toggles.has(v.field) ? false : undefined);
  return cur === v.equals;
}

const STATE_LABEL: Record<PluginActionStateName, string> = { idle: '', running: L('Running…'), ok: L('Done'), failed: L('Failed') };

export function PluginPageView({ id }: { id: string }) {
  const [page, setPage] = useState<PluginPageData | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const [draft, setDraft] = useState<Draft>({});
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const [cleared, setCleared] = useState<Record<string, boolean>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [needPw, setNeedPw] = useState<(() => Promise<void>) | null>(null);
  const [pw, setPw] = useState('');
  const [confirming, setConfirming] = useState('');
  // the upload that is running: which field, and how far
  const [sending, setSending] = useState<{ item: string; percent: number } | null>(null);
  const [outputs, setOutputs] = useState<Record<string, string>>({});
  const saving = useRef(false);
  // which part of the page is open when it has more than two sections; kept in the address (#deel-2) so a reload lands on it again
  const [part, setPart] = useState(0);
  // the interfaces this plugin makes: what may be reached through them is set here (#access opens that part)
  const access = usePolling(api.getAccessNetworks, 4_000, []);
  const zones = access.data?.zones.filter((z) => z.plugin === id) ?? [];
  useEffect(() => {
    const read = () => {
      const m = /^#deel-([1-9])$/.exec(window.location.hash);
      setPart(window.location.hash === '#access' ? -1 : m ? Number(m[1]) - 1 : 0);
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, [id]);
  function openPart(i: number) {
    setPart(i);
    // the access part has a name of its own: its number depends on how many sections the plugin has
    const hash = page && i === page.ui.sections.length ? '#access' : `#deel-${i + 1}`;
    try {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${hash}`);
    } catch {
      /* an address that cannot be set only costs the deep link */
    }
  }

  const reset = useCallback((p: PluginPageData) => {
    setPage(p);
    setDraft(initial(p));
    setSecrets({});
    setCleared({});
  }, []);

  useEffect(() => {
    let off = false;
    setPage(null);
    setLoadErr('');
    api.getPluginPage(id).then((p) => { if (!off) reset(p); }).catch((e) => { if (!off) setLoadErr(errText(e)); });
    return () => { off = true; };
  }, [id, reset]);

  // status and the state of the buttons refresh by themselves while the page is open (the settings being typed are not touched)
  useEffect(() => {
    if (!page) return;
    let off = false;
    const tick = async () => {
      if (document.hidden || saving.current) return;
      try {
        const s = await api.getPluginPageStatus(id);
        if (!off) setPage((p) => (p ? { ...p, status: s.status, tables: s.tables, cut: s.cut, too_large: s.too_large, updated: s.updated, actions: s.actions } : p));
      } catch {
        /* a missed refresh is not worth a message; the next one tries again */
      }
    };
    const h = setInterval(() => void tick(), 3000);
    return () => { off = true; clearInterval(h); };
  }, [id, !!page]); // eslint-disable-line react-hooks/exhaustive-deps

  // the output of a button: fetched when it has run (or is running), again each time its state changes, and every two seconds while
  // it is running (a job may print something the owner has to act on, such as an address to log in, long before it is finished)
  const stateKey = page ? page.actions.map((a) => `${a.id}:${a.state}`).join(',') : '';
  const running = !!page && page.actions.some((a) => a.state === 'running');
  const [beat, setBeat] = useState(0);
  useEffect(() => {
    if (!running) return;
    const h = setInterval(() => { if (!document.hidden) setBeat((n) => n + 1); }, 2000);
    return () => clearInterval(h);
  }, [running]);
  useEffect(() => {
    if (!page) return;
    let off = false;
    for (const a of page.actions) {
      if (a.state === 'idle') continue;
      api.getPluginActionOutput(id, a.id).then((o) => { if (!off) setOutputs((x) => ({ ...x, [a.id]: o.output })); }).catch(() => undefined);
    }
    return () => { off = true; };
  }, [id, stateKey, beat]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loadErr) return <p className="rounded-lg border border-red-900/50 bg-red-950/20 p-3 text-sm text-red-300">{loadErr}</p>;
  if (!page) return <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 size={14} className="animate-spin" /> {t('Loading…')}</p>;

  const cur = page;
  const toggles = new Set<string>();
  for (const sec of cur.ui.sections) for (const it of sec.items) if (it.type === 'field' && it.kind === 'toggle' && it.key) toggles.add(it.key);
  const base = initial(cur);

  // what would be sent: only what changed; a secret only when something was typed or it is being cleared
  const change: Record<string, string | number | boolean | null> = {};
  for (const sec of cur.ui.sections) {
    for (const it of sec.items) {
      if (it.type !== 'field' || !it.key) continue;
      if (it.kind === 'secret') {
        if (cleared[it.key]) change[it.key] = null;
        else if ((secrets[it.key] ?? '') !== '') change[it.key] = secrets[it.key] ?? '';
      } else if (draft[it.key] !== base[it.key]) {
        change[it.key] = draft[it.key] ?? null;
      }
    }
  }
  const dirty = Object.keys(change).length > 0;

  // a visible, required field must have a value; the plugin and agentd check the rest
  const missing: string[] = [];
  for (const sec of cur.ui.sections) {
    for (const it of sec.items) {
      if (it.type !== 'field' || !it.required || !it.key || !shows(it, draft, toggles)) continue;
      const has = it.kind === 'secret'
        ? (secrets[it.key] ?? '') !== '' || (cur.secret_set[it.key] && !cleared[it.key])
        : draft[it.key] !== undefined && String(draft[it.key]).trim() !== '';
      if (!has) missing.push(pick(it.label));
    }
  }

  async function withPassword(f: () => Promise<void>) {
    setBusy(true);
    setMsg(null);
    saving.current = true;
    try {
      await f();
      setNeedPw(null);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'password_reconfirmation_required') setNeedPw(() => f);
      else setMsg({ ok: false, text: e instanceof ApiError || !(e instanceof Error) ? errText(e) : e.message });
    } finally {
      setBusy(false);
      saving.current = false;
    }
  }

  async function reconfirm() {
    if (!needPw) return;
    setBusy(true);
    try {
      await api.reconfirmPassword(pw);
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
      setBusy(false);
      return;
    }
    setPw('');
    const f = needPw;
    setBusy(false);
    await withPassword(f);
  }

  const save = () => withPassword(async () => {
    reset(await api.savePluginPage(id, change));
    setMsg({ ok: true, text: t('Saved.') });
  });

  const press = (action: string) => withPassword(async () => {
    setConfirming('');
    const r = await api.startPluginAction(id, action);
    setPage((p) => (p ? { ...p, actions: p.actions.map((a) => (a.id === action ? { ...a, state: r.state } : a)) } : p));
  });

  // only the list of files is taken from the new page: what is typed in the fields stays
  const refreshFiles = async () => {
    const p = await api.getPluginPage(id);
    setPage((old) => (old ? { ...old, files: p.files } : old));
  };
  const upload = (item: string, maxMiB: number, files: File[]) => withPassword(async () => {
    try {
      for (const file of files) {
        if (file.size > maxMiB * 1048576) throw new Error(t('{name} is larger than {count} MiB.', { name: file.name, count: maxMiB }));
        setSending({ item, percent: 0 });
        await api.uploadPluginFile(id, item, file, (sent) => setSending({ item, percent: Math.floor((sent / file.size) * 100) }));
      }
    } finally {
      setSending(null);
      await refreshFiles().catch(() => undefined);
    }
  });
  const removeFile = (item: string, name: string) => withPassword(async () => {
    await api.deletePluginFile(id, item, name);
    await refreshFiles();
  });

  // the parts of the page: the sections the plugin describes, plus the access part when the plugin makes an interface
  const accessPart = cur.ui.sections.length;
  const parts = accessPart + (zones.length > 0 ? 1 : 0);
  const tabbed = parts > 2;
  const open = part < 0 ? (zones.length > 0 ? accessPart : 0) : Math.min(part, parts - 1);
  const needsValue = (sec: PluginUISection) => sec.items.some((it) => it.type === 'field' && it.required && !!it.key && shows(it, draft, toggles) && missing.includes(pick(it.label)));
  const hasFields = (sec: PluginUISection) => sec.items.some((i) => i.type === 'field');

  const blocked = cur.revoked;
  const hasStatus = cur.ui.sections.some((s) => s.items.some((i) => i.type === 'status' || i.type === 'table'));

  function renderItem(it: PluginUIItem, key: string) {
    if (!shows(it, draft, toggles)) return null;
    switch (it.type) {
      case 'status': {
        const v = it.key ? cur.status[it.key] : undefined;
        const known = typeof v === 'string' ? it.values?.[v] : undefined;
        const text = known ? pick(known) : v === undefined || v === '' ? '—' : it.format === 'bool' || typeof v === 'boolean' ? (v ? t('Yes') : t('No')) : String(v);
        // agentd only lets an https address through for a link; checked again here before it becomes something to click
        const address = it.format === 'link' && typeof v === 'string' && v.startsWith('https://') ? v : '';
        return (
          <div key={key} className="flex flex-wrap items-baseline justify-between gap-2 border-t border-slate-800/60 py-1.5 text-sm first:border-t-0">
            <span className="text-slate-400">{pick(it.label)}</span>
            {address ? (
              <a href={address} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 break-all text-cyan-400 hover:underline">
                {address} <ExternalLink size={12} className="shrink-0" />
              </a>
            ) : (
              <span className="text-slate-200">{text}</span>
            )}
          </div>
        );
      }
      case 'table': {
        const rows = (it.key && cur.tables?.[it.key]) || [];
        return (
          <div key={key}>
            <h4 className="mb-1 text-xs font-medium text-slate-400">{pick(it.label)}</h4>
            {rows.length === 0 ? (
              <p className="text-sm text-slate-500">—</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="text-xs text-slate-500">
                      {(it.columns ?? []).map((c) => <th key={c.key} className="py-1 pr-4 font-normal">{pick(c.label)}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, ri) => (
                      <tr key={ri} className="border-t border-slate-800/60">
                        {(it.columns ?? []).map((c) => <td key={c.key} className="break-words py-1.5 pr-4 text-slate-200">{row[c.key] || '—'}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {it.key && cur.cut?.includes(it.key) && <p className="mt-1 text-xs text-amber-300">{t('Only the first {count} rows are shown.', { count: rows.length })}</p>}
          </div>
        );
      }
      case 'upload': {
        const files = (it.id && cur.files?.[it.id]) || [];
        const off = busy || blocked || cur.actions.some((a) => a.state === 'running');
        return (
          <div key={key}>
            <p className="mb-1 text-xs text-slate-400">{pick(it.label)}</p>
            {files.map((f) => (
              <div key={f.name} className="flex flex-wrap items-center gap-3 py-1 text-sm">
                <span className="break-all text-slate-200">{f.name}</span>
                <span className="text-xs text-slate-500">{formatBytes(f.size, 1)}</span>
                <button type="button" className={pluginBtn} disabled={off} onClick={() => void removeFile(it.id!, f.name)}>{t('Remove')}</button>
              </div>
            ))}
            <label className={`${pluginBtn} mt-1 inline-block ${off ? 'pointer-events-none opacity-40' : 'cursor-pointer'}`}>
              {t('Choose file')}
              <input
                type="file" className="hidden" multiple disabled={off} accept={(it.accept ?? []).join(',')}
                onChange={(e) => {
                  const chosen = Array.from(e.target.files ?? []);
                  e.target.value = '';
                  if (chosen.length > 0) void upload(it.id!, it.max_mib ?? 0, chosen);
                }}
              />
            </label>
            {sending && sending.item === it.id && <span className="ml-3 text-xs text-cyan-400">{sending.percent}%</span>}
            {it.help && <p className="mt-1 text-xs text-slate-500">{pick(it.help)}</p>}
          </div>
        );
      }
      case 'note':
        return <p key={key} className="whitespace-pre-line text-xs text-slate-500">{pick(it.text)}</p>;
      case 'link':
        // a plain https address as a link: opens only on a click, never on its own; the destination is shown
        return (
          <p key={key} className="text-sm">
            <a href={it.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-cyan-400 hover:underline">
              {pick(it.label)} <ExternalLink size={12} />
            </a>
            <span className="ml-2 text-xs text-slate-500">{it.url}</span>
          </p>
        );
      case 'action': {
        const st = cur.actions.find((a) => a.id === it.id)?.state ?? 'idle';
        const out = it.id ? outputs[it.id] : '';
        const running = st === 'running';
        const anyRunning = cur.actions.some((a) => a.state === 'running');
        return (
          <div key={key}>
            <div className="flex flex-wrap items-center gap-3">
              {confirming === it.id ? (
                <>
                  <span className="text-xs text-amber-200">{pick(it.confirm)}</span>
                  <button className={primary} disabled={busy || blocked} onClick={() => void press(it.id!)}>{t('Yes, do it')}</button>
                  <button className={pluginBtn} onClick={() => setConfirming('')}>{t('Cancel')}</button>
                </>
              ) : (
                <button
                  className={`${pluginBtn} flex items-center gap-1.5`}
                  disabled={busy || blocked || anyRunning || dirty}
                  title={dirty ? t('Save the settings first') : undefined}
                  onClick={() => (it.confirm ? setConfirming(it.id!) : void press(it.id!))}
                >
                  {running ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />} {pick(it.label)}
                </button>
              )}
              {st !== 'idle' && (
                <span className={`flex items-center gap-1 text-xs ${st === 'ok' ? 'text-emerald-400' : st === 'failed' ? 'text-red-400' : 'text-cyan-400'}`}>
                  {st === 'ok' ? <CheckCircle2 size={13} /> : st === 'failed' ? <XCircle size={13} /> : <CircleDashed size={13} />}
                  {/* i18n-dynamic */}
                  {t(STATE_LABEL[st])}
                </span>
              )}
            </div>
            {st !== 'idle' && out && (
              <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-slate-800 bg-slate-950/60 p-3 font-sans text-xs text-slate-300">{out}</pre>
            )}
          </div>
        );
      }
      case 'field':
        return it.key ? <div key={key}>{renderField(it)}</div> : null;
    }
  }

  // a function that returns JSX, not a component: a component defined here would be a new one on every keystroke and lose the focus
  function renderField(it: PluginUIItem) {
    const k = it.key!;
    const label = (
      <label className="mb-1 block text-xs text-slate-400" htmlFor={`pf-${k}`}>
        {pick(it.label)}{it.required && <span className="ml-0.5 text-amber-300">*</span>}
      </label>
    );
    const help = it.help ? <p className="mt-1 text-xs text-slate-500">{pick(it.help)}</p> : null;
    switch (it.kind) {
      case 'toggle':
        return (
          <div>
            <label className="flex items-center gap-2 text-sm text-slate-300">
              <input id={`pf-${k}`} type="checkbox" disabled={blocked} checked={draft[k] === true} onChange={(e) => setDraft({ ...draft, [k]: e.target.checked })} />
              {pick(it.label)}
            </label>
            {help}
          </div>
        );
      case 'select':
        return (
          <div>
            {label}
            <select id={`pf-${k}`} className={input} disabled={blocked} value={String(draft[k] ?? '')} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}>
              {draft[k] === undefined && <option value="" />}
              {(it.options ?? []).map((o) => <option key={o.value} value={o.value}>{pick(o.label)}</option>)}
            </select>
            {help}
          </div>
        );
      case 'number':
        return (
          <div>
            {label}
            <input
              id={`pf-${k}`} type="number" className={`${input} max-w-xs`} disabled={blocked} min={it.min} max={it.max} step={1}
              value={draft[k] === undefined ? '' : String(draft[k])}
              onChange={(e) => {
                const n = e.target.value === '' ? undefined : Number(e.target.value);
                const next = { ...draft };
                if (n === undefined || !Number.isFinite(n)) delete next[k];
                else next[k] = Math.trunc(n);
                setDraft(next);
              }}
            />
            {help}
          </div>
        );
      case 'secret': {
        const isSet = cur.secret_set[k] && !cleared[k];
        return (
          <div>
            {label}
            <div className="flex items-center gap-2">
              <input
                id={`pf-${k}`} type="password" className={input} disabled={blocked} autoComplete="new-password" maxLength={it.max_len ?? 200}
                placeholder={isSet ? t('Set. Type to replace.') : ''}
                value={secrets[k] ?? ''}
                onChange={(e) => { setSecrets({ ...secrets, [k]: e.target.value }); setCleared({ ...cleared, [k]: false }); }}
              />
              {cur.secret_set[k] && !it.required && (
                <button className={pluginBtn} type="button" disabled={blocked} onClick={() => { setCleared({ ...cleared, [k]: !cleared[k] }); setSecrets({ ...secrets, [k]: '' }); }}>
                  {cleared[k] ? t('Keep') : t('Clear')}
                </button>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-500">{t('A secret is never shown again once it is saved.')}</p>
            {help}
          </div>
        );
      }
      default:
        return (
          <div>
            {label}
            <input
              id={`pf-${k}`} type="text" className={input} disabled={blocked} maxLength={it.max_len ?? 200} autoComplete="off"
              value={String(draft[k] ?? '')} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}
            />
            {help}
          </div>
        );
    }
  }

  return (
    <div className="space-y-5">
      {blocked && (
        <p className="flex items-start gap-2 rounded-lg border border-red-900/50 bg-red-950/20 p-3 text-sm text-red-300">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" /> {t('This plugin or its publisher key has been revoked. Remove it.')}
        </p>
      )}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-100">{cur.title} <span className="text-xs font-normal text-slate-500">{cur.name.trim().toLowerCase() !== cur.title.trim().toLowerCase() && <>{cur.name} </>}v{cur.version}</span></h2>
        {hasStatus && (
          <span className="text-xs text-slate-500">
            {cur.updated > 0 ? t('Status updated {when}', { when: new Date(cur.updated * 1000).toLocaleString(locale()) }) : t('The plugin has not reported a status yet.')}
          </span>
        )}
      </div>
      <Help className="text-xs text-slate-500">
        {t('This page is described by the plugin and drawn by Sharvara. The plugin cannot run anything in the dashboard. Settings are checked before they are saved, and a secret is stored but never shown again.')}
      </Help>

      {cur.too_large && <p className="text-xs text-amber-300">{t('The plugin reported more than can be shown.')}</p>}

      {/* A short page shows everything at once; from three sections on each gets a tab, so the page stays short. What you typed
          lives in this component, not in the tab, so switching tabs loses nothing. */}
      {tabbed && (
        <Tabs
          tabs={[
            ...cur.ui.sections.map((sec, si) => ({ id: String(si), label: pick(sec.title), badge: needsValue(sec) ? ('warn' as const) : undefined })),
            ...(zones.length > 0 ? [{ id: String(accessPart), label: t('Access'), badge: access.data?.apply.state === 'applying' ? ('warn' as const) : undefined }] : []),
          ]}
          active={String(open)}
          onChange={(v) => openPart(Number(v))}
        />
      )}
      {cur.ui.sections.map((sec, si) =>
        tabbed && si !== open ? null : (
          <div key={si} className={pluginCard}>
            {!tabbed && <h3 className="mb-3 text-sm font-medium text-slate-200">{pick(sec.title)}</h3>}
            <div className="space-y-3">{sec.items.map((it, ii) => renderItem(it, `${si}-${ii}`))}</div>
          </div>
        ),
      )}

      {needPw && (
        <div className="flex flex-wrap items-end gap-2 rounded-lg border border-amber-900/50 bg-amber-950/20 p-3">
          <label className="text-xs text-amber-200">
            <span className="mb-1 flex items-center gap-1"><KeyRound size={12} /> {t('Confirm your password to continue')}</span>
            <input type="password" className={input} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" />
          </label>
          <button className={pluginBtn} disabled={busy || pw === ''} onClick={() => void reconfirm()}>{t('Confirm')}</button>
          <button className={pluginBtn} onClick={() => { setNeedPw(null); setPw(''); }}>{t('Cancel')}</button>
        </div>
      )}

      {msg && (
        <p className={`rounded-lg border p-3 text-xs ${msg.ok ? 'border-emerald-900/50 bg-emerald-950/20 text-emerald-300' : 'border-red-900/50 bg-red-950/20 text-red-300'}`}>{msg.text}</p>
      )}

      {(dirty || (tabbed ? open < accessPart && hasFields(cur.ui.sections[open]!) : cur.ui.sections.some(hasFields))) && (
        <div className="flex flex-wrap items-center gap-3">
          <button className={primary} disabled={busy || blocked || !dirty || missing.length > 0} onClick={() => void save()}>
            {busy ? <Loader2 size={14} className="mr-1 inline animate-spin" /> : null}{t('Save')}
          </button>
          {dirty && <button className={pluginBtn} disabled={busy} onClick={() => reset(cur)}>{t('Discard changes')}</button>}
          {missing.length > 0 && <span className="text-xs text-amber-300">{t('Still needed: {list}', { list: missing.join(', ') })}</span>}
        </div>
      )}

      {/* stays mounted while another tab is open, so that a choice that is not applied yet is not lost */}
      {access.data && zones.length > 0 && (
        <div hidden={tabbed && open !== accessPart}>
          <PluginZones data={access.data} zones={zones} error={access.error} refresh={access.refresh} />
        </div>
      )}
    </div>
  );
}
