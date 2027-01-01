import { Activity as ActivityIcon, LayoutGrid, Plus, Upload } from 'lucide-react'
import { useEffect, useState } from 'react'
import { type Activity, api, type CloudApp } from '../api'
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
      <p className="lead">Open an app and Crean prepares the machine, the application and your files. It opens on your desktop as its own window. Billed by the minute only while it is open; starting up is free.</p>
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
