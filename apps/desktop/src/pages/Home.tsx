import { Activity as ActivityIcon, LayoutGrid, Plus, Upload } from 'lucide-react'
import { useEffect, useState } from 'react'
import { type Activity, api, type CloudApp } from '../api'
import { Tick } from '../Shell'
import { useStore } from '../store'
import { ago, AppIcon, Bar, bytes, Chip, describe, EmptyState, PillGo, rupees, rupeesShort, runway, Skeleton, Tabs, Thumb } from '../ui'

export function useActivity(projectId?: string, limit = 8) {
  const { s } = useStore()
  const [items, setItems] = useState<Activity[] | null>(null)
  const version = s.renders.length + s.projects.length + (s.session?.state ?? '') + s.storage.used_bytes + s.me.balance_paise
  useEffect(() => {
    api<Activity[]>(`/activity${projectId ? `?project_id=${projectId}` : ''}`).then((a) => setItems(a.slice(0, limit)), () => setItems([]))
  }, [projectId, limit, version])
  return items
}

export function Timeline({ projectId, limit = 30 }: { projectId?: string; limit?: number }) {
  const { s } = useStore()
  const items = useActivity(projectId, limit)
  if (items === null) return <Skeleton height={120} />
  if (items.length === 0) return <EmptyState icon={<ActivityIcon size={22} />} title="No activity yet">Sessions, uploads and renders are listed here as they happen.</EmptyState>
  return (
    <ul className="timeline">
      {items.map((a) => (
        <li key={a.id}><span>{describe(a, s.apps)}</span><small className="num">{ago(a.at)}</small></li>
      ))}
    </ul>
  )
}

const STATUS_CHIP = (app: CloudApp, running: boolean) =>
  running ? <Chip tone="live">Running</Chip>
    : app.status === 'available' ? <Chip tone="ok" dot={false}>Available</Chip>
      : <Chip tone="dashed">{app.status === 'soon' ? 'Coming soon' : 'Planned'}</Chip>

