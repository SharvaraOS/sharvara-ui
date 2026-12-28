// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

// Settings of an app: the fields its template offers, in a dialog from the card of the app. The values live in the .env of the
// app; secrets are never shown again (only "set"). Only what was changed is sent, and saving recreates the app.

import { useEffect, useState } from 'react';
import { Loader2, Plus, SlidersHorizontal, Trash2, TriangleAlert } from 'lucide-react';
import { fieldInput, fieldLabel, Hint } from '@/components/Field';
import { Modal } from '@/components/Modal';
import { useReconfirm } from '@/components/ReconfirmPrompt';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { L, t } from '@/lib/i18n';
import type { AppField, AppFieldInput, AppFieldState, AppFieldsResponse } from '@/lib/types';

type Row = Record<string, string>;
// What was changed on this page, by key. A key that is not here is left as it is.
type Draft = Record<string, { value?: string; rows?: Row[]; clear?: boolean; replace?: boolean }>;

// The texts of the fields come from the template, in English. Every one that exists is marked here so that it can be translated.
const FROM_TEMPLATE = [
  L('Authtoken'),
  L('From dashboard.ngrok.com, under Your Authtoken. It stays on this NAS and is not shown again.'),
  L('Public addresses'),
  L('Each row gives one app on this NAS a public web address. Leave the list empty and nothing is public.'),
  L('Anyone who knows the address can reach the app, from anywhere. Only do this for an app with its own login, and never for the dashboard of the NAS.'),
  L('Name'),
  L('Port of the app on this NAS'),
  L('Address (optional)'),
];
const tt = (s: string) => (FROM_TEMPLATE.includes(s) ? t(s) : s); // i18n-dynamic

const REASONS: Record<string, string> = {
  'made-before-settings': L('This app was made before apps had settings, so there is nothing to change here.'),
  'no-settings': L('This app has no settings.'),
  'compose-changed': L('The compose file of this app was edited and no longer uses these settings. Change them in the compose file.'),
};

const btn = 'flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:border-cyan-500 hover:text-cyan-400 disabled:cursor-not-allowed disabled:opacity-40';
const primary = 'flex items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-1.5 text-xs font-medium text-slate-950 hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40';

/** The button on the card of an app with settings. */
export function AppSettingsButton({ stack, onSaved, className }: { stack: string; onSaved: () => void; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className={className ?? btn} onClick={() => setOpen(true)} title={t('Change the settings of this app')}>
        <SlidersHorizontal size={12} /> {t('Settings@@app')}
      </button>
      {open && <AppSettingsDialog stack={stack} onClose={() => setOpen(false)} onSaved={onSaved} />}
    </>
  );
}

