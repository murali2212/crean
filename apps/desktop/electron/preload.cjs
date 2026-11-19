// The only bridge between the pages and the computer. Keep it this small.
const { contextBridge, ipcRenderer, webUtils } = require('electron')

contextBridge.exposeInMainWorld('desktop', {
  offload: (file, sha256) => ipcRenderer.invoke('offload', webUtils.getPathForFile(file), sha256),
  showAppWindow: () => ipcRenderer.send('show-app-window'),
  openControlCenter: (section) => ipcRenderer.send('open-control-center', section),
  openMain: (route) => ipcRenderer.send('open-main', route),
  hideTrayPanel: () => ipcRenderer.send('hide-tray-panel'),
  setOverlayInteractive: (on) => ipcRenderer.send('set-overlay-interactive', !!on),
  setWindowIcon: (dataUrl) => ipcRenderer.send('set-window-icon', String(dataUrl)),
  getAuth: () => ipcRenderer.invoke('auth-get'),
  setAuth: (tokens) => ipcRenderer.invoke('auth-set', tokens),
  openCheckout: (url) => ipcRenderer.send('open-checkout', String(url)),
  driveStatus: () => ipcRenderer.invoke('drive-status'),
  remountDrive: () => ipcRenderer.invoke('drive-remount'),
  wipeLocal: () => ipcRenderer.invoke('wipe-local'),
  onDriveStatus: (fn) => {
    const listener = (_e, st) => fn(st)
    ipcRenderer.on('drive-status', listener)
    return () => ipcRenderer.removeListener('drive-status', listener)
  },
})
