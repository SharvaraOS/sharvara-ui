// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

import { L, t } from './i18n.ts';

// Names for the long operations (units sharvara-op-<slug>-<id>) and the scheduled maintenance, for the task list and the pop-up.

/** What a maintenance run is doing (maintsched.RunState). */
export const PHASE: Record<string, string> = {
  preflight: L('Pre-checks'),
  deferred: L('Postponed'),
  diff: L('Reviewing the changes'),
  sync: L('Updating the parity (sync)'),
  scrub: L('Checking (scrub)'),
  status: L('Making the report'),
};

/** Why a maintenance run did not succeed (the broker's verdict). */
const RESULTS: Record<string, string> = {
  quarantine: L('blocked by the Safety Engine'),
  preflight_abort: L('stopped by the pre-checks'),
  preflight_repair: L('stopped by the pre-checks'),
  error: L('failed'),
  skipped: L('skipped: another maintenance task was running'),
};

/** A label or log line of a maintenance run comes as a code ("phase:sync", "result:quarantine"): put it in words. */
export function operationText(line: string): string {
  const [kind, code = ''] = line.split(':', 2);
  const key = kind === 'phase' ? PHASE[code] : kind === 'result' ? RESULTS[code] : undefined;
  return key ? t(key) : line; // i18n-dynamic
}

const NAMES: Record<string, string> = {
  maintenance: L('Maintenance (sync and scrub)'),
  'extra-sync': L('Extra sync'),
  'docker-storage-move': L('Move Docker storage'),
  'docker-storage-cleanup': L('Remove old Docker storage'),
  'stack-create': L('Install app'),
  'docker-remove': L('Remove app'),
  'snapraid-sync': L('SnapRAID sync'),
  'snapraid-scrub': L('SnapRAID scrub'),
  'snapraid-fix': L('SnapRAID repair'),
  'snapraid-check': L('SnapRAID check'),
  'cache-move': L('Mover (cache to pool)'),
  'cache-drain': L('Empty cache (Mover + sync)'),
  'cache-pin': L('Pin folder to the cache'),
  'cache-member-add': L('Add cache disk'),
  'cache-member-replace': L('Replace cache disk'),
  'cache-member-remove': L('Remove cache disk'),
  'pool-replace-start': L('Replace disk'),
  'pool-replace-control': L('Replace disk (control)'),
  'extra-pool-member': L('Extra pool: change disk'),
  'extra-pool-scrub': L('Extra pool: scrub'),
  'extra-pool-degraded': L('Extra pool: repair'),
  'extra-pool-snapshot': L('Extra pool: snapshot'),
  'btrfs-scrub-start': L('Btrfs scrub'),
  'replication-run': L('Replication'),
  'replication-pull': L('Restore from the replica'),
  'snapshot-now': L('Take snapshot'),
  'snapshot-restore': L('Restore snapshot'),
  'apt-upgrade': L('Install system updates'),
  'driver-profile-switch': L('Switch driver'),
};

/** The name of an operation (in the language that is on), from the slug in its unit name. */
export function operationName(slug: string): string {
  const key = NAMES[slug];
  return key ? t(key) : slug.replace(/-/g, ' '); // i18n-dynamic
}

/** The slug of a unit name (sharvara-op-<slug>-<8 hex>.service) or of a maintenance run (sharvara-run-<slug>-<start>). */
export function slugOfUnit(unit: string): string {
  const run = /^sharvara-run-(.+)-\d+$/.exec(unit);
  if (run?.[1]) return run[1];
  const s = unit.replace(/^sharvara-op-/, '').replace(/\.service$/, '');
  return s.length > 9 ? s.slice(0, -9) : s;
}
