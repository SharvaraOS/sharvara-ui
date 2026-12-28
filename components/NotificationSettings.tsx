// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { L, locale, t } from '@/lib/i18n';
import { NotifyConfig, NotifyResult, Severity } from '@/lib/types';
import { Help } from '@/components/Help';

const input = 'mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 outline-none focus:border-cyan-500 disabled:opacity-50';
const btn = 'rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40';
const SEVERITIES: { value: Severity; label: string }[] = [
  { value: 'info', label: L('Everything (info and higher)') },
  { value: 'warning', label: L('Warnings and critical') },
  { value: 'critical', label: L('Critical only') },
];
const SEV_STYLE: Record<Severity, string> = { info: 'text-slate-400', warning: 'text-amber-400', critical: 'text-red-400' };

type Secrets = { ntfyToken: string; discordWebhook: string; emailPassword: string; telegramToken: string; webhookUrl: string; webhookAuth: string };
const NO_SECRETS: Secrets = { ntfyToken: '', discordWebhook: '', emailPassword: '', telegramToken: '', webhookUrl: '', webhookAuth: '' };

function errText(e: unknown): string {
  return e instanceof ApiError ? (e.detail ?? e.code) : t('Unknown error');
}

function summary(results?: NotifyResult[], skipped?: string) {
  if (skipped) return <span className="text-slate-500">{t('not sent: {reason}', { reason: skipped })}</span>;
  if (!results?.length) return <span className="text-slate-500">—</span>;
  return (
    <span>
      {results.map((r) => (
        <span key={r.channel} className={`mr-2 ${r.ok ? 'text-emerald-400' : 'text-red-400'}`} title={r.detail}>
          {r.ok ? '✓' : '✗'} {r.channel}{!r.ok && r.detail ? `: ${r.detail}` : ''}
        </span>
      ))}
    </span>
  );
}

