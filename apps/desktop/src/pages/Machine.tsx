import { Cpu, ExternalLink, HardDrive, Play, RefreshCw, Square, Wifi } from 'lucide-react'
import { useEffect, useState } from 'react'
import { type Metrics, pingMs, type Session, uploadMbps, downloadMbps } from '../api'
import { Tick } from '../Shell'
import { useStore } from '../store'
import { ago, bytes, Chip, clock, Empty, Mono, Progress, rupees, Thumb } from '../ui'
import { AppTile } from './Home'

export const ENDED: Record<string, string> = {
  user: 'You stopped the session.',
  balance: 'Your credits ran out, so the session was saved and stopped.',
  idle: 'There was no activity for 20 minutes, so the session was saved and stopped.',
  limit: 'Your monthly spending limit was reached, so the session was saved and stopped.',
  disconnected: 'Cura was closed or offline for 5 minutes, so the session was saved and stopped.',
}
const STEP = { provisioning: 'Finding a cloud machine', verifying: 'Checking the machine', preparing: 'Starting the app', ready: 'Opening its window' } as const

export function endedText(s: Session) {
  if (s.state !== 'failed') return ENDED[s.stop_reason ?? ''] ?? 'The session has ended.'
  return s.started_at ? 'The cloud machine stopped unexpectedly. You pay only for the time it was confirmed running.' : 'The cloud machine could not start. You were not charged for it.'
}

/** Connection state as the user should read it. "Simulated" until a real stream exists. */
export function useConnection(): { label: string; tone: 'good' | 'warn' | 'bad' | 'neutral' } {
  const { s, live, offlineSince } = useStore()
  if (offlineSince) return Date.now() - offlineSince > 10000 ? { label: 'Connection lost', tone: 'bad' } : { label: 'Reconnecting', tone: 'warn' }
  if (!live) return { label: 'Online', tone: 'good' }
  if (live.state === 'starting') return { label: 'Connecting', tone: 'warn' }
  return s.me.test_mode ? { label: 'Simulated session', tone: 'neutral' } : { label: 'Connected', tone: 'good' }
}

export function Meter({ label, value, max, unit, percent }: { label: string; value: number; max?: number; unit?: string; percent?: boolean }) {
  const fraction = percent ? value / 100 : max ? value / max : 0
  return (
    <div className="meter-row">
      <span>{label}</span>
      <strong>{percent ? `${Math.round(value)}%` : `${value.toFixed(1)}${max ? ` / ${max}` : ''} ${unit ?? ''}`}</strong>
      <Progress value={fraction} tone={fraction > 0.9 ? 'bad' : fraction > 0.75 ? 'warn' : undefined} />
    </div>
  )
}

/** The live session: duration, rate, cost, credits. Used on Overview and Usage & Billing. */
export function LiveCost() {
  const { live, app } = useStore()
  if (!live || live.state !== 'running' || !live.started_at) return null
  return (
    <div className="card figures">
      <span><small>{app(live.app_id)?.name} running</small><strong className="num"><Tick from={live.started_at} /></strong></span>
      <span><small>Hourly price</small><strong className="num">{rupees(live.rate_paise_per_hour)}</strong></span>
      <span><small>Cost so far</small><strong className="num">{rupees(live.charged_paise)}</strong></span>
      <span><small>Credits left</small><strong className="num">about {live.minutes_left} min</strong></span>
    </div>
  )
}

function RunningApp({ live }: { live: Session }) {
  const { s, app, project, stopSession, confirm } = useStore()
  const a = app(live.app_id)
  const conn = useConnection()
  const running = live.state === 'running'
  const close = async () => {
    if (await confirm({ title: `Close ${a?.name}?`, body: 'Its work is saved, the cloud machine stops, and billing ends.', action: 'Save and stop' })) stopSession()
  }
  return (
    <article className="card running">
      <Mono name={a?.name ?? '?'} size={48} />
      <div className="grow">
        <h2>{a?.name}{live.project_id && <small> · {project(live.project_id)?.name ?? 'Deleted project'}</small>}</h2>
        <p>
          <Chip tone={running ? 'live' : 'warn'}>{running ? 'Running' : STEP[live.step ?? 'provisioning']}</Chip>
          <Chip tone={conn.tone}>{conn.label}</Chip>
          {live.metrics && <span className="hint-inline">{live.metrics.gpu_model} · India</span>}
        </p>
      </div>
      <div className="actions" style={{ margin: 0 }}>
        {window.desktop && running && <button onClick={() => window.desktop!.showAppWindow()}><ExternalLink size={14} /> Show window</button>}
        <button onClick={close}><Square size={13} /> Close</button>
      </div>
      {s.me.test_mode && running && <p className="hint full">Test mode: the cloud machine is simulated. In the desktop app, {a?.name} has its own window; streaming the real app into it comes with the cloud provider setup.</p>}
    </article>
  )
}

