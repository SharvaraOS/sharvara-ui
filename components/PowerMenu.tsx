// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, Power, PowerOff, RotateCw } from 'lucide-react';
import { AdminChannelGate } from '@/components/AdminChannelGate';
import { ConfirmActionPanel } from '@/components/ConfirmActionPanel';
import { Modal } from '@/components/Modal';
import { useAuth } from '@/hooks/useAuth';
import { useConfirmAction } from '@/hooks/useConfirmAction';
import * as api from '@/lib/api';
import { t } from '@/lib/i18n';

type Action = 'reboot' | 'poweroff';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function answers(): Promise<boolean> {
  try {
    return (await fetch('/healthz', { cache: 'no-store' })).ok;
  } catch {
    return false;
  }
}

/**
 * After the confirmation: watches /healthz. It first waits until the NAS has gone (it is going down), then for a restart
 * until it is back, and reloads the page by itself. After a shutdown it only says that the NAS is off.
 */
function WaitForNas({ action, onClose }: { action: Action; onClose: () => void }) {
  const [phase, setPhase] = useState<'going' | 'down' | 'back' | 'stuck'>('going');
  useEffect(() => {
    let stop = false;
    const started = Date.now();
    void (async () => {
      let gone = false;
      while (!stop && Date.now() - started < 150_000) {
        if (!(await answers())) {
          gone = true;
          break;
        }
        await sleep(2000);
      }
      if (stop) return;
      if (!gone) return setPhase('stuck');
      setPhase('down');
      if (action === 'poweroff') return;
      while (!stop && Date.now() - started < 1_200_000) {
        if (await answers()) {
          setPhase('back');
          await sleep(1500);
          if (!stop) window.location.reload();
          return;
        }
        await sleep(3000);
      }
      if (!stop) setPhase('stuck');
    })();
    return () => {
      stop = true;
    };
  }, [action]);

  const off = action === 'poweroff';
  const busy = phase === 'going' || (phase === 'down' && !off) || phase === 'back';
  const text =
    phase === 'going'
      ? off ? t('Shutting down…') : t('Restarting…')
      : phase === 'back'
        ? t('The NAS is back. Reloading…')
        : phase === 'down'
          ? off ? t('The NAS has shut down. You can close this page. To use it again, start the machine.') : t('The NAS is restarting. This page comes back by itself, usually within a minute or two.')
          : off ? t('The NAS still answers. Shutting down can take a while when virtual machines are running; look again in a moment.') : t('The NAS has not come back within 20 minutes. Look at it at the console.');
  return (
    <div className="mt-4 flex items-start gap-3 rounded-lg border border-slate-700 bg-slate-950/60 p-4 text-sm text-slate-200" role="status">
      {busy ? <Loader2 size={16} className="mt-0.5 shrink-0 animate-spin text-cyan-400" /> : <PowerOff size={16} className="mt-0.5 shrink-0 text-slate-400" />}
      <div className="flex-1">
        <p>{text}</p>
        {!busy && (
          <button onClick={onClose} className="mt-3 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800">
            {t('Close')}
          </button>
        )}
      </div>
    </div>
  );
}

/** The confirmation of one action. Its own component so the hook keeps one API function for its whole life. */
function PowerDialog({ action, onClose }: { action: Action; onClose: () => void }) {
  const off = action === 'poweroff';
  const run = useConfirmAction<Record<string, never>>((dry, tok) => (off ? api.systemPoweroff(dry, tok) : api.systemReboot(dry, tok)));
  useEffect(() => {
    void run.preview(); // the question and what it would stop appear at once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Once it is under way the question is gone: a screen of its own that only offers Close when the NAS is off or does not come back.
  // (Closing it earlier would stop the page from reloading by itself.)
  if (run.state.kind === 'done') {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" role="dialog" aria-modal="true" aria-label={off ? t('Shutting down…') : t('Restarting…')}>
        <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-xl">
          <h3 className="text-sm font-medium text-slate-100">{off ? t('Shut down the NAS') : t('Restart the NAS')}</h3>
          <WaitForNas action={action} onClose={onClose} />
        </div>
      </div>
    );
  }
  return (
    <Modal title={off ? t('Shut down the NAS') : t('Restart the NAS')} onClose={onClose}>
      <AdminChannelGate>
        <p className="text-sm text-slate-400">
          {off ? t('The NAS switches off completely and stays off until somebody starts it.') : t('The NAS shuts down and starts again by itself.')}
        </p>
        <ConfirmActionPanel
          state={run.state}
          onConfirm={(p) => void run.confirm(p)}
          onReset={() => {
            run.reset();
            onClose();
          }}
          confirmButtonLabel={off ? t('Confirm shutdown') : t('Confirm restart')}
        />
      </AdminChannelGate>
    </Modal>
  );
}

/** The power button at the far right of the header (admins only): restart or shut down the NAS, each behind a confirmation. */
export function PowerMenu() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [action, setAction] = useState<Action | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open]);
  if (user?.role !== 'admin') return null;
  const pick = (a: Action) => {
    setOpen(false);
    setAction(a);
  };
  const item = 'flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-200 hover:bg-slate-800';
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={t('Power')}
        aria-haspopup="menu"
        aria-expanded={open}
        title={t('Power')}
        className="flex items-center rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
      >
        <Power size={17} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-30 mt-2 w-48 overflow-hidden rounded-xl border border-slate-700 bg-slate-900 shadow-xl">
          <button role="menuitem" className={item} onClick={() => pick('reboot')}>
            <RotateCw size={14} className="text-amber-400" /> {t('Restart')}
          </button>
          <button role="menuitem" className={`${item} border-t border-slate-800`} onClick={() => pick('poweroff')}>
            <Power size={14} className="text-red-400" /> {t('Shut down')}
          </button>
        </div>
      )}
      {/* In document.body, not here: the header has backdrop-blur, and that makes it the frame of everything fixed inside it. */}
      {action && createPortal(<PowerDialog key={action} action={action} onClose={() => setAction(null)} />, document.body)}
    </div>
  );
}
