import { ArrowLeft, Check, Copy, FolderKanban, Info, Layers, Pencil, Play, Plus, Puzzle, Search, Trash2, Users, History, Minus } from 'lucide-react'
import { useState } from 'react'
import { api, explain, type Project } from '../api'
import { FileBrowser } from '../FileBrowser'
import { useStore } from '../store'
import { ago, bytes, Chip, dateTime, Empty, Menu, Modal, Mono, rupees, Thumb } from '../ui'
import { ActivityList } from './Home'
import { NewRender, RenderTable } from './Renders'

function useProjectActions() {
  const { refresh, toast, confirm, go } = useStore()
  const call = async (path: string, body: unknown, done: string) => {
    try {
      const r = await api<{ id?: string }>(path, body)
      await refresh()
      toast(done)
      return r
    } catch (e) {
      toast(explain(e), 'bad')
      return null
    }
  }
  return {
    create: (name: string, app_id: string) => call('/projects', { name, app_id }, `Project "${name}" created.`),
    rename: (p: Project, name: string) => call(`/projects/${p.id}/rename`, { name }, 'Project renamed.'),
    duplicate: (p: Project) => call(`/projects/${p.id}/duplicate`, {}, `"${p.name}" duplicated.`),
    remove: async (p: Project) => {
      const ok = await confirm({
        title: `Delete "${p.name}"?`,
        body: 'The project leaves My Projects and its files move to the drive trash. They stay recoverable until you empty the trash in Settings.',
        action: 'Delete project',
        danger: true,
      })
      if (ok && (await call(`/projects/${p.id}/delete`, {}, 'Project deleted. Its files are in the drive trash.'))) go('projects')
    },
  }
}

function ProjectDialog({ project, onClose }: { project?: Project; onClose: () => void }) {
  const { s, go } = useStore()
  const actions = useProjectActions()
  const apps = s.apps.filter((a) => a.status === 'available')
  const [name, setName] = useState(project?.name ?? '')
  const [appId, setAppId] = useState(apps[0].id)
  const ok = name.trim() !== '' && name.trim() !== project?.name
  async function submit() {
    if (project) {
      if (await actions.rename(project, name.trim())) onClose()
    } else {
      const r = await actions.create(name.trim(), appId)
      if (r?.id) {
        onClose()
        go(`projects/${r.id}`)
      }
    }
  }
  return (
    <Modal title={project ? 'Rename project' : 'New project'} onClose={onClose}
      footer={<><button onClick={onClose}>Cancel</button><button className="primary" disabled={!ok} onClick={submit}>{project ? 'Rename' : 'Create project'}</button></>}>
      <label className="field">Project name
        <input className="text" autoFocus value={name} placeholder="e.g. Sci-Fi Short Film" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ok && submit()} />
      </label>
      {!project && (
        <div className="field">Application
          <div className="choices row">
            {apps.map((a) => (
              <button key={a.id} className={a.id === appId ? 'on' : ''} onClick={() => setAppId(a.id)}>
                <Mono name={a.name} size={28} />
                <strong>{a.name}</strong>
                <small>{a.version}</small>
              </button>
            ))}
          </div>
        </div>
      )}
      {!project && <p className="hint">A folder with Assets, Textures, Models, Videos, Audio and Exports is created in your cloud drive.</p>}
    </Modal>
  )
}

function useStatus() {
  const { s, live } = useStore()
  return (p: Project) =>
    live?.project_id === p.id ? (<Chip tone="live">Open now</Chip>)
      : s.renders.some((r) => r.project_id === p.id && (r.state === 'rendering' || r.state === 'preparing')) ? (<Chip tone="warn">Rendering</Chip>)
        : (<Chip>Ready</Chip>)
}

