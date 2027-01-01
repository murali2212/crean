import { ArrowLeft, Check, Copy, Folder, History, Info, Minus, Pencil, Plus, Puzzle, Search, Trash2, Users } from 'lucide-react'
import { useState } from 'react'
import { api, explain, type Project } from '../api'
import { FileBrowser } from '../FileBrowser'
import { useStore } from '../store'
import { ago, AppIcon, bytes, Chip, dateTime, Dialog, EmptyState, Menu, nameError, PillGo, rupeesShort, Tabs, Thumb } from '../ui'
import { Timeline } from './Home'
import { NewRender, RenderTable } from './Renders'

const FOLDERS = ['Assets', 'Textures', 'Models', 'Videos', 'Audio', 'Exports']

export function useProjectActions() {
  const { s, refresh, toast, confirm, go } = useStore()
  const call = async <T,>(path: string, body: unknown, done?: string) => {
    try {
      const r = await api<T>(path, body)
      await refresh()
      if (done) toast(done)
      return r
    } catch (e) {
      toast(explain(e), 'bad')
      return null
    }
  }
  return {
    create: (name: string, app_id: string) => call<{ id: string }>('/projects', { name, app_id }, `Project "${name}" created.`),
    rename: (p: Project, name: string) => call(`/projects/${p.id}/rename`, { name }, 'Project renamed.'),
    duplicate: (p: Project) => call(`/projects/${p.id}/duplicate`, {}, `"${p.name}" duplicated.`),
    setApp: (p: Project, app_id: string) => call(`/projects/${p.id}/app`, { app_id }, 'Default application changed.'),
    remove: async (p: Project) => {
      const ok = await confirm({
        title: `Delete "${p.name}"?`,
        body: 'It leaves My Projects and its files move to the trash. You can undo this, and the files stay recoverable until you empty the trash.',
        action: 'Delete project',
        danger: true,
      })
      if (!ok || !(await call(`/projects/${p.id}/delete`, {}))) return
      go('projects')
      toast(`"${p.name}" moved to the trash.`, 'ok', { label: 'Undo', run: () => call(`/projects/${p.id}/restore`, {}, `"${p.name}" restored.`) })
    },
    /** Existing names, for checking a new or renamed project before sending it. */
    taken: (name: string, except?: string) => s.projects.some((x) => x.id !== except && x.name.toLowerCase() === name.trim().toLowerCase()),
  }
}

function ProjectDialog({ project, onClose }: { project?: Project; onClose: () => void }) {
  const { s, go } = useStore()
  const actions = useProjectActions()
  const apps = s.apps.filter((a) => a.status === 'available')
  const [name, setName] = useState(project?.name ?? '')
  const [appId, setAppId] = useState(apps[0].id)
  const error = nameError(name, 'Project names') || (actions.taken(name, project?.id) ? `There's already a project called "${name.trim()}".` : '')
  const ok = name.trim() !== '' && !error && name.trim() !== project?.name
  async function submit() {
    if (!ok) return
    if (project) {
      if (await actions.rename(project, name.trim())) onClose()
      return
    }
    const r = await actions.create(name.trim(), appId)
    if (r?.id) {
      onClose()
      go(`projects/${r.id}`)
    }
  }
  return (
    <Dialog title={project ? 'Rename project' : 'New project'} onClose={onClose}
      footer={<><button onClick={onClose}>Cancel</button><button className="primary" disabled={!ok} onClick={submit}>{project ? 'Rename' : 'Create project'}</button></>}>
      <label className="field">Name
        <input className={`text${error ? ' invalid' : ''}`} autoFocus value={name} placeholder="e.g. Ravel Apartment" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} aria-invalid={!!error} />
        {error && <span className="error">{error}</span>}
      </label>
      {!project && (
        <>
          <div className="field">Application
            <div className="choices row">
              {apps.map((a) => (
                <button key={a.id} className={`choice${a.id === appId ? ' on' : ''}`} onClick={() => setAppId(a.id)} aria-pressed={a.id === appId}>
                  <AppIcon app={a} size={36} />
                  <strong>{a.name}</strong>
                  <span>{a.version} · ₹{(a.rate_paise_per_hour ?? 0) / 100}/h</span>
                </button>
              ))}
            </div>
          </div>
          <p className="muted" style={{ fontSize: 14 }}>Crean creates these folders in Cloud Drive: <span className="num">{FOLDERS.join(' · ')}</span></p>
        </>
      )}
    </Dialog>
  )
}

