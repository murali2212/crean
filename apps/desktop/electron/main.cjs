// Crean's background service. It lives in the system tray, keeps running when every window is closed,
// and owns all windows: the main Crean window, the Control Center, the launch window, the tray panel, the
// optional overlay, and one window per running cloud app. It never shows an app inside a Crean window.
const { app, BrowserWindow, Menu, Notification, Tray, dialog, ipcMain, nativeImage, screen, shell } = require('electron')
const fs = require('fs')
const path = require('path')
// The installed app carries brand/ in its resources folder; a dev checkout reads the repo's brand/.
const BRAND = app.isPackaged ? path.join(process.resourcesPath, 'brand') : path.join(__dirname, '../../../brand')
const brand = require(path.join(BRAND, 'brand.json'))
const { verifyAndTrash } = require('./offload.cjs')
const session = require('./session.cjs')
const drive = require('./drive.cjs')
const stream = require('./stream.cjs')

const icon = path.join(BRAND, 'icon.png')
const preload = path.join(__dirname, 'preload.cjs')
const API = session.API
// The installed app loads its built pages from disk; a dev checkout loads the Vite dev server.
const UI = app.isPackaged ? require('url').pathToFileURL(path.join(__dirname, '..', 'dist', 'index.html')).href : process.env.DESKTOP_DEV_URL || 'http://localhost:5173'
const PANEL = { width: 360, height: 600 }
const OVERLAY = { width: 220, height: 200 }
const ROUTE = /^[a-z0-9/-]*$/

let main
let control
let launch
let panel
let overlay
let tray
let quitting = false
let state = null // last /state from the control plane
let offlineNotified = false
const appWindows = new Map() // session id -> BrowserWindow (mock cloud stand-in window)
const streams = new Map() // session id -> { proc, keep } for real machines: the stream client is the app's window
let signedOut = false
let driveStarted = false
const told = new Set() // notifications already shown, as "<session>:<kind>"

const page = (route) => (app.isPackaged ? `${UI}#/${route}` : `${UI}/#/${route}`)
const live = () => (state?.session && ['starting', 'running'].includes(state.session.state) ? state.session : null)
const appName = (id) => state?.apps?.find((a) => a.id === id)?.name ?? 'App'
const rupees = (paise) => `₹${(paise / 100).toFixed(2)}`
const clock = (s) => [Math.floor(s / 3600), Math.floor((s % 3600) / 60), Math.floor(s % 60)].map((n) => String(n).padStart(2, '0')).join(':')

function guard(win) {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e, url) => {
    // The pages never navigate away. A link to a drive file becomes a download instead.
    e.preventDefault()
    if (url.startsWith(`${API}/drive/file?`)) win.webContents.downloadURL(url)
  })
  return win
}

function goTo(win, route) {
  if (route && ROUTE.test(route)) win.webContents.executeJavaScript(`location.hash = ${JSON.stringify('/' + route)}`)
  panel?.hide()
  win.show()
  win.focus()
}

function notify(key, title, body, onClick) {
  if (told.has(key) || !Notification.isSupported()) return
  told.add(key)
  // Windows toasts from Electron can't carry action buttons, so a click does the most useful thing instead.
  const n = new Notification({ title, body, icon })
  if (onClick) n.on('click', onClick)
  n.show()
}

