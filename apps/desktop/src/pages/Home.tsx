import { Activity as ActivityIcon, ExternalLink, Play, Square } from 'lucide-react'
import { useEffect, useState } from 'react'
import { type Activity, api, type CloudApp } from '../api'
import { useStore } from '../store'
import { ago, Chip, describe, Empty, Mono, rupees } from '../ui'

export function ActivityList({ projectId, limit = 8 }: { projectId?: string; limit?: number }) {
  const { s } = useStore()
  const [items, setItems] = useState<Activity[] | null>(null)
  const version = s.renders.length + s.projects.length + (s.session?.state ?? '') + s.storage.used_bytes + s.me.balance_paise
  useEffect(() => {
    api<Activity[]>(`/activity${projectId ? `?project_id=${projectId}` : ''}`).then((a) => setItems(a.slice(0, limit)), () => setItems([]))
  }, [projectId, limit, version])
  if (items === null) return <div className="skeleton" style={{ height: 120 }} />
  if (items.length === 0) return <Empty icon={<ActivityIcon size={20} />} title="No activity yet">Sessions, uploads and renders will be listed here.</Empty>
  return (
    <ul className="activity">
      {items.map((a) => (
        <li key={a.id}>
          <span>{describe(a, s.apps)}</span>
          <small>{ago(a.at)}</small>
        </li>
      ))}
    </ul>
  )
}

/** One app: what it is, what it costs, whether it is running, and Launch or Close. */
export function AppTile({ app }: { app: CloudApp }) {
  const { open, live, stopSession, confirm } = useStore()
  const [busy, setBusy] = useState(false)
  const mine = live?.app_id === app.id ? live : null
  async function launch() {
    setBusy(true)
    await open(app.id)
    setBusy(false)
  }
  async function close() {
    if (await confirm({ title: `Close ${app.name}?`, body: 'Its work is saved, the cloud machine stops, and billing ends.', action: 'Save and stop' })) {
      setBusy(true)
      await stopSession()
      setBusy(false)
    }
  }
  return (
    <article className="card app">
      <header className="app-head">
        <Mono name={app.name} />
        {mine && <Chip tone={mine.state === 'running' ? 'live' : 'warn'}>{mine.state === 'running' ? 'Running' : 'Starting'}</Chip>}
      </header>
      <div>
        <h3>{app.name}</h3>
        <p>{app.description}</p>
      </div>
      <footer>
        <span className="num">{rupees(app.rate_paise_per_hour ?? 0)}<small> / hour</small></span>
        {mine ? (
          <span className="actions" style={{ margin: 0 }}>
            {window.desktop && mine.state === 'running' && <button className="icon" title="Show window" aria-label={`Show ${app.name} window`} onClick={() => window.desktop!.showAppWindow()}><ExternalLink size={15} /></button>}
            <button disabled={busy} onClick={close}><Square size={13} /> Close</button>
          </span>
        ) : (
          <button className="primary" disabled={busy} onClick={launch}><Play size={14} /> {busy ? 'Starting…' : 'Launch'}</button>
        )}
      </footer>
    </article>
  )
}

export function Applications() {
  const { s } = useStore()
  const later = s.apps.filter((a) => a.status !== 'available')
  return (
    <>
      <h1>Applications</h1>
      <p className="lead">Each app runs on a cloud GPU and opens in its own window, like any app on your PC. You pay by the minute, only while it is open.</p>
      <div className="grid apps">
        {s.apps.filter((a) => a.status === 'available').map((a) => <AppTile key={a.id} app={a} />)}
      </div>
      <div className="row-head"><h2>Coming later</h2></div>
      <div className="later">
        {later.map((a) => <Chip key={a.id}>{a.name}{a.status === 'soon' && ' · soon'}</Chip>)}
      </div>
    </>
  )
}
