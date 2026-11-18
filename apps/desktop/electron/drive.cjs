// The cloud drive as a real drive letter in Explorer (plan S2): rclone mounts the user's storage through
// WinFsp. Credentials are short-lived and scoped to the user's own folder; they are passed to rclone in
// its environment, never written to a config file. The installer bundles rclone and WinFsp.
const { app } = require('electron')
const { spawn } = require('child_process')
const fs = require('fs')
const path = require('path')

const WINFSP = ['C:\\Program Files (x86)\\WinFsp\\bin\\winfsp-x64.dll', 'C:\\Program Files\\WinFsp\\bin\\winfsp-x64.dll']
const RENEW_BEFORE_S = 5 * 60 // remount with fresh keys this long before they expire

let proc = null
let status = { state: 'off', letter: null, error: null }
let renewTimer = null
let listener = () => {}

function rcloneBinary() {
  const candidates = [process.env.DESKTOP_RCLONE, path.join(process.resourcesPath || '', 'vendor', 'rclone.exe'), path.join(__dirname, '..', 'vendor', 'rclone.exe')]
  const found = candidates.find((p) => p && fs.existsSync(p))
  if (found) return found
  // Last resort for development: rclone on PATH.
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    const p = path.join(dir, 'rclone.exe')
    if (fs.existsSync(p)) return p
  }
  return null
}

const winfspInstalled = () => WINFSP.some((p) => fs.existsSync(p))
const freeLetters = () => 'ZYXWVUTSRQPONMLKJIHGFE'.split('').filter((l) => !fs.existsSync(`${l}:\\`))

function set(next) {
  status = { ...status, ...next }
  listener(status)
}

function env(creds) {
  const e = { ...process.env, RCLONE_CONFIG_DRIVE_TYPE: creds.kind === 's3' ? 's3' : 'local' }
  if (creds.kind === 's3') {
    Object.assign(e, {
      RCLONE_CONFIG_DRIVE_PROVIDER: creds.provider || 'AWS', RCLONE_CONFIG_DRIVE_REGION: creds.region,
      RCLONE_CONFIG_DRIVE_ACCESS_KEY_ID: creds.access_key_id, RCLONE_CONFIG_DRIVE_SECRET_ACCESS_KEY: creds.secret_access_key,
      RCLONE_CONFIG_DRIVE_SESSION_TOKEN: creds.session_token || '', RCLONE_CONFIG_DRIVE_NO_CHECK_BUCKET: 'true',
    })
    if (creds.endpoint) e.RCLONE_CONFIG_DRIVE_ENDPOINT = creds.endpoint
  }
  return e
}

function remote(creds) {
  return creds.kind === 's3' ? `drive:${creds.bucket}/${creds.prefix.replace(/\/$/, '')}` : `drive:${creds.path}`
}

/**
 * Mount (or remount) the drive. `getCreds()` asks the control plane for fresh keys; `opts.letter` is the
 * user's choice, else the first free letter from Z down; `opts.cacheGb` caps the local cache.
 */
async function start(getCreds, opts = {}) {
  stop()
  if (process.platform !== 'win32') return set({ state: 'unsupported', error: 'The drive letter needs Windows.' })
  const rclone = rcloneBinary()
  if (!rclone || !winfspInstalled()) {
    return set({ state: 'not_installed', letter: null, error: `${!rclone ? 'rclone' : 'WinFsp'} is missing. The installer adds both.` })
  }
  let creds
  try {
    creds = await getCreds()
  } catch (e) {
    return set({ state: 'error', error: `Could not get drive keys: ${e.message}` })
  }
  const letter = opts.letter && freeLetters().includes(opts.letter) ? opts.letter : freeLetters()[0]
  if (!letter) return set({ state: 'error', error: 'No free drive letter.' })
  const cache = path.join(app.getPath('userData'), 'drive-cache')
  fs.mkdirSync(cache, { recursive: true })
  set({ state: 'mounting', letter, error: null })
  // Full VFS cache with a size cap: files read once stay quick, and uploaded files are evicted automatically.
  proc = spawn(rclone, ['mount', remote(creds), `${letter}:`, '--vfs-cache-mode', 'full', '--vfs-cache-max-size', `${opts.cacheGb || 20}G`,
    '--cache-dir', cache, '--volname', opts.volumeName || 'Cloud Drive', '--network-mode'], { env: env(creds), windowsHide: true })
  const mine = proc
  let err = ''
  proc.stderr.on('data', (d) => (err = (err + d).slice(-600)))
  proc.on('exit', (code) => {
    if (proc !== mine) return
    proc = null
    set({ state: 'error', error: `The drive stopped (rclone ${code}). ${err.trim().split('\n').pop() || ''}`.trim() })
  })
  for (let i = 0; i < 40 && proc === mine; i++) {
    if (fs.existsSync(`${letter}:\\`)) {
      set({ state: 'mounted', letter })
      break
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  if (creds.expires_at) {
    const ms = Math.max(60_000, (creds.expires_at - RENEW_BEFORE_S) * 1000 - Date.now())
    // shortcut: rclone cannot swap keys on a live mount, so it remounts; open files see a short pause.
    renewTimer = setTimeout(() => start(getCreds, { ...opts, letter }), ms)
  }
}

function stop() {
  clearTimeout(renewTimer)
  if (proc) {
    const p = proc
    proc = null
    p.kill()
  }
  if (status.state !== 'not_installed') set({ state: 'off' })
}

module.exports = { start, stop, status: () => status, onChange: (fn) => (listener = fn), freeLetters }