/** Notifications: channels (ntfy, Discord, Telegram, webhook, e-mail), routing, quiet hours, history. Admin channel only. */
export function NotificationSettings() {
  const { data, error, refresh } = usePolling(api.getNotifications, 30_000, []);
  const [form, setForm] = useState<NotifyConfig | null>(null);
  const [secrets, setSecrets] = useState<Secrets>(NO_SECRETS);
  const [clear, setClear] = useState<string[]>([]);
  const [loadedFor, setLoadedFor] = useState('');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [testRes, setTestRes] = useState<Record<string, NotifyResult | undefined>>({});

  // Re-fill the form only when the SERVER side changed, so polling never clobbers typing.
  useEffect(() => {
    if (!data) return;
    const key = JSON.stringify(data.config);
    if (key === loadedFor) return;
    setLoadedFor(key);
    setForm(JSON.parse(key) as NotifyConfig);
    setSecrets(NO_SECRETS);
    setClear([]);
  }, [data, loadedFor]);

  if (!data || !form) {
    return error ? <p className="text-sm text-red-300">{t('Cannot fetch the notifications: {message}', { message: error.message })}</p> : null;
  }
  const cfg = data.config;
  const dirty =
    JSON.stringify({ ...form }) !== JSON.stringify(JSON.parse(loadedFor)) ||
    Object.values(secrets).some((v) => v !== '') || clear.length > 0;

  const set = <K extends keyof NotifyConfig>(k: K, v: NotifyConfig[K]) => setForm({ ...form, [k]: v });
  const setNtfy = (p: Partial<NotifyConfig['ntfy']>) => set('ntfy', { ...form.ntfy, ...p });
  const setDiscord = (p: Partial<NotifyConfig['discord']>) => set('discord', { ...form.discord, ...p });
  const setEmail = (p: Partial<NotifyConfig['email']>) => set('email', { ...form.email, ...p });
  const setTelegram = (p: Partial<NotifyConfig['telegram']>) => set('telegram', { ...form.telegram, ...p });
  const setWebhook = (p: Partial<NotifyConfig['webhook']>) => set('webhook', { ...form.webhook, ...p });
  const toggleClear = (name: string) => setClear(clear.includes(name) ? clear.filter((c) => c !== name) : [...clear, name]);

  async function save() {
    if (!form) return;
    setBusy('save');
    setMsg(null);
    try {
      const body: NotifyConfig = JSON.parse(JSON.stringify(form));
      if (secrets.ntfyToken) body.ntfy.token = secrets.ntfyToken;
      if (secrets.discordWebhook) body.discord.webhook = secrets.discordWebhook;
      if (secrets.emailPassword) body.email.password = secrets.emailPassword;
      if (secrets.telegramToken) body.telegram.token = secrets.telegramToken;
      if (secrets.webhookUrl) body.webhook.url = secrets.webhookUrl;
      if (secrets.webhookAuth) body.webhook.auth = secrets.webhookAuth;
      await api.saveNotifications(body, clear);
      setMsg({ ok: true, text: t('Saved.') });
      setSecrets(NO_SECRETS);
      setClear([]);
      refresh(); // the effect above re-fills the form once the saved config arrives
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy('');
    }
  }

  async function test(channel: string) {
    setBusy('test-' + channel);
    setTestRes({ ...testRes, [channel]: undefined });
    try {
      const r = await api.testNotification(channel);
      setTestRes((prev) => ({ ...prev, [channel]: r.results[0] }));
      refresh();
    } catch (e) {
      setTestRes((prev) => ({ ...prev, [channel]: { channel, ok: false, detail: errText(e) } }));
    } finally {
      setBusy('');
    }
  }

  const testBtn = (channel: string, enabled: boolean) => (
    <span className="flex items-center gap-3">
      <button type="button" className={btn} disabled={!!busy || dirty || !enabled} title={dirty ? t('Save first') : enabled ? '' : t('Turn the channel on first and save')} onClick={() => void test(channel)}>
        {busy === 'test-' + channel ? '…' : t('Send a test message')}
      </button>
      {testRes[channel] && (
        <span className={`text-xs ${testRes[channel]!.ok ? 'text-emerald-400' : 'text-red-400'}`}>
          {testRes[channel]!.ok ? t('Delivered.') : t('Failed: {reason}', { reason: testRes[channel]!.detail ?? t('unknown error') })}
        </span>
      )}
    </span>
  );

  const sevSelect = (value: Severity, onChange: (s: Severity) => void, label: string) => (
    <label className="block text-xs text-slate-500">
      {t('Report at')}
      <select aria-label={label} className={input} value={value} onChange={(e) => onChange(e.target.value as Severity)}>
        {/* i18n-dynamic */}
        {SEVERITIES.map((s) => <option key={s.value} value={s.value}>{t(s.label)}</option>)}
      </select>
    </label>
  );

  const secretField = (label: string, has: boolean, name: string, key: keyof Secrets, placeholder: string) => (
    <div>
      <label className="text-xs text-slate-500" htmlFor={`sec-${name}`}>{label}</label>
      <input
        id={`sec-${name}`} type="password" autoComplete="off" className={input}
        value={secrets[key]} disabled={clear.includes(name)}
        placeholder={has && !clear.includes(name) ? t('•••••• (set — leave empty to keep)') : placeholder}
        onChange={(e) => setSecrets({ ...secrets, [key]: e.target.value })}
      />
      {has && (
        <label className="mt-1 flex items-center gap-2 text-xs text-slate-500">
          <input type="checkbox" checked={clear.includes(name)} onChange={() => toggleClear(name)} /> {t('Remove when saving')}
        </label>
      )}
    </div>
  );

  const card = 'rounded-xl border border-slate-800 p-4';

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
      <h2 className="mb-1 flex items-center gap-2 text-sm font-medium text-slate-300">
        <Bell size={15} className="text-cyan-400" />
        {t('Notifications')}
      </h2>
      <Help className="mb-4 text-xs text-slate-500">
        {t('A notification for a problem with the pool, the maintenance, the Mover or new security updates. Turn on at least one channel. Critical notifications always get through, even in the quiet hours.')}
      </Help>
      {!data.sender_ok && <p className="mb-3 rounded-lg border border-red-900/50 bg-red-950/20 px-3 py-2 text-xs text-red-300">{t('The sending program (sharvara-notify-send) is not installed: nothing can be sent.')}</p>}

      <div className="space-y-4">
        {/* ntfy */}
        <div className={card}>
          <label className="flex items-center gap-2 text-sm text-slate-200">
            <input type="checkbox" checked={form.ntfy.enabled} onChange={(e) => setNtfy({ enabled: e.target.checked })} /> ntfy <span className="text-xs text-slate-500">— {t('push to your phone (ntfy.sh or your own server)')}</span>
          </label>
          {form.ntfy.enabled && (
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs text-slate-500" htmlFor="ntfy-server">{t('Server')}</label>
                <input id="ntfy-server" className={input} value={form.ntfy.server} onChange={(e) => setNtfy({ server: e.target.value })} spellCheck={false} />
              </div>
              <div>
                <label className="text-xs text-slate-500" htmlFor="ntfy-topic">{t('Topic (choose something unguessable)')}</label>
                <input id="ntfy-topic" className={input} value={form.ntfy.topic} onChange={(e) => setNtfy({ topic: e.target.value })} spellCheck={false} autoComplete="off" />
              </div>
              {secretField(t('Access token (optional)'), cfg.ntfy_has_token, 'ntfy_token', 'ntfyToken', t('only needed for a protected topic'))}
              {sevSelect(form.ntfy.min_severity, (s) => setNtfy({ min_severity: s }), t('ntfy severity'))}
              <div className="sm:col-span-2">{testBtn('ntfy', cfg.ntfy.enabled)}</div>
            </div>
          )}
        </div>

        {/* Discord */}
        <div className={card}>
          <label className="flex items-center gap-2 text-sm text-slate-200">
            <input type="checkbox" checked={form.discord.enabled} onChange={(e) => setDiscord({ enabled: e.target.checked })} /> Discord <span className="text-xs text-slate-500">— {t('via a webhook in a server channel')}</span>
          </label>
          {form.discord.enabled && (
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {secretField(t('Webhook address'), cfg.discord_has_webhook, 'discord_webhook', 'discordWebhook', 'https://discord.com/api/webhooks/…')}
              {sevSelect(form.discord.min_severity, (s) => setDiscord({ min_severity: s }), t('Discord severity'))}
              <div className="sm:col-span-2">{testBtn('discord', cfg.discord.enabled)}</div>
            </div>
          )}
        </div>

        {/* Telegram */}
        <div className={card}>
          <label className="flex items-center gap-2 text-sm text-slate-200">
            <input type="checkbox" checked={form.telegram.enabled} onChange={(e) => setTelegram({ enabled: e.target.checked })} /> Telegram <span className="text-xs text-slate-500">— {t('via your own bot')}</span>
          </label>
          {form.telegram.enabled && (
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {secretField(t('Bot token'), cfg.telegram_has_token, 'telegram_token', 'telegramToken', '123456789:AAH…')}
              <div>
                <label className="text-xs text-slate-500" htmlFor="tg-chat">{t('Chat ID')}</label>
                <input id="tg-chat" className={input} value={form.telegram.chat_id} onChange={(e) => setTelegram({ chat_id: e.target.value })} spellCheck={false} autoComplete="off" placeholder={'123456789  /  -1001234567890  /  @channel'} />
              </div>
              <Help className="text-xs text-slate-500 sm:col-span-2">
                {t('Create a bot with @BotFather and copy its token. Send your bot a message first (or add it to your group), otherwise Telegram refuses to deliver. Look up the chat ID with @userinfobot, or use @name for a public channel.')}
              </Help>
              {sevSelect(form.telegram.min_severity, (s) => setTelegram({ min_severity: s }), t('Telegram severity'))}
              <div className="sm:col-span-2">{testBtn('telegram', cfg.telegram.enabled)}</div>
            </div>
          )}
        </div>

        {/* Webhook */}
        <div className={card}>
          <label className="flex items-center gap-2 text-sm text-slate-200">
            <input type="checkbox" checked={form.webhook.enabled} onChange={(e) => setWebhook({ enabled: e.target.checked })} /> Webhook <span className="text-xs text-slate-500">— {t('for Home Assistant, Gotify, n8n and your own scripts')}</span>
          </label>
          {form.webhook.enabled && (
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {secretField(t('Webhook address'), cfg.webhook_has_url, 'webhook_url', 'webhookUrl', 'http://192.168.1.10:8123/api/webhook/…')}
              {secretField(t('Authorization header (optional)'), cfg.webhook_has_auth, 'webhook_auth', 'webhookAuth', 'Bearer …')}
              <Help className="text-xs text-slate-500 sm:col-span-2">
                {t('Sends a JSON message by POST: title, message, priority (2, 5 or 8), severity, class, host and time. That is the format Gotify expects. A token in the address (Gotify: …/message?token=…) is stored as a secret.')}
              </Help>
              {sevSelect(form.webhook.min_severity, (s) => setWebhook({ min_severity: s }), t('Webhook severity'))}
              <div className="sm:col-span-2">{testBtn('webhook', cfg.webhook.enabled)}</div>
            </div>
          )}
        </div>

        {/* E-mail */}
        <div className={card}>
          <label className="flex items-center gap-2 text-sm text-slate-200">
            <input type="checkbox" checked={form.email.enabled} onChange={(e) => setEmail({ enabled: e.target.checked })} /> {t('Email')} <span className="text-xs text-slate-500">— {t('via an SMTP server')}</span>
          </label>
          {form.email.enabled && (
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs text-slate-500" htmlFor="smtp-host">{t('SMTP server')}</label>
                <input id="smtp-host" className={input} value={form.email.host} onChange={(e) => setEmail({ host: e.target.value })} spellCheck={false} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-500" htmlFor="smtp-port">{t('Port')}</label>
                  <input id="smtp-port" type="number" min={1} max={65535} className={input} value={form.email.port} onChange={(e) => setEmail({ port: Number(e.target.value) })} />
                </div>
                <div>
                  <label className="text-xs text-slate-500" htmlFor="smtp-sec">{t('Security')}</label>
                  <select id="smtp-sec" className={input} value={form.email.security} onChange={(e) => setEmail({ security: e.target.value as NotifyConfig['email']['security'] })}>
                    <option value="starttls">{'STARTTLS (587)'}</option>
                    <option value="tls">{'TLS (465)'}</option>
                    <option value="none">{t('None (local only)')}</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="text-xs text-slate-500" htmlFor="smtp-user">{t('Username (optional)')}</label>
                <input id="smtp-user" className={input} value={form.email.username} onChange={(e) => setEmail({ username: e.target.value })} autoComplete="off" spellCheck={false} />
              </div>
              {secretField(t('Password (optional)'), cfg.email_has_password, 'email_password', 'emailPassword', '')}
              <div>
                <label className="text-xs text-slate-500" htmlFor="smtp-from">{t('From address')}</label>
                <input id="smtp-from" className={input} value={form.email.from} onChange={(e) => setEmail({ from: e.target.value })} spellCheck={false} />
              </div>
              <div>
                <label className="text-xs text-slate-500" htmlFor="smtp-to">{t('To address')}</label>
                <input id="smtp-to" className={input} value={form.email.to} onChange={(e) => setEmail({ to: e.target.value })} spellCheck={false} />
              </div>
              {sevSelect(form.email.min_severity, (s) => setEmail({ min_severity: s }), t('Email severity'))}
              <div className="sm:col-span-2">{testBtn('email', cfg.email.enabled)}</div>
            </div>
          )}
        </div>

        {/* Stille uren */}
        <div className={card}>
          <h3 className="text-sm text-slate-200">{t('Quiet hours')}</h3>
          <Help className="text-xs text-slate-500">{t('Between these times no info or warning notifications are sent (critical ones are). Equal times turn this off. Time zone: {zone}.', { zone: data.timezone })}</Help>
          <div className="mt-2 flex items-center gap-3">
            <input aria-label={t('Quiet hours from')} type="time" className={`${input} !mt-0 w-32`} value={form.quiet.start} onChange={(e) => set('quiet', { ...form.quiet, start: e.target.value })} />
            <span className="text-slate-500">{t('to')}</span>
            <input aria-label={t('Quiet hours until')} type="time" className={`${input} !mt-0 w-32`} value={form.quiet.end} onChange={(e) => set('quiet', { ...form.quiet, end: e.target.value })} />
          </div>
        </div>

        {/* Gebeurtenissen */}
        <div className={card}>
          <h3 className="mb-2 text-sm text-slate-200">{t('What do you want to be notified about?')}</h3>
          <div className="space-y-1.5">
            {data.classes.filter((c) => c.id !== 'test').map((c) => (
              <label key={c.id} className="flex items-center gap-2 text-sm text-slate-300">
                <input type="checkbox" checked={form.events[c.id] ?? c.default} onChange={(e) => set('events', { ...form.events, [c.id]: e.target.checked })} />
                {/* i18n-dynamic */}
                {c.label} <span className={`text-xs ${SEV_STYLE[c.severity]}`}>({c.severity})</span>
              </label>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-4 flex items-center gap-3">
        <button type="button" className={btn} disabled={!!busy || !dirty} onClick={() => void save()}>{busy === 'save' ? '…' : t('Save')}</button>
        {dirty && <span className="text-xs text-slate-500">{t('There are unsaved changes.')}</span>}
      </div>
      {msg && <p className={`mt-3 text-sm ${msg.ok ? 'text-emerald-400' : 'text-red-400'}`}>{msg.text}</p>}

      <h3 className="mb-2 mt-6 text-xs font-medium text-slate-400">{t('Latest notifications')}</h3>
      {data.history.length === 0 ? (
        <p className="text-sm text-slate-500">{t('No notifications yet.')}</p>
      ) : (
        <table className="w-full text-left text-xs">
          <thead className="text-slate-500"><tr><th className="py-1.5 pr-3 font-medium">{t('Time')}</th><th className="py-1.5 pr-3 font-medium">{t('Notification')}</th><th className="py-1.5 font-medium">{t('Result')}</th></tr></thead>
          <tbody>
            {data.history.slice(0, 20).map((h, i) => (
              <tr key={i} className="border-t border-slate-800 align-top">
                <td className="whitespace-nowrap py-1.5 pr-3 text-slate-400">{new Date(h.time).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' })}</td>
                <td className="py-1.5 pr-3"><span className={SEV_STYLE[h.severity]}>●</span> <span className="text-slate-200">{h.title}</span></td>
                <td className="py-1.5">{summary(h.results, h.skipped)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
