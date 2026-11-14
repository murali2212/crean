import { ArrowLeft, Copy, Folder, Pencil, Play, Plus, Search, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { api, explain, type Project } from '../api'
import { FileBrowser } from '../FileBrowser'
import { useStore } from '../store'
import { ago, bytes, Chip, dateTime, Empty, type MenuItem, Menu, Modal, Mono, rupees, Thumb } from '../ui'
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
    setApp: (p: Project, app_id: string) => call(`/projects/${p.id}/app`, { app_id }, 'Default app changed.'),
    remove: async (p: Project) => {
      const ok = await confirm({
        title: `Delete "${p.name}"?`,
        body: 'Its files move to the trash and stay recoverable until you empty the trash in Settings.',
        action: 'Delete project',
        danger: true,
      })
      if (ok && (await call(`/projects/${p.id}/delete`, {}, 'Project deleted.'))) go('projects')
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
      footer={<><button className="ghost" onClick={onClose}>Cancel</button><button className="primary" disabled={!ok} onClick={submit}>{project ? 'Rename' : 'Create'}</button></>}>
      <label className="field">Name
        <input className="text" autoFocus value={name} placeholder="e.g. Sci-Fi Short Film" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ok && submit()} />
      </label>
      {!project && (
        <div className="field">App
          <div className="choices row">
            {apps.map((a) => (
              <button key={a.id} className={a.id === appId ? 'on' : ''} onClick={() => setAppId(a.id)}>
                <Mono name={a.name} size={30} />
                <strong>{a.name}</strong>
              </button>
            ))}
          </div>
        </div>
      )}
    </Modal>
  )
}

/** Rename, duplicate, delete, and "open with" the other apps. Shared by the card and the project page. */
function useProjectMenu(onRename: (p: Project) => void) {
  const { s, open } = useStore()
  const actions = useProjectActions()
  return (p: Project): MenuItem[] => [
    ...s.apps.filter((a) => a.status === 'available' && a.id !== p.app_id).map((a) => ({ label: `Open with ${a.name}`, icon: <Play size={14} />, onClick: () => open(a.id, p.id) })),
    null,
    { label: 'Rename', icon: <Pencil size={14} />, onClick: () => onRename(p) },
    { label: 'Duplicate', icon: <Copy size={14} />, onClick: () => actions.duplicate(p) },
    { label: 'Delete', icon: <Trash2 size={14} />, onClick: () => actions.remove(p), danger: true },
  ]
}

export function Projects() {
  const { s, route, go, app } = useStore()
  const [query, setQuery] = useState('')
  const [renaming, setRenaming] = useState<Project | null>(null)
  const menu = useProjectMenu(setRenaming)
  const creating = route[1] === 'new'
  const list = s.projects.filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase()))

  return (
    <>
      <div className="row-head" style={{ marginTop: 0 }}>
        <h1 style={{ margin: 0 }}>Projects</h1>
        <button className="primary" onClick={() => go('projects/new')}><Plus size={15} /> New project</button>
      </div>
      {s.projects.length > 6 && (
        <div className="toolbar">
          <label className="inline-search">
            <Search size={14} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a project" aria-label="Find a project" />
          </label>
        </div>
      )}

      {s.projects.length === 0 ? (
        <Empty icon={<Folder size={22} />} title="No projects yet" action={<button className="primary" onClick={() => go('projects/new')}>New project</button>}>
          A project keeps your files and your app together, so it reopens in one click.
        </Empty>
      ) : list.length === 0 ? (
        <Empty icon={<Search size={20} />} title="No projects match" />
      ) : (
        <div className="grid projects">
          {list.map((p) => (
            <article key={p.id} className="card project-card" onClick={() => go(`projects/${p.id}`)}>
              <Thumb project={p} app={app(p.app_id)} />
              <div className="project-meta">
                <div>
                  <h3 title={p.name}>{p.name}</h3>
                  <p>{app(p.app_id)?.name} · {ago(p.last_opened_at ?? p.updated_at)}</p>
                </div>
                <Menu label={`More for ${p.name}`} items={menu(p)} />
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

const TABS = ['files', 'renders', 'about'] as const

export function ProjectDetail({ id }: { id: string }) {
  const { s, route, go, open, app, project, live } = useStore()
  const actions = useProjectActions()
  const [renaming, setRenaming] = useState<Project | null>(null)
  const [rendering, setRendering] = useState(false)
  const menu = useProjectMenu(setRenaming)
  const p = project(id)
  const tab = (TABS as readonly string[]).includes(route[2]) ? route[2] : 'files'
  if (!p) return <Empty icon={<Folder size={22} />} title="This project no longer exists" action={<button onClick={() => go('projects')}>Back to projects</button>} />
  const a = app(p.app_id)
  const renders = s.renders.filter((r) => r.project_id === p.id)
  const isOpen = live?.project_id === p.id
  const others = s.apps.filter((x) => x.status === 'available' && x.id !== p.app_id)

  return (
    <>
      <div className="detail-head">
        <button className="icon" aria-label="Back to projects" onClick={() => go('projects')}><ArrowLeft size={18} /></button>
        <div className="grow">
          <h1>{p.name}</h1>
          <p>{a?.name} · {bytes(p.size_bytes)}{isOpen && <Chip tone="live">Open now</Chip>}</p>
        </div>
        <Menu label="More" items={menu(p)} />
        <button className="primary" onClick={() => open(p.app_id, p.id)}><Play size={14} /> {isOpen ? 'Show window' : 'Launch'}</button>
      </div>
      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={t === tab} className={t === tab ? 'on' : ''} onClick={() => go(`projects/${p.id}/${t}`)}>
            {t[0].toUpperCase() + t.slice(1)}{t === 'renders' && renders.length > 0 && <span className="num"> {renders.length}</span>}
          </button>
        ))}
      </div>

      {tab === 'files' && <FileBrowser base={p.folder} rootLabel={p.name} key={p.folder} />}

      {tab === 'renders' && (
        p.app_id !== 'blender' ? (
          <Empty title="Background renders are for Blender projects" />
        ) : (
          <>
            <div className="toolbar"><span className="grow" /><button className="primary" onClick={() => setRendering(true)}><Plus size={15} /> New render</button></div>
            {renders.length ? <RenderTable renders={renders} showProject={false} /> : <Empty title="No renders yet">They run in the background, separate from your editing session.</Empty>}
          </>
        )
      )}

      {tab === 'about' && (
        <>
          <div className="card">
            <dl className="facts">
              <dt>App</dt><dd>{a?.name} {a?.version}</dd>
              <dt>Machine</dt><dd>{a?.requires}, chosen automatically</dd>
              <dt>Price</dt><dd className="num">{rupees(a?.rate_paise_per_hour ?? 0)} / hour</dd>
              <dt>Files</dt><dd>{p.file_count} {p.file_count === 1 ? 'file' : 'files'}, {bytes(p.size_bytes)}</dd>
              <dt>Created</dt><dd>{dateTime(p.created_at)}</dd>
            </dl>
            {others.length > 0 && (
              <div className="actions">
                {others.map((x) => <button key={x.id} onClick={() => actions.setApp(p, x.id)}>Use {x.name} by default</button>)}
              </div>
            )}
          </div>
          <div className="card flush"><ActivityList projectId={p.id} limit={20} /></div>
        </>
      )}

      {renaming && <ProjectDialog project={renaming} onClose={() => setRenaming(null)} />}
      {rendering && <NewRender projectId={p.id} onClose={() => setRendering(false)} />}
    </>
  )
}