function useStatus() {
  const { s, live } = useStore()
  return (p: Project) => {
    if (live?.project_id === p.id) return <Chip tone="live">Open now</Chip>
    const r = s.renders.find((x) => x.project_id === p.id && (x.state === 'rendering' || x.state === 'preparing'))
    if (r) return <Chip tone="warn">Rendering · {Math.round((r.frames_done / r.frames_total) * 100)}%</Chip>
    return <Chip tone="ok">Ready</Chip>
  }
}

export function Projects() {
  const { s, route, go, open, app, live, showApp } = useStore()
  const actions = useProjectActions()
  const status = useStatus()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [sort, setSort] = useState<'recent' | 'name' | 'size'>('recent')
  const [renaming, setRenaming] = useState<Project | null>(null)
  const list = s.projects
    .filter((p) => (filter === 'all' || p.app_id === filter) && p.name.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : sort === 'size' ? b.size_bytes - a.size_bytes : 0))

  return (
    <>
      <div className="toolbar glass">
        <label className="search-field"><Search size={18} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search projects" aria-label="Search projects" /></label>
        <span className="label">App</span>
        <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter by application">
          <option value="all">All applications</option>
          {s.apps.filter((a) => a.status === 'available').map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <span className="label">Sort</span>
        <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Sort projects">
          <option value="recent">Recent activity</option>
          <option value="name">Name</option>
          <option value="size">Size</option>
        </select>
        <button className="primary" onClick={() => go('projects/new')}><Plus size={18} /> New project</button>
      </div>

      {s.projects.length === 0 ? (
        <div className="card glass">
          <EmptyState icon={<Folder size={24} />} title="No projects yet" action={<button className="primary" onClick={() => go('projects/new')}>Create a project</button>}>
            A project keeps its files, application and renders together. Open it and everything is ready.
          </EmptyState>
        </div>
      ) : list.length === 0 ? (
        <div className="card glass">
          <EmptyState icon={<Search size={24} />} title="No projects match" action={<button onClick={() => { setQuery(''); setFilter('all') }}>Clear filters</button>}>Try another name or application.</EmptyState>
        </div>
      ) : (
        <div className="grid projects-grid">
          {list.map((p, i) => {
            const isOpen = live?.project_id === p.id
            return (
              <article key={p.id} className="card project-card rise" style={{ animationDelay: `${i * 60}ms` }}>
                <Thumb project={p}>{status(p)}</Thumb>
                <div className="meta">
                  <div>
                    <h3 title={p.name}>{p.name}</h3>
                    <small>{app(p.app_id)?.name} {app(p.app_id)?.version}</small>
                  </div>
                  <Menu label={`More for ${p.name}`} items={[
                    { label: 'Details', icon: <Info size={16} />, onClick: () => go(`projects/${p.id}`) },
                    { label: 'Rename', icon: <Pencil size={16} />, onClick: () => setRenaming(p) },
                    { label: 'Duplicate', icon: <Copy size={16} />, onClick: () => actions.duplicate(p) },
                    null,
                    { label: 'Delete', icon: <Trash2 size={16} />, onClick: () => actions.remove(p), danger: true },
                  ]} />
                </div>
                <div className="facts-line"><span>{bytes(p.size_bytes)}</span><span>Modified {ago(p.updated_at).toLowerCase()}</span></div>
                <footer>
                  <button className="primary" onClick={() => (isOpen ? showApp() : open(p.app_id, p.id))}>{isOpen ? `Show ${app(p.app_id)?.name} window` : 'Open project'}</button>
                  <button onClick={() => go(`projects/${p.id}`)}>Details</button>
                </footer>
              </article>
            )
          })}
        </div>
      )}
      {route[1] === 'new' && <ProjectDialog onClose={() => go('projects')} />}
      {renaming && <ProjectDialog project={renaming} onClose={() => setRenaming(null)} />}
    </>
  )
}

