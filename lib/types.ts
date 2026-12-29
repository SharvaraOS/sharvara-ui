// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

// Types below are written against JSON actually captured from a live
// sharvara-api + sharvara-agentd run during development (real
// login, real /proc-derived telemetry, a real SnapRAID array synced and
// then pushed into QUARANTINE) — not guessed from the Go source.

export type Role = 'viewer' | 'operator' | 'admin';

// A TOTP-enabled account's password-only login does NOT come back
// with username/role — it comes back with totp_required=true and a
// pending_token to exchange (via verifyTotp) for the real session. Both
// shapes share this one interface (fields are all optional except what's
// common) rather than a discriminated union, matching how the Go backend
// itself returns one loginResponse struct for both outcomes.
export interface LoginResponse {
  id?: number;
  username?: string;
  role?: Role;
  totp_enabled?: boolean;
  totp_required?: boolean;
  pending_token?: string;
}

// ── TOTP  ────────────────────────────────────────

export interface TotpEnrollResponse {
  secret: string;
  otpauth_url: string;
}

// Every non-2xx response from sharvara-api is this shape
// (Content-Type: application/problem+json).
export interface ProblemResponse {
  status: number;
  code: string;
  detail?: string;
}

export class ApiError extends Error {
  status: number;
  code: string;
  detail?: string;
  constructor(problem: ProblemResponse) {
    super(problem.detail || problem.code);
    this.status = problem.status;
    this.code = problem.code;
    this.detail = problem.detail;
  }
}

// ── GET /api/v1/system ──────────────────────────────────────────────────

export interface Memory {
  total_bytes: number;
  available_bytes: number;
  free_bytes: number;
  used_bytes: number;
  swap_total_bytes: number;
  swap_free_bytes: number;
}

export interface NetIfaceRate {
  name: string;
  rx_bytes_per_sec: number;
  tx_bytes_per_sec: number;
}

export interface DiskRate {
  name: string;
  read_bytes_per_sec: number;
  write_bytes_per_sec: number;
}

export interface SystemMetrics {
  at: string; // RFC3339
  cpu_percent: number;
  memory: Memory;
  net_ifaces: NetIfaceRate[] | null;
  disks: DiskRate[] | null;
  cpu_model?: string;
  /** Sockets (CPUs on the board), physical cores and threads (logical CPUs). Missing from an older telemetry. */
  cpu_topology?: { sockets: number; cores: number; threads: number };
  cpu_cores?: CoreUsage[] | null; // load per logical processor, with the number the kernel gives it
  cpu_temps?: CoreTemp[] | null; // empty on VMs and hardware without sensors
  load1?: number;
  load5?: number;
  load15?: number;
  uptime_seconds?: number;
}

export interface CoreTemp {
  label: string;
  celsius: number;
}

/** Load of one logical CPU in percent. `id` is the kernel's number ("cpu3" = 3): an offline core leaves a gap in the numbers. */
export interface CoreUsage {
  id: number;
  percent: number;
}

// ── GET /api/v1/metrics/history?range=1h|24h|7d (Rapportage) ────────────

export type HistoryRange = '1h' | '24h' | '7d';

/** Per bucket the average and the peak; null = no data in that bucket (service was off), so the line breaks there. */
export interface MetricsHistorySeries {
  avg: (number | null)[];
  max: (number | null)[];
}

/** Series names: cpu, temp, load1, mem_used, mem_cache, mem_total, and net_rx:<nic> net_tx:<nic> disk_r:<disk> disk_w:<disk>. */
export interface MetricsHistory {
  step_seconds: number;
  start: number; // unix seconds of the first bucket
  count: number; // buckets: the length of every array
  series: Record<string, MetricsHistorySeries>;
}

// ── GET /api/v1/metrics/controllers ─────────────────────────────────────────

export interface ControllerReadings {
  installed: boolean; // the Controllers plugin
  measuring: boolean;
  limit: number; // °C
  at: number; // unix seconds; 0 = no measurement
  controllers: { number: number; name: string; temp: number | null; status: string; tool: string }[];
  disks: { disk: string; temp: number }[];
  error: string;
}

// ── GET /api/v1/storage/disks ───────────────────────────────────────────

export type DiskRole = 'boot' | 'data' | 'parity' | 'cache' | 'pool';

export interface DiskStatus {
  name: string;
  role: DiskRole;
  mount_point: string;
  device: string;
  fs_type: string;
  devices?: string[]; // whole physical disks under this filesystem (kernel names)
  total_bytes?: number;
  used_bytes?: number;
  free_bytes?: number;
  // Present only for role="data" (Btrfs) — absent (not false!) for
  // boot/parity disks, which aren't Btrfs and were never checked.
  btrfs_clean?: boolean;
  btrfs_output?: string;
  smart?: unknown; // raw smartctl -j output; schema varies by drive/interface
  smart_error?: string;
  health?: DiskHealth; // verdict on the SMART data (backend: internal/diskhealth)
  members?: DiskMemberHealth[]; // SMART per physical disk under a multi-disk filesystem
  standby?: boolean; // disk in standby: SMART is the last known state, the disk was not woken for it
  smart_at?: string; // when SMART was last read (RFC 3339)
}

export interface DiskMemberHealth {
  device: string; // kernelnaam, bv. vdb
  health: DiskHealth;
  standby?: boolean;
}

export type DiskHealthLevel = 'ok' | 'warn' | 'critical' | 'unknown';
export interface DiskHealthReason {
  level: DiskHealthLevel;
  code: string;
  message: string;
  advice?: string;
}
/** One port of a SAS disk with the errors it counted on the connection. */
export interface DiskLinkCounters {
  speed?: string;
  invalid_dwords: number;
  disparity_errors: number;
  sync_lost: number;
  reset_problems: number;
}

export interface DiskHealth {
  level: DiskHealthLevel;
  available: boolean; // false = SMART gives no data (virtual disk, some USB bridges)
  kind?: 'hdd' | 'ssd' | 'nvme';
  temp_c?: number;
  power_on_hours?: number;
  percentage_used?: number; // NVMe wear
  reasons: DiskHealthReason[];
  self_test?: DiskSelfTest; // absent = the disk has no self-test log
  links?: DiskLinkCounters[];
}

export interface DiskTestResult {
  kind: 'short' | 'long' | 'other';
  outcome: 'ok' | 'interrupted' | 'failed';
  hours_ago?: number; // operating hours
}
export interface DiskSelfTest {
  running: boolean; // the disk itself reports an active test
  done_percent?: number;
  log_busy: boolean; // the newest log line says "in progress"
  last?: DiskTestResult;
  last_long?: DiskTestResult;
  has_ok: boolean;
  ok_hours_ago?: number;
  long_seconds?: number;
}

export interface PoolStatus {
  mount_point: string;
  fs_type: string;
  mounted: boolean;
  total_bytes?: number;
  free_bytes?: number;
}

export interface StorageDisksResponse {
  disks: DiskStatus[];
  pool: PoolStatus;
}

// ── POST /api/v1/storage/snapraid/{sync,scrub} ──────────────────────────

export type Verdict = 'ok' | 'warn' | 'quarantine';

export interface SafetyDecision {
  verdict: Verdict;
  threshold_warnings: string[] | null;
  threshold_blocks: string[] | null;
  heuristic_points: number;
  heuristic_hits: string[] | null;
  heuristic_skipped: string[] | null;
  seeding_active: boolean;
  seeding_expired: boolean;
}

export interface DiffCounts {
  equal: number;
  added: number;
  removed: number;
  updated: number;
  moved: number;
  copied: number;
  restored: number;
}

export interface SnapraidDiffResponse {
  counts: DiffCounts;
  decision: SafetyDecision;
  /** Disks of which snapraid says every previous file is gone (usually: not mounted). */
  empty_disks: string[];
  /** The first changed paths, "verwijderd: pad". */
  sample: string[];
}

export interface SnapraidFixResponse {
  unit_name: string;
}

export interface SnapraidApproveResponse {
  unit_name: string;
  message: string;
}

export interface SnapraidSyncResponse {
  unit_name: string;
  decision: SafetyDecision;
}

export interface SnapraidScrubResponse {
  unit_name: string;
}

// ── GET /api/v1/gpu/status ──────────────────────────────────────────────
// Passthrough of the tool sharvara-gpu-detect's own JSON schema.
// Only NVIDIA GPUs report memory_mb (via nvidia-smi). Temperature
// comes from nvidia-smi's temperature.gpu for Nvidia, and from the
// hwmon node under the GPU's own PCI sysfs directory for Intel/AMD —
// verified against a synthetic sysfs fixture (real hwmon layout, not
// guessed), null when no sensor is exposed rather than omitted, so the UI
// can tell "no reading" apart from "field doesn't exist".

export type GPUVendor = 'intel' | 'amd' | 'nvidia';
export type GPUType = 'vaapi' | 'cuda_nvenc';

export interface GPUInfo {
  id: string;
  vendor: GPUVendor;
  vendor_id: string;
  name: string;
  device_path: string;
  type: GPUType;
  uuid?: string;
  memory_mb?: number; // nvidia only
  driver_version?: string; // nvidia only
  pci_address?: string;
  temperature_c: number | null;
}

export interface GPUUnavailable {
  id: string;
  vendor: string;
  pci_address: string;
  reason?: string;
}

export interface GPUStatusResponse {
  gpus: GPUInfo[];
  unavailable: GPUUnavailable[];
}

// ── GET /api/v1/docker/containers ───────────────────────────────────────

export interface DockerContainer {
  id: string;
  names: string;
  image: string;
  state: string; // e.g. "running", "exited"
  status: string; // e.g. "Up 2 hours"
  ports?: string; // docker ps Ports, e.g. "0.0.0.0:8080->80/tcp"
  stack?: string; // com.docker.compose.project
  service?: string; // com.docker.compose.service
  // From the tool's .sharvara/gpu-assignment.json manifest.
  // Absent (not "none") means no GPU is currently assigned.
  gpu_type?: 'intel' | 'amd' | 'nvidia';
  /** the makes of graphics card the app can use: only then the Apps page offers the GPU choice, and only these makes */
  gpu_vendors?: GPUVendor[] | null;
  gpu_assigned_at?: string;
  // The app's web pages on this NAS. null/absent = unknown (link the published ports), empty = nothing to open.
  web_pages?: AppWebPage[] | null;
  /** the app has settings the owner can change (the Settings button on its card) */
  settings?: boolean;
}

