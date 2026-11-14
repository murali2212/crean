// Cura's background service. It lives in the system tray, keeps running when every window is closed,
// and owns all windows: the Control Center, the tray panel, the optional overlay, and one window per
// running cloud app. It never shows an app inside the Control Center.
const { app, BrowserWindow, Menu, Tray, dialog, ipcMain, nativeImage, screen, shell } = require('electron')
const fs = require('fs')
const path = require('path')
const brand = require('../../../brand/brand.json')
const { verifyAndTrash } = require('./offload.cjs')

const icon = path.join(__dirname, '../../../brand/icon.png')
const preload = path.join(__dirname, 'preload.cjs')
const API = process.env.DESKTOP_API_URL || 'http://127.0.0.1:8787'
// shortcut: loads the Vite dev server, load the built files once packaging and code signing are set up.
const UI = process.env.DESKTOP_DEV_URL || 'http://localhost:5173'
const PANEL = { width: 340, height: 540 }
const OVERLAY = { width: 210, height: 190 }

let control
let panel
let overlay
let tray
let quitting = false
let state = null // last /state from the control plane
const appWindows = new Map() // session id -> BrowserWindow

const page = (route) => `${UI}/#/${route}`
const live = () => (state?.session && ['starting', 'running'].includes(state.session.state) ? state.session : null)
const appName = (id) => state?.apps?.find((a) => a.id === id)?.name ?? 'App'
const rupees = (paise) => `₹${(paise / 100).toFixed(2)}`

function guard(win) {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e, url) => {
    // The page never navigates away. A link to a drive file becomes a download instead.
    e.preventDefault()
    if (url.startsWith(`${API}/drive/file?`)) win.webContents.downloadURL(url)
  })
  return win
}

