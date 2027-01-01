import { Activity, AppWindow as AppWindowIcon, Cpu, ExternalLink, Gauge, HardDrive, LayoutGrid, RefreshCw, Square, Wallet, Wifi } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import brand from '../../../../brand/brand.json'
import icon from '../../../../brand/icon.png'
import { api, downloadMbps, type DriveStatus, type Entry, explain, pingMs, type Session, type Settings, uploadMbps, type WalletData } from '../api'
import { Tick } from '../Shell'
import { useStore } from '../store'
import { AppIcon, Bar, bytes, Chip, clock, dateTime, EmptyState, Meter, rupees, rupeesShort, runway, type Tone } from '../ui'

export const ENDED: Record<string, string> = {
  user: 'You stopped it.',
  balance: 'Your credits ran out, so it was saved and stopped.',
  idle: 'There was no input for 20 minutes, so it was saved and stopped.',
  limit: 'Your monthly spending limit was reached, so it was saved and stopped.',
  disconnected: 'Crean was offline for 5 minutes, so it was saved and stopped.',
}

export function endedText(s: Session) {
  if (s.state !== 'failed') return ENDED[s.stop_reason ?? ''] ?? 'The session has ended.'
  return s.started_at ? 'The cloud machine stopped unexpectedly. You pay only for the time it was confirmed running.' : 'The cloud machine could not start. You were not charged.'
}

/** Connection state as the user should read it. "Simulated session" until a real stream exists. */
export function useConnection(): { label: string; tone: Tone } {
  const { s, live, offlineSince } = useStore()
  if (offlineSince) return Date.now() - offlineSince > 10000 ? { label: 'Connection lost', tone: 'bad' } : { label: 'Reconnecting', tone: 'warn' }
  if (!live) return { label: 'Online', tone: 'ok' }
  if (live.state === 'starting') return { label: 'Connecting', tone: 'warn' }
  return s.me.test_mode ? { label: 'Simulated session', tone: 'neutral' } : { label: 'Streamed by Crean · 60 fps', tone: 'ok' }
}

/** Keeps the last minute of a reading so it can be drawn as a small live graph. */
function useHistory(value: number | undefined, size = 30) {
  const [points, setPoints] = useState<number[]>([])
  const last = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (value === undefined || value === last.current) return
    last.current = value
    setPoints((p) => [...p.slice(-(size - 1)), value])
  }, [value, size])
  return points
}