// ── App settings: GET|POST /api/v1/admin/docker/stacks/{stack}/fields ───────────────────────

export type AppFieldType = 'text' | 'secret' | 'bool' | 'choice' | 'list';

export interface AppFieldChoice {
  value: string;
  label: string;
}

export interface AppFieldColumn {
  key: string;
  label: string;
  choices: AppFieldChoice[] | null;
  required: boolean;
  max_len: number;
}

export interface AppField {
  key: string;
  label: string;
  help: string;
  type: AppFieldType;
  default: string;
  choices: AppFieldChoice[] | null;
  max_len: number;
  columns: AppFieldColumn[] | null;
  max_rows: number;
  /** changing it can make the app reachable from outside: the owner has to confirm, and warn is the text to show */
  exposes: boolean;
  warn: string;
}

export interface AppFieldState {
  key: string;
  set: boolean;
  /** text, bool ("true"/"false") and choice; empty for a secret and a list */
  value: string;
  rows: Record<string, string>[];
  /** a list written by hand that this page cannot show */
  unreadable: boolean;
}

export interface AppFieldsResponse {
  stack: string;
  template: string;
  name: string;
  fields: AppField[];
  states: AppFieldState[];
  supported: boolean;
  /** why there are no settings: made-before-settings | no-settings | compose-changed */
  reason: string;
}

export interface AppFieldInput {
  value?: string;
  rows?: Record<string, string>[];
}

export interface AppFieldsSetResponse {
  stack: string;
  changed: string[];
  restarted: boolean;
  message: string;
  states: AppFieldState[];
}

export interface AppWebPage {
  port: number;
  https: boolean;
  path?: string;
  setup?: boolean; // only used for the first installation of the app
}

export interface DockerContainersResponse {
  containers: DockerContainer[];
}

export type GPUAssignment = 'none' | 'intel' | 'amd' | 'nvidia';

export interface GPUToggleResponse {
  stack: string;
  service: string;
  gpu_type: GPUAssignment;
  override_output: string;
  restart_output: string;
  /** set when the app's image had to change and is being downloaded: the restart follows as an operation */
  unit_name?: string;
}

// ── GET /api/v1/operations/{unit}/stream ───────────────────────
// SSE — two named event types, see internal/api/operations.go.

export interface OperationStatusEvent {
  active_state: string; // activating | active | deactivating | inactive | failed | "" (unit already gone)
  sub_state?: string;
  result?: string; // success | failed | ... — only meaningful once done
  done: boolean;
  started_at?: number; // unix seconds the unit started
}

// A long operation's own report of how far it is (opprogress). percent -1: not known, the bar is animated.
export interface OperationProgressEvent {
  percent: number;
  step?: number;
  steps?: number;
  label: string;
}

export interface OperationLogEvent {
  line: string;
}

// ── Admin channel (:9787 only) ───────────────────────────
// Every destructive admin request embeds these two fields
// (agentd.ConfirmableRequest) — dry_run:true gets back a Preview to show
// the user; the CONFIRM step resends the SAME params plus the token from
// that preview. See internal/agentd/confirmtoken.go.

export interface ConfirmableRequest {
  dry_run: boolean;
  confirm_token: string;
}

export interface Preview {
  description: string;
  impact: string[];
  token: string;
  expires_at: string; // RFC3339
}

// POST /api/v1/admin/storage/disks/format
export interface DiskFormatRequest extends ConfirmableRequest {
  device: string;
  filesystem: 'xfs' | 'btrfs';
  label: string;
}
export interface DiskFormatResponse {
  output: string;
}

// POST /api/v1/admin/gpu/driver-profile
export type DriverProfile = 'auto' | 'current' | 'tesla' | 'legacy';
export interface DriverProfileSwitchRequest extends ConfirmableRequest {
  profile: DriverProfile;
}
export interface DriverProfileSwitchResponse {
  unit_name: string;
}

// GET /api/v1/admin/gpu/driver-profile
export interface DriverProfileStatusResponse {
  nvidia_module_version?: string;
  nvidia_package?: string;
  nvidia_loaded: boolean;
}

// Client certificates — device management for the admin
// channel itself; a device with no cert (or a revoked one) cannot reach
// ANY /api/v1/admin/* route at all, this endpoint included, except that
// the very first cert must be seeded outside the HTTP layer at install
// time — see requireAdminChannel's doc comment in the backend.
export interface ClientCert {
  fingerprint: string;
  cn: string;
  issued_at: string; // RFC3339
  revoked: boolean;
}
export interface ClientCertListResponse {
  certs: ClientCert[] | null;
}
// A key with which a script reads the state of the NAS. The secret is only in the answer that made it.
export interface ApiKey {
  id: string;
  name: string;
  created_by: string;
  created_at: number; // unix seconds
  expires_at: number; // 0: never
  last_used_at: number; // 0: never
}
export interface ClientCertIssueResponse {
  p12_base64: string;
  password: string;
  fingerprint: string;
  cn: string;
  expires_at: string;
}

// ── GET /api/v1/admin/storage/pool ──────────────────────────────────────
export type PoolState = 'HEALTHY' | 'DEGRADED' | 'FAILED' | 'NONE' | 'UNKNOWN';

export interface PoolSlotInfo {
  name: string; // disk1..disk24 | parity1..parity4
  role: 'data' | 'parity' | 'cache';
  uuid: string;
  serial: string;
  model: string;
  size_bytes: number;
  mounted: boolean;
  used_bytes: number;
  total_bytes: number;
  device: string;
  /** data only: "xfs" for an imported XFS disk, absent for Btrfs */
  fs?: 'xfs';
  /** cache only: "" / "single" = one disk, "raid1" = mirrored over `members` */
  profile?: string;
  members?: { serial: string; model?: string; size_bytes: number }[];
}

export interface PoolCandidate {
  device: string;
  size_bytes: number;
  model: string;
  serial: string;
  rotational: boolean;
  eligible: boolean;
  reason: string;
  warnings: string[];
  // A disk with files can be imported without formatting: the device that holds the file system, its type and UUID.
  // import_reason says why a disk with a file system cannot be.
  import_device?: string;
  import_fs?: 'xfs' | 'btrfs';
  import_uuid?: string;
  import_reason?: string;
  /** partitions on the disk: a replacement disk must have none */
  partitions?: number;
  /** not usable as it is (old RAID, LVM or swap), but nothing of it is in use: it can be wiped */
  wipeable?: boolean;
}

export interface PoolImportDiskResponse {
  slot: string;
  uuid: string;
  output: string;
  /** set when the one-time conversion of an old Btrfs disk was started instead: import the disk again afterwards */
  unit_name?: string;
}

export interface DiskWipeResponse {
  message: string;
}

export interface PoolInfoResponse {
  state: PoolState;
  mounted: boolean;
  data_slots: PoolSlotInfo[];
  parity_slots: PoolSlotInfo[];
  cache_slots: PoolSlotInfo[] | null;
  free_data_slots: string[] | null;
  free_parity_slots: string[] | null;
  free_cache_slots: string[] | null;
  candidates: PoolCandidate[];
}

// POST /api/v1/admin/storage/pool/disks
export interface PoolAddDiskRequest extends ConfirmableRequest {
  role: 'data' | 'parity' | 'cache';
  device: string;
  serial: string;
  size_bytes: number;
  slot: string; // '' = lowest free slot
}
export interface PoolAddDiskResponse {
  slot: string;
  uuid: string;
  output: string;
}

// POST /api/v1/admin/storage/pool/create — hele pool in één keer
export interface PoolCreateDisk {
  role: 'data' | 'parity' | 'cache';
  device: string;
  serial: string;
  size_bytes: number;
}
export interface PoolCreateRequest extends ConfirmableRequest {
  disks: PoolCreateDisk[];
}
export interface PoolCreateResponse {
  slots: string[];
  output: string;
  unit_name?: string; // the creation runs as an operation: follow it for progress
}

// ── Shares (GET/POST /api/v1/admin/storage/shares…) ─────────────────────
export interface SMBShare {
  name: string;
  path: string;
  read_only: boolean;
  guest: boolean;
  valid_users: string[] | null;
  recycle?: boolean; // the recycle bin; absent = off
}
export interface NFSExport {
  path: string;
  client: string;
  read_only: boolean;
  sync: boolean;
}
export interface ShareGroup {
  name: string;
  members: string[];
}
export interface SharesListResponse {
  smb: SMBShare[];
  nfs: NFSExport[];
  smb_users: string[];
  groups: ShareGroup[];
  services: Record<string, boolean>; // smbd | nmbd | nfs-server (running now)
  enabled: Record<string, boolean>; // smb | nfs (on/off switch, persists after reboot)
  pool_root: string;
  extra_roots?: { name: string; path: string; redundant: boolean; profile: string }[];
}
export interface ShareDirEntry {
  name: string;
  path: string;
  items: number;
  is_share: boolean;
}
export interface ShareBrowseResponse {
  parent: string;
  entries: ShareDirEntry[];
}
export interface ShareOKResponse {
  message: string;
}

