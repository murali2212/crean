import { Activity as ActivityIcon, Play, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { type Activity, api, type CloudApp } from '../api'
import { useStore } from '../store'
import { ago, Chip, describe, Empty, Mono, rupees, Thumb } from '../ui'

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

/** One app: what it is, what it costs, one button. */
export function AppTile({ app }: { app: CloudApp }) {
  const { open, live } = useStore()
  const [busy, setBusy] = useState(false)
  const running = live?.app_id === app.id
  async function launch() {
    setBusy(true)
    await open(app.id, running ? live?.project_id ?? undefined : undefined)
    setBusy(false)
  }
  return (
    <article className="card app">
      <Mono name={app.name} />
      <div>
        <h3>{app.name}</h3>
        <p>{app.description}</p>
      </div>
      <footer>
        <span className="num">{rupees(app.rate_paise_per_hour ?? 0)}<small> / hour</small></span>
        <button className="primary" disabled={busy} onClick={launch}>
          <Play size={14} /> {running ? 'Return' : busy ? 'Opening…' : 'Open'}
        </button>
      </footer>
    </article>
  )
}

export function Home() {
  const { s, go, open, live, app } = useStore()
  const hour = new Date().getHours()
  const recent = s.projects[0]
  const recentApp = recent && app(recent.app_id)
  const isOpen = recent && live?.project_id === recent.id

  return (
    <>
      <header className="hello">
        <h1>Good {hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}, {s.me.name}</h1>
        <p>{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      </header>

      {recent ? (
        <article className="card continue">
          <Thumb project={recent} app={recentApp} />
          <div>
            {isOpen ? <Chip tone="live">Open now</Chip> : <span className="label">Continue working</span>}
            <h2>{recent.name}</h2>
            <p>{recentApp?.name} · {recent.last_opened_at ? `opened ${ago(recent.last_opened_at).toLowerCase()}` : `created ${ago(recent.created_at).toLowerCase()}`}</p>
            <div className="actions">
              <button className="primary" onClick={() => open(recent.app_id, recent.id)}><Play size={14} /> {isOpen ? 'Return to workspace' : 'Open project'}</button>
              <button className="ghost" onClick={() => go(`projects/${recent.id}`)}>Files</button>
            </div>
          </div>
        </article>
      ) : (
        <div className="card">
          <Empty icon={<Plus size={20} />} title="Start with a project" action={<button className="primary" onClick={() => go('projects/new')}>New project</button>}>
            A project keeps your files and your app together, so it reopens in one click.
          </Empty>
        </div>
      )}

      <div className="row-head">
        <h2>Open an app</h2>
        <button className="ghost" onClick={() => go('apps')}>All apps</button>
      </div>
      <div className="grid apps">
        {s.apps.filter((a) => a.status === 'available').map((a) => <AppTile key={a.id} app={a} />)}
      </div>
    </>
  )
}

export function Applications() {
  const { s } = useStore()
  const later = s.apps.filter((a) => a.status !== 'available')
  return (
    <>
      <h1>Apps</h1>
      <p className="lead">Each app runs on a cloud GPU sized for it. You pay by the minute, only while it is open.</p>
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