function sameRows(a: Row[], b: Row[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function AppSettingsDialog({ stack, onClose, onSaved }: { stack: string; onClose: () => void; onSaved: () => void }) {
  const [data, setData] = useState<AppFieldsResponse | null>(null);
  const [loadError, setLoadError] = useState('');
  const [draft, setDraft] = useState<Draft>({});
  const [ack, setAck] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  // a secret or a public address asks for the password when it was not confirmed recently
  const { guard, prompt } = useReconfirm();
  const locked = saving || prompt !== null;

  useEffect(() => {
    let alive = true;
    api
      .getStackFields(stack)
      .then((r) => alive && setData(r))
      .catch((e) => alive && setLoadError(e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error')));
    return () => {
      alive = false;
    };
  }, [stack]);

  const title = t('Settings of {name}', { name: data?.name || stack });
  const close = () => !saving && onClose();

  if (loadError) {
    return (
      <Modal title={title} onClose={close}>
        <p className="text-sm text-red-400">{loadError}</p>
      </Modal>
    );
  }
  if (!data) {
    return (
      <Modal title={title} onClose={close}>
        <Loader2 size={16} className="animate-spin text-cyan-400" />
      </Modal>
    );
  }
  if (!data.supported) {
    return (
      <Modal title={title} onClose={close}>
        <p className="text-sm text-slate-400">{REASONS[data.reason] ? t(REASONS[data.reason] as string) : t('This app has no settings.')}</p> {/* i18n-dynamic */}
      </Modal>
    );
  }

  const states = new Map<string, AppFieldState>(data.states.map((s) => [s.key, s]));
  const dirtyKeys = Object.keys(draft);
  // fields that make the app reachable from outside and are being changed: the owner has to say yes first
  const exposing = data.fields.filter((f) => f.exposes && draft[f.key] && ((draft[f.key]?.rows?.length ?? 0) > 0 || draft[f.key]?.replace));
  const needAck = exposing.length > 0;
  const incomplete = data.fields.some((f) => f.type === 'list' && draft[f.key]?.rows?.some((r) => (f.columns ?? []).some((c) => c.required && !(r[c.key] ?? '').trim())));
  const canSave = dirtyKeys.length > 0 && !locked && !incomplete && (!needAck || ack);

  function set(key: string, d: Draft[string] | null) {
    setMessage(null);
    setDraft((cur) => {
      const next = { ...cur };
      if (d === null) delete next[key];
      else next[key] = d;
      return next;
    });
  }

  async function save() {
    if (!data) return;
    const values: Record<string, AppFieldInput> = {};
    for (const [key, d] of Object.entries(draft)) {
      const f = data.fields.find((x) => x.key === key);
      if (!f) continue;
      values[key] = f.type === 'list' ? { rows: d.rows ?? [] } : { value: d.value ?? '' };
    }
    // the errors are handled in here: after the password this runs again, without a caller that could show them
    await guard(async () => {
      setSaving(true);
      setMessage(null);
      try {
        const r = await api.setStackFields(stack, values, needAck && ack);
        setData({ ...data, states: r.states });
        setDraft({});
        setAck(false);
        setMessage({ kind: 'ok', text: r.restarted ? t('Saved. The app was restarted with the new settings.') : t('Nothing was changed.') });
        onSaved();
      } catch (e) {
        if (e instanceof ApiError && e.code === 'password_reconfirmation_required') throw e;
        setMessage({ kind: 'error', text: e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error') });
      } finally {
        setSaving(false);
      }
    });
  }

  return (
    <Modal title={title} onClose={close}>
      <div className="space-y-5">
        {data.fields.map((f) => (
          <FieldEditor key={f.key} field={f} state={states.get(f.key)} draft={draft[f.key]} onChange={(d) => set(f.key, d)} disabled={locked} />
        ))}

        {needAck && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
            <p className="flex items-start gap-2">
              <TriangleAlert size={14} className="mt-0.5 shrink-0" />
              <span>{exposing.map((f) => tt(f.warn)).join(' ')}</span>
            </p>
            <label className="mt-2 flex items-start gap-2">
              <input type="checkbox" className="mt-0.5" checked={ack} onChange={(e) => setAck(e.target.checked)} disabled={locked} />
              <span>{t('I understand this, and the app has its own login.')}</span>
            </label>
          </div>
        )}

        {prompt}
        {message && <p className={`text-xs ${message.kind === 'ok' ? 'text-emerald-400' : 'break-words text-red-400'}`}>{message.text}</p>}
        {saving && <p className="text-xs text-slate-500">{t('Saving and restarting the app. This can take a minute.')}</p>}

        <div className="flex items-center justify-end gap-2 border-t border-slate-800 pt-4">
          <button className={btn} onClick={close} disabled={saving}>
            {t('Close')}
          </button>
          <button className={primary} onClick={() => void save()} disabled={!canSave}>
            {saving && <Loader2 size={12} className="animate-spin" />} {t('Save and restart the app')}
          </button>
        </div>
      </div>
    </Modal>
  );
}

function FieldEditor({
  field: f,
  state,
  draft,
  onChange,
  disabled,
}: {
  field: AppField;
  state: AppFieldState | undefined;
  draft: Draft[string] | undefined;
  onChange: (d: Draft[string] | null) => void;
  disabled: boolean;
}) {
  const label = tt(f.label);
  const help = f.help ? tt(f.help) : null;

  if (f.type === 'bool') {
    const orig = state?.value === 'true';
    const cur = draft ? draft.value === 'true' : orig;
    return (
      <div>
        <label className="flex items-center gap-2 text-sm text-slate-200">
          <input type="checkbox" checked={cur} disabled={disabled} onChange={(e) => onChange(e.target.checked === orig ? null : { value: e.target.checked ? 'true' : 'false' })} />
          {label}
        </label>
        {help && <Hint>{help}</Hint>}
      </div>
    );
  }

  if (f.type === 'secret') {
    const isSet = !!state?.set;
    const cleared = !!draft?.clear;
    return (
      <div>
        <label className={fieldLabel}>
          {label}
          <input
            type="password"
            autoComplete="new-password"
            className={fieldInput('w-full max-w-md')}
            disabled={disabled || cleared}
            value={draft?.value ?? ''}
            placeholder={cleared ? t('Will be removed') : isSet ? t('Set. Type to replace it.') : t('Not set')}
            onChange={(e) => onChange(e.target.value === '' ? null : { value: e.target.value })}
          />
        </label>
        <div className="mt-1 flex items-center gap-3">
          {isSet && !cleared && !draft && (
            <button className="text-xs text-slate-500 hover:text-red-400" disabled={disabled} onClick={() => onChange({ value: '', clear: true })}>
              {t('Remove the saved value')}
            </button>
          )}
          {cleared && (
            <button className="text-xs text-slate-400 hover:text-cyan-400" disabled={disabled} onClick={() => onChange(null)}>
              {t('Keep it')}
            </button>
          )}
        </div>
        {help && <Hint>{help}</Hint>}
      </div>
    );
  }

  if (f.type === 'choice') {
    const orig = state?.value ?? f.default;
    return (
      <div>
        <label className={fieldLabel}>
          {label}
          <select className={fieldInput('max-w-md')} disabled={disabled} value={draft?.value ?? orig} onChange={(e) => onChange(e.target.value === orig ? null : { value: e.target.value })}>
            {(f.choices ?? []).map((c) => (
              <option key={c.value} value={c.value}>
                {tt(c.label)}
              </option>
            ))}
          </select>
        </label>
        {help && <Hint>{help}</Hint>}
      </div>
    );
  }

  if (f.type === 'list') return <ListEditor field={f} label={label} help={help} state={state} draft={draft} onChange={onChange} disabled={disabled} />;

  const orig = state?.value ?? '';
  return (
    <div>
      <label className={fieldLabel}>
        {label}
        <input className={fieldInput('max-w-md')} disabled={disabled} maxLength={f.max_len || 200} value={draft?.value ?? orig} onChange={(e) => onChange(e.target.value === orig ? null : { value: e.target.value })} />
      </label>
      {help && <Hint>{help}</Hint>}
    </div>
  );
}

function ListEditor({
  field: f,
  label,
  help,
  state,
  draft,
  onChange,
  disabled,
}: {
  field: AppField;
  label: string;
  help: string | null;
  state: AppFieldState | undefined;
  draft: Draft[string] | undefined;
  onChange: (d: Draft[string] | null) => void;
  disabled: boolean;
}) {
  const cols = f.columns ?? [];
  const orig: Row[] = state?.rows ?? [];
  const rows = draft?.rows ?? orig;
  const max = f.max_rows || 20;
  const update = (next: Row[]) => onChange(sameRows(next, orig) && !draft?.replace ? null : { rows: next, replace: draft?.replace });

  // a list somebody wrote by hand, with options this page does not know: it stays as it is unless it is replaced on purpose
  if (state?.unreadable && !draft?.replace) {
    return (
      <div>
        <p className={fieldLabel}>{label}</p>
        <div className="mt-1.5 rounded-lg border border-slate-700 p-3 text-xs text-slate-400">
          <p>{t('This list was written by hand and has options this page cannot show. It is kept as it is.')}</p>
          <button className={`${btn} mt-2`} disabled={disabled} onClick={() => onChange({ rows: [], replace: true })}>
            {t('Replace it with a list made here')}
          </button>
        </div>
        {help && <Hint>{help}</Hint>}
      </div>
    );
  }

  return (
    <div>
      <p className={fieldLabel}>{label}</p>
      <div className="mt-1.5 space-y-2">
        {rows.length === 0 && <p className="text-xs text-slate-600">{t('Nothing yet.')}</p>}
        {rows.map((r, i) => (
          <div key={i} className="flex items-end gap-2">
            <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-3">
              {cols.map((c) => (
                <label key={c.key} className="block text-[11px] text-slate-500">
                  {tt(c.label)}
                  {c.choices && c.choices.length > 0 ? (
                    <select className={fieldInput()} disabled={disabled} value={r[c.key] ?? ''} onChange={(e) => update(rows.map((x, j) => (j === i ? { ...x, [c.key]: e.target.value } : x)))}>
                      <option value="" />
                      {c.choices.map((ch) => (
                        <option key={ch.value} value={ch.value}>
                          {tt(ch.label)}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      className={fieldInput()}
                      disabled={disabled}
                      maxLength={c.max_len || 200}
                      inputMode={c.key === 'port' ? 'numeric' : undefined}
                      value={r[c.key] ?? ''}
                      onChange={(e) => update(rows.map((x, j) => (j === i ? { ...x, [c.key]: e.target.value } : x)))}
                    />
                  )}
                </label>
              ))}
            </div>
            <button className="mb-1.5 shrink-0 text-slate-500 hover:text-red-400" disabled={disabled} aria-label={t('Remove this row')} title={t('Remove this row')} onClick={() => update(rows.filter((_, j) => j !== i))}>
              <Trash2 size={15} />
            </button>
          </div>
        ))}
        <button className={btn} disabled={disabled || rows.length >= max} onClick={() => update([...rows, {}])}>
          <Plus size={12} /> {t('Add a row')}
        </button>
        {draft?.replace && (
          <button className="block text-xs text-slate-500 hover:text-cyan-400" disabled={disabled} onClick={() => onChange(null)}>
            {t('Keep the list that was written by hand')}
          </button>
        )}
      </div>
      {help && <Hint>{help}</Hint>}
    </div>
  );
}