export interface RecycleSummary {
  files: number;
  bytes: number;
  oldest?: string;
  partial?: boolean;
  /** Folders with the name of a user that are not that user's own (somebody else made them first). */
  foreign?: string[];
}
export interface RecycleShareInfo {
  name: string;
  path: string;
  enabled: boolean;
  has_bin: boolean;
  summary?: RecycleSummary;
}
export interface RecycleEntry {
  name: string;
  folder?: boolean;
  other?: boolean;
  size: number;
  deleted: string;
  orig?: string;
  version?: number;
  /** A folder of a user that is not that user's own (or one that was set aside): nothing is put back from it. */
  foreign?: boolean;
}
export interface RecycleListing {
  dir: string;
  entries: RecycleEntry[];
  total: number;
  truncated?: boolean;
  /** The folder shown is inside such a folder. */
  foreign?: boolean;
}
export interface RecycleListResponse {
  days: number;
  setting_days: number;
  default_days: number;
  shares: RecycleShareInfo[];
  share?: string;
  listing?: RecycleListing;
}
export interface RecycleActResponse {
  message: string;
  files: number;
  renamed: number;
  skipped?: string[];
  partial?: boolean;
  /** A preview of a restore (nothing was put back): the folders of the share the files go into. */
  planned?: boolean;
  into?: string[];
  into_root?: boolean;
  into_more?: number;
  /** Folders that no longer existed and were made again by a restore. */
  made?: string[];
}

export interface ServiceInfo {
  name: string;
  group: string;
  desc: string;
  active: string; // active | inactive | failed | activating …
  sub: string;
  enabled: string; // enabled | disabled | static …
  actions: string[]; // allowed actions; empty = read-only
}
export interface ServiceListResponse {
  services: ServiceInfo[];
}

export interface DockerInfo {
  running: boolean;
  /** the daemon is still coming up (minutes after a boot on a NAS with many containers) */
  starting?: boolean;
  version: string;
  containers: number;
  containers_running: number;
  containers_paused: number;
  images: number;
  storage_driver: string;
}
export type DockerAction = 'start' | 'stop' | 'restart' | 'pause' | 'unpause' | 'kill';
export interface DockerLogs {
  name: string;
  logs: string;
}
export interface DockerCleanupItem {
  name: string;
  detail: string;
  size: number;
}
export interface DockerCleanupResult {
  dry_run: boolean;
  phase: '' | 'running' | 'done' | 'error';
  done: number;
  total: number;
  containers: DockerCleanupItem[];
  dangling: DockerCleanupItem[];
  unused: DockerCleanupItem[];
  build_cache_bytes: number;
  freed_bytes: number;
  message: string;
  failed: string[];
}

export interface StackTemplatePath {
  key: string;
  label: string;
  default: string;
  media: boolean;
}
/** A port that the app publishes to the outside and that you can change when installing. */
export interface StackPortSpec {
  /** the default port on the NAS, as text: the key for a request */
  key: string;
  host: number;
  /** the port inside the app itself (does not change) */
  container: number;
  protos: string[];
  /** all = every address, host = only the address of the NAS, loopback = only on the NAS itself */
  bind: 'all' | 'host' | 'loopback';
}
export interface StackPortConflict {
  key: string;
  port: number;
  proto: string;
  reason: string;
}
export interface StackTemplate {
  id: string;
  name: string;
  category: string;
  description: string;
  ports: string[];
  /** empty for apps on the host network (Plex, Jellyfin, Home Assistant): those ports are fixed */
  port_specs: StackPortSpec[] | null;
  paths: StackTemplatePath[];
  gpu_service: string;
  /** the makes of graphics card that service works with */
  gpu_vendors: GPUVendor[];
  notes: string;
}
export interface StackTemplatesResponse {
  templates: StackTemplate[];
  config_root: string;
  docker_running: boolean;
}
export interface StackCreateRequest {
  template: string;
  /** chosen ports on the NAS, per default port; missing = default */
  ports?: Record<string, number>;
  name: string;
  paths: Record<string, string>;
  tz: string;
  gpu: 'none' | 'intel' | 'amd' | 'nvidia';
}

export interface AuditRow {
  ts: string;
  seq: number;
  user: string;
  role: string;
  ip: string;
  ua: string;
  mtls_cn: string;
  op: string;
  target?: Record<string, string>;
  result: string;
  duration_ms: number;
  warnings?: string[];
}
export interface AuditResponse {
  entries: AuditRow[];
  ops: Record<string, number>;
  scanned: number;
}
export interface JournalSource {
  id: string;
  label: string;
}
export interface JournalResponse {
  sources: JournalSource[];
  logs: string;
}

export interface UpdatePackage {
  name: string;
  current: string;
  candidate: string;
  repo: string;
  security: boolean;
  impact: '' | 'kernel' | 'docker' | 'gpu-driver' | 'webserver' | 'storage';
}
export interface UpdateCheck {
  checked_at: string;
  packages: UpdatePackage[];
}
export interface UpdateHistoryEntry {
  start: string;
  command: string;
  upgraded: string[];
  installed: string[];
  removed: string[];
}
export interface UpdatesStatus {
  last?: UpdateCheck;
  reboot_required: boolean;
  reboot_pkgs: string[];
  auto_security: boolean;
  /** Docker/Caddy are not on the versions from before the last upgrade: they can be put back. */
  rollback?: { time: string; changes: { name: string; from: string; to: string }[] };
  history: UpdateHistoryEntry[];
}
export interface AptUpgradeResponse {
  unit_name: string;
}

export interface PoolRemoveDiskResponse {
  slot: string;
  output: string;
}
export interface PoolMessage {
  message: string;
}
export interface ScrubInfo {
  status: string; // running | finished | aborted | never
  started: string;
  duration: string;
  summary: string;
}
export interface DiskIntegrity {
  slot: string;
  mounted: boolean;
  /** "xfs" for an imported XFS disk: nothing to scrub */
  fs?: 'xfs';
  scrub: ScrubInfo;
  counters: Record<string, number>;
  errors: number;
}
export interface PoolIntegrityResponse {
  disks: DiskIntegrity[];
  scrub_running: boolean;
}
export interface BtrfsScrubResponse {
  unit_name: string;
}

// ── Schrijfcache + Mover: /api/v1/admin/storage/cache ───────────────────
export interface CacheConfig {
  only: string[]; // folders that stay on the cache (the Mover skips them)
  schedule: string; // 'HH:MM' or '' (manual only)
  min_age_minutes: number;
  min_usage_pct: number;
  /** cache-watch: above this fill the system makes room itself (Mover + sync); 0 = off */
  high_watermark_pct: number;
  /** how far it aims (a guideline for which files go along, not a promise) */
  low_watermark_pct: number;
  /** warn before the cache overflows to the data disks; 0 = off */
  warn_pct: number;
  /** under pressure a file may move once it has not changed for this many minutes */
  drain_min_age_minutes: number;
}
export type CacheDrainOutcome = 'synced' | 'blocked' | 'deferred' | 'busy' | 'nothing_eligible' | 'error';
/** how the last "make room" round (cache-watch) went */
export interface CacheDrainInfo {
  time: string;
  outcome: CacheDrainOutcome;
  used_before_pct: number;
  used_after_pct: number;
  budget_bytes: number;
  message: string;
}
export interface CacheFolder {
  path: string; // '' = files directly in the root of the cache
  bytes: number;
  files: number;
  only: boolean;
}
export interface CacheMoverLast {
  finished: string;
  files: number;
  bytes: number;
  skipped_busy: number;
  skipped_nospace: number;
  errors: number;
  flush: boolean;
  /** files that were already on a data disk and wait for a sync */
  already_pending?: number;
  finalized_files?: number;
  finalized_bytes?: number;
  finalized_at?: string;
}
export interface CacheStatusResponse {
  has_cache: boolean;
  slot: string;
  mounted: boolean;
  total_bytes: number;
  used_bytes: number;
  files: number;
  config: CacheConfig;
  folders: CacheFolder[] | null;
  pool_state: PoolState;
  running: boolean;
  unit_name: string;
  timer_on: boolean;
  next_run: string;
  last: CacheMoverLast | null;
  /** only on the cache and still to be copied by the Mover */
  waiting_files?: number;
  waiting_bytes?: number;
  /** copied to a data disk, cache copy stays until a sync covers it (so these are on two disks) */
  pending_files?: number;
  pending_bytes?: number;
  /** RFC 3339, oldest waiting copy; "" = none */
  pending_since?: string;
  /** RFC 3339, start of the last successful sync; "" = unknown */
  last_sync_start?: string;
  /** cache-watch: the last "make room" round, and the unit of one that is running now */
  drain?: CacheDrainInfo | null;
  drain_unit?: string;
  /** the disks of the cache filesystem */
  profile?: 'single' | 'raid1';
  usable_bytes?: number;
  members?: CacheMemberInfo[];
  health?: 'ok' | 'single' | 'degraded' | 'unmirrored' | 'unknown';
  health_missing?: number;
  health_not_mirrored?: string[] | null;
  /** unit name of a running add/replace/remove/repair on the cache disks */
  member_op_unit?: string;
  /** folders that belong on the cache (domains = VM disks, appdata) */
  pins?: CachePinInfo[];
  last_pin?: CachePinLast | null;
}
export interface CachePinInfo {
  folder: 'domains' | 'appdata';
  label: string;
  /** in the "only cache" list: the Mover leaves it on the cache */
  pinned: boolean;
  /** snapraid.conf excludes it: no parity */
  excluded: boolean;
  cache_bytes: number;
  /** still on the data disks: no mirror, and (if excluded) no parity */
  array_bytes: number;
}
export interface CachePinLast {
  folder: string;
  finished: string;
  ok: boolean;
  message: string;
}
export interface CacheMemberInfo {
  serial: string;
  model: string;
  size_bytes: number;
  present: boolean;
  device: string;
  devid: number;
  errors: number;
}
export interface CacheOpResponse {
  unit_name: string;
}
export interface CacheMoveResponse {
  unit_name: string;
}

export interface SystemSettings {
  hostname: string;
  timezone: string;
  timezones: string[];
  time: string;
  ntp_available: boolean;
  ntp_enabled: boolean;
  ntp_synchronized: boolean;
  ntp_servers: string[];
  ntp_server: string;
}

