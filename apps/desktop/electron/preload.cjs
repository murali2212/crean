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
})
