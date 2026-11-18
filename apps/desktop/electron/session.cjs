// Sign-in tokens and authenticated calls to the control plane, for the background service.
// Tokens are encrypted with Windows' data protection (Electron safeStorage) and never written in plain text (plan B6).
const { app, safeStorage } = require('electron')
const fs = require('fs')
const path = require('path')

const API = process.env.DESKTOP_API_URL || 'http://127.0.0.1:8787'
const file = () => path.join(app.getPath('userData'), 'session.bin')
let tokens = null // { access_token, refresh_token, expires_at }

function load() {
  try {
    const raw = fs.readFileSync(file())
    tokens = JSON.parse(safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(raw) : '')
  } catch {
    tokens = null
  }
}

function save(next) {
  tokens = next
  try {
    if (!next) return fs.rmSync(file(), { force: true })
    if (!safeStorage.isEncryptionAvailable()) return // keep it in memory only rather than in plain text
    fs.writeFileSync(file(), safeStorage.encryptString(JSON.stringify(next)))
  } catch {
    /* a failed write only means signing in again next start */
  }
}

let refreshing = null
async function refresh() {
  if (!tokens?.refresh_token) return false
  refreshing ??= (async () => {
    try {
      const r = await fetch(`${API}/auth/refresh`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refresh_token: tokens.refresh_token }) })
      if (!r.ok) {
        if (r.status === 401) save(null)
        return false
      }
      save(await r.json())
      return true
    } finally {
      setTimeout(() => (refreshing = null), 0)
    }
  })()
  return refreshing
}

/** fetch() against the control plane with the user's token; one refresh-and-retry on 401. */
async function call(pathname, init = {}) {
  const go = () => fetch(`${API}${pathname}`, { ...init, headers: { ...(init.headers || {}), ...(tokens ? { authorization: `Bearer ${tokens.access_token}` } : {}) } })
  if (tokens && tokens.expires_at && tokens.expires_at * 1000 < Date.now() + 60_000) await refresh()
  let r = await go()
  if (r.status === 401 && (await refresh())) r = await go()
  return r
}

module.exports = { API, load, save, call, refresh, get: () => tokens }