export interface NetInterface {
  name: string;
  mac: string;
  state: string;
  carrier: boolean;
  speed_mbps: number;
  mtu: number;
  addresses: string[];
  mode: 'dhcp' | 'static' | 'manual' | 'none';
  address: string;
  gateway: string;
  config_mtu: number;
  supported: boolean;
  unsupported: string;
  is_default: boolean;
  /** "vmbr0" when this card is the port of a bridge for virtual machines; addresses and mode are then the bridge's. */
  bridge: string;
  /** "bond0" when this card is a member of a bond: it has no setting of its own */
  bond: string;
  hardware: NicHardware;
  /** Set when this card's driver needs a firmware package from the host. */
  firmware_need?: { package: string; why: string; installed: boolean; reboot_needed: boolean };
}
export interface FirmwareInstall {
  state: string;
  package: string;
  message: string;
  at: number;
}
export interface NicStats {
  rx_bytes: number;
  tx_bytes: number;
  rx_errors: number;
  tx_errors: number;
  rx_dropped: number;
  tx_dropped: number;
  rx_crc_errors: number;
  rx_missed_errors: number;
  carrier_changes: number;
}
export interface NicHardware {
  driver: string;
  driver_version: string;
  firmware: string;
  bus: string;
  vendor: string;
  model: string;
  duplex: string;
  /** -1 = unknown */
  numa_node: number;
  rx_queues: number;
  tx_queues: number;
  pcie_speed: string;
  pcie_width: number;
  pcie_max_speed: string;
  pcie_max_width: number;
  /** usable PCIe bandwidth per direction in Gbit/s; 0 = unknown */
  pcie_gbps: number;
  warnings: string[];
  stats: NicStats;
}
/** What a bond and a VLAN show of themselves: the setting from the configuration, the rest from the kernel. */
export interface NetDevice {
  mac: string;
  state: string;
  carrier: boolean;
  speed_mbps: number;
  mtu: number;
  addresses: string[];
  mode: 'dhcp' | 'static' | 'manual';
  address: string;
  gateway: string;
  config_mtu: number;
  bridge: string;
  is_default: boolean;
  /** the device exists now: a bond or VLAN that did not come up does not */
  present: boolean;
}
export interface NetBond extends NetDevice {
  name: string;
  bond_mode: string;
  members: string[];
  /** the members that have a link now */
  linked: string[];
  /** failover: the card that carries the traffic */
  active_member: string;
}
export interface NetVLAN extends NetDevice {
  name: string;
  parent: string;
  id: number;
}
export interface BondModeOption {
  id: string;
  label: string;
  note: string;
}
export interface NetworkStatus {
  firmware_install: FirmwareInstall;
  firmware_busy: boolean;
  interfaces: NetInterface[];
  bonds: NetBond[];
  vlans: NetVLAN[];
  bond_modes: BondModeOption[];
  gateway: string;
  dns: string[];
  search: string[];
  dns_from_dhcp: boolean;
  config_error: string;
  dns_manual: boolean;
  apply: NetApplyStatus;
  now: number;
}
export interface NetApplyStatus {
  state: 'idle' | 'applying' | 'confirmed' | 'reverted' | 'failed';
  message: string;
  started: number;
  deadline: number;
  window: number;
  /** the new settings are in force: only then can they be confirmed */
  ready?: boolean;
  /** when it ended (rolled back, failed or confirmed); set by the server */
  finished?: number;
  changed: string[];
}
export interface NetEndpointSpec {
  mode: 'dhcp' | 'static' | 'manual';
  address: string;
  gateway: string;
  mtu: number;
  bridge?: string;
}
export interface NetIfaceSpec extends NetEndpointSpec {
  name: string;
}
export interface NetBondSpec extends NetEndpointSpec {
  name: string;
  bond_mode: string;
  members: string[];
}
export interface NetVlanSpec extends NetEndpointSpec {
  parent: string;
  id: number;
}
export interface NetworkRequest {
  interfaces: NetIfaceSpec[];
  bonds?: NetBondSpec[];
  vlans?: NetVlanSpec[];
  /** names of the bonds and VLANs whose setting goes */
  remove?: string[];
  dns: { manual: boolean; servers: string[]; search: string[] };
}

export interface UserInfo {
  id: number;
  username: string;
  role: Role;
  totp_enabled: boolean;
  created_at: number;
}

export type Severity = 'info' | 'warning' | 'critical';

export interface NotifyConfig {
  ntfy: { enabled: boolean; min_severity: Severity; server: string; topic: string; token?: string };
  discord: { enabled: boolean; min_severity: Severity; webhook?: string };
  email: { enabled: boolean; min_severity: Severity; host: string; port: number; security: 'starttls' | 'tls' | 'none'; username: string; password?: string; from: string; to: string };
  telegram: { enabled: boolean; min_severity: Severity; token?: string; chat_id: string };
  webhook: { enabled: boolean; min_severity: Severity; url?: string; auth?: string };
  quiet: { start: string; end: string };
  events: Record<string, boolean>;
}
export interface NotifyPublicConfig extends NotifyConfig {
  ntfy_has_token: boolean;
  discord_has_webhook: boolean;
  email_has_password: boolean;
  telegram_has_token: boolean;
  webhook_has_url: boolean;
  webhook_has_auth: boolean;
}
export interface NotifyEventClass { id: string; label: string; severity: Severity; default: boolean }
export interface NotifyResult { channel: string; ok: boolean; detail?: string }
export interface NotifyEntry {
  time: string;
  class: string;
  severity: Severity;
  title: string;
  body?: string;
  skipped?: string;
  results?: NotifyResult[];
  /** nothing left to do: the announced update is installed, or the machine has been restarted */
  resolved?: 'installed' | 'restarted';
}
export interface NotifyStatus {
  config: NotifyPublicConfig;
  classes: NotifyEventClass[];
  history: NotifyEntry[];
  sender_ok: boolean;
  timezone: string;
}

// ── Mapmachtigingen (POST /api/v1/admin/storage/acl) ────────────────────
export type ACLLevel = 'none' | 'read' | 'modify';
export interface ACLEntry {
  kind: 'user' | 'group';
  name: string;
  level: ACLLevel;
}
export interface FolderACL {
  owner: string;
  group: string;
  owner_level: ACLLevel;
  group_level: ACLLevel;
  other_level: ACLLevel;
  entries: ACLEntry[];
}
export interface FolderACLResponse {
  path: string;
  acl: FolderACL;
  branches: number;
  job: { path: string; running: boolean; error: string } | null;
  users: string[];
  groups: string[];
  domain_users?: string[]; // DOMAIN\\name, only if the NAS is a member of a domain
  domain_groups?: string[];
}

// ── Backups → Rsync Tasks ─────────────────────────────────────────────
export interface RsyncDest {
  kind: 'local' | 'ssh';
  path: string;
  user?: string;
  host?: string;
  port?: number;
}
export interface RsyncSchedule {
  kind: 'manual' | 'hourly' | 'daily' | 'weekly';
  hour: number;
  minute: number;
  weekday: number; // 1 = maandag … 7 = zondag
}
export interface RsyncTask {
  id: string; // empty for a new task
  name: string;
  source: string;
  dest: RsyncDest;
  delete: boolean;
  compress: boolean;
  acls: boolean;
  excludes: string[];
  bwlimit_kb: number;
  schedule: RsyncSchedule;
  enabled: boolean;
}
export interface RsyncStatus {
  id: string;
  running: boolean;
  started: string;
  finished?: string;
  ok: boolean;
  exit: number;
  message?: string;
  files?: string;
  bytes?: string;
}
export interface RsyncTaskView extends RsyncTask {
  running: boolean;
  next_run: string;
  last?: RsyncStatus;
  host_trusted: boolean;
}
export interface RsyncListResponse {
  tasks: RsyncTaskView[];
  public_key: string;
}
export interface RsyncHostScan {
  type: string;
  fingerprint: string;
  known: boolean;
}

// ── Backups → Cloud Sync Tasks (rclone) ───────────────────────────────
export interface CloudRemote {
  kind: 's3' | 'webdav' | 'sftp';
  provider?: string;
  endpoint?: string;
  region?: string;
  bucket?: string;
  url?: string;
  vendor?: string;
  host?: string;
  port?: number;
  user?: string;
}
export interface CloudTask {
  id: string; // empty for a new task
  name: string;
  direction: 'upload' | 'download';
  local: string;
  remote: CloudRemote;
  path: string;
  mirror: boolean;
  crypt: boolean;
  excludes: string[];
  bwlimit_kb: number;
  schedule: RsyncSchedule;
  enabled: boolean;
}
// Credentials only go to the NAS; they never come back. Empty = unchanged.
export interface CloudSecrets {
  access_key?: string;
  secret_key?: string;
  password?: string;
  crypt_password?: string;
  crypt_salt?: string;
}
export interface CloudTaskView extends CloudTask {
  running: boolean;
  next_run: string;
  last?: RsyncStatus;
  host_trusted: boolean;
  secrets_set: boolean;
  crypt_locked: boolean;
}
export interface CloudListResponse {
  tasks: CloudTaskView[];
  public_key: string;
}
export interface CloudHostScan {
  keys: { type: string; fingerprint: string }[];
  known: boolean;
}

