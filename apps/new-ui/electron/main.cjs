// Minimal Electron shell for the Crean UI.
// TODO (backend team): system tray, start with Windows, native app windows, IPC to the session service.
const { app, BrowserWindow, ipcMain, powerMonitor, shell } = require('electron');
const path = require('path');

// Glide when scrolling with the mouse wheel. Chromium turns this off when Windows "Animation effects" is off,
// which makes every page jump one notch at a time; Crean keeps it on regardless.
app.commandLine.appendSwitch('enable-smooth-scrolling');

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#0A0A0A',
    title: 'Crean',
    autoHideMenuBar: true,
    // No grey Windows title bar: the minimise / maximise / close buttons float over the app's own top bar
    // on a clear background. The page's .nav is the drag area (styles.css, -webkit-app-region).
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: '#F5F5F5', height: 30 },
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, preload: path.join(__dirname, 'preload.cjs') }
  });
  const devUrl = process.env.CREAN_DEV_URL;
  if (devUrl) win.loadURL(devUrl);
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  // Open external links in the browser, never inside the app window.
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
}

// Seconds since the last mouse or keyboard input anywhere on this PC (drives the 20-min idle stop).
ipcMain.on('crean:idle-seconds', (e) => { e.returnValue = powerMonitor.getSystemIdleTime(); });

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