async function stopSession(id) {
  try {
    await session.call(`/sessions/${id}/stop`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
  } catch {
    // The control plane still stops it: idle, zero balance, or 5 minutes without this service.
  }
  await poll()
}

// ---- main window and Control Center ---------------------------------------------------

function createMain() {
  main = guard(new BrowserWindow({
    width: 1440, height: 900, minWidth: 800, minHeight: 600, show: false,
    backgroundColor: '#e7e1d8', title: brand.name, icon, autoHideMenuBar: true, webPreferences: { preload },
  }))
  main.loadURL(page('home'))
  main.on('close', (e) => {
    if (quitting) return
    if (state?.settings?.keep_in_tray !== false) {
      e.preventDefault()
      main.hide()
      return
    }
    e.preventDefault()
    app.quit() // before-quit asks first when an app is running
  })
}

function openControlCenter(section = 'overview') {
  if (!control || control.isDestroyed()) {
    control = guard(new BrowserWindow({
      width: 1180, height: 780, minWidth: 820, minHeight: 560, show: false,
      backgroundColor: '#121314', title: `${brand.name} Control Center`, icon, autoHideMenuBar: true, webPreferences: { preload },
    }))
    control.loadURL(page(`control/${section}`))
    control.once('ready-to-show', () => control.show())
    panel?.hide()
    return
  }
  goTo(control, `control/${section}`)
}

// ---- launch window: the five steps after Open ------------------------------------------

function openLaunch() {
  if (launch && !launch.isDestroyed()) return launch.show()
  launch = guard(new BrowserWindow({
    width: 460, height: 560, resizable: false, minimizable: false, maximizable: false, show: false,
    backgroundColor: '#fbfaf7', title: `${brand.name}`, icon, autoHideMenuBar: true, webPreferences: { preload },
  }))
  launch.loadURL(page('launch'))
  launch.once('ready-to-show', () => launch.show())
}

// ---- tray panel ---------------------------------------------------------------------

function createPanel() {
  panel = guard(new BrowserWindow({
    ...PANEL, show: false, frame: false, resizable: false, skipTaskbar: true, alwaysOnTop: true,
    backgroundColor: '#121314', webPreferences: { preload },
  }))
  panel.loadURL(page('tray'))
  panel.on('blur', () => panel.hide())
}

function togglePanel() {
  if (panel.isVisible()) return panel.hide()
  const b = tray.getBounds()
  const area = screen.getDisplayNearestPoint({ x: b.x, y: b.y }).workArea
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi))
  const below = b.y < area.y + area.height / 2 // taskbar at the top of the screen
  const x = clamp(Math.round(b.x + b.width / 2 - PANEL.width / 2), area.x + 8, area.x + area.width - PANEL.width - 8)
  const y = clamp(below ? b.y + b.height + 8 : b.y - PANEL.height - 8, area.y + 8, area.y + area.height - PANEL.height - 8)
  panel.setPosition(x, y)
  panel.show()
  panel.focus()
}

// ---- floating overlay (off by default) -----------------------------------------------

const overlayFile = () => path.join(app.getPath('userData'), 'overlay.json')

function createOverlay() {
  let pos = null
  try {
    pos = JSON.parse(fs.readFileSync(overlayFile(), 'utf8'))
  } catch {
    const area = screen.getPrimaryDisplay().workArea
    pos = { x: area.x + area.width - OVERLAY.width - 24, y: area.y + 24 }
  }
  // shortcut: one saved position for all screens, keep one per screen when multi-monitor users ask for it.
  const onScreen = screen.getAllDisplays().some((d) => pos.x >= d.workArea.x && pos.x < d.workArea.x + d.workArea.width && pos.y >= d.workArea.y && pos.y < d.workArea.y + d.workArea.height)
  if (!onScreen) pos = { x: 24, y: 24 }
  overlay = guard(new BrowserWindow({
    ...OVERLAY, x: pos.x, y: pos.y, show: false, frame: false, transparent: true, resizable: false,
    skipTaskbar: true, focusable: false, hasShadow: false, webPreferences: { preload },
  }))
  overlay.loadURL(page('overlay'))
  overlay.setIgnoreMouseEvents(true, { forward: true }) // clicks pass through until the pointer rests on it
  overlay.on('moved', () => {
    const [x, y] = overlay.getPosition()
    fs.writeFile(overlayFile(), JSON.stringify({ x, y }), () => {})
  })
}

function syncOverlay() {
  const s = state?.settings
  const want = !!(s?.overlay_enabled && live()?.state === 'running')
  if (want && !overlay) createOverlay()
  if (!overlay) return
  overlay.setAlwaysOnTop(!!s?.overlay_on_top, 'floating')
  if (want && !overlay.isVisible()) overlay.showInactive()
  if (!want && overlay.isVisible()) overlay.hide()
}

// ---- one native window per running cloud app ----------------------------------------

