import { Bell, ChevronLeft, ChevronRight, CircleUser, FolderKanban, HardDrive, House, Layers, LayoutGrid, Search, Settings, Wallet } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import brand from '../../../brand/brand.json'
import icon from '../../../brand/icon.png'
import wordmark from '../../../brand/wordmark.png'
import { type Activity, api, type Entry } from './api'
import { useStore } from './store'
import { ago, bytes, clock, describe, hashPath, Menu, Mono, parentOf, Progress, rupees } from './ui'

const NAV = [
  { id: 'home', label: 'Home', icon: House },
  { id: 'projects', label: 'My Projects', icon: FolderKanban },
  { id: 'apps', label: 'Applications', icon: LayoutGrid },
  { id: 'drive', label: 'Cloud Drive', icon: HardDrive },
  { id: 'renders', label: 'Render Queue', icon: Layers },
  { id: 'billing', label: 'Credits & Billing', icon: Wallet },
  { id: 'settings', label: 'Settings', icon: Settings },
] as const

export function Shell({ children }: { children: ReactNode }) {
  const { s, route, go, live, app, offlineSince, net } = useStore()
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('sidebar') === 'collapsed' || innerWidth < 1100)
  const toggle = () => {
    localStorage.setItem('sidebar', collapsed ? 'open' : 'collapsed')
    setCollapsed(!collapsed)
  }
  const page = NAV.find((n) => n.id === route[0])
  const running = s.renders.filter((r) => r.state === 'rendering' || r.state === 'preparing').length
  const low = s.settings.low_balance_paise !== null && s.me.balance_paise < s.settings.low_balance_paise
  const quality = offlineSince || net.ping === null ? 'bad' : net.ping < 40 ? 'good' : net.ping < 80 ? 'warn' : 'bad'

  return (
    <div className={`shell${collapsed ? ' collapsed' : ''}`}>
      <aside className="sidebar">
        <div className="brand">
          <img src={collapsed ? icon : wordmark} alt={brand.name} height={collapsed ? 30 : 26} />
        </div>
        <nav aria-label="Main">
          {NAV.map((n) => (
            <button key={n.id} className={route[0] === n.id ? 'on' : ''} onClick={() => go(n.id)} title={collapsed ? n.label : undefined} aria-current={route[0] === n.id ? 'page' : undefined}>
              <n.icon size={17} />
              <span>{n.label}</span>
              {n.id === 'renders' && running > 0 && <em>{running}</em>}
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          <button className="meter" onClick={() => go('drive')} title="Cloud storage used">
            <HardDrive size={15} />
            <span>
              <small>{bytes(s.storage.used_bytes)} of {bytes(s.storage.quota_bytes)}</small>
              <Progress value={s.storage.used_bytes / s.storage.quota_bytes} />
            </span>
          </button>
          <button className={`meter${low ? ' low' : ''}`} onClick={() => go('billing')} title="Credits available">
            <Wallet size={15} />
            <span>
              <strong>{rupees(s.me.balance_paise)}</strong>
              <small>{low ? 'Credits are low' : 'Credits'}</small>
            </span>
          </button>
          <button className="meter" onClick={() => go('settings/account')} title={s.me.email}>
            <CircleUser size={15} />
            <span>
              <strong>{s.me.name}</strong>
              <small>{s.me.test_mode ? 'Test mode' : s.me.email}</small>
            </span>
          </button>
          <button className="collapse" onClick={toggle} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
            {collapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
            <span>Collapse</span>
          </button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <h1>{page?.label ?? brand.name}</h1>
          <GlobalSearch />
          {live && (
            <button className="session-pill" onClick={() => go('workspace')} title="Return to the workspace">
              <i />
              {app(live.app_id)?.name} {live.state === 'running' && live.started_at ? <Tick from={live.started_at} /> : 'starting'}
            </button>
          )}
          <Notifications low={low} />
          <Menu
            label="Account"
            icon={<CircleUser size={18} />}
            items={[
              { label: s.me.email, onClick: () => go('settings/account') },
              null,
              { label: 'Credits & Billing', onClick: () => go('billing') },
              { label: 'Settings', onClick: () => go('settings') },
            ]}
          />
        </header>
        {offlineSince && <p className="banner bad flush">Can't reach {brand.name} right now. Retrying…</p>}
        <div className="page" key={route[0]}>{children}</div>
      </div>

      <div className="corner" title="Connection to the server. This will measure the link to your cloud machine once sessions are real.">
        <i className={quality} />
        {net.mbps === null ? '—' : net.mbps >= 100 ? Math.round(net.mbps) : net.mbps.toFixed(1)} Mbps · {net.ping === null ? '—' : Math.round(net.ping)} ms
      </div>
    </div>
  )
}

/** Re-renders itself every second so only this text updates, not the page. */
export function Tick({ from }: { from: number }) {
  const [, bump] = useState(0)
  useEffect(() => {
    const id = setInterval(() => bump((n) => n + 1), 1000)
    return () => clearInterval(id)
  }, [])
  return <>{clock(Date.now() / 1000 - from)}</>
}

function GlobalSearch() {
  const { s, go, app } = useStore()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [files, setFiles] = useState<Entry[]>([])
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        input.current?.focus()
      }
    }
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    addEventListener('keydown', key)
    addEventListener('mousedown', away)
    return () => {
      removeEventListener('keydown', key)
      removeEventListener('mousedown', away)
    }
  }, [])

  useEffect(() => {
    if (q.trim().length < 2) return setFiles([])
    const t = setTimeout(() => api<Entry[]>(`/drive/search?q=${encodeURIComponent(q)}`).then((r) => setFiles(r.slice(0, 6)), () => setFiles([])), 250)
    return () => clearTimeout(t)
  }, [q])

  const needle = q.trim().toLowerCase()
  const projects = needle ? s.projects.filter((p) => p.name.toLowerCase().includes(needle)).slice(0, 5) : []
  const apps = needle ? s.apps.filter((a) => a.status === 'available' && a.name.toLowerCase().includes(needle)) : []
  const pick = (path: string) => {
    setOpen(false)
    setQ('')
    go(path)
  }

  return (
    <div className="search" ref={box}>
      <Search size={15} />
      <input
        ref={input}
        value={q}
        placeholder="Search projects, apps and files"
        aria-label="Search"
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQ(e.target.value)
          setOpen(true)
        }}
        onKeyDown={(e) => e.key === 'Escape' && (setOpen(false), input.current?.blur())}
      />
      <kbd>Ctrl K</kbd>
      {open && needle && (
        <div className="search-results">
          {projects.length + apps.length + files.length === 0 && <p className="hint">Nothing matches "{q}".</p>}
          {projects.length > 0 && <h4>Projects</h4>}
          {projects.map((p) => (
            <button key={p.id} onClick={() => pick(`projects/${p.id}`)}>
              <Mono name={app(p.app_id)?.name ?? p.name} size={22} dim /> {p.name}
            </button>
          ))}
          {apps.length > 0 && <h4>Applications</h4>}
          {apps.map((a) => (
            <button key={a.id} onClick={() => pick('apps')}>
              <Mono name={a.name} size={22} /> {a.name}
            </button>
          ))}
          {files.length > 0 && <h4>Files</h4>}
          {files.map((f) => (
            <button key={f.path} onClick={() => pick(`drive/${hashPath(parentOf(f.path))}`)}>
              <HardDrive size={15} /> {f.name} <small>{parentOf(f.path) || 'Cloud Drive'}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function Notifications({ low }: { low: boolean }) {
  const { s, go } = useStore()
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<Activity[] | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const failed = s.renders.some((r) => r.state === 'failed')

  useEffect(() => {
    if (!open) return
    api<Activity[]>('/activity').then((a) => setItems(a.slice(0, 12)), () => setItems([]))
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open])

  return (
    <div className="menu" ref={ref}>
      <button className="icon" aria-label="Notifications" title="Notifications" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Bell size={17} />
        {(low || failed) && <b className="dot" />}
      </button>
      {open && (
        <div className="menu-list notes">
          <h4>Notifications</h4>
          {low && (
            <button onClick={() => { setOpen(false); go('billing') }}>
              <span>Credits are low: {rupees(s.me.balance_paise)} left</span>
              <small>Add credits</small>
            </button>
          )}
          {failed && (
            <button onClick={() => { setOpen(false); go('renders') }}>
              <span>A render job failed</span>
              <small>Open Render Queue</small>
            </button>
          )}
          {items === null && <div className="skeleton" style={{ height: 40 }} />}
          {items?.length === 0 && !low && !failed && <p className="hint">Nothing yet. Activity on your account shows up here.</p>}
          {items?.map((a) => (
            <div key={a.id} className="note">
              <span>{describe(a, s.apps)}</span>
              <small>{ago(a.at)}</small>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
