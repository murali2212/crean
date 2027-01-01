// Exposes a tiny, read-only bridge to the page. Nothing else from Node is reachable.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('cura', {
  /** Seconds since the last mouse or keyboard input on this PC. */
  idleSeconds: () => ipcRenderer.sendSync('cura:idle-seconds')
});
