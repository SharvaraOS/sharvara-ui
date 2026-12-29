// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

import { notifyChanged } from '@/lib/events';
import { changesState } from '@/lib/live';
import { t } from '@/lib/i18n';
import {
  ApiError,
  ClientCertIssueResponse,
  ClientCertListResponse,
  ApiKey,
  SpindownDisk,
  DiskFormatRequest,
  DiskFormatResponse,
  DockerAction,
  DockerContainersResponse,
  DockerInfo,
  DockerLogs,
  AptUpgradeResponse,
  BtrfsScrubResponse,
  CacheConfig,
  CacheMoveResponse,
  CacheOpResponse,
  ProtectionResponse,
  CacheStatusResponse,
  SystemSettings,
  NetworkStatus,
  AccessSettings,
  AccessStatus,
  ChannelPolicy,
  AcmeConfig,
  AcmeStatus,
  DomainStatus,
  AccessNetworksStatus,
  ReleaseChannel,
  ReleaseCheck,
  ReleaseStatus,
  FirewallMode,
  FirewallRule,
  CertStatus,
  NetworkRequest,
  UserInfo,
  NotifyConfig,
  NotifyResult,
  NotifyStatus,
  Role,
  PoolIntegrityResponse,
  PoolMessage,
  PoolRemoveDiskResponse,
  PoolReplaceInfo,
  PoolReplaceStartResponse,
  PoolReplaceControlResponse,
  MaintenanceConfig,
  MaintenanceInfo,
  SafetyThresholds,
  StackPortConflict,
  SafetyThresholdsInfo,
  AuditResponse,
  UpdateCheck,
  UpdatesStatus,
  AppFieldInput,
  AppFieldsResponse,
  AppFieldsSetResponse,
  DockerCleanupResult,
  JournalResponse,
  StackCreateRequest,
  StackTemplatesResponse,
  DriverProfile,
  DriverProfileStatusResponse,
  VFIOInfoResponse,
  VFIOSetResponse,
  DriverProfileSwitchResponse,
  GPUAssignment,
  GPUStatusResponse,
  GPUToggleResponse,
  LoginResponse,
  PoolAddDiskRequest,
  PoolCreateDisk,
  VMConsoleResponse,
  ISOUpload,
  ISOUploadBegin,
  VMControlResponse,
  VMEdit,
  VMEditResponse,
  VMCreateResponse,
  VMInfoResponse,
  VMSpec,
  PoolCreateResponse,
  ExtraPoolCreateResponse,
  ExtraPoolDeleteResponse,
  ExtraPoolMemberResponse,
  ExtraPoolSnapshotListResponse,
  ExtraPoolSnapshotResponse,
  ExtraSnapshotBrowse,
  ExtraPoolScrubResponse,
  ExtraPoolDegradedResponse,
  ExtraPoolDisk,
  IscsiInfo,
  IscsiCreateBody,
  IscsiCreateResponse,
  IscsiEnableResponse,
  IscsiTargetSetResponse,
  IscsiOkResponse,
  NvmeofInfo,
  NvmeofCreateBody,
  NvmeofCreateResponse,
  NvmeofEnableResponse,
  NvmeofSetResponse,
  NvmeofOkResponse,
  ExtraPoolListResponse,
  PoolAddDiskResponse,
  PoolImportDiskResponse,
  PoolInfoResponse,
  Preview,
  ProblemResponse,
  ShareBrowseResponse,
  ShareOKResponse,
  RecycleActResponse,
  RecycleListResponse,
  ServiceListResponse,
  SshStatus,
  ShellStatus,
  ShellToken,
  SharesListResponse,
  FolderACL,
  FolderACLResponse,
  CloudHostScan,
  CloudListResponse,
  CloudSecrets,
  CloudTask,
  CloudTaskView,
  ADJoinInput,
  ADStatus,
  AuditConfig,
  ReplicationRemote,
  AuditSettingsInfo,
  SettingsPreviewResponse,
  SettingsRestoreResult,
  ReplicationConfig,
  ReplicationInfo,
  RsyncHostScan,
  RsyncListResponse,
  RsyncTask,
  RsyncTaskView,
  SnapraidDiffResponse,
  SnapraidScrubResponse,
  SnapraidSyncResponse,
  StorageDisksResponse,
  SystemMetrics,
  HistoryRange,
  MetricsHistory,
  ControllerReadings,
  TotpEnrollResponse,
  SnapshotListResponse,
  SnapshotConfig,
  SnapshotBrowseResponse,
  SnapshotUnitResponse,
  SnapshotDeleteResponse,
  SnapshotDeleteManyResponse,
  ISODeleteResponse,
  CapacityResponse,
  PluginCatalog,
  PluginActionOutput,
  PluginInspect,
  PluginInstallResponse,
  PluginPageData,
  PluginPagesResponse,
  PluginStatusResponse,
  PluginRemoveResponse,
  PluginsResponse,
  UPSConfig,
  ZoneService,
  UPSResponse,
  UPSSimulateResponse,
  DockerRemoveResponse,
  StackUpdatesResponse,
  DockerStorageInfo,
  StackSettingsInfo,
  DockerStorageStarted,
  SnapraidApproveResponse,
  SnapraidFixResponse,
  StackUpdateStarted,
  DiskWipeResponse,
  PoolCandidate,
} from './types';

// Everything here is a relative path: the UI is served by Caddy on the
// same origin (:443) as /api/*, so no base URL, no CORS, and the
// session cookie (HttpOnly; Secure; SameSite=Strict) rides along
// automatically on same-origin fetch calls — no Authorization header or
// token storage needed anywhere in this app.
const API_BASE = '/api/v1';

// Registered by AuthProvider so a 401 from ANY call anywhere in the app
// funnels through one place (drop the stale session, redirect to
// /login) instead of every call site having to remember to check.
let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...init?.headers,
    },
  });

  if (res.status === 401) {
    onUnauthorized?.();
  }

  if (!res.ok) {
    let problem: ProblemResponse;
    try {
      problem = (await res.json()) as ProblemResponse;
    } catch {
      problem = { status: res.status, code: 'unknown_error' };
    }
    // too many wrong passwords or codes: every form that shows the detail then says so, in the language of the dashboard
    if (problem.code === 'too_many_attempts') problem.detail = t('Too many failed attempts — try again in a few minutes.');
    throw new ApiError(problem);
  }

  if (changesState(path, init)) notifyChanged({ burstMs: 45_000 });

  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

// ── Auth ─────────────────────────────────────────────────────────────

