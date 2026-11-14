import { Minus, Pin, PinOff, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import brand from '../../../../brand/brand.json'
import icon from '../../../../brand/icon.png'
import { api, type Settings } from '../api'
import { Tick } from '../Shell'
import { useStore } from '../store'
import { abbr, Chip, Mono, rupees } from '../ui'
import { endedText, Meter, useConnection } from './Machine'

const mbps = (v: number | null) => (v === null ? '—' : `${v >= 100 ? Math.round(v) : v.toFixed(1)} Mbps`)

function useSetting() {
  const { refresh } = useStore()
  return async (patch: Partial<Settings>) => {
    await api('/settings', patch).catch(() => null)
    await refresh()
  }
}

/** Compact panel that opens from the system tray icon. */
export function TrayPanel() {
  const { s, live, app, net } = useStore()
  const conn = useConnection()
  const set = useSetting()
  const m = live?.metrics
  const running = live?.state === 'running'
  return (
    <div className="panel">
      <header>
        <img src={icon} alt="" />
        <strong>{brand.name}</strong>
        <span className="grow" />
        <Chip tone={conn.tone}>{conn.label}</Chip>
      </header>

      {live ? (
        <section>
          <div className="panel-app">
            <Mono name={app(live.app_id)?.name ?? '?'} size={30} />
            <strong>{app(live.app_id)?.name}</strong>
            <span className="grow" />
            <span className="num">{running && live.started_at ? <Tick from={live.started_at} /> : 'starting'}</span>
          </div>
          <dl className="facts tight">
            <dt>Hourly rate</dt><dd className="num">{rupees(live.rate_paise_per_hour)}</dd>
            <dt>Cost so far</dt><dd className="num">{rupees(live.charged_paise)}</dd>
          </dl>
          {m ? (
            <>
              <Meter label="GPU" value={m.gpu_util} percent />
              <Meter label="VRAM" value={m.vram_used_gb} max={m.vram_total_gb} unit="GB" />
              <Meter label="CPU" value={m.cpu_util} percent />
              <Meter label="RAM" value={m.ram_used_gb} max={m.ram_total_gb} unit="GB" />
              {m.simulated && <p className="hint">Simulated readings.</p>}
            </>
          ) : <p className="hint">Readings appear once the machine is ready.</p>}
        </section>
      ) : (
        <section>
          <p className="hint" style={{ marginTop: 0 }}>No cloud app is running.</p>
          <dl className="facts tight"><dt>Credits</dt><dd className="num">{rupees(s.me.balance_paise)}</dd></dl>
        </section>
      )}

      <section>
        <dl className="facts tight">
          <dt>Network</dt><dd className="num">{mbps(net.mbps)} · {net.ping === null ? '—' : `${Math.round(net.ping)} ms`}</dd>
        </dl>
        <label className="row-setting">
          <span><strong>Floating overlay</strong></span>
          <input type="checkbox" role="switch" checked={s.settings.overlay_enabled} onChange={(e) => set({ overlay_enabled: e.target.checked })} />
        </label>
      </section>

      <button className="primary wide" onClick={() => window.desktop?.openControlCenter()}>Open Control Center</button>
    </div>
  )
}

/** Optional floating readout over the user's apps. Off by default; click-through unless hovered. */
export function Overlay() {
  const { s, live, net } = useStore()
  const set = useSetting()
  const [small, setSmall] = useState(false)
  useEffect(() => {
    document.documentElement.classList.add('see-through')
  }, [])
  const m = live?.metrics
  const hover = (on: boolean) => window.desktop?.setOverlayInteractive(on)
  return (
    <div className={`overlay${small ? ' small' : ''}`} onMouseEnter={() => hover(true)} onMouseLeave={() => hover(false)}>
      {small ? (
        <button className="overlay-dot" title="Expand" onClick={() => setSmall(false)}>{m ? `${Math.round(m.gpu_util)}%` : '•'}</button>
      ) : (
        <>
          <div className="overlay-bar">
            <span className="drag">{brand.name}</span>
            <button className="icon" title={s.settings.overlay_on_top ? 'Stop keeping on top' : 'Keep on top'} onClick={() => set({ overlay_on_top: !s.settings.overlay_on_top })}>
              {s.settings.overlay_on_top ? <PinOff size={12} /> : <Pin size={12} />}
            </button>
            <button className="icon" title="Minimise" onClick={() => setSmall(true)}><Minus size={12} /></button>
            <button className="icon" title="Hide overlay" onClick={() => set({ overlay_enabled: false })}><X size={12} /></button>
          </div>
          {m ? (
            <dl>
              <dt>GPU</dt><dd>{Math.round(m.gpu_util)}%</dd>
              <dt>VRAM</dt><dd>{m.vram_used_gb.toFixed(1)}/{m.vram_total_gb} GB</dd>
              <dt>CPU</dt><dd>{Math.round(m.cpu_util)}%</dd>
              <dt>RAM</dt><dd>{m.ram_used_gb.toFixed(1)}/{m.ram_total_gb} GB</dd>
              <dt>Net</dt><dd>{mbps(net.mbps)}</dd>
              <dt>Cost</dt><dd>{live ? rupees(live.charged_paise) : '—'}</dd>
            </dl>
          ) : <p>Waiting for the machine…</p>}
        </>
      )}
    </div>
  )
}

/**
 * The app's own window. In production the stream client draws the real app here and Cura adds nothing.
 * shortcut: no stream client yet, so this stand-in says what will appear; replace it with the stream client
 * window when the cloud provider and streaming spikes pass.
 */
export function AppWindow() {
  const { s, app, live } = useStore()
  const a = app((live ?? s.session)?.app_id ?? '')
  useEffect(() => {
    if (!a) return
    document.title = a.name
    // The app's own monogram as the window and taskbar icon, so it reads as "Blender", not as Cura.
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const g = c.getContext('2d')!
    g.fillStyle = '#1c1b1a'
    g.beginPath()
    g.roundRect(0, 0, 64, 64, 16)
    g.fill()
    g.fillStyle = '#fbfaf7'
    g.font = '600 28px "Urbanist Variable", sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(abbr(a.name), 32, 34)
    window.desktop?.setWindowIcon(c.toDataURL('image/png'))
    return () => {
      document.title = brand.name
    }
  }, [a])
  return (
    <div className="app-window">
      <Mono name={a?.name ?? brand.name} size={64} dim={!live} />
      {live ? (
        <>
          <h2>{a?.name} is running in the cloud</h2>
          <p>This is {a?.name}'s own window. Once streaming is connected, {a?.name} itself fills it, with your keyboard and mouse going straight to it. {brand.name} only runs the machine in the background.</p>
          {s.me.test_mode && <Chip>Test mode: simulated machine</Chip>}
        </>
      ) : (
        <>
          <h2>{a?.name ?? 'The app'} has stopped</h2>
          <p>{s.session ? endedText(s.session) : ''}</p>
        </>
      )}
    </div>
  )
}
