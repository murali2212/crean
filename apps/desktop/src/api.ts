export const BASE = import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8787'

export type CloudApp = {
  id: string
  name: string
  category: string
  description: string
  version: string | null
  requires: string | null
  rate_paise_per_hour: number | null
  status: 'available' | 'soon' | 'planned'
}
export type Metrics = {
  simulated: boolean
  gpu_model: string
  gpu_util: number
  vram_used_gb: number
  vram_total_gb: number
  cpu_util: number
  ram_used_gb: number
  ram_total_gb: number
  gpu_temp_c: number
  cpu_model: string
  cpu_cores: number
}
export type Session = {
  id: string
  app_id: string
  project_id: string | null
  provider: string
  state: 'starting' | 'running' | 'stopped' | 'failed'
  step: 'provisioning' | 'verifying' | 'preparing' | 'ready' | null
  stop_reason: string | null
  rate_paise_per_hour: number
  charged_paise: number
  created_at: number
  started_at: number | null
  ended_at: number | null
  minutes_left: number
  idle_seconds: number | null
  metrics: Metrics | null
}
export type Project = {
  id: string
  name: string
  app_id: string
  folder: string
  created_at: number
  updated_at: number
  last_opened_at: number | null
  size_bytes: number
  file_count: number
  thumb: string | null
}
export type Render = {
  id: string
  project_id: string
  name: string
  state: 'queued' | 'preparing' | 'rendering' | 'completed' | 'failed' | 'cancelled'
  frames_total: number
  frames_done: number
  est_paise: number
  charged_paise: number
  error: string | null
  output: string
  created_at: number
  started_at: number | null
  ended_at: number | null
}
export type Settings = {
  spending_limit_paise: number | null
  low_balance_paise: number | null
  notify_low_balance: boolean
  notify_render_done: boolean
  ws_confirm_exit: boolean
  overlay_enabled: boolean
  overlay_on_top: boolean
  keep_in_tray: boolean
  stream_quality: 'auto' | 'sharp' | 'smooth'
}
export type State = {
  me: {
    email: string
    name: string
    balance_paise: number
    month_usage_paise: number
    test_mode: boolean
    /** Payment provider behind checkout: "mock" is the built-in test checkout. */
    payments: string
    topup_amounts: number[]
    topup_min: number
    topup_max: number
  }
  apps: CloudApp[]
  categories: string[]
  session: Session | null
  projects: Project[]
  renders: Render[]
  render_paise_per_frame: number
  storage: { used_bytes: number; trash_bytes: number; quota_bytes: number }
  settings: Settings
  /** Unread account notices, such as a data breach notice (DPDP Act). */
  notices: Notice[]
}
export type Notice = { id: number; created_at: number; kind: 'breach' | 'account'; title: string; body: string }
export type Entry = { name: string; path: string; is_dir: boolean; size: number; modified: number }
export type Activity = { id: number; at: number; project_id: string | null; event: string; detail: Record<string, string | number | null> }
export type Ledger = { id: number; amount_paise: number; kind: 'trial' | 'topup' | 'usage' | 'render'; ref: string | null; created_at: number }
export type WalletData = {
  ledger: Ledger[]
  sessions: Pick<Session, 'id' | 'app_id' | 'project_id' | 'state' | 'stop_reason' | 'rate_paise_per_hour' | 'charged_paise' | 'started_at' | 'ended_at'>[]
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public body: Record<string, unknown> | null,
  ) {
    super(typeof body?.error === 'string' ? body.error : `HTTP ${status}`)
  }
}

const MESSAGES: Record<string, string> = {
  insufficient_credits: 'Not enough credits for this.',
  spending_limit: 'This would pass your monthly spending limit. Raise it in Settings, under Billing.',
  no_capacity: 'All cloud machines near you are busy right now. Please try again in a few minutes.',
  session_active: 'Another cloud app is already running.',
  app_unavailable: 'This application is not available yet.',
  project_exists: 'A project with that name already exists.',
  bad_name: 'That name can\'t be used. Avoid < > : " | ? * \\ and names that start or end with a dot.',
  exists: 'Something with that name is already there.',
  quota_exceeded: 'Your cloud drive is full.',
  project_folder: 'Project folders are renamed and deleted from My Projects.',
  into_itself: 'A folder can\'t be moved into itself.',
  not_found: 'That file or folder no longer exists.',
  render_unsupported: 'Background rendering is available for Blender projects only.',
  bad_frames: 'The frame range must cover between 1 and 10,000 frames.',
  not_retryable: 'This job can\'t be retried.',
  not_restorable: 'That can no longer be restored. The trash may have been emptied.',
  bad_setting: 'That value isn\'t allowed.',
  unknown_project: 'That project no longer exists.',
}

/** A sentence the user can act on, for any failure. */
export function explain(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 0) return 'Can\'t reach the server. Check your connection.'
    return MESSAGES[e.message] ?? 'Something went wrong. Please try again.'
  }
  return 'Can\'t reach the server. Check your connection.'
}

export type Tokens = { access_token: string; refresh_token: string; expires_at: number }
let tokens: Tokens | null = null