function Spark({ points, max = 100, label }: { points: number[]; max?: number; label: string }) {
  if (points.length < 2) return <div className="spark" aria-hidden />
  const w = 300
  const h = 70
  const xy = points.map((v, i) => `${(i / (points.length - 1)) * w},${h - (Math.min(v, max) / max) * (h - 6) - 3}`)
  return (
    <svg className="spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={label}>
      <defs><linearGradient id="sparkfill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#f0501a" stopOpacity="0.35" /><stop offset="1" stopColor="#f0501a" stopOpacity="0" /></linearGradient></defs>
      <polygon points={`0,${h} ${xy.join(' ')} ${w},${h}`} fill="url(#sparkfill)" />
      <polyline points={xy.join(' ')} fill="none" stroke="#ff7a2e" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

const SECTIONS = [
  { id: 'overview', label: 'Overview', icon: Gauge },
  { id: 'resources', label: 'Resources', icon: Cpu },
  { id: 'network', label: 'Network', icon: Wifi },
  { id: 'applications', label: 'Applications', icon: LayoutGrid },
  { id: 'storage', label: 'Cloud Storage', icon: HardDrive },
  { id: 'usage', label: 'Usage & Billing', icon: Wallet },
] as const

/** A separate desktop window for watching and managing the cloud machine. Never hosts an app. */
export function ControlCenter() {
  const { route, go } = useStore()
  const section = SECTIONS.find((x) => x.id === route[1]) ?? SECTIONS[0]
  const openCrean = () => (window.desktop ? window.desktop.openMain('home') : go('home'))
  useEffect(() => {
    document.title = `${brand.name} Control Center`
    document.body.style.background = '#121314'
    return () => {
      document.title = brand.name
      document.body.style.background = ''
    }
  }, [])
  return (
    <div className="cc dark" style={{ background: 'var(--dark)' }}>
      <nav className="cc-nav" aria-label="Control Center">
        <div className="logo"><img src={icon} alt="" style={{ width: 38, height: 38, borderRadius: 12 }} /><div className="hide-collapsed"><strong>{brand.name}</strong><span className="label">Control Center</span></div></div>
        {SECTIONS.map((x) => (
          <button key={x.id} className={x.id === section.id ? 'on' : ''} onClick={() => go(`control/${x.id}`)} aria-current={x.id === section.id ? 'page' : undefined} title={x.label}>
            <x.icon size={19} /><span className="hide-collapsed">{x.label}</span>
          </button>
        ))}
        <span className="grow" />
        <button onClick={openCrean} title={`Open ${brand.name}`}><AppWindowIcon size={19} /><span className="hide-collapsed">Open {brand.name}</span></button>
      </nav>
      <main className="cc-main">
        <div key={section.id} className="page-enter">
          <h1>{section.label}</h1>
          {section.id === 'overview' && <CCOverview />}
          {section.id === 'resources' && <CCResources />}
          {section.id === 'network' && <CCNetwork />}
          {section.id === 'applications' && <CCApplications />}
          {section.id === 'storage' && <CCStorage />}
          {section.id === 'usage' && <CCUsage />}
        </div>
      </main>
    </div>
  )
}

export function SessionFigures() {
  const { live } = useStore()
  if (!live) return null
  return (
    <div className="figures">
      <div className="figure"><span className="label">Session</span><strong>{live.state === 'running' && live.started_at ? <Tick from={live.started_at} /> : 'Starting'}</strong></div>
      <div className="figure"><span className="label">Cost so far</span><strong style={{ color: '#ff9a5c' }}>{rupees(live.charged_paise)}</strong></div>
      <div className="figure"><span className="label">Rate</span><strong>{rupeesShort(live.rate_paise_per_hour)}/h</strong></div>
      <div className="figure"><span className="label">Credit left</span><strong>{runway(live.minutes_left * live.rate_paise_per_hour / 60, live.rate_paise_per_hour)}</strong></div>
    </div>
  )
}

function CCOverview() {
  const { s, live, app, project, showApp, stopSession, confirm, open } = useStore()
  const conn = useConnection()
  const last = s.session
  if (!live) {
    return (
      <>
        {last?.ended_at && <div className="card" style={{ marginBottom: 16 }}><strong>{app(last.app_id)?.name} session ended.</strong> <span className="muted">{endedText(last)} {last.started_at && `It ran ${clock(last.ended_at - last.started_at)} and cost ${rupees(last.charged_paise)}.`}</span></div>}
        <div className="card">
          <EmptyState title="No cloud machine is running" action={s.apps.filter((a) => a.status === 'available').map((a) => <button key={a.id} className="primary" onClick={() => open(a.id)}>Open {a.name}</button>)}>
            Open an app and it appears on your desktop as its own window. This window shows what the machine behind it is doing.
          </EmptyState>
        </div>
      </>
    )
  }
  const a = app(live.app_id)
  const close = async () => {
    if (await confirm({ title: `Save and stop ${a?.name}?`, body: 'Your work is saved, the cloud machine stops, and billing ends.', action: 'Save and stop' })) stopSession()
  }
  return (
    <div className="grid">
      <SessionFigures />
      <div className="two">
        <article className="card">
          <span className="label">Active machine</span>
          <dl className="facts" style={{ marginTop: 12 }}>
            <dt>GPU</dt><dd>{live.metrics?.gpu_model ?? 'Being prepared'}</dd>
            <dt>Region</dt><dd>India, chosen automatically</dd>
            <dt>Connection</dt><dd><Chip tone={conn.tone}>{conn.label}</Chip></dd>
          </dl>
          {s.me.test_mode && <p className="hint">Simulated machine. Readings and the stream are not real in this build.</p>}
        </article>
        <article className="card">
          <span className="label">Running applications</span>
          <div className="list-row" style={{ marginTop: 6 }}>
            <AppIcon app={a} size={46} />
            <span><strong>{a?.name} {a?.version}</strong><small>{live.project_id ? project(live.project_id)?.name ?? 'Deleted project' : 'No project'}</small></span>
            <Chip tone={live.state === 'running' ? 'live' : 'warn'}>{live.state === 'running' ? 'Running' : 'Starting'}</Chip>
          </div>
          <div className="actions">
            <button className="primary" disabled={live.state !== 'running'} onClick={showApp}><ExternalLink size={16} /> Show window</button>
            <button className="danger" onClick={close}><Square size={14} /> Save and stop</button>
          </div>
        </article>
      </div>
    </div>
  )
}

function CCResources() {
  const { s, live } = useStore()
  const m = live?.metrics ?? null
  const gpu = useHistory(m?.gpu_util)
  const cpu = useHistory(m?.cpu_util)
  const { used_bytes, quota_bytes } = s.storage
  return (
    <>
      {m?.simulated && <p style={{ marginBottom: 14 }}><Chip tone="warn">Readings are simulated</Chip></p>}
      <div className="two">
        <article className="card">
          <span className="label">GPU</span>
          {m ? (
            <>
              <h3 style={{ margin: '8px 0 4px' }}>{m.gpu_model}</h3>
              <Spark points={gpu} label="GPU utilisation over the last minute" />
              <Meter label="Utilisation" value={m.gpu_util} percent />
              <Meter label="VRAM" value={m.vram_used_gb} max={m.vram_total_gb} unit="GB" />
              <div className="meter"><span>Temperature</span><strong>{Math.round(m.gpu_temp_c)} °C</strong></div>
            </>
          ) : <EmptyState title="No machine running">Readings appear while a cloud app is open.</EmptyState>}
        </article>
        <article className="card">
          <span className="label">CPU</span>
          {m ? (
            <>
              <h3 style={{ margin: '8px 0 4px' }}>{m.cpu_model} · {m.cpu_cores} cores</h3>
              <Spark points={cpu} label="CPU utilisation over the last minute" />
              <Meter label="Utilisation" value={m.cpu_util} percent />
              <Meter label="RAM" value={m.ram_used_gb} max={m.ram_total_gb} unit="GB" />
            </>
          ) : <EmptyState title="No machine running" />}
        </article>
        <article className="card">
          <span className="label">Cloud storage</span>
          <h3 className="num" style={{ margin: '8px 0 12px' }}>{bytes(used_bytes)} of {bytes(quota_bytes)}</h3>
          <Bar value={Math.max(used_bytes / quota_bytes, 0.02)} label="Storage used" />
          <p className="hint">{bytes(Math.max(0, quota_bytes - used_bytes))} free</p>
        </article>
      </div>
    </>
  )
}

function CCNetwork() {
  const { s, net, refresh, toast } = useStore()
  const conn = useConnection()
  const [test, setTest] = useState<{ ping: number | null; down: number | null; up: number | null } | null>(null)
  const [busy, setBusy] = useState(false)
  async function run() {
    setBusy(true)
    const safe = (p: Promise<number>) => p.then((v) => v, () => null)
    setTest({ ping: await safe(pingMs()), down: await safe(downloadMbps(2_000_000)), up: await safe(uploadMbps()) })
    setBusy(false)
  }
  useEffect(() => {
    run()
  }, [])
  const quality = async (q: Settings['stream_quality']) => {
    try {
      await api('/settings', { stream_quality: q })
      await refresh()
    } catch (e) {
      toast(explain(e), 'bad')
    }
  }
  const mbps = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${v >= 100 ? Math.round(v) : v.toFixed(1)}`)
  const ping = test?.ping ?? net.ping
  return (
    <div className="grid">
      <div className="row"><Chip tone={conn.tone}>{conn.label}</Chip><span className="grow" /><button onClick={run} disabled={busy}><RefreshCw size={16} className={busy ? 'spin' : ''} /> {busy ? 'Testing…' : 'Test again'}</button></div>
      <div className="figures">
        <div className="figure"><span className="label">Ping</span><strong>{ping === null ? '—' : `${Math.round(ping)} ms`}</strong></div>
        <div className="figure"><span className="label">Input latency</span><strong style={{ fontSize: 15 }}>Not measured yet</strong></div>
        <div className="figure"><span className="label">Download</span><strong>{mbps(test?.down ?? net.mbps)} Mbps</strong></div>
        <div className="figure"><span className="label">Upload</span><strong>{mbps(test?.up)} Mbps</strong></div>
      </div>
      <article className="card">
        <span className="label">Streaming quality</span>
        <div className="row wrap" style={{ marginTop: 12 }}>
          <div className="seg" role="radiogroup" aria-label="Streaming quality">
            {(['auto', 'sharp', 'smooth'] as const).map((q) => (
              <button key={q} role="radio" aria-checked={s.settings.stream_quality === q} className={s.settings.stream_quality === q ? 'on' : ''} onClick={() => quality(q)}>{q[0].toUpperCase() + q.slice(1)}</button>
            ))}
          </div>
          <small>Auto adapts to your connection. Sharp favours detail, Smooth favours frame rate.</small>
        </div>
        <p className="hint">Measured to the {brand.name} server for now. Frame rate, dropped frames and input latency need the real stream, which is not built yet; this choice applies once it is.</p>
      </article>
    </div>
  )
}

function CCApplications() {
  const { s, live, open, stopSession, confirm, showApp } = useStore()
  return (
    <article className="card">
      {s.apps.filter((a) => a.status !== 'planned').map((a) => {
        const running = live?.app_id === a.id
        return (
          <div className="list-row" key={a.id}>
            <AppIcon app={a} size={46} />
            <span><strong>{a.name} {a.version}</strong><small>{a.requires} · {a.rate_paise_per_hour ? `${rupeesShort(a.rate_paise_per_hour)}/h` : ''}</small></span>
            {running ? <Chip tone="live">{live!.state === 'running' ? 'Running' : 'Starting'}</Chip> : a.status === 'available' ? <Chip tone="ok" dot={false}>Ready</Chip> : <Chip tone="dashed">Coming soon</Chip>}
            {a.status === 'available' && (running ? (
              <>
                <button disabled={live!.state !== 'running'} onClick={showApp}>Show window</button>
                <button className="danger" onClick={async () => (await confirm({ title: `Close ${a.name}?`, body: 'Your work is saved first, then the machine stops and billing ends.', action: 'Save and stop' })) && stopSession()}>Close</button>
              </>
            ) : <button className="primary" onClick={() => open(a.id)}>Launch</button>)}
          </div>
        )
      })}
    </article>
  )
}

function CCStorage() {
  const { s, go } = useStore()
  const [folders, setFolders] = useState<Entry[] | null>(null)
  useEffect(() => {
    api<Entry[]>('/drive').then((e) => setFolders(e.filter((x) => x.is_dir)), () => setFolders([]))
  }, [])
  const { used_bytes, quota_bytes } = s.storage
  const manage = () => (window.desktop ? window.desktop.openMain('drive') : go('drive'))
  const letter = useDriveStatus()?.letter ?? 'D'
  return (
    <div className="grid">
      <DriveLetter />
      <div className="figures">
        <div className="figure"><span className="label">Used</span><strong>{bytes(used_bytes)}</strong></div>
        <div className="figure"><span className="label">Available</span><strong>{bytes(Math.max(0, quota_bytes - used_bytes))}</strong></div>
        <div className="figure"><span className="label">Trash</span><strong>{bytes(s.storage.trash_bytes)}</strong></div>
      </div>
      <Bar value={Math.max(used_bytes / quota_bytes, 0.02)} label="Storage used" />
      <article className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}><span className="label">Folders</span><button className="primary" onClick={manage}>Manage files</button></div>
        {folders === null ? <p className="muted">Loading…</p> : folders.length === 0 ? <p className="muted" style={{ marginTop: 10 }}>No folders yet.</p> : folders.map((f) => (
          <div className="list-row" key={f.path}><span className="ftype folder"><HardDrive size={15} /></span><span><strong>{f.name}</strong><small>{letter}:\{f.path.replace(/\//g, '\\')}</small></span></div>
        ))}
      </article>
    </div>
  )
}

export function useDriveStatus() {
  const [st, setSt] = useState<DriveStatus | null>(null)
  useEffect(() => {
    if (!window.desktop) return
    window.desktop.driveStatus().then(setSt, () => {})
    return window.desktop.onDriveStatus((next) => setSt((cur) => ({ ...cur, ...next })))
  }, [])
  return st
}

const DRIVE_TEXT: Record<DriveStatus['state'], string> = {
  mounted: 'is in Explorer. Files you put there go to your cloud drive.',
  mounting: 'is connecting…',
  off: 'is not connected.',
  error: 'stopped.',
  not_installed: 'needs its driver.',
  unsupported: 'needs Windows.',
}

/** The cloud drive's letter in Explorer (rclone + WinFsp, managed by the background service). */
export function DriveLetter() {
  const st = useDriveStatus()
  if (!window.desktop) return <p className="muted">The drive letter appears when the desktop app is running.</p>
  if (!st) return null
  const tone: Tone = st.state === 'mounted' ? 'ok' : st.state === 'mounting' ? 'warn' : 'bad'
  return (
    <article className="card">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span><span className="label">Drive letter</span><br /><strong>{st.letter ? `${st.letter}:` : 'Cloud Drive'}</strong> {DRIVE_TEXT[st.state]}</span>
        <Chip tone={tone}>{st.state === 'mounted' ? 'Connected' : st.state === 'mounting' ? 'Connecting' : st.state === 'not_installed' ? 'Not installed' : 'Off'}</Chip>
      </div>
      {st.error && <p className="muted" style={{ marginTop: 8 }}>{st.error}</p>}
      {(st.state === 'error' || st.state === 'off') && <button style={{ marginTop: 10 }} onClick={() => window.desktop?.remountDrive()}>Connect again</button>}
    </article>
  )
}

function CCUsage() {
  const { s, live, app, addCredits } = useStore()
  const [data, setData] = useState<WalletData | null>(null)
  useEffect(() => {
    api<WalletData>('/wallet').then(setData, () => setData({ ledger: [], sessions: [] }))
  }, [s.me.balance_paise, s.session?.state])
  return (
    <div className="grid">
      {live ? <SessionFigures /> : (
        <div className="figures">
          <div className="figure"><span className="label">Credits left</span><strong>{rupees(s.me.balance_paise)}</strong></div>
          <div className="figure"><span className="label">This month</span><strong>{rupees(s.me.month_usage_paise)}</strong></div>
        </div>
      )}
      <div className="row"><span className="muted">Balance <span className="num">{rupees(s.me.balance_paise)}</span></span><span className="grow" /><button className="ember" onClick={() => addCredits()}>Add credits</button></div>
      <article className="card">
        <span className="label">Recent sessions</span>
        {data === null ? <p className="muted">Loading…</p> : data.sessions.length === 0 ? <p className="muted" style={{ marginTop: 10 }}>No sessions yet.</p> : data.sessions.slice(0, 12).map((x) => (
          <div className="list-row" key={x.id}>
            <Activity size={16} />
            <span><strong>{app(x.app_id)?.name}</strong><small className="num">{dateTime(x.started_at!)} · {x.ended_at ? clock(x.ended_at - x.started_at!) : 'running'}</small></span>
            <span className="num" style={{ flex: 'none' }}>{rupees(x.charged_paise)}</span>
          </div>
        ))}
      </article>
    </div>
  )
}