export interface AccessSettings {
  idle_minutes: number;
  absolute_hours: number;
}
export interface SshAccount {
  name: string;
  keys: string[];
}
export interface SshStatus {
  installed: boolean;
  active: string; // active | inactive | failed | …
  enabled: string; // enabled | disabled | …
  password_auth: boolean;
  accounts: SshAccount[];
}
export interface ShellStatus {
  installed: boolean;
  enabled: boolean;
  active: string; // active | inactive | failed | …
  idle_minutes: number;
  accounts: string[]; // Linux accounts that can log in on the terminal
  max_sessions: number;
}
export interface ShellToken {
  token: string;
  ref: string;
  expires_in: number;
}
export interface AccessStatus extends AccessSettings {
  defaults: AccessSettings;
  config_warn: string;
  /** Admin functions only via :9787 with a client certificate (opt-in; off by default). */
  require_client_cert: boolean;
}
export interface DomainCert {
  subject: string;
  issuer: string;
  dns_names: string[];
  not_before: number;
  not_after: number;
  fingerprint: string;
  chain: number;
  /** false for a private CA: allowed, but browsers need that CA installed. */
  trusted: boolean;
}
export interface DomainStatus {
  hostname: string;
  /** "" = local CA on the IP address; "upload" = own certificate. */
  mode: string;
  cert: DomainCert | null;
  config_warn: string;
  apply: { state: string; message: string; started: number; deadline: number; window: number; ready?: boolean; finished?: number };
  now: number;
}
export interface AcmeField {
  env: string;
  label: string;
  hint?: string;
  optional?: boolean;
  secret: boolean;
  file?: boolean;
}
export interface AcmeProvider {
  code: string;
  label: string;
  note?: string;
  fields: AcmeField[];
}
export interface AcmeConfig {
  hostname: string;
  provider: string;
  email: string;
  /** "letsencrypt" | "letsencrypt-staging" */
  server: string;
}
export interface AcmeStatus {
  configured: boolean;
  config: AcmeConfig;
  /** Names of credentials that are stored; the values are never returned. */
  set_names: string[];
  has_key_file: boolean;
  providers: AcmeProvider[];
  run: { state: string; message: string; started: number; finished: number; server: string; hostname: string };
  install: { state: string; message: string; at: number };
  log: string;
  running: boolean;
  lego_version: string;
  lego_check: { installed: string; latest: string; newer: boolean; allowed: boolean; checked_at: number; message: string };
  lego_update: { action: string; state: string; message: string; from: string; to: string; at: number };
  lego_busy: boolean;
  now: number;
}
export interface ChannelPolicy {
  require_client_cert: boolean;
  on_admin_channel: boolean;
}

export interface OpenPort {
  proto: 'tcp' | 'udp';
  port: number;
}

export type FirewallMode = 'lan' | 'all' | 'none';

export interface FirewallRule {
  action: 'allow' | 'deny';
  proto: 'tcp' | 'udp';
  port: string; // "22" or "8000-8100"
  source: string; // "" = from anywhere
  comment: string;
}

export interface FirewallService {
  id: string;
  ports: OpenPort[];
  mode: FirewallMode;
}

export interface ListeningPort {
  proto: 'tcp' | 'udp';
  port: number;
  service: string; // a service id, "dashboard", or ""
  reach: FirewallMode | 'custom';
}

export interface FirewallInfo {
  loaded: boolean;
  on_link: string[];
  drops: number;
  updated: number;
}

/** The firewall zone of one plugin interface. */
export type ZoneService = 'dashboard' | 'ssh' | 'smb' | 'nfs' | 'containers';
export interface FirewallZone {
  name: string;
  plugin: string;
  plugin_name: string;
  ranges: string[];
  services: ZoneService[];
}

export interface AccessNetworksStatus {
  zones: FirewallZone[];
  firewall: boolean;
  services: FirewallService[];
  rules: FirewallRule[];
  listening: ListeningPort[];
  firewall_info: FirewallInfo;
  networks: string[];
  defaults: string[];
  client_ip: string;
  config_warn: string;
  apply: NetApplyStatus;
  /** The ports of the dashboard; http 0 = no redirect. */
  ports: { https: number; http: number };
  admin_port: number;
  now: number;
}

export interface CertCA {
  subject: string;
  fingerprint: string;
  not_before: number;
  not_after: number;
  pem: string;
}

export interface CertLeaf {
  name: string;
  not_before: number;
  not_after: number;
}

export interface CertStatus {
  ca: CertCA | null;
  leaves: CertLeaf[];
  now: number;
}

// ── Snapshots ───────────────────────────────────────────
export interface SnapshotSet {
  name: string; // 2026-11-13T11-00-00Z or manual-2026-11-13T11-00-00Z, always UTC
  time: string; // RFC3339
  manual: boolean;
  update: boolean; // made before an app update
  disks: string[];
  partial: boolean;
}
export interface SnapshotPolicy {
  hourly: number;
  daily: number;
  weekly: number;
  monthly: number;
  max_age_days: number; // 0 = off: automatic snapshots older than this are always removed
  age_includes_manual: boolean; // the limit then also applies to manual snapshots
}
export interface SnapshotConfig {
  version: number;
  enabled: boolean;
  policy: SnapshotPolicy;
  min_free_pct: number;
  /** pools that the automatic schedule skips: "storage" = the main pool, otherwise the name of an extra pool; empty = all take part */
  excluded_pools: string[];
  /** aantal automatische snapshots per dag: 1, 2, 3, 4, 6, 8, 12 of 24 (elk uur) */
  per_day: number;
}
/** A pool that can take part in the automatic schedule. */
export interface SnapshotPoolInfo {
  key: string;
  label: string;
  kind: 'main' | 'extra';
}
export interface SnapshotLast {
  time: string;
  action: string;
  ok: boolean;
  partial: boolean;
  name: string;
  created: string[] | null;
  skipped: string[] | null;
  pruned: string[] | null;
  message: string;
}
export interface SnapshotListResponse {
  sets: SnapshotSet[];
  disks: string[];
  config: SnapshotConfig;
  defaults: SnapshotConfig;
  last: SnapshotLast | null;
  pools: SnapshotPoolInfo[] | null;
}
export interface SnapshotEntry {
  name: string;
  type: 'dir' | 'file' | 'symlink' | 'other';
  size: number;
  mtime: number; // unix seconds
  mode: string;
  disks: string[];
}
export interface SnapshotBrowseResponse {
  name: string;
  path: string;
  entries: SnapshotEntry[];
  total: number;
  offset: number;
}
export interface SnapshotUnitResponse {
  unit_name: string;
}
export interface SnapshotDeleteResponse {
  output: string;
}
export interface SnapshotDeleteManyResponse {
  deleted: string[];
  failed: { name: string; error: string }[];
}
export interface ISODeleteResponse {
  message: string;
}

// ── POST /api/v1/admin/docker/remove ────────────────────────────────────
export interface DockerRemoveResponse {
  scope: 'stack' | 'container';
  unit_name?: string; // a stack is removed in a unit: follow it for progress
  message: string;
  removed: string[];
  kept: string[];
}

// ── Fill level and quota ───────────────────────────────────
export type CapacityLevel = 'ok' | 'warn' | 'critical';

export interface CapacityReading {
  key: string;
  label: string;
  used: number;
  total: number;
  pct: number;
  warn_pct: number;
  crit_pct: number;
  level: CapacityLevel;
}

export interface CapacityQuotaStatus extends CapacityReading {
  share: string;
  measured: string;
  missing: boolean;
}

export interface CapacityStatus {
  time: string;
  pool: CapacityReading | null;
  disks: CapacityReading[];
  quotas: CapacityQuotaStatus[];
  warn_pct: number;
  crit_pct: number;
  quota_measured: string;
}

export interface CapacityResponse {
  config: { version: number; warn_pct: number; crit_pct: number; quotas: { share: string; limit_bytes: number }[] };
  shares: { name: string; path: string }[];
  status: CapacityStatus | null;
}

// ── UPS ─────────────────────────────────────────────────
export interface UPSConfig {
  version: number;
  enabled: boolean;
  driver: string;
  low_battery_pct: number;
  low_runtime_sec: number;
}

export interface UPSDriver {
  id: string;
  label: string;
}

export interface UPSDevice {
  driver: string;
  vendor: string;
  product: string;
}

export interface UPSStatus {
  available: boolean;
  flags: string[];
  level: 'ok' | 'warn' | 'critical' | 'unknown';
  summary: string;
  advice?: string;
  battery_pct?: number;
  runtime_sec?: number;
  load_pct?: number;
  input_voltage?: number;
  manufacturer?: string;
  model?: string;
}

export interface UPSStatusFile {
  time: string;
  enabled: boolean;
  unavailable_since?: string;
  status: UPSStatus;
}

export interface UPSResponse {
  config: UPSConfig;
  drivers: UPSDriver[];
  status: UPSStatusFile | null;
  installed: boolean;
  devices: UPSDevice[];
}

export interface UPSSimulateResponse {
  scenario: string;
  message: string;
}

// GET/POST /api/v1/admin/storage/pool/replace — replace a disk by copying
export type PoolReplacePhase =
  | 'preparing' | 'copying' | 'freezing' | 'swapping' | 'verifying' | 'attention' | 'rebuilding' | 'checking' | 'done' | 'failed' | 'aborted';
export interface PoolReplaceStatus {
  method: string;
  slot: string;
  device: string;
  serial: string;
  size_bytes: number;
  phase: PoolReplacePhase;
  pass?: number;
  message: string;
  error?: string;
  total_bytes?: number;
  copied_bytes?: number;
  percent?: number;
  warnings?: string[];
  /** Only for method 'rebuild': what snapraid fix has restored and what does not come back. */
  recovered?: number;
  unrecoverable?: number;
  log_path?: string;
  started: string;
  updated: string;
  finished?: string;
}
export interface PoolReplaceInfo {
  status: PoolReplaceStatus | null;
  active: boolean;
  running: boolean;
  candidates: PoolCandidate[];
  /** Data disks that are not mounted: they can be rebuilt from parity. */
  missing?: string[];
}
export interface PoolReplaceStartResponse {
  unit_name: string;
}
export interface PoolReplaceControlResponse {
  unit_name: string;
  message: string;
}