export function Projects() {
  const { s, route, go, open, app } = useStore()
  const actions = useProjectActions()
  const status = useStatus()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [sort, setSort] = useState<'recent' | 'name' | 'size'>('recent')
  const [renaming, setRenaming] = useState<Project | null>(null)
  const creating = route[1] === 'new'

  const list = s.projects
    .filter((p) => (filter === 'all' || p.app_id === filter) && p.name.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : sort === 'size' ? b.size_bytes - a.size_bytes : 0))

  return (
    <>
      <div className="toolbar">
        <label className="inline-search">
          <Search size={14} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search projects" aria-label="Search projects" />
        </label>
        <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter by application">
          <option value="all">All applications</option>
          {s.apps.filter((a) => a.status === 'available').map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Sort">
          <option value="recent">Recent activity</option>
          <option value="name">Name</option>
          <option value="size">Size</option>
        </select>
        <span className="grow" />
        <button className="primary" onClick={() => go('projects/new')}><Plus size={15} /> New project</button>
      </div>

      {s.projects.length === 0 ? (
        <Empty icon={<FolderKanban size={22} />} title="No projects yet" action={<button className="primary" onClick={() => go('projects/new')}>Create a project</button>}>
          A project keeps its files, application and renders together. Open it and everything is ready.
        </Empty>
      ) : list.length === 0 ? (
        <Empty icon={<Search size={20} />} title="No projects match">Try a different name or application.</Empty>
      ) : (
        <div className="grid projects">
          {list.map((p) => (
            <article key={p.id} className="card project-card" onDoubleClick={() => go(`projects/${p.id}`)}>
              <Thumb project={p} app={app(p.app_id)} />
              <div className="project-meta">
                <header>
                  <h3 title={p.name}>{p.name}</h3>
                  <Menu label={`Actions for ${p.name}`} items={[
                    { label: 'Details', icon: <Info size={14} />, onClick: () => go(`projects/${p.id}`) },
                    { label: 'Rename', icon: <Pencil size={14} />, onClick: () => setRenaming(p) },
                    { label: 'Duplicate', icon: <Copy size={14} />, onClick: () => actions.duplicate(p) },
                    null,
                    { label: 'Delete', icon: <Trash2 size={14} />, onClick: () => actions.remove(p), danger: true },
                  ]} />
                </header>
                <p>{app(p.app_id)?.name} · {bytes(p.size_bytes)} · {ago(p.last_opened_at ?? p.updated_at)}</p>
                <footer>
                  {status(p)}
                  <button className="primary" onClick={() => open(p.app_id, p.id)}><Play size={14} /> Open</button>
                </footer>
              </div>
            </article>
          ))}
        </div>
      )}
      {creating && <ProjectDialog onClose={() => go('projects')} />}
      {renaming && <ProjectDialog project={renaming} onClose={() => setRenaming(null)} />}
    </>
  )
}

const TABS = ['overview', 'files', 'applications', 'environment', 'plugins', 'versions', 'renders', 'team', 'activity'] as const

