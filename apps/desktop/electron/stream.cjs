// Starts the stream client for a running cloud app as its own window (plan S4, S5). The control plane's
// connection broker opens the machine's stream ports to this PC's address and hands over a one-time
// pairing PIN; the user never types a PIN, an address or a port.
//
// shortcut: stock Moonlight, retitled from outside through Windows APIs. Fork it in P2 for native app
// identity (icon, taskbar), pen pressure, drop-onto-window, clipboard and stream stats. The command-line
// flags below follow Moonlight-qt's CLI and must be confirmed in the week-1 stream spike.
const { spawn, execFile } = require('child_process')
const fs = require('fs')
const path = require('path')
const { screen } = require('electron')

function moonlightBinary() {
  return [
    process.env.DESKTOP_MOONLIGHT,
    path.join(process.resourcesPath || '', 'vendor', 'moonlight', 'Moonlight.exe'),
    path.join(__dirname, '..', 'vendor', 'moonlight', 'Moonlight.exe'),
    'C:\\Program Files\\Moonlight Game Streaming\\Moonlight.exe',
  ].find((p) => p && fs.existsSync(p)) || null
}

function run(bin, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    const p = execFile(bin, args, { timeout: timeoutMs, windowsHide: true }, (err) => (err ? reject(err) : resolve()))
    p.on('error', reject)
  })
}

// Give the client window the app's name, so the taskbar and Alt+Tab say "Blender", not the stream client.
function retitle(pid, title) {
  const ps = `
$sig = '[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern bool SetWindowText(IntPtr h, string t);'
Add-Type -MemberDefinition $sig -Name W -Namespace U
for ($i = 0; $i -lt 60; $i++) {
  $p = Get-Process -Id ${Number(pid)} -ErrorAction SilentlyContinue
  if (-not $p) { break }
  if ($p.MainWindowHandle -ne 0) { [U.W]::SetWindowText($p.MainWindowHandle, $env:APP_TITLE) | Out-Null; break }
  Start-Sleep -Milliseconds 500
}`
  execFile('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, env: { ...process.env, APP_TITLE: title } }, () => {})
}

/**
 * Open the stream for a running session. `call` is the authenticated control-plane fetch.
 * Returns { mode: 'simulated' } for the mock cloud (the caller shows its own stand-in window),
 * { mode: 'stream', proc } when the client runs, or { mode: 'error', error }.
 */
async function open(session, call, { onExit }) {
  const r = await call(`/sessions/${session.id}/connect`)
  if (!r.ok) return { mode: 'error', error: `connect failed (${r.status})` }
  const info = await r.json()
  if (info.simulated || !info.address) return { mode: 'simulated' }
  const bin = moonlightBinary()
  if (!bin) return { mode: 'error', error: 'The stream client is missing. The installer adds it.' }
  if (info.pair_pin) {
    try {
      await run(bin, ['pair', info.address, '--pin', info.pair_pin], 90_000)
    } catch (e) {
      return { mode: 'error', error: `Pairing with the cloud machine failed: ${e.message}` }
    }
  }
  const { width, height } = screen.getPrimaryDisplay().size
  const proc = spawn(bin, ['stream', info.address, info.app, '--display-mode', 'borderless', '--resolution', `${width}x${height}`, '--fps', '60'], { windowsHide: false })
  retitle(proc.pid, info.app)
  proc.on('exit', (code) => onExit(code))
  return { mode: 'stream', proc }
}

module.exports = { open, moonlightBinary }
