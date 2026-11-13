import { Activity as ActivityIcon, HardDrive, Layers, LayoutGrid, Monitor, Play, Plus, Wallet } from 'lucide-react'
import { useEffect, useState } from 'react'
import { type Activity, api, type CloudApp } from '../api'
import { Tick } from '../Shell'
import { useStore } from '../store'
import { ago, bytes, Chip, describe, Empty, Mono, Progress, rupees, Thumb } from '../ui'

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

export function AppCard({ app, compact }: { app: CloudApp; compact?: boolean }) {
  const { open, live } = useStore()
  const [busy, setBusy] = useState(false)
  const running = live?.app_id === app.id
  async function launch() {
    setBusy(true)
    await open(app.id, running ? live?.project_id ?? undefined : undefined)
    setBusy(false)
  }
  return (
    <article className={`card app-card${app.status === 'available' ? '' : ' muted'}`}>
      <header>
        <Mono name={app.name} dim={app.status !== 'available'} />
        {app.status === 'available' ? <Chip tone={running ? 'live' : 'good'}>{running ? 'Running' : 'Cloud'}</Chip> : <Chip>{app.status === 'soon' ? 'Coming soon' : 'Planned'}</Chip>}
      </header>
      <h3>{app.name}</h3>
      {!compact && <p>{app.description}</p>}
      <dl>
        {app.version && <><dt>Version</dt><dd>{app.version}</dd></>}
        {!compact && app.requires && <><dt>Runs on</dt><dd>{app.requires}</dd></>}
        {app.rate_paise_per_hour && <><dt>Price</dt><dd>{rupees(app.rate_paise_per_hour)} / hour</dd></>}
      </dl>
      {app.status === 'available' && (
        <button className="primary" disabled={busy} onClick={launch}>
          <Play size={14} /> {running ? 'Return to workspace' : busy ? 'Opening…' : 'Open'}
        </button>
      )}
    </article>
  )
}

export function Home() {
  const { s, go, open, live, app, project } = useStore()
  const hour = new Date().getHours()
  const recent = s.projects[0]
  const recentApp = recent && app(recent.app_id)
  const activeRenders = s.renders.filter((r) => r.state === 'preparing' || r.state === 'rendering' || r.state === 'queued')

  return (
    <>
      <section className="hello">
        <h2>Good {hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}, {s.me.name}</h2>
        <p>{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      </section>

      <h4 className="label">Continue working</h4>
      {recent ? (
        <article className="card continue">
          <Thumb project={recent} app={recentApp} />
          <div>
            <Chip tone={live?.project_id === recent.id ? 'live' : 'neutral'}>{live?.project_id === recent.id ? 'Open now' : 'Ready'}</Chip>
            <h3>{recent.name}</h3>
            <p>{recentApp?.name} {recentApp?.version} · {bytes(recent.size_bytes)} · {recent.last_opened_at ? `opened ${ago(recent.last_opened_at).toLowerCase()}` : `created ${ago(recent.created_at).toLowerCase()}`}</p>
            <div className="actions">
              <button className="primary" onClick={() => open(recent.app_id, recent.id)}><Play size={14} /> Open project</button>
              <button onClick={() => go(`projects/${recent.id}`)}>Details</button>
            </div>
          </div>
        </article>
      ) : (
        <Empty icon={<Plus size={20} />} title="No projects yet" action={<button className="primary" onClick={() => go('projects/new')}>Create a project</button>}>
          A project keeps your files, application and renders together, so you can reopen it in one click.
        </Empty>
      )}

      <div className="split-head">
        <h4 className="label">Quick launch</h4>
        <button className="ghost" onClick={() => go('apps')}><LayoutGrid size={14} /> All applications</button>
      </div>
      <div className="grid apps">
        {['blender', 'unreal', 'resolve'].map((id) => app(id)).filter((a) => a !== undefined).map((a) => <AppCard key={a.id} app={a} compact />)}
      </div>

      <h4 className="label">Overview</h4>
      <div className="grid stats">
        <button className="card stat" onClick={() => go('drive')}>
          <HardDrive size={16} />
          <strong>{bytes(s.storage.used_bytes)}</strong>
          <small>of {bytes(s.storage.quota_bytes)} cloud storage</small>
          <Progress value={s.storage.used_bytes / s.storage.quota_bytes} />
        </button>
        <button className="card stat" onClick={() => go('billing')}>
          <Wallet size={16} />
          <strong>{rupees(s.me.balance_paise)}</strong>
          <small>credits · {rupees(s.me.month_usage_paise)} used this month</small>
        </button>
        <button className="card stat" onClick={() => go(live ? 'workspace' : 'apps')}>
          <Monitor size={16} />
          <strong>{live ? app(live.app_id)?.name : 'None'}</strong>
          <small>{live ? (live.state === 'running' && live.started_at ? <>running <Tick from={live.started_at} />{live.project_id && ` · ${project(live.project_id)?.name}`}</> : 'starting…') : 'active cloud session'}</small>
        </button>
        <button className="card stat" onClick={() => go('renders')}>
          <Layers size={16} />
          <strong>{activeRenders.length}</strong>
          <small>render {activeRenders.length === 1 ? 'job' : 'jobs'} in the queue</small>
        </button>
      </div>

      <h4 className="label">Recent activity</h4>
      <div className="card flush"><ActivityList /></div>
    </>
  )
}

export function Applications() {
  const { s, route, go } = useStore()
  const category = route[1] ?? 'All'
  const shown = s.apps.filter((a) => category === 'All' || a.category === category)
  return (
    <>
      <p className="lead">Open an application and it runs on a cloud GPU sized for it. There is nothing to set up, and you pay only while it is open.</p>
      <div className="tabs" role="tablist">
        {['All', ...s.categories].map((c) => (
          <button key={c} role="tab" aria-selected={c === category} className={c === category ? 'on' : ''} onClick={() => go(c === 'All' ? 'apps' : `apps/${encodeURIComponent(c)}`)}>{c}</button>
        ))}
      </div>
      {shown.length === 0 ? (
        <Empty icon={<LayoutGrid size={20} />} title="Your own applications">Installing your own applications onto a personal cloud disk is planned for a later release. Today the catalogue holds the built-in applications.</Empty>
      ) : (
        <div className="grid apps">{shown.map((a) => <AppCard key={a.id} app={a} />)}</div>
      )}
    </>
  )
}