function openAppWindow(session) {
  const name = appName(session.app_id)
  const win = guard(new BrowserWindow({
    width: 1280, height: 800, minWidth: 640, minHeight: 400, title: name, backgroundColor: '#08090a',
    autoHideMenuBar: true, webPreferences: { preload },
  }))
  // Its own taskbar group, so it sits on the taskbar as the app, not as part of Crean.
  if (process.platform === 'win32') win.setAppDetails({ appId: `cloud-app.${session.app_id}` })
  win.loadURL(page('appwindow'))
  win.on('close', async (e) => {
    if (quitting || !appWindows.has(session.id) || live()?.id !== session.id) return
    e.preventDefault()
    if (!state?.settings?.ws_confirm_exit) return win.hide()
    const { response } = await dialog.showMessageBox(win, {
      type: 'question', title: name, message: `Save and stop ${name}?`,
      detail: `Save and stop ends the session and billing.\nKeep running hides the window; ${name} stays open in the cloud and you can show it again from ${brand.name}.`,
      buttons: ['Save and stop', 'Keep running', 'Cancel'], defaultId: 0, cancelId: 2, noLink: true,
    })
    if (response === 0) await stopSession(session.id)
    if (response === 1) win.hide()
  })
  appWindows.set(session.id, win)
}

// Real machines: the stream client is the app's own window. The mock cloud has no stream, so a stand-in
// window takes its place (openAppWindow above).
const opening = new Set()
async function openStream(s, { userAsked = false } = {}) {
  if (opening.has(s.id)) return
  opening.add(s.id)
  try {
    const r = await stream.open(s, session.call, { onExit: (code) => streamExited(s, code) })
    if (r.mode === 'simulated') {
      streams.delete(s.id)
      if (!appWindows.has(s.id)) openAppWindow(s)
      if (userAsked) appWindows.get(s.id)?.show()
    } else if (r.mode === 'stream') {
      streams.set(s.id, { proc: r.proc, keep: false, restarts: streams.get(s.id)?.restarts ?? 0 })
    } else {
      streams.set(s.id, { proc: null, keep: true, restarts: 0 })
      notify(`${s.id}:stream:${Date.now()}`, `${appName(s.app_id)} could not open`, r.error, () => openControlCenter('overview'))
    }
  } finally {
    opening.delete(s.id)
  }
}

async function streamExited(s, code) {
  const entry = streams.get(s.id)
  if (!entry || quitting || live()?.id !== s.id) return streams.delete(s.id)
  entry.proc = null
  const name = appName(s.app_id)
  if (code !== 0 && entry.restarts < 3) { // dropped, not closed: reconnect inside the 5-minute grace
    entry.restarts += 1
    return openStream(s)
  }
  if (!state?.settings?.ws_confirm_exit) return (entry.keep = true)
  const { response } = await dialog.showMessageBox({
    type: 'question', title: name, message: `Save and stop ${name}?`,
    detail: `Save and stop ends the session and billing.\nKeep running leaves ${name} open in the cloud (billing continues); show it again from ${brand.name}.`,
    buttons: ['Save and stop', 'Keep running'], defaultId: 0, cancelId: 1, noLink: true,
  })
  if (response === 0) await stopSession(s.id)
  else entry.keep = true
}

function syncAppWindows() {
  const s = live()
  if (s?.state === 'running' && !appWindows.has(s.id) && !streams.has(s.id)) openStream(s)
  for (const [id, win] of appWindows) {
    if (id === s?.id) continue
    appWindows.delete(id) // the session ended: its window goes with it
    if (!win.isDestroyed()) win.destroy()
  }
  for (const [id, entry] of streams) {
    if (id === s?.id) continue
    streams.delete(id)
    entry.proc?.kill()
  }
}

function showAppWindow() {
  const s = live()
  if (!s || s.state !== 'running') return openControlCenter('overview')
  const entry = streams.get(s.id)
  if (entry && !entry.proc) {
    entry.restarts = 0
    return openStream(s, { userAsked: true })
  }
  if (entry) return // the stream client's window is already open
  if (!appWindows.has(s.id)) return openStream(s, { userAsked: true })
  const win = appWindows.get(s.id)
  win.show()
  win.focus()
}

// ---- notifications --------------------------------------------------------------------