// ── Gepland onderhoud: /api/v1/admin/maintenance ────────────────────────
export interface MaintenanceConfig {
  enabled: boolean; // nachtelijke pijplijn (sync + SnapRAID-scrub)
  time: string; // 'HH:MM'
  days: string[]; // mon..sun; empty = every day
  scrub_percent: number; // snapraid scrub -p
  scrub_older_than_days: number; // snapraid scrub -o; 0 = any age
  btrfs_scrub: boolean; // maandelijkse Btrfs-scrub
  btrfs_scrub_day: number; // 1..28
  btrfs_scrub_time: string; // 'HH:MM'
  /** extra sync in between, every N hours if there are changes; 0 = off */
  extra_sync_hours?: number;
}
export interface MaintenanceEntry {
  started: string; // RFC 3339 (UTC)
  duration_seconds: number;
  verdict: 'ok' | 'quarantine' | 'preflight_abort' | 'preflight_repair' | 'error' | 'skipped' | string;
  trigger?: 'schedule' | 'manual' | 'extra';
  counts?: { equal: number; added: number; removed: number; updated: number; moved: number };
  synced: boolean;
  scrubbed: boolean;
  scrub_error?: string;
  scrub_empty?: boolean; // no scrub: no file is under parity yet
  error?: string;
  reasons?: string[];
  warnings?: string[];
  defers?: number;
  unscrubbed_pct?: number;
  oldest_scrub_days?: number;
  array_errors?: boolean;
}
export interface MaintenanceRunState {
  started: string;
  phase: 'preflight' | 'deferred' | 'diff' | 'sync' | 'scrub' | 'status' | string;
  detail?: string;
  updated: string;
  trigger?: string;
}
/** The threshold table of the Safety Engine, adjustable by the owner. */
export interface SafetyThresholds {
  removed_abs_warn: number;
  removed_abs_block: number;
  removed_pct_warn: number;
  removed_pct_block: number;
  updated_abs_warn: number;
  updated_abs_block: number;
  updated_pct_warn: number;
  updated_pct_block: number;
  combined_pct_warn: number;
  combined_pct_block: number;
  net_shrink_pct_warn: number;
  net_shrink_pct_block: number;
}
export interface SafetyThresholdsInfo {
  thresholds: SafetyThresholds;
  defaults: SafetyThresholds;
  is_default: boolean;
  /** rows that are set wider than the default */
  looser: string[];
  /** the file on disk is unusable and the defaults apply */
  problem?: string;
}

export interface MaintenanceInfo {
  config: MaintenanceConfig;
  defaults: MaintenanceConfig;
  timer_on: boolean;
  next_run: string;
  btrfs_timer_on: boolean;
  btrfs_next_run: string;
  extra_timer_on?: boolean;
  extra_next_run?: string;
  /** result of the last extra sync (null = never yet) */
  extra_running?: boolean;
  extra_last?: { at: string; verdict: string; synced: boolean; reasons?: string[]; error?: string } | null;
  time_zone: string;
  pool_state: string;
  running: boolean;
  run: MaintenanceRunState | null;
  blocked: string; // why 'run now' is not possible now ('' = it is possible)
  skipped: string; // the last start was skipped by systemd
  skipped_at: string;
  history: MaintenanceEntry[]; // newest first
}

// ── Virtual machines: /api/v1/admin/vms ───────────────────────
export interface VMTemplate {
  id: string;
  label: string;
  windows: boolean;
  machine: string;
  uefi: boolean;
  tpm: boolean;
  cpus: number;
  memory_mib: number;
  disk_gib: number;
  drivers_iso: boolean;
}
export interface VMImportJob {
  id: string;
  name: string; // the new VM
  file: string; // the source file
  slug: string;
  phase: 'converting' | 'finishing' | 'done' | 'failed' | 'cancelled';
  percent: number;
  virtual_gib: number;
  error?: string;
  started_at: number;
  finished_at?: number;
}
export interface VMISO {
  name: string;
  size_bytes: number;
}
export interface VMInfo {
  slug: string;
  name: string;
  state: string; // running | shut off | paused | …
  cpus: number;
  memory_mib: number;
  disks: string[];
  autostart: boolean;
  template: string;
  /** false for a VM that was not created by Sharvara: it cannot be changed here */
  editable: boolean;
  spec: VMSpec | null;
  disk_gib: number;
  storage?: string;
}
export interface ISOUpload {
  id: string;
  name: string;
  size: number;
  offset: number;
}
export interface ISOUploadBegin {
  id: string;
  piece_size: number;
  max_bytes: number;
}
export interface VMInfoResponse {
  available: boolean;
  problem: string;
  pool_ready: boolean;
  host_cpus: number;
  host_mem_mib: number;
  templates: VMTemplate[];
  isos: VMISO[];
  /** .qcow2 disk images in the ISO folder, to import as the vdisk of a new VM */
  disks: VMISO[];
  /** disk imports that are running or have just finished */
  imports: VMImportJob[];
  /** ISO uploads that are running now (can be resumed or cancelled even after a page refresh) */
  uploads: ISOUpload[];
  /** maximale grootte per ISO in bytes (50 GiB) */
  max_iso_bytes: number;
  iso_dir: string;
  domains_dir: string;
  /** where the vdisks of a new VM may live: the main pool and every mounted extra pool */
  storages?: VMStorage[];
  /** bridges that Sharvara manages on the NAS (Settings → Network) and that a VM can be attached to */
  bridges?: string[];
  /** the cores that are on, like /sys/devices/system/cpu/online ("0-5") */
  host_online_cpus?: string;
  /** the graphics cards reserved for virtual machines */
  gpus?: GPUCard[] | null;
  vms: VMInfo[];
}
export interface VMStorage {
  name: string; // '' = main pool
  label: string;
  profile: string;
  redundant: boolean;
  free_bytes: number;
}
export interface VMExtraDisk {
  n: number;
  gib: number;
}
/** A folder of the pool that a VM sees as a filesystem (virtiofs). */
export interface VMShare {
  path: string;
  tag: string;
  /** false = read-only */
  write: boolean;
}
/** A graphics card of the NAS. */
export interface GPUCard {
  address: string;
  id: string;
  name: string;
  functions: number;
  iommu_group: number; // -1 = no IOMMU
  boot_vga: boolean;
  driver: string;
  present: boolean;
  reserved: boolean;
  active: boolean;
  ready: boolean;
  problem: string;
  vms: string[];
}
export interface VFIOInfoResponse {
  iommu: boolean;
  restart_needed: boolean;
  cards: GPUCard[];
}
export interface VFIOSetResponse {
  unit_name: string;
}
/** A card given to a VM. Only the address is chosen; the server fills in the rest. */
export interface VMGPU {
  address: string;
  id?: string;
  functions?: { address: string; id: string }[];
}
/** Hardware settings. Empty or omitted = what the template does. */
export interface VMHardware {
  cpu_mode?: string;
  cpu_set?: string;
  /** balloon: the minimum memory; 0 = fixed memory */
  memory_start_mib?: number;
  /** cores per virtual socket and threads per core; 0 = 1 (the total number of CPUs is VMSpec.cpus) */
  cpu_cores?: number;
  cpu_threads?: number;
  machine?: string;
  firmware?: string;
  secure_boot?: boolean;
  tpm?: string;
  video?: string;
  disk_bus?: string;
  disk_cache?: string;
  no_discard?: boolean;
  hide_kvm?: boolean;
  /** true = no virtual screen, only the picture on the graphics card */
  no_display?: boolean;
  /** Btrfs copy-on-write of the vdisk's folder: auto | on | off; fixed at creation */
  copy_on_write?: string;
}
export interface VMSpec extends VMHardware {
  shares?: VMShare[];
  gpus?: VMGPU[];
  name: string;
  template: string;
  cpus: number;
  memory_mib: number;
  disk_gib: number;
  iso: string;
  drivers_iso: string;
  autostart: boolean;
  start_now: boolean;
  net_model?: string;
  mac?: string;
  /** '' or 'nat' = libvirt's NAT network, 'bridge:vmbr0' = its own IP address on the NAS network */
  network?: string;
  /** '' = main pool, otherwise the name of an extra pool (fixed at creation) */
  storage?: string;
  /** name of a .qcow2 in the ISO folder: the vdisk is made from it instead of being created empty */
  import_disk?: string;
  extra_disks?: VMExtraDisk[] | null;
}
/** Desired new state of a powered-off VM (full values, not a patch). */
export interface VMEdit extends VMHardware {
  gpus?: VMGPU[];
  /** the full list; empty removes all shared folders */
  shares: VMShare[];
  name: string;
  cpus: number;
  memory_mib: number;
  iso: string;
  drivers_iso: string;
  disk_gib: number;
  net_model: string;
  mac: string;
  /** '' = leave as it is, 'nat' of 'bridge:vmbr0' */
  network: string;
  add_disks: number[];
  remove_disks: number[];
  delete_removed: boolean;
}
export interface VMEditResponse {
  changes: string[];
  message: string;
}
export interface VMCreateResponse {
  slug: string;
  started: boolean;
  output: string;
  /** set while the vdisk is being made from an image in the background; the VM exists once that is done */
  import_id?: string;
}
export interface VMControlResponse {
  message: string;
}
export interface VMConsoleResponse {
  token: string;
  expires_in: number;
}

// ── GET /api/v1/storage/protection ─────────────────────
export type ProtectionLevel = 'protected' | 'attention' | 'at_risk' | 'unknown' | 'no_pool';
export interface ProtectionReason {
  level: ProtectionLevel;
  text: string;
  /** 'mirror': safe only because the cache is mirrored; shown together under one heading */
  group?: string;
}
export interface ProtectionResponse {
  level: ProtectionLevel;
  reasons: ProtectionReason[];
  computing: boolean;
  checked_at: string;
  cache_present: boolean;
  cache_mirrored: boolean;
  cache_health: string;
  cache_only_files: number;
  cache_only_bytes: number;
  pending_files: number;
  pending_bytes: number;
  added: number;
  updated: number;
  removed: number;
  changed_bytes: number;
  sampled: boolean;
  last_sync_start: string;
  sync_running: boolean;
  last_run_verdict: string;
  extra_sync_every_h: number;
}

// ── Extra Btrfs-pools ──────────────────────────────────────────

export interface ExtraProfileInfo {
  name: string; // single | raid1 | raid1c3 | raid10 | raid1c4
  min_disks: number;
  copies: number;
  survives: number; // disks that may fail at the same time
}

export interface ExtraPoolMember {
  serial: string;
  model: string;
  size_bytes: number;
}

export interface ExtraPoolInfo {
  name: string;
  profile: string;
  uuid: string;
  mount_point: string;
  mounted: boolean;
  redundant: boolean;
  survives: number;
  members: ExtraPoolMember[];
  devices: string[];
  missing: number;
  total_bytes: number;
  used_bytes: number;
  free_bytes: number;
  degraded: boolean;
  devs: ExtraPoolDev[];
  counters: Record<string, number>;
  errors: number;
  scrub: { status: string; started: string; duration: string; summary: string };
  op_unit: string; // a running member operation or scrub
}

