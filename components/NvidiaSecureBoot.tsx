// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

import Link from 'next/link';
import { t } from '@/lib/i18n';
import { tx } from '@/lib/i18n-react';

// The commands are not translated. The key is the one DKMS makes on Debian when it builds the driver.
const CHECK_STATE = 'mokutil --sb-state';
const IMPORT_KEY = 'sudo mokutil --import /var/lib/dkms/mok.pub';
const CHECK_DRIVER = 'sudo nvidia-smi';

function Command({ children }: { children: string }) {
  return <code className="mt-1 block overflow-x-auto rounded bg-slate-950 px-2 py-1 font-mono text-xs text-slate-200">{children}</code>;
}

/**
 * Why an NVIDIA card and Secure Boot clash, and how to enroll the driver's signing key (MOK) for those who keep Secure
 * Boot on. Always visible, not behind the explanations switch: without it the driver silently does not load.
 */
export function NvidiaSecureBoot() {
  return (
    <section className="rounded-2xl border border-amber-900/50 bg-amber-950/20 p-5 text-sm text-slate-300">
      <h2 className="mb-2 font-medium text-amber-300">{t('NVIDIA and Secure Boot')}</h2>
      <p>{t('With an NVIDIA card, turn Secure Boot off in the firmware (BIOS/UEFI) settings of the computer. If you want to keep Secure Boot on, enroll the key that signs the driver, with the steps below. This has not been tested on a real NVIDIA card.')}</p>
      <ol className="mt-3 list-decimal space-y-2 pl-5">
        <li>
          {tx('Open the {terminal} (turn it on under Settings > Access) or connect with SSH, and sign in with the Linux account from the first start.', {
            terminal: <Link className="text-cyan-400 hover:underline" href="/shell/">{t('web terminal')}</Link>,
          })}
        </li>
        <li>
          {t('Check that Secure Boot is on:')}
          <Command>{CHECK_STATE}</Command>
        </li>
        <li>
          {t('Offer the key to the computer. After your own password it asks for a new one-time password, twice. Use only letters and digits: the next screen may use a US keyboard layout.')}
          <Command>{IMPORT_KEY}</Command>
          <span className="mt-1 block text-xs text-slate-400">{t('If the file does not exist, the driver has not been built yet: install it first with the driver profile on this page.')}</span>
        </li>
        <li>{t('Restart the NAS with a monitor and keyboard connected; this step cannot be done remotely. A blue screen appears for about 10 seconds: press a key.')}</li>
        <li>{tx('Choose {menu}, type the one-time password and restart.', { menu: <strong className="font-medium text-slate-100">{'Enroll MOK → Continue → Yes'}</strong> })}</li>
        <li>
          {t('Check that the driver works:')}
          <Command>{CHECK_DRIVER}</Command>
        </li>
      </ol>
      <p className="mt-3 text-xs text-slate-400">{t('You do this once: kernel updates keep using the same key. After reinstalling Sharvara, do it again. If you missed the blue screen, start again at step 3.')}</p>
    </section>
  );
}