export function login(username: string, password: string): Promise<LoginResponse> {
  return request<LoginResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

export function logout(): Promise<void> {
  return request<void>('/auth/logout', { method: 'POST' });
}

// Two-step login: exchanges a login()'s pending_token + a fresh
// TOTP code for a real session.
export function verifyTotp(pendingToken: string, code: string): Promise<LoginResponse> {
  return request<LoginResponse>('/auth/totp/verify', {
    method: 'POST',
    body: JSON.stringify({ pending_token: pendingToken, code }),
  });
}

// Requires the CURRENT password, verified fresh — same for a first-time
// enrollment as for replacing an already-enabled factor (session-cookie
// possession alone is not enough to establish or rebind 2FA).
export function enrollTotp(password: string): Promise<TotpEnrollResponse> {
  return request<TotpEnrollResponse>('/auth/totp/enroll', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
}

export function confirmTotp(code: string): Promise<void> {
  return request<void>('/auth/totp/confirm', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
}

export function disableTotp(password: string): Promise<void> {
  return request<void>('/auth/totp/disable', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
}

// "Reconfirmation of the password" — call this in
// response to a 403 password_reconfirmation_required from a confirm-token
// CONFIRM request, then retry that request.
export function reconfirmPassword(password: string): Promise<void> {
  return request<void>('/auth/reconfirm', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
}

// ── System ───────────────────────────────────────────────────────────

export function getSystemStatus(): Promise<SystemMetrics> {
  return request<SystemMetrics>('/system');
}

export function getControllerReadings(): Promise<ControllerReadings> {
  return request<ControllerReadings>('/metrics/controllers');
}

export function getMetricsHistory(range: HistoryRange): Promise<MetricsHistory> {
  return request<MetricsHistory>(`/metrics/history?range=${range}`);
}

// ── Storage ──────────────────────────────────────────────────────────

export function getStorageDisks(): Promise<StorageDisksResponse> {
  return request<StorageDisksResponse>('/storage/disks');
}

/** Reads SMART again right away instead of waiting for the next round. */
export const refreshStorageDisks = () => request<StorageDisksResponse>('/storage/disks?refresh=true');

export const diskSelftest = (device: string, action: 'short' | 'long' | 'stop') =>
  request<{ message: string }>('/storage/disks/selftest', { method: 'POST', body: JSON.stringify({ device, action }) });

export function getSnapraidDiff(): Promise<SnapraidDiffResponse> {
  return request<SnapraidDiffResponse>('/storage/snapraid/diff');
}

export function startSnapraidSync(approved: boolean): Promise<SnapraidSyncResponse> {
  return request<SnapraidSyncResponse>('/storage/snapraid/sync', {
    method: 'POST',
    body: JSON.stringify({ approved }),
  });
}

export function approveSnapraidSync(forceEmpty: boolean, dryRun: boolean, confirmToken?: string): Promise<Preview | SnapraidApproveResponse> {
  return request<Preview | SnapraidApproveResponse>('/admin/storage/snapraid/sync-approve', {
    method: 'POST',
    body: JSON.stringify({ force_empty: forceEmpty, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}

export function fixSnapraid(onlyMissing: boolean, dryRun: boolean, confirmToken?: string): Promise<Preview | SnapraidFixResponse> {
  return request<Preview | SnapraidFixResponse>('/admin/storage/snapraid/fix', {
    method: 'POST',
    body: JSON.stringify({ only_missing: onlyMissing, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}

export function startSnapraidScrub(percent?: number): Promise<SnapraidScrubResponse> {
  return request<SnapraidScrubResponse>('/storage/snapraid/scrub', {
    method: 'POST',
    body: JSON.stringify({ percent: percent ?? 0 }),
  });
}

// ── GPU ──────────────────────────────────────────────────────────────

export function getGPUStatus(): Promise<GPUStatusResponse> {
  return request<GPUStatusResponse>('/gpu/status');
}

// ── Docker ───────────────────────────────────────────────────────────

export function getDockerContainers(): Promise<DockerContainersResponse> {
  return request<DockerContainersResponse>('/docker/containers');
}

export interface RunningOperation {
  unit: string;
  slug: string;
  active_state: string;
  started_at?: number;
}
export const getOperations = () => request<{ operations: RunningOperation[] }>('/operations');
export const getDockerInfo = () => request<DockerInfo>('/docker/info');
export const dockerAction = (id: string, action: DockerAction) =>
  request<{ message: string }>(`/docker/containers/${id}/action`, { method: 'POST', body: JSON.stringify({ action }) });
export const getDockerLogs = (id: string, lines = 200) => request<DockerLogs>(`/docker/containers/${id}/logs?lines=${lines}`);
export const getStackTemplates = () => request<StackTemplatesResponse>('/docker/templates');
export const checkStackPorts = (template: string, ports: Record<string, number>) =>
  request<{ conflicts: StackPortConflict[] }>('/docker/stacks/ports-check', { method: 'POST', body: JSON.stringify({ template, ports }) });
export const createStack = (r: StackCreateRequest) =>
  request<{ name: string; unit_name: string; message: string }>('/docker/stacks', { method: 'POST', body: JSON.stringify(r) });
export const dockerCleanupStatus = () =>
  request<DockerCleanupResult>('/docker/prune', { method: 'POST', body: JSON.stringify({ status: true }) });
export const dockerCleanup = (dryRun: boolean, includeUnused: boolean, includeBuildCache: boolean) =>
  request<DockerCleanupResult>('/docker/prune', {
    method: 'POST',
    body: JSON.stringify({ dry_run: dryRun, include_unused: includeUnused, include_build_cache: includeBuildCache }),
  });

export const getStackFields = (stack: string) => request<AppFieldsResponse>(`/admin/docker/stacks/${encodeURIComponent(stack)}/fields`);
export const setStackFields = (stack: string, values: Record<string, AppFieldInput>, acknowledge: boolean) =>
  request<AppFieldsSetResponse>(`/admin/docker/stacks/${encodeURIComponent(stack)}/fields`, {
    method: 'POST',
    body: JSON.stringify({ values, acknowledge }),
  });

export function toggleContainerGPU(
  containerId: string,
  gpuType: GPUAssignment
): Promise<GPUToggleResponse> {
  return request<GPUToggleResponse>(`/docker/containers/${containerId}/gpu-toggle`, {
    method: 'POST',
    body: JSON.stringify({ gpu_type: gpuType }),
  });
}

// ── Admin (:9787 mTLS channel + admin role + TOTP only) ──
// Every function below only succeeds when actually reached over the
// admin channel — calling these from the normal :443 origin fails with
// 403 admin_channel_required regardless of role, same as the backend
// enforces it. See components/AdminChannelGate.tsx for the frontend-side
// "don't even show the form" check that mirrors this.

export function formatDisk(params: Omit<DiskFormatRequest, 'dry_run' | 'confirm_token'>, dryRun: boolean, confirmToken?: string): Promise<Preview | DiskFormatResponse> {
  return request<Preview | DiskFormatResponse>('/admin/storage/disks/format', {
    method: 'POST',
    body: JSON.stringify({ ...params, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}

export function getPoolInfo(): Promise<PoolInfoResponse> {
  return request<PoolInfoResponse>('/admin/storage/pool');
}

/** A disk that holds files becomes a data disk without formatting. */
export function importPoolDisk(params: { device: string; serial: string; size_bytes: number; uuid: string }, dryRun: boolean, confirmToken?: string): Promise<Preview | PoolImportDiskResponse> {
  return request<Preview | PoolImportDiskResponse>('/admin/storage/pool/import', {
    method: 'POST',
    body: JSON.stringify({ ...params, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}

export function addPoolDisk(params: Omit<PoolAddDiskRequest, 'dry_run' | 'confirm_token'>, dryRun: boolean, confirmToken?: string): Promise<Preview | PoolAddDiskResponse> {
  return request<Preview | PoolAddDiskResponse>('/admin/storage/pool/disks', {
    method: 'POST',
    body: JSON.stringify({ ...params, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}

export function createPool(disks: PoolCreateDisk[], dryRun: boolean, confirmToken?: string): Promise<Preview | PoolCreateResponse> {
  return request<Preview | PoolCreateResponse>('/admin/storage/pool/create', {
    method: 'POST',
    body: JSON.stringify({ disks, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}

// ── Extra Btrfs-pools ──────────────────────────────────────────

export const getExtraPools = () => request<ExtraPoolListResponse>('/admin/storage/extra-pools');

export function createExtraPool(name: string, profile: string, disks: ExtraPoolDisk[], dryRun: boolean, confirmToken?: string): Promise<Preview | ExtraPoolCreateResponse> {
  return request<Preview | ExtraPoolCreateResponse>('/admin/storage/extra-pools/create', {
    method: 'POST',
    body: JSON.stringify({ name, profile, disks, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}

export function memberExtraPool(
  pool: string,
  action: 'add' | 'replace' | 'remove' | 'repair',
  p: { device?: string; serial?: string; size_bytes?: number; devid?: string },
  dryRun: boolean,
  confirmToken?: string,
): Promise<Preview | ExtraPoolMemberResponse> {
  return request<Preview | ExtraPoolMemberResponse>('/admin/storage/extra-pools/member', {
    method: 'POST',
    body: JSON.stringify({ pool, action, device: p.device ?? '', serial: p.serial ?? '', size_bytes: p.size_bytes ?? 0, devid: p.devid ?? '', dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}

export const scrubExtraPool = (name: string, action: 'start' | 'cancel') =>
  request<ExtraPoolScrubResponse>('/admin/storage/extra-pools/scrub', { method: 'POST', body: JSON.stringify({ name, action }) });

export function degradedExtraPool(name: string, dryRun: boolean, confirmToken?: string): Promise<Preview | ExtraPoolDegradedResponse> {
  return request<Preview | ExtraPoolDegradedResponse>('/admin/storage/extra-pools/degraded', {
    method: 'POST',
    body: JSON.stringify({ name, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}

const EXTRA_SNAP = '/admin/storage/extra-pools/snapshots';
// A plain read: the panel polls it, and anything but GET counts as a change (lib/live.ts), which would fetch it again at once.
export const listExtraSnapshots = (pool: string) => request<ExtraPoolSnapshotListResponse>(`${EXTRA_SNAP}?pool=${encodeURIComponent(pool)}`);
export const createExtraSnapshot = (pool: string) => request<ExtraPoolSnapshotResponse>(EXTRA_SNAP, { method: 'POST', body: JSON.stringify({ pool, action: 'create' }) });
export const browseExtraSnapshot = (pool: string, name: string, path: string) =>
  request<ExtraSnapshotBrowse>(EXTRA_SNAP, { method: 'POST', body: JSON.stringify({ pool, action: 'browse', name, path }) });
export const restoreExtraSnapshotCopy = (pool: string, name: string, path: string) =>
  request<ExtraPoolSnapshotResponse>(EXTRA_SNAP, { method: 'POST', body: JSON.stringify({ pool, action: 'restore', name, path, overwrite: false }) });
export function deleteExtraSnapshots(pool: string, names: string[], dryRun: boolean, confirmToken?: string): Promise<Preview | SnapshotDeleteManyResponse> {
  return request<Preview | SnapshotDeleteManyResponse>(EXTRA_SNAP, {
    method: 'POST',
    body: JSON.stringify({ pool, action: 'delete-many', names, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}
export function deleteExtraSnapshot(pool: string, name: string, dryRun: boolean, confirmToken?: string): Promise<Preview | ExtraPoolSnapshotResponse> {
  return request<Preview | ExtraPoolSnapshotResponse>(EXTRA_SNAP, {
    method: 'POST',
    body: JSON.stringify({ pool, action: 'delete', name, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}

export function deleteExtraPool(name: string, confirmName: string, wipe: boolean, dryRun: boolean, confirmToken?: string): Promise<Preview | ExtraPoolDeleteResponse> {
  return request<Preview | ExtraPoolDeleteResponse>('/admin/storage/extra-pools/delete', {
    method: 'POST',
    body: JSON.stringify({ name, confirm_name: confirmName, wipe, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}

// ── Shares (admin channel; no confirm token — configuration only, never
// touches file contents) ───────────────────────────────────────────────

const SHARES = '/admin/storage/shares';

function postJSON<T>(path: string, body: unknown): Promise<T> {
  return request<T>(path, { method: 'POST', body: JSON.stringify(body) }).then((r) => {
    notifyChanged(); // a saved change: the status cards fetch again at once
    return r;
  });
}

export const getShares = () => request<SharesListResponse>(SHARES);
export const addSmbShare = (b: { name: string; path: string; read_only: boolean; guest: boolean; valid_users: string[]; recycle?: boolean }) =>
  postJSON<ShareOKResponse>(`${SHARES}/smb`, b);
export const setSmbRecycle = (name: string, enabled: boolean) => postJSON<ShareOKResponse>(`${SHARES}/smb/recycle`, { name, enabled });
export const getRecycle = (share = '', dir = '') => postJSON<RecycleListResponse>(`${SHARES}/recycle`, { share, dir });
// A preview (dryRun) says where the files would go and puts nothing back.
export const restoreRecycle = (share: string, paths: string[], dryRun = false) =>
  postJSON<RecycleActResponse>(`${SHARES}/recycle/restore`, { share, paths, dry_run: dryRun });
// Removing for good is a preview-then-confirm action: the confirm step asks for the password again when the session is not fresh.
export const deleteRecycle = (share: string, paths: string[], dryRun: boolean, confirmToken?: string) =>
  postJSON<Preview | RecycleActResponse>(`${SHARES}/recycle/delete`, { share, paths, dry_run: dryRun, confirm_token: confirmToken ?? '' });
export const emptyRecycle = (share: string, dryRun: boolean, confirmToken?: string, user = '') =>
  postJSON<Preview | RecycleActResponse>(`${SHARES}/recycle/empty`, { share, user, dry_run: dryRun, confirm_token: confirmToken ?? '' });
export const setRecycleDays = (days: number) => postJSON<ShareOKResponse>(`${SHARES}/recycle/settings`, { days });
export const removeSmbShare = (name: string) => postJSON<ShareOKResponse>(`${SHARES}/smb/remove`, { name });
export const setSmbUser = (username: string, password: string) => postJSON<ShareOKResponse>(`${SHARES}/smb-users`, { username, password });
export const removeSmbUser = (username: string) => postJSON<ShareOKResponse>(`${SHARES}/smb-users/remove`, { username });
export const setShareGroup = (name: string, members: string[]) => postJSON<ShareOKResponse>(`${SHARES}/groups`, { name, members });
export const removeShareGroup = (name: string) => postJSON<ShareOKResponse>(`${SHARES}/groups/remove`, { name });
export const getFolderACL = (path: string) => postJSON<FolderACLResponse>('/admin/storage/acl', { path });
export const setFolderACL = (path: string, acl: FolderACL, recursive: boolean) =>
  postJSON<ShareOKResponse>('/admin/storage/acl/set', { path, acl, recursive });
export const addNfsExport = (b: { path: string; client: string; read_only: boolean; sync: boolean }) => postJSON<ShareOKResponse>(`${SHARES}/nfs`, b);
export const removeNfsExport = (path: string, client: string) => postJSON<ShareOKResponse>(`${SHARES}/nfs/remove`, { path, client });
export const browseShares = (parent: string) => postJSON<ShareBrowseResponse>(`${SHARES}/browse`, { parent });
export const setShareService = (service: 'smb' | 'nfs', enabled: boolean) => postJSON<ShareOKResponse>(`${SHARES}/service`, { service, enabled });
export const getServices = () => request<ServiceListResponse>('/admin/services');
export const serviceAction = (name: string, action: string) => postJSON<ShareOKResponse>('/admin/services/action', { name, action });
export const getAuditLog = (f: { user?: string; op?: string; result?: string; q?: string; limit?: number }) => {
  const p = new URLSearchParams();
  Object.entries(f).forEach(([k, v]) => v !== undefined && v !== '' && p.set(k, String(v)));
  return request<AuditResponse>(`/admin/logs/audit?${p.toString()}`);
};
export const verifyAuditLog = () => request<{ ok: boolean; error?: string }>('/admin/logs/audit/verify');
export const getJournal = (source: string, lines = 200, priority = '') =>
  postJSON<JournalResponse>('/admin/logs/journal', { source, lines, priority });
export const getUpdates = () => request<UpdatesStatus>('/admin/updates');
export const checkUpdates = () => request<UpdateCheck>('/admin/updates/check', { method: 'POST', body: '{}' });
export const getNotifications = () => request<NotifyStatus>('/admin/notifications');
export const saveNotifications = (config: NotifyConfig, clear: string[] = []) =>
  postJSON<NotifyStatus>('/admin/notifications/config', { config, clear });
export const testNotification = (channel = '') => postJSON<{ results: NotifyResult[] }>('/admin/notifications/test', { channel });
export const changeOwnPassword = (current_password: string, new_password: string) =>
  request<void>('/auth/password', { method: 'POST', body: JSON.stringify({ current_password, new_password }) });
export const listUsers = () => request<{ users: UserInfo[] }>('/admin/users');
export const createUser = (username: string, password: string, role: Role) =>
  request<void>('/admin/users', { method: 'POST', body: JSON.stringify({ username, password, role }) });
export const setUserPassword = (id: number, password: string) =>
  request<void>(`/admin/users/${id}/password`, { method: 'POST', body: JSON.stringify({ password }) });
export const setUserRole = (id: number, role: Role) =>
  request<void>(`/admin/users/${id}/role`, { method: 'POST', body: JSON.stringify({ role }) });
export const resetUserTotp = (id: number) => request<void>(`/admin/users/${id}/totp-reset`, { method: 'POST', body: '{}' });
export const deleteUser = (id: number) => request<void>(`/admin/users/${id}/delete`, { method: 'POST', body: '{}' });
export const getSystemSettings = () => request<SystemSettings>('/admin/system/settings');
export const getAccess = () => request<AccessStatus>('/admin/system/access');
export const saveAccess = (s: AccessSettings) => postJSON<AccessStatus>('/admin/system/access', s);
export const getSsh = () => request<SshStatus>('/admin/system/ssh');
export const saveSsh = (s: { enabled: boolean; password_auth: boolean }) => postJSON<SshStatus>('/admin/system/ssh', s);
export const saveSshKeys = (account: string, keys: string) => postJSON<SshStatus>('/admin/system/ssh/keys', { account, keys });
export const getShell = () => request<ShellStatus>('/admin/shell');
export const saveShell = (s: { enabled: boolean; idle_minutes: number }) => postJSON<ShellStatus>('/admin/shell', s);
export const shellToken = () => postJSON<ShellToken>('/admin/shell/token', {});
export const getChannelPolicy = () => request<ChannelPolicy>('/auth/channel-policy');
export const setChannelPolicy = (requireClientCert: boolean, password?: string) =>
  postJSON<AccessStatus>('/admin/system/access/channel-policy', { require_client_cert: requireClientCert, password: password ?? '' });
export const getDomain = () => request<DomainStatus>('/admin/system/domain');
export const applyDomain = (p: { hostname: string; certPem: string; keyPem: string } | { clear: true }) =>
  postJSON<{ message: string }>(
    '/admin/system/domain/apply',
    'clear' in p ? { clear: true } : { hostname: p.hostname, cert_pem: p.certPem, key_pem: p.keyPem },
  );
export const confirmDomain = () => postJSON<{ message: string }>('/admin/system/domain/confirm', {});
export const revertDomain = () => postJSON<{ message: string }>('/admin/system/domain/revert', {});
export const getAcme = () => request<AcmeStatus>('/admin/system/acme');
export const saveAcme = (config: AcmeConfig, values: Record<string, string>) =>
  postJSON<AcmeStatus>('/admin/system/acme/configure', { config, values });
export const removeAcme = () => postJSON<AcmeStatus>('/admin/system/acme/configure', { remove: true });
export const checkLego = () => postJSON<{ message: string }>('/admin/system/acme/lego/check', {});
export const installLego = (version: string) => postJSON<{ message: string }>('/admin/system/acme/lego/install', { version });
export const rollbackLego = () => postJSON<{ message: string }>('/admin/system/acme/lego/rollback', {});
export const runAcme = () => postJSON<{ message: string }>('/admin/system/acme/run', {});
export const getAccessNetworks = () => request<AccessNetworksStatus>('/admin/system/access/networks');
export const getCertStatus = () => request<CertStatus>('/admin/system/access/certs');
/** Changes the allowed networks. Everything that is not sent (firewall, services, rules) stays as it is. */
export const applyAccessNetworks = (networks: string[]) => postJSON<{ message: string }>('/admin/system/access/networks/apply', { networks });
/** Changes only the ports of the dashboard (the networks are sent along; the rest stays as it is). http 0 = no redirect. */
export const applyDashboardPorts = (networks: string[], ports: { https: number; http: number }) =>
  postJSON<{ message: string }>('/admin/system/access/networks/apply', { networks, ports });
/** Changes only the zones of plugin interfaces (all of them are sent); the networks go along, the rest stays as it is. */
export const applyZones = (networks: string[], zones: Record<string, ZoneService[]>) =>
  postJSON<{ message: string }>('/admin/system/access/networks/apply', { networks, zones });
/** Changes the firewall: the networks are sent along (they are part of the same request and the same confirmation). */
export const applyFirewall = (networks: string[], firewall: boolean, services: Record<string, FirewallMode>, rules: FirewallRule[], zones: Record<string, ZoneService[]>) =>
  postJSON<{ message: string }>('/admin/system/access/networks/apply', { networks, firewall, services, rules, zones });
export const confirmAccessNetworks = () => postJSON<{ message: string }>('/admin/system/access/networks/confirm', {});
export const revertAccessNetworks = () => postJSON<{ message: string }>('/admin/system/access/networks/revert', {});
export const installNetFirmware = (pkg: string) => postJSON<{ message: string }>('/admin/system/network/firmware', { package: pkg });
export const getNetworkStatus = () => request<NetworkStatus>('/admin/system/network');
export const applyNetwork = (r: NetworkRequest) => postJSON<{ message: string }>('/admin/system/network/apply', r);
export const confirmNetwork = () => postJSON<{ message: string }>('/admin/system/network/confirm', {});
export const revertNetwork = () => postJSON<{ message: string }>('/admin/system/network/revert', {});
export const setHostname = (hostname: string) => postJSON<SystemSettings>('/admin/system/hostname', { hostname });
export const configureTime = (c: { timezone: string; ntp_enabled: boolean; ntp_servers: string[] }) =>
  postJSON<SystemSettings>('/admin/system/time', c);
export const setAutoSecurity = (enabled: boolean) =>
  request<{ auto_security: boolean }>('/admin/updates/auto-security', { method: 'POST', body: JSON.stringify({ auto_security: enabled }) });
export function aptUpgrade(full: boolean, dryRun: boolean, confirmToken?: string): Promise<Preview | AptUpgradeResponse> {
  return request<Preview | AptUpgradeResponse>('/admin/system/apt-upgrade', {
    method: 'POST',
    body: JSON.stringify({ full, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}
export function aptRollback(dryRun: boolean, confirmToken?: string): Promise<Preview | AptUpgradeResponse> {
  return request<Preview | AptUpgradeResponse>('/admin/system/apt-rollback', {
    method: 'POST',
    body: JSON.stringify({ dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}
export function aptRollbackKeep(): Promise<unknown> {
  return request<unknown>('/admin/system/apt-rollback', {
    method: 'POST',
    body: JSON.stringify({ keep: true, dry_run: false, confirm_token: '' }),
  });
}
export function systemReboot(dryRun: boolean, confirmToken?: string): Promise<Preview | Record<string, never>> {
  return request<Preview | Record<string, never>>('/admin/system/reboot', {
    method: 'POST',
    body: JSON.stringify({ dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}
export function systemPoweroff(dryRun: boolean, confirmToken?: string): Promise<Preview | Record<string, never>> {
  return request<Preview | Record<string, never>>('/admin/system/poweroff', {
    method: 'POST',
    body: JSON.stringify({ dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}
const POOL = '/admin/storage/pool';
/** Removes the old file systems and partitions of a free disk, so that a pool wizard accepts it. */
export function wipeDisk(disk: PoolCandidate, confirmName: string, dryRun: boolean, confirmToken?: string): Promise<Preview | DiskWipeResponse> {
  return request<Preview | DiskWipeResponse>('/admin/storage/disks/wipe', {
    method: 'POST',
    body: JSON.stringify({ device: disk.device, serial: disk.serial, size_bytes: disk.size_bytes, confirm_name: confirmName, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}

export function removePoolDisk(slot: string, confirmName: string, dryRun: boolean, confirmToken?: string): Promise<Preview | PoolRemoveDiskResponse> {
  return request<Preview | PoolRemoveDiskResponse>(`${POOL}/disks/remove`, {
    method: 'POST',
    body: JSON.stringify({ slot, confirm_name: confirmName, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}
export const mountPool = () => request<PoolMessage>(`${POOL}/mount`, { method: 'POST', body: '{}' });
export function unmountPool(dryRun: boolean, confirmToken?: string): Promise<Preview | PoolMessage> {
  return request<Preview | PoolMessage>(`${POOL}/unmount`, {
    method: 'POST',
    body: JSON.stringify({ dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}
export const getPoolIntegrity = () => request<PoolIntegrityResponse>(`${POOL}/integrity`);
export const startScrub = (slot = '') => request<BtrfsScrubResponse>(`${POOL}/scrub`, { method: 'POST', body: JSON.stringify({ slot }) });
export const cancelScrub = () => request<PoolMessage>(`${POOL}/scrub/cancel`, { method: 'POST', body: '{}' });
export const resetDiskStats = (slot: string) => request<PoolMessage>(`${POOL}/integrity/reset`, { method: 'POST', body: JSON.stringify({ slot }) });
export const mkdirShare = (path: string) => postJSON<ShareOKResponse>(`${SHARES}/mkdir`, { path });

export function switchDriverProfile(profile: DriverProfile, dryRun: boolean, confirmToken?: string): Promise<Preview | DriverProfileSwitchResponse> {
  return request<Preview | DriverProfileSwitchResponse>('/admin/gpu/driver-profile', {
    method: 'POST',
    body: JSON.stringify({ profile, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}

export const getPassthrough = () => request<VFIOInfoResponse>('/admin/gpu/passthrough');
export function setPassthrough(cards: string[], dryRun: boolean, confirmToken?: string): Promise<Preview | VFIOSetResponse> {
  return request<Preview | VFIOSetResponse>('/admin/gpu/passthrough', {
    method: 'POST',
    body: JSON.stringify({ cards, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}

export function getDriverProfileStatus(): Promise<DriverProfileStatusResponse> {
  return request<DriverProfileStatusResponse>('/admin/gpu/driver-profile');
}

export function issueClientCert(deviceName: string): Promise<ClientCertIssueResponse> {
  return request<ClientCertIssueResponse>('/admin/system/client-certs', {
    method: 'POST',
    body: JSON.stringify({ device_name: deviceName }),
  });
}

export function listClientCerts(): Promise<ClientCertListResponse> {
  return request<ClientCertListResponse>('/admin/system/client-certs');
}

export function revokeClientCert(fingerprint: string): Promise<void> {
  return request<void>(`/admin/system/client-certs/${encodeURIComponent(fingerprint)}/revoke`, {
    method: 'POST',
  });
}

export const getSpindown = () => request<{ disks: SpindownDisk[]; waits: number[] }>('/admin/storage/spindown');
export const setSpindownWait = (serial: string, minutes: number) =>
  request<{ message: string }>('/admin/storage/spindown', { method: 'POST', body: JSON.stringify({ serial, minutes }) });
export const sleepDisk = (serial: string) =>
  request<{ message: string }>('/admin/storage/spindown/sleep', { method: 'POST', body: JSON.stringify({ serial }) });

export const listApiKeys = () => request<{ keys: ApiKey[] }>('/admin/system/api-keys');
/** days: how long the key works; 0 means it does not expire. */
export const createApiKey = (name: string, days: number) =>
  request<{ token: string; key: ApiKey }>('/admin/system/api-keys', { method: 'POST', body: JSON.stringify({ name, days }) });
export const revokeApiKey = (id: string) => request<{ ok: boolean }>(`/admin/system/api-keys/${encodeURIComponent(id)}/revoke`, { method: 'POST' });

export { ApiError };

const CACHE = '/admin/storage/cache';
export const getCacheStatus = () => request<CacheStatusResponse>(CACHE);
export const configureCache = (c: CacheConfig) => postJSON<CacheConfig>(`${CACHE}/config`, c);
export const moveCache = (flush: boolean) => postJSON<CacheMoveResponse>(`${CACHE}/move`, { flush });
// Disks of the (mirrored) cache filesystem; each one is a confirm-token action.
export function addCacheMember(c: { device: string; serial: string; size_bytes: number }, dryRun: boolean, confirmToken?: string): Promise<Preview | CacheOpResponse> {
  return request<Preview | CacheOpResponse>(`${CACHE}/members/add`, {
    method: 'POST',
    body: JSON.stringify({ device: c.device, serial: c.serial, size_bytes: c.size_bytes, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}
export function replaceCacheMember(oldSerial: string, c: { device: string; serial: string; size_bytes: number }, dryRun: boolean, confirmToken?: string): Promise<Preview | CacheOpResponse> {
  return request<Preview | CacheOpResponse>(`${CACHE}/members/replace`, {
    method: 'POST',
    body: JSON.stringify({ old_serial: oldSerial, device: c.device, serial: c.serial, size_bytes: c.size_bytes, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}
export function removeCacheMember(serial: string, dryRun: boolean, confirmToken?: string): Promise<Preview | CacheOpResponse> {
  return request<Preview | CacheOpResponse>(`${CACHE}/members/remove`, {
    method: 'POST',
    body: JSON.stringify({ serial, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}
export function pinCacheFolder(folder: 'domains' | 'appdata', acceptUnmirrored: boolean, dryRun: boolean, confirmToken?: string): Promise<Preview | CacheOpResponse> {
  return request<Preview | CacheOpResponse>(`${CACHE}/pin`, {
    method: 'POST',
    body: JSON.stringify({ folder, accept_unmirrored: acceptUnmirrored, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}
export const repairCache = () => request<CacheOpResponse>(`${CACHE}/repair`, { method: 'POST', body: '{}' });
export const cancelCacheMove = () => request<PoolMessage>(`${CACHE}/move/cancel`, { method: 'POST', body: '{}' });

// ── Backups → Rsync Tasks (admin channel) ──────────────────────────────

const RSYNC = '/admin/backups/rsync';
export const getRsyncTasks = () => request<RsyncListResponse>(RSYNC);
export const saveRsyncTask = (task: RsyncTask) => postJSON<RsyncTaskView>(`${RSYNC}/save`, { task });
export const removeRsyncTask = (id: string) => postJSON<ShareOKResponse>(`${RSYNC}/remove`, { id });
export const runRsyncTask = (id: string) => postJSON<ShareOKResponse>(`${RSYNC}/run`, { id });
export const stopRsyncTask = (id: string) => postJSON<ShareOKResponse>(`${RSYNC}/stop`, { id });
export const getRsyncLog = (id: string) => postJSON<{ log: string }>(`${RSYNC}/log`, { id });
export const scanRsyncHost = (host: string, port: number) => postJSON<RsyncHostScan>(`${RSYNC}/host-scan`, { host, port });
export const trustRsyncHost = (host: string, port: number, fingerprint: string) =>
  postJSON<ShareOKResponse>(`${RSYNC}/host-trust`, { host, port, fingerprint });
export const testRsyncHost = (host: string, port: number, user: string) => postJSON<ShareOKResponse>(`${RSYNC}/test`, { host, port, user });

// ── Backups → Cloud Sync Tasks (admin channel) ─────────────────────────
const CLOUD = '/admin/backups/cloud';
export const getCloudTasks = () => request<CloudListResponse>(CLOUD);
export const saveCloudTask = (task: CloudTask, secrets: CloudSecrets) => postJSON<CloudTaskView>(`${CLOUD}/save`, { task, secrets });
export const removeCloudTask = (id: string) => postJSON<ShareOKResponse>(`${CLOUD}/remove`, { id });
export const runCloudTask = (id: string) => postJSON<ShareOKResponse>(`${CLOUD}/run`, { id });
export const stopCloudTask = (id: string) => postJSON<ShareOKResponse>(`${CLOUD}/stop`, { id });
export const getCloudLog = (id: string) => postJSON<{ log: string }>(`${CLOUD}/log`, { id });
export const testCloudRemote = (task: CloudTask, secrets: CloudSecrets) => postJSON<ShareOKResponse>(`${CLOUD}/test`, { task, secrets });
export const scanCloudHost = (host: string, port: number) => postJSON<CloudHostScan>(`${CLOUD}/host-scan`, { host, port });
export const trustCloudHost = (host: string, port: number, fingerprints: string[]) =>
  postJSON<ShareOKResponse>(`${CLOUD}/host-trust`, { host, port, fingerprints });

// ── Vulgraad en quota ───────────────────────────────────────────────────
export const getCapacity = () => request<CapacityResponse>('/admin/capacity');
export const setCapacityThresholds = (warn_pct: number, crit_pct: number) =>
  postJSON<CapacityResponse>('/admin/capacity/thresholds', { warn_pct, crit_pct });
export const setQuota = (share: string, limit_bytes: number) =>
  postJSON<CapacityResponse>('/admin/capacity/quota', { share, limit_bytes });

// ── UPS ─────────────────────────────────────────────────────────────────
export const getUPS = () => request<UPSResponse>('/admin/ups');
export const scanUPS = () => postJSON<UPSResponse>('/admin/ups/scan', {});
export const saveUPS = (config: UPSConfig) => postJSON<UPSResponse>('/admin/ups/config', { config });
export const simulateUPS = (scenario: string) => postJSON<UPSSimulateResponse>('/admin/ups/simulate', { scenario });
export function simulateUPSConfirm(scenario: string, dryRun: boolean, confirmToken?: string): Promise<Preview | UPSSimulateResponse> {
  return request<Preview | UPSSimulateResponse>('/admin/ups/simulate', {
    method: 'POST',
    body: JSON.stringify({ scenario, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}

// ── Snapshots ───────────────────────────────────────────────────────────
export const getSnapshots = () => request<SnapshotListResponse>('/admin/snapshots');
export const snapshotNow = (manual: boolean) => postJSON<SnapshotUnitResponse>('/admin/snapshots/now', { manual });
export const browseSnapshot = (name: string, path: string, offset = 0, limit = 500) =>
  postJSON<SnapshotBrowseResponse>('/admin/snapshots/browse', { name, path, offset, limit });
export const saveSnapshotConfig = (config: SnapshotConfig) =>
  postJSON<{ config: SnapshotConfig }>('/admin/snapshots/config', { config });
export function restoreSnapshotCopy(name: string, path: string): Promise<SnapshotUnitResponse> {
  return postJSON<SnapshotUnitResponse>('/admin/snapshots/restore', { name, path, overwrite: false });
}
export function restoreSnapshotOverwrite(name: string, path: string, dryRun: boolean, confirmToken?: string): Promise<Preview | SnapshotUnitResponse> {
  return request<Preview | SnapshotUnitResponse>('/admin/snapshots/restore', {
    method: 'POST',
    body: JSON.stringify({ name, path, overwrite: true, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}
export function deleteSnapshots(names: string[], dryRun: boolean, confirmToken?: string): Promise<Preview | SnapshotDeleteManyResponse> {
  return request<Preview | SnapshotDeleteManyResponse>('/admin/snapshots/delete-many', {
    method: 'POST',
    body: JSON.stringify({ names, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}
export function deleteISO(name: string, dryRun: boolean, confirmToken?: string): Promise<Preview | ISODeleteResponse> {
  return request<Preview | ISODeleteResponse>('/admin/vms/isos/delete', {
    method: 'POST',
    body: JSON.stringify({ name, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}
export function deleteSnapshot(name: string, dryRun: boolean, confirmToken?: string): Promise<Preview | SnapshotDeleteResponse> {
  return request<Preview | SnapshotDeleteResponse>('/admin/snapshots/delete', {
    method: 'POST',
    body: JSON.stringify({ name, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}

export function dockerRemove(id: string, removeVolumes: boolean, removeAppData: boolean, dryRun: boolean, confirmToken?: string): Promise<Preview | DockerRemoveResponse> {
  return request<Preview | DockerRemoveResponse>('/admin/docker/remove', {
    method: 'POST',
    body: JSON.stringify({ id, remove_volumes: removeVolumes, remove_app_data: removeAppData, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}

export const getDockerUpdates = () => request<StackUpdatesResponse>('/admin/docker/updates');
export const checkStackUpdate = (project: string) =>
  request<StackUpdateStarted>('/admin/docker/updates/check', { method: 'POST', body: JSON.stringify({ project }) });
export function applyStackUpdate(project: string, dryRun: boolean, confirmToken?: string): Promise<Preview | StackUpdateStarted> {
  return request<Preview | StackUpdateStarted>('/admin/docker/updates/apply', {
    method: 'POST',
    body: JSON.stringify({ project, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}

/** Switch the daily, light look for app updates on or off. */
export const setAutoAppUpdates = (enabled: boolean) =>
  request<StackUpdateStarted>('/admin/docker/updates/auto', { method: 'POST', body: JSON.stringify({ enabled }) });
/** Look right now (asks the registries, downloads nothing). */
export const lookForAppUpdates = () => request<StackUpdateStarted>('/admin/docker/updates/look', { method: 'POST', body: '{}' });

export const getDockerStorage = () => request<DockerStorageInfo>('/admin/docker/storage');
export const getAppdataSettings = () => request<StackSettingsInfo>('/admin/docker/appdata');
/** pool = '' restores the default location. Applies to new apps only. */
export const setAppdataPool = (pool: string) =>
  request<StackSettingsInfo>('/admin/docker/appdata', { method: 'POST', body: JSON.stringify({ pool }) });
export function moveDockerStorage(target: string, dryRun: boolean, confirmToken?: string): Promise<Preview | DockerStorageStarted> {
  return request<Preview | DockerStorageStarted>('/admin/docker/storage/move', {
    method: 'POST',
    body: JSON.stringify({ target, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}
export function cleanupDockerStorage(dryRun: boolean, confirmToken?: string): Promise<Preview | DockerStorageStarted> {
  return request<Preview | DockerStorageStarted>('/admin/docker/storage/cleanup', {
    method: 'POST',
    body: JSON.stringify({ dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}

export const getPoolReplace = () => request<PoolReplaceInfo>(`${POOL}/replace`);
export function startPoolReplace(
  slot: string, device: string, serial: string, sizeBytes: number, dryRun: boolean, confirmToken?: string,
  method: 'copy' | 'rebuild' = 'copy',
): Promise<Preview | PoolReplaceStartResponse> {
  return request<Preview | PoolReplaceStartResponse>(`${POOL}/replace`, {
    method: 'POST',
    body: JSON.stringify({ slot, device, serial, size_bytes: sizeBytes, method, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}
export function controlPoolReplace(
  action: 'abort' | 'rollback' | 'accept' | 'resume', dryRun: boolean, confirmToken?: string,
): Promise<Preview | PoolReplaceControlResponse> {
  return request<Preview | PoolReplaceControlResponse>(`${POOL}/replace/control`, {
    method: 'POST',
    body: JSON.stringify({ action, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}

// ── Gepland onderhoud (admin channel) ───────────────────────────────────

export const getMaintenance = () => request<MaintenanceInfo>('/admin/maintenance');
export const setMaintenanceSchedule = (c: MaintenanceConfig) => postJSON<MaintenanceConfig>('/admin/maintenance/schedule', c);
export const getSafetyThresholds = () => request<SafetyThresholdsInfo>('/admin/safety/thresholds');
/** t = null restores the default table. Wider than now: dry_run first, then with the token (see useConfirmAction). */
export function setSafetyThresholds(t: SafetyThresholds | null, dryRun: boolean, confirmToken?: string): Promise<Preview | SafetyThresholdsInfo> {
  return request<Preview | SafetyThresholdsInfo>('/admin/safety/thresholds', {
    method: 'POST',
    body: JSON.stringify({ thresholds: t ?? undefined, reset: t === null, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}
export const runMaintenance = () => postJSON<{ message: string }>('/admin/maintenance/run', {});

// ── Virtual machines ──────────────────────────────────────────
export const getProtection = () => request<ProtectionResponse>('/storage/protection');
export const getVMs = () => request<VMInfoResponse>('/admin/vms');

// ISO upload: in chunks of 8 MiB, resumable via the status.
export const ISO_CHUNK_BYTES = 8 << 20;
export const beginISOUpload = (name: string, size: number) =>
  request<ISOUploadBegin>('/admin/vms/isos', { method: 'POST', body: JSON.stringify({ name, size }) });
export const getISOUpload = (id: string) => request<ISOUpload>(`/admin/vms/isos/${id}`);
export const finishISOUpload = (id: string) =>
  request<{ name: string; size: number }>(`/admin/vms/isos/${id}/finish`, { method: 'POST', body: '{}' });
export const cancelVMImport = (id: string) => request<unknown>('/admin/vms/import/cancel', { method: 'POST', body: JSON.stringify({ id }) });
export const abortISOUpload = (id: string) => request<unknown>(`/admin/vms/isos/${id}`, { method: 'DELETE' });

/** Send one chunk with XMLHttpRequest, because fetch gives no upload progress. */
export function putISOChunk(id: string, offset: number, blob: Blob, onProgress: (sent: number) => void, handle: { abort?: () => void }): Promise<{ offset: number }> {
  return putChunk(`${API_BASE}/admin/vms/isos/${id}?offset=${offset}`, blob, onProgress, handle);
}

function putChunk(url: string, blob: Blob, onProgress: (sent: number) => void, handle: { abort?: () => void }): Promise<{ offset: number }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    handle.abort = () => xhr.abort();
    xhr.open('PUT', url);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.upload.onprogress = (e) => onProgress(e.loaded);
    xhr.onload = () => {
      if (xhr.status === 401) onUnauthorized?.();
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText) as { offset: number });
        } catch {
          reject(new ApiError({ status: xhr.status, code: 'bad_response' }));
        }
        return;
      }
      let problem: ProblemResponse;
      try {
        problem = JSON.parse(xhr.responseText) as ProblemResponse;
      } catch {
        problem = { status: xhr.status, code: 'unknown_error' };
      }
      reject(new ApiError(problem));
    };
    xhr.onerror = () => reject(new ApiError({ status: 0, code: 'network_error' }));
    xhr.onabort = () => reject(new ApiError({ status: 0, code: 'aborted' }));
    xhr.send(blob);
  });
}
/** A file for a plugin: announce it, send it in chunks, finish. */
export async function uploadPluginFile(plugin: string, item: string, file: File, onProgress: (sent: number) => void): Promise<void> {
  const { upload } = await request<{ upload: string }>(`/admin/plugins/pages/${plugin}/files/${item}`, { method: 'POST', body: JSON.stringify({ name: file.name, size: file.size }) });
  try {
    for (let off = 0; off < file.size; ) {
      const at = off;
      off = (await putChunk(`${API_BASE}/admin/plugins/files/${upload}?offset=${at}`, file.slice(at, at + ISO_CHUNK_BYTES), (sent) => onProgress(at + sent), {})).offset;
    }
    await request<unknown>(`/admin/plugins/files/${upload}/finish`, { method: 'POST', body: '{}' });
  } catch (e) {
    await request<unknown>(`/admin/plugins/files/${upload}`, { method: 'DELETE' }).catch(() => undefined);
    throw e;
  }
}
export const deletePluginFile = (plugin: string, item: string, name: string) =>
  request<unknown>(`/admin/plugins/pages/${plugin}/files/${item}/${encodeURIComponent(name)}`, { method: 'DELETE' });

export function createVM(spec: VMSpec, dryRun: boolean, confirmToken?: string): Promise<Preview | VMCreateResponse> {
  return request<Preview | VMCreateResponse>('/admin/vms/create', {
    method: 'POST',
    body: JSON.stringify({ ...spec, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}
export type VMAction = 'start' | 'shutdown' | 'reboot' | 'destroy' | 'autostart_on' | 'autostart_off';
export function controlVM(slug: string, action: VMAction, dryRun = false, confirmToken?: string): Promise<Preview | VMControlResponse> {
  return request<Preview | VMControlResponse>('/admin/vms/control', {
    method: 'POST',
    body: JSON.stringify({ slug, action, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}
export function deleteVM(slug: string, deleteDisks: boolean, confirmName: string, dryRun: boolean, confirmToken?: string): Promise<Preview | VMControlResponse> {
  return request<Preview | VMControlResponse>('/admin/vms/delete', {
    method: 'POST',
    body: JSON.stringify({ slug, delete_disks: deleteDisks, confirm_name: confirmName, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}
export const getVMConsole = (slug: string) =>
  request<VMConsoleResponse>('/admin/vms/console', { method: 'POST', body: JSON.stringify({ slug }) });
export function editVM(slug: string, edit: VMEdit, confirmName: string, dryRun: boolean, confirmToken?: string): Promise<Preview | VMEditResponse> {
  return request<Preview | VMEditResponse>('/admin/vms/edit', {
    method: 'POST',
    body: JSON.stringify({ slug, ...edit, confirm_name: confirmName, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}

// Replication to a second NAS
export const getReplication = () => request<ReplicationInfo>('/admin/backups/replication');
export const saveReplication = (config: ReplicationConfig) => postJSON<ReplicationInfo>('/admin/backups/replication/save', { config });
export const runReplication = () => postJSON<SnapshotUnitResponse>('/admin/backups/replication/run', {});
export const testReplication = () => postJSON<ShareOKResponse>('/admin/backups/replication/test', {});

// Active Directory
export const getAD = () => request<ADStatus>('/admin/storage/ad');
export function joinAD(i: ADJoinInput, dryRun: boolean, confirmToken?: string): Promise<Preview | ShareOKResponse> {
  return request<Preview | ShareOKResponse>('/admin/storage/ad/join', { method: 'POST', body: JSON.stringify({ ...i, dry_run: dryRun, confirm_token: confirmToken ?? '' }) });
}
export function leaveAD(user: string, password: string, dryRun: boolean, confirmToken?: string): Promise<Preview | ShareOKResponse> {
  return request<Preview | ShareOKResponse>('/admin/storage/ad/leave', { method: 'POST', body: JSON.stringify({ user, password, dry_run: dryRun, confirm_token: confirmToken ?? '' }) });
}

// Settings backup. The export returns a file, not JSON.
export async function exportSettings(passphrase: string, categories: string[]): Promise<Blob> {
  const res = await fetch(`${API_BASE}/admin/system/settings/export`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passphrase, categories }),
  });
  if (res.status === 401) onUnauthorized?.();
  if (!res.ok) {
    let problem: ProblemResponse;
    try {
      problem = (await res.json()) as ProblemResponse;
    } catch {
      problem = { status: res.status, code: 'unknown_error' };
    }
    throw new ApiError(problem);
  }
  return res.blob();
}
export const previewSettingsRestore = (file: string, passphrase: string, categories: string[]) =>
  request<SettingsPreviewResponse>('/admin/system/settings/restore', { method: 'POST', body: JSON.stringify({ file, passphrase, categories, dry_run: true }) });
export const confirmSettingsRestore = (file: string, passphrase: string, categories: string[], token: string) =>
  request<SettingsRestoreResult>('/admin/system/settings/restore', { method: 'POST', body: JSON.stringify({ file, passphrase, categories, confirm_token: token }) });

// Keeping and forwarding the audit log
export const getAuditSettings = () => request<AuditSettingsInfo>('/admin/system/audit');
export const saveAuditSettings = (config: AuditConfig) =>
  request<AuditSettingsInfo>('/admin/system/audit/save', { method: 'POST', body: JSON.stringify({ config }) });
export const testAuditForward = () => request<{ message: string }>('/admin/system/audit/test', { method: 'POST', body: '{}' });
export const auditExportUrl = (format: 'json' | 'csv') => `${API_BASE}/admin/logs/audit/export?format=${format}`;

// Restoring from the second NAS
export const getReplicationRemote = () => request<ReplicationRemote>('/admin/backups/replication/remote');
export function pullReplication(label: string, snapshot: string, dryRun: boolean, confirmToken?: string): Promise<Preview | SnapshotUnitResponse> {
  return request<Preview | SnapshotUnitResponse>('/admin/backups/replication/pull', {
    method: 'POST',
    body: JSON.stringify({ label, snapshot, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}

// ── Plugins (admin channel) ─────────────────────────────────────────────

export const getPlugins = () => request<PluginsResponse>('/admin/plugins');

// Plugin pages: a secret only goes in, never comes back.
export const getPluginPages = () => request<PluginPagesResponse>('/admin/plugins/pages');
export const getPluginPage = (id: string) => request<PluginPageData>(`/admin/plugins/pages/${encodeURIComponent(id)}`);
export const getPluginPageStatus = (id: string) => request<PluginStatusResponse>(`/admin/plugins/pages/${encodeURIComponent(id)}/status`);
export const savePluginPage = (id: string, values: Record<string, string | number | boolean | null>) =>
  request<PluginPageData>(`/admin/plugins/pages/${encodeURIComponent(id)}/settings`, { method: 'PUT', body: JSON.stringify({ values }) });
export const startPluginAction = (id: string, action: string) =>
  request<PluginActionOutput>(`/admin/plugins/pages/${encodeURIComponent(id)}/actions/${encodeURIComponent(action)}`, { method: 'POST', body: '{}' });
export const getPluginActionOutput = (id: string, action: string) =>
  request<PluginActionOutput>(`/admin/plugins/pages/${encodeURIComponent(id)}/actions/${encodeURIComponent(action)}/output`);

// Installing plugins: view a package fetched from the catalogue (installs nothing) or discard it.
export const abortPluginUpload = (id: string) => request<unknown>(`/admin/plugins/uploads/${id}`, { method: 'DELETE' });
export const inspectPlugin = (id: string) => request<PluginInspect>(`/admin/plugins/uploads/${id}/inspect`);
// Catalogue: fetching happens in a separate unit; the page polls the state until it is done.
export const getPluginCatalog = () => request<PluginCatalog>('/admin/plugins/catalog');
export const refreshPluginCatalog = () => request<PluginCatalog>('/admin/plugins/catalog/refresh', { method: 'POST', body: '{}' });
export const fetchCatalogPlugin = (id: string, version: string) =>
  request<PluginCatalog>('/admin/plugins/catalog/fetch', { method: 'POST', body: JSON.stringify({ id, version }) });
export function installPlugin(uploadId: string, dryRun: boolean, confirmToken?: string, rootName?: string): Promise<Preview | PluginInstallResponse> {
  return request<Preview | PluginInstallResponse>('/admin/plugins/install', {
    method: 'POST',
    body: JSON.stringify({ upload_id: uploadId, dry_run: dryRun, confirm_token: confirmToken ?? '', root_name: rootName ?? '' }),
  });
}
export function removePlugin(id: string, deleteData: boolean, dryRun: boolean, confirmToken?: string): Promise<Preview | PluginRemoveResponse> {
  return request<Preview | PluginRemoveResponse>('/admin/plugins/remove', {
    method: 'POST',
    body: JSON.stringify({ id, delete_data: deleteData, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}

// Updates of Sharvara itself. Looking and downloading need no password; installing takes the confirm token (and the password).
const RELEASE = '/admin/system/release';
export const getRelease = () => request<ReleaseStatus>(RELEASE);
export const refreshRelease = () => postJSON<ReleaseStatus>(`${RELEASE}/refresh`, {});
export const downloadRelease = (version: string) => postJSON<ReleaseStatus>(`${RELEASE}/download`, { version });
export const setReleaseChannel = (channel: ReleaseChannel) => postJSON<ReleaseStatus>(`${RELEASE}/channel`, { channel });
export const setReleaseCheck = (check: ReleaseCheck) => postJSON<ReleaseStatus>(`${RELEASE}/schedule`, { check });
export function installRelease(version: string, dryRun: boolean, confirmToken?: string): Promise<Preview | { message: string }> {
  return request<Preview | { message: string }>(`${RELEASE}/install`, {
    method: 'POST',
    body: JSON.stringify({ version, dry_run: dryRun, confirm_token: confirmToken ?? '' }),
  });
}

// ── iSCSI ──
export const getIscsi = () => request<IscsiInfo>('/admin/iscsi');
const iscsiPost = <T,>(path: string, body: object, dryRun: boolean, confirmToken?: string): Promise<Preview | T> =>
  request<Preview | T>(`/admin/iscsi/${path}`, { method: 'POST', body: JSON.stringify({ ...body, dry_run: dryRun, confirm_token: confirmToken ?? '' }) });
export const iscsiEnable = (enable: boolean, dryRun: boolean, token?: string) => iscsiPost<IscsiEnableResponse>('enable', { enable }, dryRun, token);
export const iscsiCreate = (body: IscsiCreateBody, dryRun: boolean, token?: string) => iscsiPost<IscsiCreateResponse>('create', body, dryRun, token);
export const iscsiVolumeDelete = (name: string, dryRun: boolean, token?: string) => iscsiPost<IscsiOkResponse>('volumes/delete', { name }, dryRun, token);
export const iscsiTargetDelete = (name: string, deleteVolumes: boolean, dryRun: boolean, token?: string) =>
  iscsiPost<IscsiOkResponse>('targets/delete', { name, delete_volumes: deleteVolumes }, dryRun, token);
export const iscsiTargetSet = (body: { name: string; action: string; client?: string; portals?: string[]; user?: string }, dryRun: boolean, token?: string) =>
  iscsiPost<IscsiTargetSetResponse>('targets/set', body, dryRun, token);

// ── NVMe-oF ──
export const getNvmeof = () => request<NvmeofInfo>('/admin/nvmeof');
const nvmeofPost = <T,>(path: string, body: object, dryRun: boolean, confirmToken?: string): Promise<Preview | T> =>
  request<Preview | T>(`/admin/nvmeof/${path}`, { method: 'POST', body: JSON.stringify({ ...body, dry_run: dryRun, confirm_token: confirmToken ?? '' }) });
export const nvmeofEnable = (enable: boolean, force: boolean, dryRun: boolean, token?: string) => nvmeofPost<NvmeofEnableResponse>('enable', { enable, force }, dryRun, token);
export const nvmeofCreate = (body: NvmeofCreateBody, dryRun: boolean, token?: string) => nvmeofPost<NvmeofCreateResponse>('create', body, dryRun, token);
export const nvmeofVolumeDelete = (name: string, dryRun: boolean, token?: string) => nvmeofPost<NvmeofOkResponse>('volumes/delete', { name }, dryRun, token);
export const nvmeofSubsystemDelete = (name: string, deleteVolumes: boolean, force: boolean, dryRun: boolean, token?: string) =>
  nvmeofPost<NvmeofOkResponse>('subsystems/delete', { name, delete_volumes: deleteVolumes, force }, dryRun, token);
export const nvmeofSubsystemSet = (body: { name: string; action: string; host?: string; listen?: string[]; force?: boolean }, dryRun: boolean, token?: string) =>
  nvmeofPost<NvmeofSetResponse>('subsystems/set', body, dryRun, token);
