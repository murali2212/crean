// The only bridge between the page and the computer. Keep it this small.
const { contextBridge, ipcRenderer, webUtils } = require('electron')

contextBridge.exposeInMainWorld('desktop', {
  offload: (file, sha256) => ipcRenderer.invoke('offload', webUtils.getPathForFile(file), sha256),
})