async function stopSession(id) {
  try {
    await fetch(`${API}/sessions/${id}/stop`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
  } catch {
    // The control plane still stops it: idle, zero balance, or 5 minutes without this service.
  }
  await poll()
}

// ---- Control Center ------------------------------------------------------------

function createControlCenter() {
  control = guard(new BrowserWindow({
    width: 1440, height: 900, minWidth: 900, minHeight: 600, show: false,
    backgroundColor: '#e9e4db', title: `${brand.name} Control Center`, icon, autoHideMenuBar: true,
    webPreferences: { preload },
  }))
  control.loadURL(page('overview'))
  // Closing it only hides it: the service keeps running in the tray.
  control.on('close', (e) => {
    if (!quitting) {
      e.preventDefault()
      control.hide()
    }
  })
}

function openControlCenter(route) {
  if (route) control.webContents.executeJavaScript(`location.hash = ${JSON.stringify('/' + route)}`)
  panel?.hide()
  control.show()
  control.focus()
}

// ---- tray panel ----------------------------------------------------------------

function createPanel() {
  panel = guard(new BrowserWindow({
    ...PANEL, show: false, frame: false, resizable: false, skipTaskbar: true, alwaysOnTop: true,
    backgroundColor: '#fbfaf7', webPreferences: { preload },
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

// ---- floating overlay (off by default) ------------------------------------------

const overlayFile = () => path.join(app.getPath('userData'), 'overlay.json')

function createOverlay() {
  let pos = null
  try {
    pos = JSON.parse(fs.readFileSync(overlayFile(), 'utf8'))
  } catch {
    const area = screen.getPrimaryDisplay().workArea
    pos = { x: area.x + area.width - OVERLAY.width - 24, y: area.y + 24 }
  }
  // shortcut: one saved position for all screens, keep one per screen when multi-monitor users report it.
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

// ---- one native window per running cloud app ------------------------------------

function openAppWindow(session) {
  const name = appName(session.app_id)
  const win = guard(new BrowserWindow({
    width: 1280, height: 800, minWidth: 640, minHeight: 400, title: name, backgroundColor: '#050505',
    autoHideMenuBar: true, webPreferences: { preload },
  }))
  // Its own taskbar group, so it sits on the taskbar as "Blender", not as part of Cura.
  if (process.platform === 'win32') win.setAppDetails({ appId: `cloud-app.${session.app_id}` })
  win.loadURL(page('appwindow'))
  win.on('close', async (e) => {
    if (quitting || !appWindows.has(session.id) || live()?.id !== session.id) return
    e.preventDefault()
    if (!state?.settings?.ws_confirm_exit) return win.hide()
    const { response } = await dialog.showMessageBox(win, {
      type: 'question', title: name, message: `Close ${name}?`,
      detail: `Save and stop ends the session and billing.\nKeep running hides the window; ${name} stays open in the cloud and you can show it again from ${brand.name}.`,
      buttons: ['Save and stop', 'Keep running', 'Cancel'], defaultId: 0, cancelId: 2, noLink: true,
    })
    if (response === 0) await stopSession(session.id)
    if (response === 1) win.hide()
  })
  appWindows.set(session.id, win)
}

function syncAppWindows() {
  const s = live()
  if (s?.state === 'running' && !appWindows.has(s.id)) openAppWindow(s)
  for (const [id, win] of appWindows) {
    if (id === s?.id) continue
    appWindows.delete(id) // the session ended: its window goes with it
    if (!win.isDestroyed()) win.destroy()
  }
}

function showAppWindow() {
  const s = live()
  if (!s || s.state !== 'running') return openControlCenter('overview')
  if (!appWindows.has(s.id)) openAppWindow(s)
  const win = appWindows.get(s.id)
  win.show()
  win.focus()
}

// ---- the service loop -------------------------------------------------------------

function updateTray() {
  const s = live()
  tray.setToolTip(s ? `${brand.name} · ${appName(s.app_id)} ${s.state === 'running' ? `· ${rupees(s.charged_paise)}` : 'starting'}` : `${brand.name}${state ? ` · ${rupees(state.me.balance_paise)}` : ' · offline'}`)
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Control Center', click: () => openControlCenter() },
    ...(s?.state === 'running' ? [{ label: `Show ${appName(s.app_id)}`, click: showAppWindow }] : []),
    { type: 'separator' },
    { label: 'Quit', click: () => app.quit() },
  ]))
}

// The poll also tells the control plane this PC is still here, so sessions survive closed windows.
async function poll() {
  try {
    const r = await fetch(`${API}/state`)
    state = r.ok ? await r.json() : null
  } catch {
    state = null // offline: leave app windows alone, the 5-minute reconnect grace is running
    return updateTray()
  }
  syncAppWindows()
  syncOverlay()
  updateTray()
}

// ---- app lifecycle ------------------------------------------------------------------

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => openControlCenter())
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
  ipcMain.on('open-control-center', (_e, route) => openControlCenter(typeof route === 'string' && /^[a-z/0-9-]*$/.test(route) ? route : undefined))
  ipcMain.on('show-app-window', showAppWindow)
  ipcMain.on('hide-tray-panel', () => panel.hide())
  ipcMain.on('set-overlay-interactive', (_e, on) => overlay?.setIgnoreMouseEvents(!on, { forward: true }))
  ipcMain.on('set-window-icon', (e, dataUrl) => {
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png;base64,')) return
    BrowserWindow.fromWebContents(e.sender)?.setIcon(nativeImage.createFromDataURL(dataUrl))
  })

  app.whenReady().then(() => {
    // Start with Windows, quietly in the tray. Only for the installed app, never for a dev checkout.
    if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: true, args: ['--hidden'] })
    createControlCenter()
    createPanel()
    tray = new Tray(nativeImage.createFromPath(icon).resize({ width: 16, height: 16 }))
    tray.on('click', togglePanel)
    updateTray()
    if (!process.argv.includes('--hidden')) control.once('ready-to-show', () => control.show())
    poll()
    setInterval(poll, 2000)
  })
}