const ENDED = {
  user: 'You stopped it.',
  balance: 'Your credits ran out, so it was saved and stopped.',
  idle: 'There was no input for 20 minutes, so it was saved and stopped.',
  limit: 'Your monthly spending limit was reached, so it was saved and stopped.',
  disconnected: 'Crean was offline for 5 minutes, so it was saved and stopped.',
}

function notifyChanges(before, after) {
  const s = after?.session
  if (!s) return
  const name = appName(s.app_id)
  if (s.state === 'starting' && before?.session?.id !== s.id) openLaunch()
  if (s.state === 'running') {
    notify(`${s.id}:ready`, `${name} is ready`, 'It is open on your desktop in its own window.', showAppWindow)
    if (s.minutes_left <= 10) notify(`${s.id}:low`, 'About 10 minutes of credit left', `Add credits to keep ${name} running. It saves and stops at ₹0.`, () => goTo(main, 'billing'))
    if (s.idle_seconds !== null && s.idle_seconds >= 18 * 60) notify(`${s.id}:idle:${Math.floor((s.started_at ?? 0) + (s.idle_seconds ?? 0))}`, `${name} stops in 2 minutes`, 'No input for 18 minutes. Click here and keep working, or let it save and stop.', showAppWindow)
  }
  const wasLive = before?.session?.id === s.id && ['starting', 'running'].includes(before.session.state)
  if (wasLive && (s.state === 'stopped' || s.state === 'failed')) {
    const reason = s.state === 'failed' ? (s.started_at ? 'The machine stopped unexpectedly.' : 'The machine could not start. You were not charged.') : ENDED[s.stop_reason] ?? 'It has ended.'
    const ran = s.started_at && s.ended_at ? ` Ran ${clock(s.ended_at - s.started_at)} · ${rupees(s.charged_paise)}.` : ''
    notify(`${s.id}:ended`, `${name} session ended`, reason + ran, () => openControlCenter('usage'))
  }
}

// ---- the service loop -------------------------------------------------------------------

function updateTray() {
  const s = live()
  tray.setToolTip(s ? `${brand.name} · ${appName(s.app_id)} ${s.state === 'running' ? `· ${rupees(s.charged_paise)}` : 'starting'}` : `${brand.name}${state ? ` · ${rupees(state.me.balance_paise)}` : ' · offline'}`)
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: `Open ${brand.name}`, click: () => goTo(main) },
    { label: 'Control Center', click: () => openControlCenter() },
    ...(s?.state === 'running' ? [{ label: `Show ${appName(s.app_id)}`, click: showAppWindow }] : []),
    { type: 'separator' },
    { label: 'Quit', click: () => app.quit() },
  ]))
}

// The poll also tells the control plane this PC is still here, so sessions survive closed windows.
async function poll() {
  const before = state
  try {
    const r = await session.call('/state')
    signedOut = r.status === 401
    state = r.ok ? await r.json() : null
    offlineNotified = false
    syncDrive()
  } catch {
    // Offline: leave app windows alone, the 5-minute reconnect grace is running.
    if (live() && !offlineNotified) {
      offlineNotified = true
      notify(`offline:${Date.now()}`, 'Connection lost', `${appName(live().app_id)} keeps running for 5 minutes, then saves and stops. Click to try again.`, () => poll())
    }
    return updateTray()
  }
  notifyChanges(before, state)
  syncAppWindows()
  syncOverlay()
  updateTray()
}

// ---- cloud drive letter -----------------------------------------------------------------

async function driveCreds() {
  const r = await session.call('/drive/credentials')
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return r.json()
}

function startDrive() {
  driveStarted = true
  const s = state?.settings ?? {}
  drive.start(driveCreds, { letter: s.drive_letter || undefined, cacheGb: s.drive_cache_gb || 20, volumeName: `${brand.name} Drive` })
}

function syncDrive() {
  if (state && !driveStarted) startDrive()
  if (signedOut && driveStarted) {
    driveStarted = false
    drive.stop()
  }
}