export interface ExtraPoolDev {
  devid: number;
  path: string;
  missing: boolean;
  size_bytes: number;
}

// GET /api/v1/admin/storage/extra-pools
export interface ExtraPoolListResponse {
  pools: ExtraPoolInfo[];
  profiles: ExtraProfileInfo[];
  candidates: PoolCandidate[];
}

export interface ExtraPoolDisk {
  device: string;
  serial: string;
  size_bytes: number;
}

export interface ExtraPoolCreateResponse {
  name: string;
  uuid: string;
  output: string;
}

export interface ExtraPoolDeleteResponse {
  output: string;
}

export interface ExtraPoolMemberResponse {
  unit_name: string;
}

export interface ExtraPoolScrubResponse {
  unit_name: string;
  message: string;
}

export interface ExtraPoolDegradedResponse {
  output: string;
}

// ── Snapshots of extra pools ──────────────────────────

export interface ExtraSnapshot {
  name: string;
  time: string; // RFC 3339
  manual: boolean;
  update: boolean; // made before an app update
}

export interface ExtraPoolSnapshotListResponse {
  pools: { pool: string; mounted: boolean; snapshots: ExtraSnapshot[] }[];
}

export interface ExtraSnapshotEntry {
  name: string;
  type: 'dir' | 'file' | 'symlink' | 'other';
  size: number;
  mtime: number;
  mode: string;
}

export interface ExtraSnapshotBrowse {
  pool: string;
  name: string;
  path: string;
  entries: ExtraSnapshotEntry[];
  total: number;
  offset: number;
}

export interface ExtraPoolSnapshotResponse {
  message: string;
  unit_name: string;
}

// ── Snapshots → Replication to a second NAS ────────────
export interface ReplicationConfig {
  version: number;
  enabled: boolean;
  host: string;
  port: number;
  user: string;
  source: string; // name of this NAS on the target
  every_hours: number;
  keep: number; // snapshots kept per filesystem on the target
}
export interface ReplicationStreamResult {
  label: string;
  snapshot?: string;
  parent?: string; // empty for a snapshot = full stream
  bytes: number;
  seconds: number;
  status: 'ok' | 'uptodate' | 'failed';
  error?: string;
}
export interface ReplicationLast {
  warning?: string;
  time: string;
  ok: boolean;
  message?: string;
  streams: ReplicationStreamResult[];
}
export interface ReplicationInfo {
  config: ReplicationConfig;
  defaults: ReplicationConfig;
  public_key: string;
  host_trusted: boolean;
  running: boolean;
  next_run: string;
  bases: Record<string, string>;
  last: ReplicationLast | null;
  streams: string[];
  last_pull: ReplicationPullResult | null;
}
export interface ReplicationPullResult {
  time: string;
  label: string;
  snapshot: string;
  name?: string;
  ok: boolean;
  bytes: number;
  seconds: number;
  error?: string;
}
// Restoring from the second NAS
export interface ReplicationRemote {
  snapshots: Record<string, string[]>;
  labels: string[];
  restored: Record<string, string[]>;
  last: ReplicationPullResult | null;
}

// ── Active Directory ──────────────────────────────────
export interface ADConfig {
  realm: string;
  workgroup: string;
  dc?: string;
  joined_at?: string;
}
export interface ADStatus {
  joined: boolean;
  config: ADConfig;
  healthy: boolean;
  checking: boolean; // the first check of the connection is still running
  message: string;
  shares_using_ad: string[];
}
export interface ADJoinInput {
  realm: string;
  workgroup: string;
  dc: string;
  user: string;
  password: string;
  ou: string;
}

// ── Settings backup ───────────────────────────────────
export type SettingsCategory = 'access' | 'shares' | 'schedules' | 'tasks' | 'pool' | 'stacks' | 'network';
export interface SettingsLine {
  category: SettingsCategory;
  label: string;
  action: 'replace' | 'skip' | 'action';
  items: number;
  reason?: string;
  summary?: string;
}
export interface SettingsBackupInfo {
  host: string;
  created: string;
  ad_realm?: string;
}
export interface SettingsPreviewResponse {
  preview: { description: string; impact: string[]; token: string; expires_at: string; lines: SettingsLine[] };
  backup: SettingsBackupInfo;
}
export interface SettingsRestoreResult {
  result: { lines: SettingsLine[]; written: number; notes: string[] | null; backup_dir: string };
  backup: SettingsBackupInfo;
  users_restored?: number;
  certs_restored?: number;
}

// ── Keeping and forwarding the audit log ─────────────────────────
export interface AuditForwardConfig {
  enabled: boolean;
  host: string;
  port: number;
  tls: boolean;
  ca_pem?: string;
  include_reads: boolean;
}
export interface AuditConfig {
  retention_days: number;
  forward: AuditForwardConfig;
}
export interface AuditChainStatus {
  confirmed: number;
  sent: number;
  latest: number;
  gaps: number;
}
export interface AuditForwardStatus {
  updated: string;
  enabled: boolean;
  connected: boolean;
  target?: string;
  last_ok?: string;
  last_error?: string;
  last_error_at?: string;
  chains: Record<string, AuditChainStatus>;
}
export interface AuditTestResult {
  at: string;
  ok: boolean;
  message: string;
}
export interface AuditChainInfo {
  name: string;
  segments: number;
  bytes: number;
  oldest: string;
}
export interface AuditSettingsInfo {
  config: AuditConfig;
  retention_choices: number[];
  status: AuditForwardStatus | null;
  test: AuditTestResult | null;
  chains: AuditChainInfo[];
}

// ── Docker: apps bijwerken (check → apply) ──────────────────────────────
export interface StackUpdateItem {
  service: string;
  image: string;
}
export interface StackUpdateState {
  project: string;
  state: 'idle' | 'checking' | 'ready' | 'current' | 'applying' | 'done' | 'error';
  message: string;
  updates: StackUpdateItem[];
  checked_at: string;
}
/** What the daily look found (nothing is downloaded): per app, the components with a newer version. */
export interface AutoUpdateInfo {
  enabled: boolean;
  running: boolean;
  checked_at: string; // "" = never looked yet
  error: string;
  failed: number; // images the registry could not answer for
  apps: Record<string, StackUpdateItem[]>;
}
export interface StackUpdatesResponse {
  stacks: StackUpdateState[];
  auto: AutoUpdateInfo;
}
export interface StackUpdateStarted {
  project: string;
  message: string;
}

// ── Docker: where images and containers live ───────────────────────────
export interface DockerStorageLocation {
  label: string;
  path: string;
  mount: string;
  kind: 'boot' | 'cache' | 'pool';
  fs: string;
  media: 'nvme' | 'ssd' | 'hdd' | 'unknown' | '';
  free_bytes: number;
  total_bytes: number;
  current: boolean;
  usable: boolean;
  reason: string;
}
export interface DockerStorageLast {
  at: string;
  from: string;
  to: string;
  ok: boolean;
  message: string;
  running_before: number;
  running_after: number;
  failed: string[];
  old_path: string;
  old_cleaned: boolean;
}
export interface DockerStorageInfo {
  running: boolean;
  root: string;
  used_bytes: number;
  locations: DockerStorageLocation[];
  recommend: string;
  moving: string;
  busy: string;
  blocked: string;
  last: DockerStorageLast | null;
}
export interface DockerStorageStarted {
  unit_name: string;
  message: string;
}

// ── Plugins ────────────────────────────────────────────────────

export type PluginRisk = 'low' | 'medium' | 'high';
export type PluginSignatureStatus = 'missing' | 'unverified' | 'invalid' | 'verified';

export interface PluginCapability {
  id: string;
  label: string;
  risk: PluginRisk;
  needs_detail: boolean;
  detail_hint?: string;
}

export interface PluginManifest {
  schema: number;
  id: string;
  name: string;
  version: string;
  description: string;
  description_nl?: string;
  author: string;
  homepage?: string;
  license?: string;
  requires: { sharvara: string };
  permissions: { capability: string; detail?: string; reason: string; reason_nl?: string }[];
  provides: { units?: string[]; ui_page?: string; ui?: { file: string } };
  signature?: { key_id: string; algorithm: string; payload_sha256: string };
}

export interface PluginUnitState {
  name: string;
  active: string;
  enabled: string;
}

export interface PluginEntry {
  dir: string;
  manifest?: PluginManifest;
  valid: boolean;
  problems: string[];
  risk: PluginRisk;
  signature: PluginSignatureStatus;
  /** Why the signature is not valid (changed manifest, key revoked or no longer trusted). */
  signature_problem: string;
  revoked: boolean;
  units: PluginUnitState[];
}

export interface PluginsResponse {
  dir: string;
  schema: number;
  install_supported: boolean;
  host_version: string;
  /** Key ids this system trusts. Empty: no plugin can be installed. */
  trusted_keys: string[];
  /** This ISO was built with a plugin test key (never a production ISO). */
  test_key_active: boolean;
  capabilities: PluginCapability[];
  plugins: PluginEntry[];
}

export interface PluginCatalogEntry {
  id: string;
  name: string;
  version: string;
  description?: string;
  author?: string;
  requires: string;
  risk: PluginRisk;
  size: number;
  sha256: string;
  url: string;
  installed_version: string;
  /** A newer version than the installed one. */
  update: boolean;
  revoked: boolean;
  /** Needs a newer Sharvara than this one. */
  too_new: boolean;
}

export interface PluginFetchStatus {
  ref: string;
  /** '' (nothing), 'running', 'ok' or 'error'. */
  state: string;
  message: string;
  bytes: number;
  total: number;
  /** Set when the package was downloaded and is waiting as an upload: inspect it like an uploaded file. */
  upload_id: string;
}

export interface PluginCatalog {
  url: string;
  loaded: boolean;
  expired: boolean;
  key_id: string;
  issued_at: number;
  valid_until: number;
  fetched_at: number;
  refreshing: boolean;
  error: string;
  error_at: number;
  entries: PluginCatalogEntry[];
  fetch: PluginFetchStatus;
}

