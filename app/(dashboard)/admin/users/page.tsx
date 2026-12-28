// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { FormEvent, useState } from 'react';
import { KeyRound, ShieldOff, Trash2 } from 'lucide-react';
import { AdminChannelGate } from '@/components/AdminChannelGate';
import { useReconfirm } from '@/components/ReconfirmPrompt';
import { usePolling } from '@/hooks/usePolling';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import { t } from '@/lib/i18n';
import { ClientCertIssueResponse } from '@/lib/types';

export default function AdminUsersPage() {
  const { data, refresh } = usePolling(api.listClientCerts, 30_000, []);
  const [deviceName, setDeviceName] = useState('');
  const [issuing, setIssuing] = useState(false);
  const [issued, setIssued] = useState<ClientCertIssueResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);
  const { guard, prompt } = useReconfirm();

  async function handleIssue(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setIssuing(true);
    try {
      await guard(async () => {
        const res = await api.issueClientCert(deviceName);
        setIssued(res);
        setDeviceName('');
        refresh();
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.detail || err.code : t('Unknown error'));
    } finally {
      setIssuing(false);
    }
  }

  async function handleRevoke(fingerprint: string) {
    setRevoking(fingerprint);
    try {
      await api.revokeClientCert(fingerprint);
      refresh();
    } finally {
      setRevoking(null);
    }
  }

  function downloadP12() {
    if (!issued) return;
    const bytes = Uint8Array.from(atob(issued.p12_base64), (c) => c.charCodeAt(0));
    const blob = new Blob([bytes], { type: 'application/x-pkcs12' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${issued.cn}.p12`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <AdminChannelGate>
      <div className="max-w-2xl space-y-6">
        <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-medium text-slate-300">
            <KeyRound size={15} className="text-cyan-400" />
            {t('Add a new device')}
          </h2>
          <p className="mb-4 text-sm text-slate-500">
            {t('Issues a new client certificate for access to the admin channel (port 9787).')}
          </p>
          <form onSubmit={handleIssue} className="flex items-end gap-3">
            <div className="flex-1">
              <label htmlFor="device-name" className="mb-1.5 block text-xs font-medium text-slate-400">
                {t('Device name')}
              </label>
              <input
                id="device-name"
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                required
                placeholder={t('e.g. my-laptop')}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none ring-cyan-500/50 placeholder:text-slate-600 focus:border-cyan-500 focus:ring-2"
              />
            </div>
            <button
              type="submit"
              disabled={issuing}
              className="rounded-lg bg-cyan-500 px-4 py-2 text-sm font-medium text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {t('Issue')}
            </button>
          </form>
          {prompt}
          {error && <p className="mt-3 text-sm text-red-300">{error}</p>}

          {issued && (
            <div className="mt-4 rounded-lg border border-amber-900/50 bg-amber-950/20 p-4">
              <p className="mb-2 text-sm font-medium text-amber-300">
                {t('Certificate issued — the password is shown here only ONCE.')}
              </p>
              <dl className="space-y-1 text-xs text-amber-200/80">
                <div>
                  CN: <span className="font-mono">{issued.cn}</span>
                </div>
                <div>
                  Fingerprint: <span className="font-mono">{issued.fingerprint}</span>
                </div>
                <div>
                  {t('Password:')} <span className="font-mono">{issued.password}</span>
                </div>
              </dl>
              <button
                onClick={downloadP12}
                className="mt-3 rounded-lg border border-amber-700 px-3 py-1.5 text-xs text-amber-200 hover:bg-amber-900/30"
              >
                {t('Download .p12')}
              </button>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
          <h2 className="mb-3 text-sm font-medium text-slate-300">{t('Devices')}</h2>
          {!data?.certs || data.certs.length === 0 ? (
            <p className="text-sm text-slate-500">{t('No client certificates issued yet.')}</p>
          ) : (
            <div className="space-y-2">
              {data.certs.map((cert) => (
                <div
                  key={cert.fingerprint}
                  className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/40 px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm text-slate-200">{cert.cn}</p>
                    <p className="truncate font-mono text-xs text-slate-500">{cert.fingerprint}</p>
                  </div>
                  {cert.revoked ? (
                    <span className="flex shrink-0 items-center gap-1 rounded-full bg-red-500/10 px-2 py-0.5 text-[11px] text-red-400 ring-1 ring-red-500/20">
                      <ShieldOff size={11} />
                      {t('Revoked')}
                    </span>
                  ) : (
                    <button
                      onClick={() => handleRevoke(cert.fingerprint)}
                      disabled={revoking === cert.fingerprint}
                      className="flex shrink-0 items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-red-950/40 hover:text-red-300 disabled:opacity-50"
                    >
                      <Trash2 size={12} />
                      {t('Revoke')}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </AdminChannelGate>
  );
}