// ---- app lifecycle --------------------------------------------------------------------

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => goTo(main))
  app.on('window-all-closed', () => {}) // the tray keeps the service alive
  app.on('before-quit', async (e) => {
    const s = live()
    if (quitting || !s) {
      quitting = true
      return
    }
    e.preventDefault()
    const name = appName(s.app_id)
    const { response } = await dialog.showMessageBox({
      type: 'question', title: brand.name, message: `${name} is still running`,
      detail: `Quitting ${brand.name} closes its window. Choose what happens to the cloud session.`,
      buttons: ['Save and stop, then quit', 'Quit and keep running for 5 minutes', 'Cancel'], defaultId: 0, cancelId: 2, noLink: true,
    })
    if (response === 2) return
    if (response === 0) await stopSession(s.id)
    quitting = true
    app.quit()
  })

  ipcMain.handle('offload', (_e, file, sha256) => verifyAndTrash(file, sha256, shell.trashItem))
  ipcMain.handle('auth-get', () => session.get())
  ipcMain.handle('auth-set', async (_e, tokens) => {
    const ok = tokens === null || (tokens && typeof tokens.access_token === 'string' && typeof tokens.refresh_token === 'string')
    if (!ok) return false
    session.save(tokens)
    if (!tokens) {
      driveStarted = false
      drive.stop()
    }
    await poll()
    return true
  })
  ipcMain.handle('drive-status', () => ({ ...drive.status(), free: drive.freeLetters() }))
  ipcMain.handle('drive-remount', () => startDrive())
  // Account deleted (DPDP Act): nothing of the user stays on this computer either.
  ipcMain.handle('wipe-local', async () => {
    driveStarted = false
    drive.stop()
    session.save(null)
    const data = app.getPath('userData')
    for (const name of ['drive-cache', 'overlay.json', 'session.bin']) fs.rmSync(path.join(data, name), { recursive: true, force: true })
    await require('electron').session.defaultSession.clearStorageData()
    state = null
  })
  ipcMain.on('open-checkout', (_e, url) => {
    // Only the payment provider's hosted page or our own test checkout, never an arbitrary address.
    try {
      const u = new URL(url)
      const ours = url.startsWith(`${API}/pay/`)
      const provider = u.protocol === 'https:' && (/(^|\.)razorpay\.com$/.test(u.hostname) || u.hostname === 'rzp.io')
      if (ours || provider) shell.openExternal(url)
    } catch {
      /* not a URL */
    }
  })
  ipcMain.on('open-control-center', (_e, section) => openControlCenter(typeof section === 'string' && ROUTE.test(section) ? section : undefined))
  ipcMain.on('open-main', (_e, route) => goTo(main, typeof route === 'string' ? route : undefined))
  ipcMain.on('show-app-window', showAppWindow)
  ipcMain.on('hide-tray-panel', () => panel.hide())
  ipcMain.on('set-overlay-interactive', (_e, on) => overlay?.setIgnoreMouseEvents(!on, { forward: true }))
  ipcMain.on('set-window-icon', (e, dataUrl) => {
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png;base64,')) return
    BrowserWindow.fromWebContents(e.sender)?.setIcon(nativeImage.createFromDataURL(dataUrl))
  })

  app.on('will-quit', () => drive.stop())
  drive.onChange((st) => {
    for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('drive-status', st)
  })

  app.whenReady().then(() => {
    session.load()
    if (process.platform === 'win32') app.setAppUserModelId(brand.name) // needed for Windows notifications
    // Start with Windows, quietly in the tray. Only for the installed app, never for a dev checkout.
    if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: true, args: ['--hidden'] })
    // Auto-update for the installed app. electron-updater refuses an update not signed by the same publisher.
    if (app.isPackaged) {
      try {
        require('electron-updater').autoUpdater.checkForUpdatesAndNotify()
        setInterval(() => require('electron-updater').autoUpdater.checkForUpdatesAndNotify(), 6 * 3600 * 1000)
      } catch (e) {
        console.error('update check failed', e)
      }
    }
    createMain()
    createPanel()
    tray = new Tray(nativeImage.createFromPath(icon).resize({ width: 16, height: 16 }))
    tray.on('click', togglePanel)
    updateTray()
    if (!process.argv.includes('--hidden')) main.once('ready-to-show', () => main.show())
    poll()
    setInterval(poll, 2000)
  })
}
