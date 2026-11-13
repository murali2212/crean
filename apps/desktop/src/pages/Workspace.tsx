import { Check, Gauge, Loader, LogOut, Maximize, Minimize, PanelLeft, Settings, WifiOff } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import brand from '../../../../brand/brand.json'
import icon from '../../../../brand/icon.png'
import { type CloudApp, type Session } from '../api'
import { FileBrowser } from '../FileBrowser'
import { Tick } from '../Shell'
import { useStore } from '../store'
import { Chip, clock, Empty, Menu, Modal, Mono, Progress, rupees } from '../ui'

type Connection = 'connecting' | 'connected' | 'reconnecting' | 'lost' | 'simulated'
const CONNECTION: Record<Connection, { label: string; tone: 'good' | 'warn' | 'bad' | 'neutral' }> = {
  connecting: { label: 'Connecting', tone: 'warn' },
  connected: { label: 'Connected', tone: 'good' },
  reconnecting: { label: 'Reconnecting', tone: 'warn' },
  lost: { label: 'Connection lost', tone: 'bad' },
  simulated: { label: 'Simulated session', tone: 'neutral' },
}
// The real order of the launch pipeline, matched to what the cloud machine reports.
const STAGES = ['Checking project requirements', 'Allocating computing resources', 'Preparing application environment', 'Preparing project files', 'Connecting workspace']
const STAGE_AT = { provisioning: 1, verifying: 2, preparing: 3, ready: 4 } as const
const ENDED: Record<string, string> = {
  user: 'You stopped the session.',
  balance: 'Your credits ran out, so the session was saved and stopped.',
  idle: 'There was no activity for 20 minutes, so the session was saved and stopped.',
  limit: 'Your monthly spending limit was reached, so the session was saved and stopped.',
  disconnected: 'The app was closed or offline for 5 minutes, so the session was saved and stopped.',
}

/** Where the live application appears. Pass a MediaStream once a streaming backend exists; nothing else has to change. */
function StreamViewport({ app, session, connection, stream, onRetry }: { app?: CloudApp; session: Session; connection: Connection; stream?: MediaStream; onRetry: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    if (video.current) video.current.srcObject = stream ?? null
  }, [stream])
  const at = session.step ? STAGE_AT[session.step] : 0

  return (
    <div className="viewport" tabIndex={0} aria-label={`${app?.name} stream`}>
      {stream && <video ref={video} autoPlay playsInline />}
      {!stream && session.state === 'starting' && (
        <div className="stage">
          <Mono name={app?.name ?? '?'} size={64} />
          <h2>Starting {app?.name}</h2>
          <ol>
            {STAGES.map((label, i) => (
              <li key={label} className={i < at ? 'done' : i === at ? 'now' : ''}>
                {i < at ? <Check size={14} /> : i === at ? <Loader size={14} className="spin" /> : <i />}
                {label}
              </li>
            ))}
          </ol>
          <Progress value={(at + 0.5) / STAGES.length} />
          <small>Starting up is free. Billing begins when the app is ready.</small>
        </div>
      )}
      {!stream && session.state === 'running' && (
        <div className="stage">
          <Mono name={app?.name ?? '?'} size={64} dim />
          <h2>{app?.name} will appear here</h2>
          <p>
            This area shows the live application, streamed from your cloud machine, with your keyboard and mouse passed through.
            Streaming is not connected in this build, so this session is simulated: the timer, cost and resource readings are test values.
          </p>
          <div className="ready-for">
            <span>Live video</span><span>Keyboard and mouse</span><span>Fullscreen</span><span>Reconnect and recovery</span>
          </div>
        </div>
      )}
      {(connection === 'reconnecting' || connection === 'lost') && (
        <div className="veil" role="status">
          {connection === 'reconnecting' ? <Loader size={22} className="spin" /> : <WifiOff size={22} />}
          <strong>{connection === 'reconnecting' ? 'Reconnecting…' : 'Connection lost'}</strong>
          <p>{connection === 'reconnecting' ? 'Your session is still running. Hold on while the link comes back.' : 'Your session keeps running for 5 minutes, then saves and stops by itself.'}</p>
          {connection === 'lost' && <button className="primary" onClick={onRetry}>Try again</button>}
        </div>
      )}
    </div>
  )
}

