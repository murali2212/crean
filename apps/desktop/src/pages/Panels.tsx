import { Check, Loader, Minus, Pin, PinOff, SunDim, WifiOff, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import brand from '../../../../brand/brand.json'
import icon from '../../../../brand/icon.png'
import { api, type Settings } from '../api'
import { Tick } from '../Shell'
import { useStore } from '../store'
import { abbr, AppIcon, Bar, Chip, Dialog, Meter, rupees, rupeesShort } from '../ui'
import { endedText, useConnection } from './Machine'

const mbps = (v: number | null) => (v === null ? '—' : `${v >= 100 ? Math.round(v) : v.toFixed(1)} Mbps`)

function useSetting() {
  const { refresh } = useStore()
  return async (patch: Partial<Settings>) => {
    await api('/settings', patch).catch(() => null)
    await refresh()
  }
}

// ---- launch flow ------------------------------------------------------------------

/** Where the launch pipeline is, matched to what the cloud machine reports. */
const STEP_AT = { provisioning: 1, verifying: 2, preparing: 3, ready: 5 } as const

export function LaunchFlow({ onDone }: { onDone?: () => void }) {
  const { s, live, app, project, stopSession, showApp, openControlCenter } = useStore()
  const session = live ?? s.session
  const a = app(session?.app_id ?? '')
  const steps = ['Checking project requirements', 'Provisioning a cloud machine', `Starting ${a?.name ?? 'the app'} in the cloud`, 'Connecting your project files', `Opening ${a?.name ?? 'the app'} on your desktop`]
  const at = !session ? 0 : session.state === 'running' ? 5 : session.step ? STEP_AT[session.step] : 0
  const close = () => (onDone ? onDone() : window.close())

  if (!session || (session.state !== 'starting' && session.state !== 'running')) {
    return (
      <div className="launch">
        <AppIcon app={a} size={56} />
        <h2>{a?.name ?? 'The app'} didn't open</h2>
        <p className="muted">{session ? endedText(session) : 'Nothing is starting.'}</p>
        <div className="actions" style={{ marginTop: 'auto' }}><button className="primary" onClick={close}>Close</button></div>
      </div>
    )
  }
  const ready = session.state === 'running'
  return (
    <div className="launch">
      <div className="ember-glow" />
      <div className="row"><AppIcon app={a} size={52} /><span><span className="label">{session.project_id ? project(session.project_id)?.name : 'No project'}</span><h2>{ready ? `${a?.name} is open on your desktop` : `Opening ${a?.name}`}</h2></span></div>
      <ol className="steps">
        {steps.map((label, i) => (
          <li key={label} className={i < at ? 'done' : i === at ? 'now' : ''}>
            <i>{i < at ? <Check size={14} /> : i === at ? <Loader size={14} className="spin" /> : null}</i>{label}
          </li>
        ))}
      </ol>
      <Bar value={ready ? 1 : (at + 0.5) / steps.length} label="Launch progress" />
      {ready ? (
        <>
          <p className="muted">It runs on a cloud GPU and appears as its own window, like any app on this computer. {brand.name} keeps working in the tray.{s.me.test_mode && ' Simulated in this build.'}</p>
          <div className="actions" style={{ marginTop: 'auto' }}>
            <button className="primary" onClick={() => { showApp(); close() }}>Show window</button>
            <button onClick={() => { openControlCenter(); close() }}>Control Center</button>
          </div>
        </>
      ) : (
        <>
          <p className="muted">Starting up is free. Billing begins when {a?.name} is ready.</p>
          <div className="actions" style={{ marginTop: 'auto' }}><button onClick={async () => { await stopSession(); close() }}>Cancel</button></div>
        </>
      )}
    </div>
  )
}

/** The same flow as a dialog, for when Crean runs without the desktop shell. */
export function LaunchDialog() {
  const { setLaunching } = useStore()
  return (
    <Dialog title="" onClose={() => setLaunching(false)} glow={false}>
      <div style={{ margin: '-60px -34px -30px', minHeight: 460 }}><LaunchFlow onDone={() => setLaunching(false)} /></div>
    </Dialog>
  )
}

// ---- tray panel ---------------------------------------------------------------------

/** Compact panel that opens from the system tray icon. */
export function TrayPanel() {
  const { s, live, app, project, net, openControlCenter, stopSession } = useStore()
  const conn = useConnection()
  const set = useSetting()
  const m = live?.metrics
  const running = live?.state === 'running'
  useEffect(() => {
    document.body.style.background = '#121314'
  }, [])
  return (
    <div className="panel dark" style={{ background: 'var(--dark)' }}>
      <header>
        <img src={icon} alt="" />
        <strong>{brand.name}</strong>
        <span className="grow" />
        <Chip tone={conn.tone}>{conn.label}</Chip>
      </header>

      {live ? (
        <section>
          <div className="row">
            <AppIcon app={app(live.app_id)} size={38} />
            <span className="grow"><strong>{app(live.app_id)?.name}</strong><small style={{ display: 'block' }}>{live.project_id ? project(live.project_id)?.name : 'No project'}</small></span>
            <strong className="num">{running && live.started_at ? <Tick from={live.started_at} /> : 'Starting'}</strong>
          </div>
        </section>
      ) : (
        <section><p className="muted">No cloud app is running. Credits: <span className="num">{rupees(s.me.balance_paise)}</span></p></section>
      )}

      {m && (
        <section>
          <Meter label="GPU" value={m.gpu_util} percent />
          <Meter label="VRAM" value={m.vram_used_gb} max={m.vram_total_gb} unit="GB" />
          <Meter label="CPU" value={m.cpu_util} percent />
          <Meter label="RAM" value={m.ram_used_gb} max={m.ram_total_gb} unit="GB" />
          {m.simulated && <Chip tone="warn">Readings are simulated</Chip>}
        </section>
      )}

      <section>
        <dl className="facts" style={{ gap: '6px 18px' }}>
          <dt>Network</dt><dd className="num">{mbps(net.mbps)} · {net.ping === null ? '—' : `${Math.round(net.ping)} ms`}</dd>
          {live && <><dt>Hourly rate</dt><dd className="num">{rupeesShort(live.rate_paise_per_hour)}/h</dd></>}
          {live && <><dt>Cost so far</dt><dd className="num" style={{ color: '#ff9a5c' }}>{rupees(live.charged_paise)}</dd></>}
        </dl>
        <label className="setting" style={{ paddingBottom: 0 }}>
          <span><strong>Performance overlay</strong></span>
          <input type="checkbox" role="switch" checked={s.settings.overlay_enabled} onChange={(e) => set({ overlay_enabled: e.target.checked })} />
        </label>
      </section>

      <footer>
        <button className="primary" onClick={() => openControlCenter()}>Open Control Center</button>
        {live && <button className="danger" onClick={stopSession}>Stop</button>}
      </footer>
    </div>
  )
}

// ---- floating overlay ------------------------------------------------------------------

const OPACITY = [90, 70, 50] as const

/** Optional floating readout over the user's apps. Off by default; clicks pass through unless hovered. */
export function Overlay() {
  const { s, live, net } = useStore()
  const set = useSetting()
  const [small, setSmall] = useState(false)
  const [opacity, setOpacity] = useState<(typeof OPACITY)[number]>(() => {
    const saved = Number(localStorage.getItem('overlay-opacity'))
    return (OPACITY as readonly number[]).includes(saved) ? (saved as (typeof OPACITY)[number]) : 90
  })
  useEffect(() => {
    document.documentElement.classList.add('see-through')
  }, [])
  const cycle = () => {
    const next = OPACITY[(OPACITY.indexOf(opacity) + 1) % OPACITY.length]
    localStorage.setItem('overlay-opacity', String(next))
    setOpacity(next)
  }
  const m = live?.metrics
  const hover = (on: boolean) => window.desktop?.setOverlayInteractive(on)
  return (
    <div onMouseEnter={() => hover(true)} onMouseLeave={() => hover(false)} style={{ height: '100%' }}>
      {small ? (
        <button className="cost-pill" title="Expand the overlay" onClick={() => setSmall(false)}>
          <i className="dot live" /> {live ? rupees(live.charged_paise) : '—'}
        </button>
      ) : (
        <div className={`overlay o${opacity}`}>
          <div className="overlay-bar">
            <span className="drag">{brand.name}</span>
            <button title={`Transparency ${opacity}%`} aria-label={`Transparency ${opacity}%, change`} onClick={cycle}><SunDim size={13} /></button>
            <button title={s.settings.overlay_on_top ? 'Stop keeping on top' : 'Keep on top'} aria-label="Toggle always on top" onClick={() => set({ overlay_on_top: !s.settings.overlay_on_top })}>
              {s.settings.overlay_on_top ? <PinOff size={13} /> : <Pin size={13} />}
            </button>
            <button title="Minimise to cost" aria-label="Minimise to cost" onClick={() => setSmall(true)}><Minus size={13} /></button>
            <button title="Hide overlay" aria-label="Hide overlay" onClick={() => set({ overlay_enabled: false })}><X size={13} /></button>
          </div>
          {m ? (
            <dl>
              <dt>GPU</dt><dd>{Math.round(m.gpu_util)}%</dd>
              <dt>VRAM</dt><dd>{m.vram_used_gb.toFixed(1)}/{m.vram_total_gb} GB</dd>
              <dt>CPU</dt><dd>{Math.round(m.cpu_util)}%</dd>
              <dt>RAM</dt><dd>{m.ram_used_gb.toFixed(1)}/{m.ram_total_gb} GB</dd>
              <dt>Net</dt><dd>{mbps(net.mbps)}</dd>
              <dt>Cost</dt><dd style={{ color: '#ff9a5c' }}>{live ? rupees(live.charged_paise) : '—'}</dd>
            </dl>
          ) : <p style={{ color: '#a39c93' }}>Waiting for the machine…</p>}
          {m?.simulated && <p style={{ color: '#a39c93', fontSize: 11, marginTop: 4 }}>Simulated</p>}
        </div>
      )}
    </div>
  )
}

// ---- the streamed app window ---------------------------------------------------------

/**
 * The app's own window. With real streaming the stream client draws the app here and Crean adds nothing.
 * shortcut: no stream client yet, so this stand-in says what will appear; swap it for the stream client
 * window when the cloud provider and streaming spikes pass.
 */
export function AppWindow() {
  const { s, app, project, live, offlineSince } = useStore()
  const conn = useConnection()
  const session = live ?? s.session
  const a = app(session?.app_id ?? '')
  useEffect(() => {
    if (!a) return
    const p = session?.project_id ? project(session.project_id) : undefined
    document.title = p ? `${p.name} - ${a.name}` : a.name
    // The app's own monogram as the window and taskbar icon, so it reads as the app, not as Crean.
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const g = c.getContext('2d')!
    const grad = g.createRadialGradient(22, 18, 4, 32, 32, 44)
    grad.addColorStop(0, a.id === 'blender' ? '#ffb07a' : '#c6cfdc')
    grad.addColorStop(1, a.id === 'blender' ? '#d8410f' : '#4a515c')
    g.fillStyle = grad
    g.beginPath()
    g.roundRect(0, 0, 64, 64, 18)
    g.fill()
    g.fillStyle = '#fff'
    g.font = '700 26px "Urbanist Variable", sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(abbr(a.name), 32, 34)
    window.desktop?.setWindowIcon(c.toDataURL('image/png'))
    document.body.style.background = '#08090a'
    return () => {
      document.title = brand.name
    }
  }, [a, session?.project_id, project])
  const lost = !!offlineSince
  return (
    <div className="app-window dark">
      <header>
        <Chip tone={conn.tone}>{conn.label}</Chip>
      </header>
      <div className="body">
        <AppIcon app={a} size={72} />
        {live ? (
          <>
            <h2>{a?.name} runs in this window</h2>
            <p>This is {a?.name}'s own window on your desktop. Once streaming is connected, {a?.name} itself fills it, with your keyboard and mouse going straight to it. {brand.name} only runs the machine, in the background.</p>
          </>
        ) : (
          <>
            <h2>{a?.name ?? 'The app'} has stopped</h2>
            <p>{session ? endedText(session) : ''}</p>
          </>
        )}
      </div>
      {live && lost && (
        <div className="veil" role="status">
          {Date.now() - (offlineSince ?? 0) > 10000 ? <WifiOff size={26} /> : <Loader size={26} className="spin" />}
          <strong>{Date.now() - (offlineSince ?? 0) > 10000 ? 'Connection lost' : 'Reconnecting…'}</strong>
          <p>{a?.name} keeps running in the cloud for 5 minutes, then saves and stops by itself.</p>
        </div>
      )}
    </div>
  )
}