/** Load the saved sign-in: from the desktop service (encrypted on disk), or this browser tab in development. */
export async function loadTokens() {
  try {
    tokens = window.desktop ? await window.desktop.getAuth() : JSON.parse(sessionStorage.getItem('tokens') ?? 'null')
  } catch {
    tokens = null
  }
}

export async function saveTokens(next: Tokens | null) {
  tokens = next
  if (window.desktop) await window.desktop.setAuth(next)
  else if (next) sessionStorage.setItem('tokens', JSON.stringify(next))
  else sessionStorage.removeItem('tokens')
}

const authHeader = (): Record<string, string> => (tokens ? { authorization: `Bearer ${tokens.access_token}` } : {})

let refreshing: Promise<boolean> | null = null
async function refreshTokens(): Promise<boolean> {
  if (!tokens) return false
  refreshing ??= (async () => {
    try {
      const r = await fetch(BASE + '/auth/refresh', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refresh_token: tokens!.refresh_token }) })
      if (!r.ok) {
        // The desktop service may already have refreshed with the same (one-time) refresh token.
        if (window.desktop) {
          await loadTokens()
          return !!tokens
        }
        await saveTokens(null)
        return false
      }
      await saveTokens(await r.json())
      return true
    } finally {
      setTimeout(() => (refreshing = null), 0)
    }
  })()
  return refreshing
}

/** GET when `body` is omitted, POST otherwise. A 401 refreshes the sign-in once and retries. */
export async function api<T>(path: string, body?: unknown): Promise<T> {
  const send = () => fetch(
    BASE + path,
    body === undefined ? { headers: authHeader() } : { method: 'POST', headers: { 'content-type': 'application/json', ...authHeader() }, body: JSON.stringify(body) },
  )
  let r = await send()
  if (r.status === 401 && (await refreshTokens())) r = await send()
  const data = await r.json().catch(() => null)
  if (!r.ok) throw new ApiError(r.status, data)
  return data
}

export function upload(path: string, file: File, onProgress: (fraction: number) => void): Promise<Entry & { sha256: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', `${BASE}/drive/file?path=${encodeURIComponent(path)}`)
    if (tokens) xhr.setRequestHeader('authorization', `Bearer ${tokens.access_token}`)
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total)
    xhr.onerror = () => reject(new ApiError(0, null))
    xhr.onload = () => {
      let body = null
      try {
        body = JSON.parse(xhr.responseText)
      } catch {
        /* non-JSON error page */
      }
      if (xhr.status < 300) resolve(body)
      else reject(new ApiError(xhr.status, body))
    }
    xhr.send(file)
  })
}

// Images, video and downloads can't send headers, so the token rides in the query string of our own API only.
export const fileUrl = (path: string, inline = false) =>
  `${BASE}/drive/file?path=${encodeURIComponent(path)}${inline ? '&inline=true' : ''}${tokens ? `&token=${encodeURIComponent(tokens.access_token)}` : ''}`

export async function pingMs(): Promise<number> {
  const t = performance.now()
  await fetch(BASE + '/health', { cache: 'no-store' })
  return performance.now() - t
}

export async function downloadMbps(bytes = 1_000_000): Promise<number> {
  const t = performance.now()
  const buf = await (await fetch(`${BASE}/speedtest?bytes=${bytes}`, { cache: 'no-store' })).arrayBuffer()
  return (buf.byteLength * 8) / ((performance.now() - t) / 1000) / 1e6
}

export async function uploadMbps(bytes = 500_000): Promise<number> {
  const t = performance.now()
  await fetch(BASE + '/speedtest', { method: 'POST', body: new Uint8Array(bytes), cache: 'no-store' })
  return (bytes * 8) / ((performance.now() - t) / 1000) / 1e6
}

export type DriveStatus = { state: 'off' | 'mounting' | 'mounted' | 'error' | 'not_installed' | 'unsupported'; letter: string | null; error: string | null; free?: string[] }

declare global {
  interface Window {
    /** Present only inside the desktop app (Electron preload). */
    desktop?: {
      offload(file: File, sha256: string): Promise<{ ok: boolean; error?: string }>
      /** Bring the running cloud app's own window to the front. */
      showAppWindow(): void
      /** Show the Control Center, optionally at a route such as "billing". */
      openControlCenter(route?: string): void
      /** Show the main Crean window at a route such as "drive". */
      openMain(route?: string): void
      /** Overlay only: take clicks while the pointer is over it, pass them through otherwise. */
      setOverlayInteractive(on: boolean): void
      hideTrayPanel(): void
      /** Give this window its own taskbar icon (a PNG data URL). */
      setWindowIcon(dataUrl: string): void
      getAuth(): Promise<Tokens | null>
      setAuth(tokens: Tokens | null): Promise<boolean>
      /** Open the payment provider's hosted checkout in the default browser. */
      openCheckout(url: string): void
      driveStatus(): Promise<DriveStatus>
      remountDrive(): Promise<void>
      onDriveStatus(fn: (s: DriveStatus) => void): () => void
      /** After account deletion: stop the drive and remove its cache, sign-in tokens and saved window state. */
      wipeLocal(): Promise<void>
    }
  }
}