function Meter({ label, value, max, unit, percent }: { label: string; value: number; max?: number; unit?: string; percent?: boolean }) {
  const fraction = percent ? value / 100 : max ? value / max : 0
  return (
    <div className="meter-row">
      <span>{label}</span>
      <strong>{percent ? `${Math.round(value)}%` : `${value.toFixed(1)}${max ? ` / ${max}` : ''} ${unit ?? ''}`}</strong>
      <Progress value={fraction} tone={fraction > 0.9 ? 'bad' : fraction > 0.75 ? 'warn' : undefined} />
    </div>
  )
}

export function Workspace() {
  const { s, live, app, project, go, stopSession, open, refresh, offlineSince, net, toast } = useStore()
  const [files, setFiles] = useState(s.settings.ws_show_files)
  const [resources, setResources] = useState(s.settings.ws_show_resources)
  const [full, setFull] = useState(!!document.fullscreenElement)
  const [exiting, setExiting] = useState(false)
  const [preview, setPreview] = useState<Connection | null>(null)

  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])

  const leave = () => {
    if (document.fullscreenElement) document.exitFullscreen()
    go('home')
  }

  if (!live) {
    const last = s.session
    const a = last && app(last.app_id)
    return (
      <div className="ws-ended">
        <Empty
          icon={<Mono name={a?.name ?? brand.name} size={48} dim />}
          title={last ? `${a?.name} session ended` : 'No session is running'}
          action={
            <div className="actions">
              <button onClick={leave}>Back to Home</button>
              {last && a && <button className="primary" onClick={() => open(last.app_id, last.project_id ?? undefined)}>Open again</button>}
            </div>
          }
        >
          {last ? (
            <>
              {last.state !== 'failed' ? ENDED[last.stop_reason ?? ''] ?? 'The session has ended.'
                : last.started_at ? 'The cloud machine stopped unexpectedly. You pay only for the time it was confirmed running.'
                  : 'The cloud machine could not start. You were not charged for it.'}
              {last.started_at && last.ended_at && ` It ran for ${clock(last.ended_at - last.started_at)} and cost ${rupees(last.charged_paise)}.`}
            </>
          ) : 'Open an application or a project to start one.'}
        </Empty>
      </div>
    )
  }

  const a = app(live.app_id)
  const p = project(live.project_id)
  const running = live.state === 'running'
  const real: Connection = !running ? 'connecting' : offlineSince ? (Date.now() - offlineSince > 10000 ? 'lost' : 'reconnecting') : s.me.test_mode ? 'simulated' : 'connected'
  const connection = preview ?? real
  const m = live.metrics
  const exit = () => (s.settings.ws_confirm_exit ? setExiting(true) : (toast(`${a?.name} keeps running. Billing continues until you stop it.`), leave()))

  return (
    <div className="workspace">
      <header className="ws-bar">
        <button className="ws-logo" onClick={exit} title={`Back to ${brand.name}`}><img src={icon} alt={brand.name} height={26} /></button>
        <div className="ws-title">
          <strong>{p?.name ?? 'No project'}</strong>
          <small>{a?.name} {a?.version}</small>
        </div>
        <Chip tone={CONNECTION[connection].tone} title={preview ? 'Design preview of this connection state' : undefined}>
          {CONNECTION[connection].label}{preview && ' · preview'}
        </Chip>
        <span className="grow" />
        <div className="ws-figures" title={`Charged so far: ${rupees(live.charged_paise)} at ${rupees(live.rate_paise_per_hour)} per hour`}>
          <span>{running && live.started_at ? <Tick from={live.started_at} /> : '00:00'}</span>
          <strong>{rupees(live.charged_paise)}</strong>
          <small>{rupees(live.rate_paise_per_hour)}/h{s.me.test_mode && ' · test'}</small>
        </div>
        <button className={`icon${files ? ' on' : ''}`} aria-label="Project files" title="Project files" aria-pressed={files} onClick={() => setFiles(!files)}><PanelLeft size={17} /></button>
        <button className={`icon${resources ? ' on' : ''}`} aria-label="Resources" title="Resources" aria-pressed={resources} onClick={() => setResources(!resources)}><Gauge size={17} /></button>
        <button className="icon" aria-label={full ? 'Exit fullscreen' : 'Fullscreen'} title={full ? 'Exit fullscreen' : 'Fullscreen'} onClick={() => (full ? document.exitFullscreen() : document.documentElement.requestFullscreen())}>
          {full ? <Minimize size={17} /> : <Maximize size={17} />}
        </button>
        <Menu label="Workspace settings" icon={<Settings size={17} />} items={[
          { label: 'Workspace preferences', onClick: () => go('settings/workspace') },
          null,
          { label: 'Preview: Connected', onClick: () => setPreview('connected') },
          { label: 'Preview: Reconnecting', onClick: () => setPreview('reconnecting') },
          { label: 'Preview: Connection lost', onClick: () => setPreview('lost') },
          { label: 'Stop preview', onClick: () => setPreview(null) },
        ]} />
        <button onClick={exit}><LogOut size={15} /> Exit</button>
      </header>

      <div className="ws-body">
        {files && (
          <aside className="ws-files">
            <FileBrowser compact base={p?.folder ?? ''} rootLabel={p ? 'Project Files' : 'Cloud Drive'} key={p?.folder ?? ''} />
          </aside>
        )}
        <StreamViewport app={a} session={live} connection={connection} onRetry={() => { setPreview(null); refresh() }} />
        {resources && (
          <aside className="ws-resources">
            <header>
              <strong>Resources</strong>
              {m?.simulated && <Chip title="No real cloud machine is attached, so these readings are generated.">Simulated</Chip>}
            </header>
            {m ? (
              <>
                <p className="gpu">{m.gpu_model}</p>
                <Meter label="GPU" value={m.gpu_util} percent />
                <Meter label="VRAM" value={m.vram_used_gb} max={m.vram_total_gb} unit="GB" />
                <Meter label="CPU" value={m.cpu_util} percent />
                <Meter label="RAM" value={m.ram_used_gb} max={m.ram_total_gb} unit="GB" />
              </>
            ) : (
              <p className="hint">Readings appear once the machine is ready.</p>
            )}
            <h4 className="label">Network</h4>
            <dl className="facts tight">
              <dt>Ping</dt><dd>{net.ping === null ? '—' : `${Math.round(net.ping)} ms`}</dd>
              <dt>Speed</dt><dd>{net.mbps === null ? '—' : `${net.mbps >= 100 ? Math.round(net.mbps) : net.mbps.toFixed(1)} Mbps`}</dd>
            </dl>
            <p className="hint">Measured to the server, not yet to the cloud machine.</p>
            <h4 className="label">Session</h4>
            <dl className="facts tight">
              <dt>Duration</dt><dd>{running && live.started_at ? <Tick from={live.started_at} /> : 'Starting'}</dd>
              <dt>Cost so far</dt><dd>{rupees(live.charged_paise)}</dd>
              <dt>Rate</dt><dd>{rupees(live.rate_paise_per_hour)} / hour</dd>
              <dt>Credits left</dt><dd>about {live.minutes_left} min</dd>
            </dl>
          </aside>
        )}
      </div>

      <div className="ws-small">
        <Empty icon={<Mono name={a?.name ?? '?'} size={44} />} title="The workspace needs a wider window" action={<button className="primary" onClick={stopSession}>Save and stop</button>}>
          {a?.name} is {running ? 'running' : 'starting'}. Widen this window to at least 900 pixels to work in it.
        </Empty>
      </div>

      {exiting && (
        <Modal title={`Leave ${a?.name}?`} onClose={() => setExiting(false)}
          footer={
            <>
              <button onClick={() => setExiting(false)}>Cancel</button>
              <button onClick={() => { setExiting(false); leave() }}>Keep running</button>
              <button className="primary" onClick={async () => { setExiting(false); await stopSession(); leave() }}>Save and stop</button>
            </>
          }>
          <p><strong>Save and stop</strong> ends the session and stops billing.</p>
          <p><strong>Keep running</strong> returns you to {brand.name} while {a?.name} stays open in the cloud at {rupees(live.rate_paise_per_hour)} per hour. It still stops by itself after 20 idle minutes or when credits run out.</p>
        </Modal>
      )}
    </div>
  )
}