export function Overview() {
  const { s, go, open, live, app } = useStore()
  const recent = s.projects[0]
  const last = s.session
  const justEnded = last && !live && last.ended_at && Date.now() / 1000 - last.ended_at < 180 ? last : null
  const hour = new Date().getHours()

  return (
    <>
      <header className="hello">
        <h1>Good {hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}, {s.me.name}</h1>
        <p>{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      </header>

      {justEnded && <p className="banner">{app(justEnded.app_id)?.name}: {endedText(justEnded)}{justEnded.charged_paise > 0 && ` It cost ${rupees(justEnded.charged_paise)}.`}</p>}

      <div className="row-head" style={{ marginTop: 0 }}><h2>Running applications</h2></div>
      {live ? (
        <>
          <RunningApp live={live} />
          <LiveCost />
        </>
      ) : (
        <>
          <div className="card"><Empty title="No cloud machine is running">Launch an app and it opens in its own window, running on a cloud GPU. Cura keeps working in the background.</Empty></div>
          <div className="grid apps" style={{ marginTop: 14 }}>
            {s.apps.filter((a) => a.status === 'available').map((a) => <AppTile key={a.id} app={a} />)}
          </div>
        </>
      )}

      {recent && (
        <>
          <div className="row-head"><h2>Continue working</h2></div>
          <article className="card continue">
            <Thumb project={recent} app={app(recent.app_id)} />
            <div>
              <h2>{recent.name}</h2>
              <p>{app(recent.app_id)?.name} · {recent.last_opened_at ? `opened ${ago(recent.last_opened_at).toLowerCase()}` : `created ${ago(recent.created_at).toLowerCase()}`}</p>
              <div className="actions">
                <button className="primary" onClick={() => open(recent.app_id, recent.id)}><Play size={14} /> Launch</button>
                <button className="ghost" onClick={() => go(`projects/${recent.id}`)}>Files</button>
              </div>
            </div>
          </article>
        </>
      )}
    </>
  )
}

export function Resources() {
  const { s, live } = useStore()
  const m: Metrics | null = live?.metrics ?? null
  const { used_bytes, quota_bytes } = s.storage
  return (
    <>
      <h1>Resources</h1>
      {m ? (
        <p className="lead">The cloud machine running {useStore().app(live!.app_id)?.name}. {m.simulated && <Chip>Simulated readings</Chip>}</p>
      ) : (
        <p className="lead">Readings appear while a cloud app is running.</p>
      )}
      <div className="grid two-col">
        <div className="card">
          <span className="label">GPU</span>
          {m ? (
            <>
              <h3>{m.gpu_model}</h3>
              <Meter label="Utilisation" value={m.gpu_util} percent />
              <Meter label="VRAM" value={m.vram_used_gb} max={m.vram_total_gb} unit="GB" />
              <div className="meter-row"><span>Temperature</span><strong>{Math.round(m.gpu_temp_c)} °C</strong></div>
            </>
          ) : <Empty icon={<Cpu size={20} />} title="No machine running" />}
        </div>
        <div className="card">
          <span className="label">CPU</span>
          {m ? (
            <>
              <h3>{m.cpu_model}</h3>
              <div className="meter-row"><span>Cores</span><strong>{m.cpu_cores}</strong></div>
              <Meter label="Utilisation" value={m.cpu_util} percent />
            </>
          ) : <Empty icon={<Cpu size={20} />} title="No machine running" />}
        </div>
        <div className="card">
          <span className="label">Memory</span>
          {m ? <Meter label="RAM" value={m.ram_used_gb} max={m.ram_total_gb} unit="GB" /> : <Empty title="No machine running" />}
        </div>
        <div className="card">
          <span className="label">Cloud storage</span>
          <h3 className="num">{bytes(used_bytes)} of {bytes(quota_bytes)}</h3>
          <Progress value={used_bytes / quota_bytes} />
          <p className="hint">{bytes(Math.max(0, quota_bytes - used_bytes))} free</p>
        </div>
      </div>
    </>
  )
}

export function Network() {
  const { net } = useStore()
  const conn = useConnection()
  const [test, setTest] = useState<{ ping: number | null; down: number | null; up: number | null; at: number } | null>(null)
  const [busy, setBusy] = useState(false)
  async function run() {
    setBusy(true)
    const safe = (p: Promise<number>) => p.then((v) => v, () => null)
    const ping = await safe(pingMs())
    const down = await safe(downloadMbps(2_000_000))
    const up = await safe(uploadMbps())
    setTest({ ping, down, up, at: Date.now() / 1000 })
    setBusy(false)
  }
  useEffect(() => {
    run()
  }, [])
  const mbps = (v: number | null) => (v === null ? '—' : `${v >= 100 ? Math.round(v) : v.toFixed(1)} Mbps`)
  const ping = test?.ping ?? net.ping
  return (
    <>
      <div className="row-head" style={{ marginTop: 0 }}>
        <h1 style={{ margin: 0 }}>Network</h1>
        <button onClick={run} disabled={busy}><RefreshCw size={14} className={busy ? 'spin' : ''} /> {busy ? 'Testing…' : 'Test again'}</button>
      </div>
      <p className="lead">Measured from this PC to the Cura server. Measuring straight to the cloud machine starts when real streaming is connected.</p>
      <div className="card">
        <div className="row-setting"><span><strong>Status</strong></span><Chip tone={conn.tone}>{conn.label}</Chip></div>
        <div className="row-setting"><span><strong>Ping</strong><small>Time for a message to go and come back. Under 40 ms feels local.</small></span><strong className="num">{ping === null ? '—' : `${Math.round(ping)} ms`}</strong></div>
        <div className="row-setting"><span><strong>Download</strong></span><strong className="num">{mbps(test?.down ?? net.mbps)}</strong></div>
        <div className="row-setting"><span><strong>Upload</strong></span><strong className="num">{mbps(test?.up ?? null)}</strong></div>
        <div className="row-setting"><span><strong>Streaming quality</strong><small>Frame rate and dropped frames need our own stream client, planned for the beta.</small></span><span className="hint-inline">Not measured yet</span></div>
      </div>
      {test && <p className="hint"><Wifi size={12} /> Last tested {clock(Date.now() / 1000 - test.at)} ago. A stable 15 to 20 Mbps is needed for smooth apps.</p>}
    </>
  )
}

export function StorageSummary() {
  const { s } = useStore()
  return (
    <span className="hint-inline"><HardDrive size={13} /> {bytes(s.storage.used_bytes)} of {bytes(s.storage.quota_bytes)}</span>
  )
}