const TABS = ['overview', 'files', 'applications', 'environment', 'plugins', 'versions', 'renders', 'team', 'activity'] as const
type Tab = (typeof TABS)[number]

export function ProjectDetail({ id }: { id: string }) {
  const { s, route, go, open, app, project, live, showApp } = useStore()
  const actions = useProjectActions()
  const status = useStatus()
  const [renaming, setRenaming] = useState(false)
  const [rendering, setRendering] = useState(false)
  const p = project(id)
  const tab: Tab = (TABS as readonly string[]).includes(route[2]) ? (route[2] as Tab) : 'overview'
  if (!p) return <div className="card glass"><EmptyState icon={<Folder size={24} />} title="This project no longer exists" action={<button onClick={() => go('projects')}>Back to My Projects</button>} /></div>
  const a = app(p.app_id)
  const renders = s.renders.filter((r) => r.project_id === p.id)
  const isOpen = live?.project_id === p.id
  // What the project remembers today, and what Project Runtime adds later. Shown honestly.
  const runtime: [string, string | null][] = [
    ['Files and assets', `${p.file_count} ${p.file_count === 1 ? 'file' : 'files'} · ${bytes(p.size_bytes)}`],
    ['Application and version', `${a?.name} ${a?.version}`],
    ['GPU requirement', a?.requires ?? null],
    ['Render history', `${renders.length} ${renders.length === 1 ? 'job' : 'jobs'}`],
    ['Plugins and dependencies', null],
    ['Version history', null],
    ['Team permissions', null],
  ]

  return (
    <>
      <div className="detail-head">
        <button className="icon round glass" aria-label="Back to My Projects" onClick={() => go('projects')}><ArrowLeft size={20} /></button>
        <Thumb project={p} />
        <div className="grow">
          <h1>{p.name}</h1>
          <div className="chips"><Chip>{a?.name} {a?.version}</Chip><Chip>{bytes(p.size_bytes)}</Chip>{status(p)}</div>
        </div>
        <Menu label="Project actions" className="icon round glass" items={[
          { label: 'Rename', icon: <Pencil size={16} />, onClick: () => setRenaming(true) },
          { label: 'Duplicate', icon: <Copy size={16} />, onClick: () => actions.duplicate(p) },
          null,
          { label: 'Delete', icon: <Trash2 size={16} />, onClick: () => actions.remove(p), danger: true },
        ]} />
        {isOpen ? <PillGo onClick={showApp}>Show {a?.name} window</PillGo> : <PillGo onClick={() => open(p.app_id, p.id)}>Open project</PillGo>}
      </div>
      <Tabs tabs={TABS} value={tab} onChange={(t) => go(`projects/${p.id}/${t}`)} />

      {tab === 'overview' && (
        <div className="two">
          <article className="card glass">
            <span className="label">Project</span>
            <dl className="facts" style={{ marginTop: 14 }}>
              <dt>Application</dt><dd>{a?.name} {a?.version}</dd>
              <dt>Storage</dt><dd className="num">{bytes(p.size_bytes)} in {p.file_count} {p.file_count === 1 ? 'file' : 'files'}</dd>
              <dt>Folder</dt><dd className="num">Cloud Drive / {p.folder}</dd>
              <dt>Created</dt><dd className="num">{dateTime(p.created_at)}</dd>
              <dt>Last opened</dt><dd className="num">{p.last_opened_at ? dateTime(p.last_opened_at) : 'Never'}</dd>
              <dt>Price</dt><dd className="num">{a?.rate_paise_per_hour ? `${rupeesShort(a.rate_paise_per_hour)} / hour` : '—'}</dd>
            </dl>
          </article>
          <article className="card glass">
            <span className="label">Project Runtime</span>
            <p className="muted" style={{ margin: '6px 0 8px' }}>What this project remembers, so it opens ready to work.</p>
            <ul className="checks">
              {runtime.map(([label, value]) => (
                <li key={label}>
                  {value ? <Check size={18} className="ok" /> : <Minus size={18} className="off" />}
                  <span>{label}</span>
                  {value ? <small className="num">{value}</small> : <Chip tone="dashed">Not tracked yet</Chip>}
                </li>
              ))}
            </ul>
          </article>
        </div>
      )}
      {tab === 'files' && <FileBrowser base={p.folder} rootLabel={p.name} key={p.folder} />}
      {tab === 'applications' && (
        <article className="card glass">
          {s.apps.filter((x) => x.status === 'available').map((x) => (
            <div className="list-row" key={x.id}>
              <AppIcon app={x} size={46} />
              <span><strong>{x.name} {x.version}</strong><small>{x.description}</small></span>
              {x.id === p.app_id ? <Chip tone="ok">Default</Chip> : <button onClick={() => actions.setApp(p, x.id)}>Make default</button>}
              <button className="primary" onClick={() => open(x.id, p.id)}>Open with {x.name}</button>
            </div>
          ))}
        </article>
      )}
      {tab === 'environment' && (
        <article className="card glass">
          <dl className="facts">
            <dt>Application</dt><dd>{a?.name} {a?.version}</dd>
            <dt>Machine</dt><dd>{a?.requires}, chosen automatically</dd>
            <dt>Region</dt><dd>India, nearest available, chosen automatically</dd>
            <dt>Project files</dt><dd className="num">Mounted at D:\{p.folder.replace(/\//g, '\\')}</dd>
          </dl>
          <p className="hint">Crean prepares this environment each time the project opens. Pinning exact versions and environment variables per project arrives with Project Runtime.</p>
        </article>
      )}
      {tab === 'plugins' && <div className="card glass"><EmptyState icon={<Puzzle size={24} />} title="No plugins tracked yet">Per-project plugins and add-ons, installed automatically when the project opens, arrive with Project Runtime.</EmptyState></div>}
      {tab === 'versions' && <div className="card glass"><EmptyState icon={<History size={24} />} title="No saved versions yet">Deleted files are kept in the trash today. Versions you can restore come later.</EmptyState></div>}
      {tab === 'renders' && (
        <>
          <div className="section-head" style={{ marginTop: 0 }}>
            <p className="muted">Background renders for this project, separate from your editing session.</p>
            <button className="primary" disabled={p.app_id !== 'blender'} title={p.app_id !== 'blender' ? 'Background rendering is for Blender projects' : undefined} onClick={() => setRendering(true)}><Plus size={18} /> New render</button>
          </div>
          {renders.length ? <RenderTable renders={renders} showProject={false} /> : <div className="card glass"><EmptyState title="No renders yet">{p.app_id === 'blender' ? 'Start one and it runs here while you keep working.' : 'Background rendering is available for Blender projects.'}</EmptyState></div>}
        </>
      )}
      {tab === 'team' && (
        <div className="two">
          <article className="card glass">
            <div className="list-row">
              <span className="avatar">{s.me.name[0]?.toUpperCase()}</span>
              <span><strong>{s.me.name}</strong><small>{s.me.email}</small></span>
              <Chip>Owner</Chip>
            </div>
          </article>
          <article className="card glass"><EmptyState icon={<Users size={24} />} title="Sharing comes later">Inviting editors and reviewers to a project arrives with team accounts.</EmptyState></article>
        </div>
      )}
      {tab === 'activity' && <article className="card glass"><Timeline projectId={p.id} /></article>}

      {renaming && <ProjectDialog project={p} onClose={() => setRenaming(false)} />}
      {rendering && <NewRender projectId={p.id} onClose={() => setRendering(false)} />}
    </>
  )
}