export function Home() {
  const { s, go, open, live, app, project, showApp, openControlCenter, addCredits } = useStore()
  const recent = s.projects[0]
  const recentApp = recent && app(recent.app_id)
  const isOpen = !!recent && live?.project_id === recent.id
  const now = new Date()
  const hour = now.getHours()
  const rendering = s.renders.filter((r) => r.state === 'rendering' || r.state === 'preparing')
  const queued = s.renders.filter((r) => r.state === 'queued')
  const first = rendering[0]
  const activity = useActivity(undefined, 4)
  const blender = app('blender')
  const low = s.settings.low_balance_paise !== null && s.me.balance_paise < s.settings.low_balance_paise

  return (
    <>
      {low && (
        <div className="banner ember rise">
          <span><strong className="num">{rupees(s.me.balance_paise)}</strong> left · about {runway(s.me.balance_paise, blender?.rate_paise_per_hour)} of Blender. Sessions save and stop by themselves at ₹0. Your wallet never goes below zero.</span>
          <button className="primary small" onClick={() => addCredits()}>Add credits</button>
        </div>
      )}
      <div className="row wrap" style={{ alignItems: 'flex-end', marginBottom: 6 }}>
        <div className="greeting">
          <h1>Good {hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}, {s.me.name}</h1>
          <span>· {now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
        </div>
        <span className="grow" />
        <div className="row" style={{ marginBottom: 18 }}>
          <button onClick={() => go('projects/new')}><Plus size={16} /> New project</button>
          <button onClick={() => go('drive')}><Upload size={16} /> Upload files</button>
        </div>
      </div>

      <div className="home">
        <div className="grid" style={{ alignContent: 'start' }}>
          {recent ? (
            <article className="card continue rise">
              <Thumb project={recent}>{isOpen ? <Chip tone="live">Open now</Chip> : <Chip tone="ok">Ready</Chip>}</Thumb>
              <div>
                <span className="label">Continue working</span>
                <h2>{recent.name}</h2>
                <div className="row wrap" style={{ gap: 8 }}>
                  <Chip>{recentApp?.name} {recentApp?.version}</Chip>
                  <Chip>{bytes(recent.size_bytes)}</Chip>
                  <Chip>{recent.last_opened_at ? `Opened ${ago(recent.last_opened_at).toLowerCase()}` : `Created ${ago(recent.created_at).toLowerCase()}`}</Chip>
                </div>
                {isOpen && <p className="muted" style={{ marginTop: 12 }}>Running in the cloud right now. Its files are mounted from Cloud Drive and saved there as you work.</p>}
                <div className="actions">
                  {isOpen ? <PillGo onClick={showApp}>Show {recentApp?.name} window</PillGo> : <PillGo onClick={() => open(recent.app_id, recent.id)}>Open project</PillGo>}
                  <button onClick={() => go(`projects/${recent.id}`)}>Details</button>
                </div>
              </div>
            </article>
          ) : (
            <article className="card rise">
              <EmptyState icon={<Plus size={24} />} title="No projects yet" action={<button className="primary" onClick={() => go('projects/new')}>Create a project</button>}>
                A project keeps your files, app and renders together, so it reopens in one click.
              </EmptyState>
            </article>
          )}

          <div>
            <div className="section-head" style={{ marginTop: 6 }}>
              <h2>Quick launch</h2>
              <button className="ghost" onClick={() => go('apps')}><LayoutGrid size={16} /> All applications</button>
            </div>
            <div className="quick">
              {['blender', 'resolve', 'unreal'].map((id) => app(id)).filter((a) => a !== undefined).map((a, i) => (
                <button key={a.id} className="quick-app card glass rise" style={{ animationDelay: `${i * 60}ms` }} disabled={a.status !== 'available'}
                  onClick={() => (live?.app_id === a.id ? showApp() : open(a.id))} aria-label={a.status === 'available' ? `Open ${a.name}` : `${a.name}, coming soon`}>
                  <AppIcon app={a} size={46} />
                  <span className="grow"><strong>{a.name}</strong><small className="num">{a.rate_paise_per_hour ? `${rupeesShort(a.rate_paise_per_hour)}/h` : ''}</small></span>
                  {STATUS_CHIP(a, live?.app_id === a.id)}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid" style={{ alignContent: 'start' }}>
          <div className="tiles">
            <button className="card glass tile rise" onClick={() => go('drive')}>
              <span className="label">Cloud storage</span>
              <strong>{bytes(s.storage.used_bytes)}</strong>
              <small>of {bytes(s.storage.quota_bytes)} · {s.projects.length} {s.projects.length === 1 ? 'project' : 'projects'}</small>
              <Bar value={Math.max(s.storage.used_bytes / s.storage.quota_bytes, 0.02)} label="Storage used" />
            </button>
            <button className="card glass tile rise" style={{ animationDelay: '60ms' }} onClick={() => go('billing')}>
              <span className="label">Credits</span>
              <strong>{rupees(s.me.balance_paise)}</strong>
              <small>{rupees(s.me.month_usage_paise)} spent in {now.toLocaleDateString('en-IN', { month: 'long' })}</small>
              <small className="num" style={{ display: 'block', marginTop: 8 }}>≈ {runway(s.me.balance_paise, blender?.rate_paise_per_hour)} of Blender</small>
            </button>
            <button className="card tile dark rise" style={{ animationDelay: '120ms' }} onClick={() => (live ? openControlCenter() : go('apps'))}>
              {live && <div className="ember-glow" />}
              <span className="label" style={{ position: 'relative' }}>Active session</span>
              {live ? (
                <span style={{ position: 'relative', display: 'block' }}>
                  <strong className="num">{live.state === 'running' && live.started_at ? <Tick from={live.started_at} /> : 'Starting'}</strong>
                  <small>{app(live.app_id)?.name}{live.project_id ? ` · ${project(live.project_id)?.name ?? ''}` : ''}</small>
                  <small className="num" style={{ display: 'block', marginTop: 8, color: '#ff9a5c' }}>{rupees(live.charged_paise)} so far · {rupeesShort(live.rate_paise_per_hour)}/h</small>
                </span>
              ) : (
                <><strong>None</strong><small>Open an app to start one</small></>
              )}
            </button>
            <button className="card glass tile rise" style={{ animationDelay: '180ms' }} onClick={() => go('renders')}>
              <span className="label">Render queue</span>
              <strong>{rendering.length + queued.length} {rendering.length + queued.length === 1 ? 'job' : 'jobs'}</strong>
              <small>{rendering.length} rendering · {queued.length} queued</small>
              {first && <Bar value={first.frames_done / first.frames_total} striped label={`${first.name} progress`} />}
            </button>
          </div>

          <article className="card glass rise" style={{ animationDelay: '240ms' }}>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}><h2>Recent activity</h2><span className="label">Latest</span></div>
            {activity === null ? <Skeleton height={100} /> : activity.length === 0 ? <p className="muted">Nothing yet. Sessions, uploads and renders show up here.</p> : (
              <ul className="activity">
                {activity.map((a) => (
                  <li key={a.id}><i className="tick" /><span>{describe(a, s.apps)}</span><small className="num">{ago(a.at)}</small></li>
                ))}
              </ul>
            )}
          </article>
        </div>
      </div>
    </>
  )
}

const CATEGORIES = ['All', '3D Design', 'Game Development', 'Video Production', 'Visual Effects', 'Graphic Design', 'Custom Applications'] as const
type Category = (typeof CATEGORIES)[number]

export function AppCard({ app, index = 0 }: { app: CloudApp; index?: number }) {
  const { open, live, showApp, stopSession, confirm } = useStore()
  const [busy, setBusy] = useState(false)
  const running = live?.app_id === app.id
  async function launch() {
    setBusy(true)
    await open(app.id)
    setBusy(false)
  }
  async function close() {
    if (await confirm({ title: `Close ${app.name}?`, body: 'Your work is saved first, then the cloud machine stops and billing ends.', action: 'Save and stop' })) stopSession()
  }
  return (
    <article className={`card glass app-card rise${app.status === 'available' ? '' : ' muted'}`} style={{ animationDelay: `${index * 60}ms` }}>
      <header><AppIcon app={app} size={56} />{STATUS_CHIP(app, running)}</header>
      <div>
        <h2>{app.name}</h2>
        <p>{app.description}</p>
      </div>
      {app.version && (
        <dl>
          <dt>Version</dt><dt>Runs on</dt><dt>Price</dt>
          <dd>{app.version}</dd><dd>{app.requires ?? '—'}</dd><dd>{app.rate_paise_per_hour ? `₹${app.rate_paise_per_hour / 100}/h` : '—'}</dd>
        </dl>
      )}
      {app.status === 'available' && (
        <footer>
          {running ? (
            <>
              <PillGo small onClick={showApp}>Show {app.name} window</PillGo>
              <button onClick={close}>Close</button>
            </>
          ) : (
            <button className="primary grow" disabled={busy} onClick={launch}>{busy ? 'Starting…' : `Open ${app.name}`}</button>
          )}
        </footer>
      )}
    </article>
  )
}

export function Applications() {
  const { s, route, go } = useStore()
  const category = (CATEGORIES as readonly string[]).includes(route[1]) ? (route[1] as Category) : 'All'
  const shown = s.apps.filter((a) => category === 'All' || a.category === category)
  return (
    <>
      <p className="lead">Open an app and Cura prepares the machine, the application and your files. It opens on your desktop as its own window. Billed by the minute only while it is open; starting up is free.</p>
      <Tabs tabs={CATEGORIES} value={category} onChange={(c) => go(c === 'All' ? 'apps' : `apps/${encodeURIComponent(c)}`)} />
      {category === 'Custom Applications' ? (
        <div className="card glass">
          <EmptyState icon={<LayoutGrid size={24} />} title="Your own applications aren't available yet">
            Installing your own apps onto a personal cloud disk comes in a later release. Today you can open the built-in applications.
          </EmptyState>
        </div>
      ) : (
        <div className="grid apps-grid">{shown.map((a, i) => <AppCard key={a.id} app={a} index={i} />)}</div>
      )}
    </>
  )
}