export function ProjectDetail({ id }: { id: string }) {
  const { s, route, go, open, app, project, refresh, toast } = useStore()
  const actions = useProjectActions()
  const status = useStatus()
  const [renaming, setRenaming] = useState(false)
  const [rendering, setRendering] = useState(false)
  const p = project(id)
  const tab = (TABS as readonly string[]).includes(route[2]) ? route[2] : 'overview'
  if (!p) return <Empty icon={<FolderKanban size={22} />} title="This project no longer exists" action={<button onClick={() => go('projects')}>Back to My Projects</button>} />
  const a = app(p.app_id)
  const renders = s.renders.filter((r) => r.project_id === p.id)
  const setApp = async (app_id: string) => {
    try {
      await api(`/projects/${p.id}/app`, { app_id })
      await refresh()
    } catch (e) {
      toast(explain(e), 'bad')
    }
  }
  // What the project already carries today, and what Project Runtime will add. Shown honestly.
  const runtime: [string, string | null][] = [
    ['Files and assets', `${p.file_count} ${p.file_count === 1 ? 'file' : 'files'}, ${bytes(p.size_bytes)}`],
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
        <button className="icon" aria-label="Back to My Projects" onClick={() => go('projects')}><ArrowLeft size={17} /></button>
        <Thumb project={p} app={a} />
        <div>
          <h2>{p.name}</h2>
          <p>{a?.name} {a?.version} · {bytes(p.size_bytes)} · {status(p)}</p>
        </div>
        <span className="grow" />
        <button className="primary" onClick={() => open(p.app_id, p.id)}><Play size={14} /> Open project</button>
        <Menu label="Project actions" items={[
          { label: 'Rename', icon: <Pencil size={14} />, onClick: () => setRenaming(true) },
          { label: 'Duplicate', icon: <Copy size={14} />, onClick: () => actions.duplicate(p) },
          null,
          { label: 'Delete', icon: <Trash2 size={14} />, onClick: () => actions.remove(p), danger: true },
        ]} />
      </div>
      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={t === tab} className={t === tab ? 'on' : ''} onClick={() => go(`projects/${p.id}/${t}`)}>{t[0].toUpperCase() + t.slice(1)}</button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="two">
          <div className="card">
            <h4 className="label">Project</h4>
            <dl className="facts">
              <dt>Application</dt><dd>{a?.name} {a?.version}</dd>
              <dt>Storage</dt><dd>{bytes(p.size_bytes)} in {p.file_count} {p.file_count === 1 ? 'file' : 'files'}</dd>
              <dt>Folder</dt><dd>{p.folder}</dd>
              <dt>Created</dt><dd>{dateTime(p.created_at)}</dd>
              <dt>Last opened</dt><dd>{p.last_opened_at ? dateTime(p.last_opened_at) : 'Never'}</dd>
              <dt>Session price</dt><dd>{a?.rate_paise_per_hour ? `${rupees(a.rate_paise_per_hour)} / hour` : '—'}</dd>
            </dl>
          </div>
          <div className="card">
            <h4 className="label">Project Runtime</h4>
            <p className="hint">What this project remembers, so it opens ready to work.</p>
            <ul className="checks">
              {runtime.map(([label, value]) => (
                <li key={label} className={value ? '' : 'off'}>
                  {value ? <Check size={14} /> : <Minus size={14} />}
                  <span>{label}</span>
                  <small>{value ?? 'Not tracked yet'}</small>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {tab === 'files' && <FileBrowser base={p.folder} rootLabel={p.name} key={p.folder} />}
      {tab === 'applications' && (
        <div className="card flush">
          {s.apps.filter((x) => x.status === 'available').map((x) => (
            <div className="list-row" key={x.id}>
              <Mono name={x.name} size={34} />
              <span><strong>{x.name} {x.version}</strong><small>{x.description}</small></span>
              {x.id === p.app_id ? <Chip tone="good">Default</Chip> : <button onClick={() => setApp(x.id)}>Make default</button>}
              <button onClick={() => open(x.id, p.id)}><Play size={14} /> Open with</button>
            </div>
          ))}
        </div>
      )}
      {tab === 'environment' && (
        <div className="card">
          <dl className="facts">
            <dt>Application</dt><dd>{a?.name}</dd>
            <dt>Version</dt><dd>{a?.version}</dd>
            <dt>Machine</dt><dd>{a?.requires}, chosen automatically</dd>
            <dt>Region</dt><dd>India, nearest available</dd>
            <dt>Project files</dt><dd>Mounted from {p.folder}</dd>
          </dl>
          <p className="hint">The environment is prepared for you each time the project opens. Pinning exact versions and environment variables per project arrives with Project Runtime.</p>
        </div>
      )}
      {tab === 'plugins' && <Empty icon={<Puzzle size={22} />} title="No plugins tracked yet">Per-project plugins and add-ons, installed automatically when the project opens, arrive with Project Runtime.</Empty>}
      {tab === 'versions' && <Empty icon={<History size={22} />} title="Version history is not available yet">Deleted files are kept in the drive trash today. Saved versions you can restore are planned next.</Empty>}
      {tab === 'renders' && (
        <>
          <div className="split-head">
            <p className="lead">Background render jobs for this project.</p>
            <button className="primary" disabled={p.app_id !== 'blender'} title={p.app_id !== 'blender' ? 'Background rendering is available for Blender projects' : undefined} onClick={() => setRendering(true)}><Plus size={15} /> New render</button>
          </div>
          {renders.length ? <RenderTable renders={renders} showProject={false} /> : <Empty icon={<Layers size={22} />} title="No renders yet">{p.app_id === 'blender' ? 'Queue a render and it runs in the background, separate from your editing session.' : 'Background rendering is available for Blender projects.'}</Empty>}
        </>
      )}
      {tab === 'team' && (
        <>
          <div className="card flush">
            <div className="list-row">
              <Mono name={s.me.name} size={34} dim />
              <span><strong>{s.me.name}</strong><small>{s.me.email}</small></span>
              <Chip>Owner</Chip>
            </div>
          </div>
          <Empty icon={<Users size={22} />} title="Sharing is not available yet">Inviting editors and reviewers to a project is planned with team accounts.</Empty>
        </>
      )}
      {tab === 'activity' && <div className="card flush"><ActivityList projectId={p.id} limit={40} /></div>}

      {renaming && <ProjectDialog project={p} onClose={() => setRenaming(false)} />}
      {rendering && <NewRender projectId={p.id} onClose={() => setRendering(false)} />}
    </>
  )
}