export interface PluginRight {
  capability: string;
  label: string;
  risk: PluginRisk;
  detail: string;
  reason: string;
  reason_nl?: string;
  /** For an update: this right (or this detail) was not there before. */
  new: boolean;
}

export interface PluginInspect {
  upload_id: string;
  package_sha256: string;
  manifest: PluginManifest;
  risk: PluginRisk;
  signed_by: string;
  test_key: boolean;
  action: 'install' | 'update';
  installed_version: string;
  rights: PluginRight[];
  units: string[];
  files: number;
  payload_bytes: number;
  problems: string[];
  installable: boolean;
  ui?: PluginUISummary;
}

/** What a plugin's page will do, shown before installing. */
export interface PluginUISummary {
  title: string;
  fields: number;
  secrets: PluginText[];
  actions: { label: PluginText; unit: string }[];
  added: string[];
  removed: string[];
}

// ── Plugin pages ─────────────────────────────────

/** A text in both languages. */
export type PluginText = Record<string, string>;

export interface PluginUIVisibleIf {
  field: string;
  equals: string | boolean;
}

export interface PluginUIOption {
  value: string;
  label: PluginText;
}

/** One part of a plugin page; which members are set depends on `type`. */
export interface PluginUIItem {
  type: 'status' | 'field' | 'action' | 'note' | 'link' | 'table' | 'upload';
  /** upload: the file name endings it takes and the largest file */
  accept?: string[];
  max_mib?: number;
  /** table: the columns; each row in PluginStatusResponse.tables[key] holds them by key */
  columns?: { key: string; label: PluginText }[];
  visible_if?: PluginUIVisibleIf;
  key?: string;
  id?: string;
  label?: PluginText;
  help?: PluginText;
  text?: PluginText;
  format?: 'text' | 'bool' | 'link';
  /** status: fixed values with their text in both languages */
  values?: Record<string, PluginText>;
  kind?: 'text' | 'number' | 'toggle' | 'select' | 'secret';
  required?: boolean;
  default?: string | number | boolean;
  pattern?: string;
  max_len?: number;
  min?: number;
  max?: number;
  options?: PluginUIOption[];
  unit?: string;
  confirm?: PluginText;
  url?: string;
}

export interface PluginUISection {
  title: PluginText;
  items: PluginUIItem[];
}

export interface PluginUI {
  schema: number;
  sections: PluginUISection[];
}

/** The status line a plugin shows on its card (ui.json: "summary"). */
export interface PluginSummary {
  label: PluginText;
  value: string;
  text?: PluginText;
  tone?: 'ok' | 'warn' | 'error';
  updated: number;
}

export interface PluginPageEntry {
  id: string;
  name: string;
  version: string;
  title: string;
  revoked: boolean;
  problem: string;
  summary?: PluginSummary;
}

export interface PluginPagesResponse {
  pages: PluginPageEntry[];
}

export type PluginActionStateName = 'idle' | 'running' | 'ok' | 'failed';

export interface PluginActionState {
  id: string;
  state: PluginActionStateName;
}

export type PluginStatusValues = Record<string, string | number | boolean>;

export interface PluginStatusResponse {
  status: PluginStatusValues;
  tables?: Record<string, Record<string, string>[]>;
  cut?: string[];
  too_large?: boolean;
  updated: number;
  actions: PluginActionState[];
}

export interface PluginPageData extends PluginPageEntry, PluginStatusResponse {
  ui: PluginUI;
  values: Record<string, string | number | boolean>;
  secret_set: Record<string, boolean>;
  files?: Record<string, { name: string; size: number }[]>;
}

export interface PluginActionOutput {
  action: string;
  state: PluginActionStateName;
  output: string;
}

export interface PluginInstallResponse {
  id: string;
  version: string;
  units: string[];
}

export interface PluginRemoveResponse {
  id: string;
  data_deleted: boolean;
  data_path: string;
}

// ── App data of new apps (Docker → App data) ────────────────────────────

export interface AppdataChoice {
  kind: 'default' | 'pool';
  pool: string;
  label: string;
  path: string;
  fs: string;
  media: 'nvme' | 'ssd' | 'hdd' | 'unknown' | '';
  free_bytes: number;
  total_bytes: number;
  usable: boolean;
  reason: string;
  selected: boolean;
}

export interface StackSettingsInfo {
  choices: AppdataChoice[];
  root: string;
  /** the chosen extra pool; empty = the default */
  setting: string;
  /** filled when the chosen pool is unavailable and the default temporarily applies */
  fallback: string;
  docker_root: string;
  docker_media: string;
  /** note on how Docker and app data relate to each other; empty = nothing to report */
  hint: string;
}

// Updates of Sharvara itself: GET /api/v1/admin/system/release
export type ReleaseChannel = 'general' | 'early-adopter' | 'developer';
export type ReleaseCheck = 'off' | 'hourly' | 'daily';

export type ReleaseLabel = 'ALPHA' | 'BETA' | 'RC' | 'STABLE';

export interface ReleaseUpdateInfo {
  version: string;
  label: ReleaseLabel;
  security: boolean;
  date: number;
  summary: Record<string, string>;
  notes?: Record<string, string>;
  size: number;
}

export interface ReleaseReady {
  version: string;
  label: ReleaseLabel;
  sha256: string;
  security: boolean;
  notes: Record<string, string>;
  files: number;
  unpacked_size: number;
  restart: string[];
  reboot: boolean;
  min_from: string;
}

export interface ReleaseStatus {
  version: string;
  label: ReleaseLabel | ''; // empty on a machine whose VERSION file has no label
  channel: ReleaseChannel;
  check: ReleaseCheck; // how often this NAS looks for an update by itself
  url: string;
  loaded: boolean;
  expired: boolean;
  key_id: string;
  issued_at: number;
  valid_until: number;
  fetched_at: number;
  refreshing: boolean;
  error: string;
  error_at: number;
  update: ReleaseUpdateInfo | null;
  needs_step: boolean;
  fetch: { ref: string; state: string; message: string; bytes: number; total: number };
  ready: ReleaseReady | null;
  apply: { state: string; message?: string; from?: string; to?: string; started?: number; finished?: number; log?: string[]; phase?: string; done?: number; total?: number };
  applying: boolean;
}

// ── iSCSI ─────────────────────────────────────────────────────────────────────────────────────────────

export interface IscsiPlatform { id: string; block: number }
export interface IscsiPool { name: string; profile: string; mounted: boolean; total_bytes: number; free_bytes: number; allocated_bytes: number }
export interface IscsiVolume {
  name: string;
  pool: string;
  gib: number;
  platform: string;
  block: number;
  safe_writes: boolean; // no write cache: every write waits for the disk
  created: string;
  target: string; // '' = free
  present: boolean;
  used_bytes: number;
}
export interface IscsiTarget {
  name: string;
  iqn: string;
  portals: string[];
  clients: string[];
  luns: string[];
  chap: boolean;
  chap_user: string;
  state: 'active' | 'idle' | 'off' | 'error';
  why: string;
  sessions: string[];
}
export interface IscsiInfo {
  enabled: boolean;
  modules: boolean;
  host: string;
  port: number;
  platforms: IscsiPlatform[];
  pools: IscsiPool[];
  addresses: string[];
  volumes: IscsiVolume[];
  targets: IscsiTarget[];
  problems: string[];
}
export interface IscsiCreateBody {
  target: string; // an existing target, or ''
  new_target: string;
  volume: string;
  pool: string;
  gib: number;
  platform: string;
  safe_writes: boolean;
  portals: string[];
  clients: string[];
  chap: boolean;
  chap_user: string;
}
export interface IscsiCreateResponse {
  target: string;
  iqn: string;
  volume: string;
  portals: string[];
  port: number;
  chap_user: string;
  chap_secret: string; // only here, once
  notes: string[] | null;
}
export interface IscsiEnableResponse { enabled: boolean; notes: string[] | null }
export interface IscsiTargetSetResponse { name: string; chap_user: string; chap_secret: string }
export interface IscsiOkResponse { deleted: string }

// ── NVMe-oF ───────────────────────────────────────────────────────────────────────────────────────────

export interface NvmeofVolume {
  name: string;
  pool: string;
  gib: number;
  created: string;
  subsystem: string; // '' = free
  present: boolean;
  used_bytes: number;
}
export interface NvmeofHost { nqn: string; auth: boolean } // auth = has a key; the key itself never comes here
export interface NvmeofSubsystem {
  name: string;
  nqn: string;
  listen: string[];
  hosts: NvmeofHost[];
  namespaces: string[];
  auth: boolean;
  state: 'active' | 'idle' | 'off' | 'error';
  why: string;
  clients: string[]; // IP addresses connected to its listen addresses
}
export interface NvmeofConn { listen: string; client: string; count: number }
export interface NvmeofInfo {
  enabled: boolean;
  modules: boolean;
  host: string;
  port: number;
  pools: IscsiPool[];
  addresses: string[];
  volumes: NvmeofVolume[];
  subsystems: NvmeofSubsystem[];
  connections: NvmeofConn[];
  problems: string[];
}
export interface NvmeofCreateBody {
  subsystem: string;
  volume: string;
  pool: string;
  gib: number;
  listen: string[];
  hosts: string[];
  auth: boolean;
}
export interface NvmeofHostKey { host: string; key: string }
export interface NvmeofCreateResponse {
  subsystem: string;
  nqn: string;
  volume: string;
  listen: string[];
  port: number;
  keys: NvmeofHostKey[]; // only here, once
  notes: string[] | null;
}
export interface NvmeofEnableResponse { enabled: boolean; notes: string[] | null }
export interface NvmeofSetResponse { name: string; keys: NvmeofHostKey[] }
export interface NvmeofOkResponse { deleted: string }

export interface SpindownDisk {
  serial: string;
  device: string;
  model: string;
  size: number;
  mounts: string[] | null;
  /** why it cannot be stopped: sas, ssd, bus, system, apps or serial */
  reason?: string;
  wait_minutes: number;
  asleep: boolean;
  wakes_24h: number;
  unasked_24h: number;
  left_alone?: boolean;
}
