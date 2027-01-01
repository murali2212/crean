// Exposes a tiny, read-only bridge to the page. Nothing else from Node is reachable.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('crean', {
  /** Seconds since the last mouse or keyboard input on this PC. */
  idleSeconds: () => ipcRenderer.sendSync('crean:idle-seconds')
});
