const { app, BrowserWindow, Menu, Tray, ipcMain, nativeImage, shell } = require('electron')
const path = require('path')
const brand = require('../../../brand/brand.json')
const { verifyAndTrash } = require('./offload.cjs')

const icon = path.join(__dirname, '../../../brand/icon.png')
const API = process.env.DESKTOP_API_URL || 'http://127.0.0.1:8787'
let win
let tray
let quitting = false

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#000000',
    title: brand.name,
    icon,
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs') },
  })
  // shortcut: loads the Vite dev server, load the built files once packaging and code signing are set up.
  win.loadURL(process.env.DESKTOP_DEV_URL || 'http://localhost:5173')
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e, url) => {
    // The page never navigates away. A link to a drive file becomes a download instead.
    e.preventDefault()
    if (url.startsWith(`${API}/drive/file?`)) win.webContents.downloadURL(url)
  })
  // Closing the launcher keeps it in the tray, so a running cloud app is never orphaned by a stray click.
  win.on('close', (e) => {
    if (!quitting) {
      e.preventDefault()
      win.hide()
    }
  })
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => win && win.show())
  app.on('before-quit', () => (quitting = true))
  ipcMain.handle('offload', (_event, file, sha256) => verifyAndTrash(file, sha256, shell.trashItem))
  app.whenReady().then(() => {
    createWindow()
    tray = new Tray(nativeImage.createFromPath(icon).resize({ width: 16, height: 16 }))
    tray.setToolTip(brand.name)
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: `Open ${brand.name}`, click: () => win.show() },
        { type: 'separator' },
        { label: 'Quit', click: () => app.quit() },
      ]),
    )
    tray.on('click', () => win.show())
  })
}
