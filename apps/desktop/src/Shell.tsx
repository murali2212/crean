import { Bell, Cpu, Folder, HardDrive, House, Layers, LayoutGrid, Search, Settings, Wallet, Wifi } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import brand from '../../../brand/brand.json'
import icon from '../../../brand/icon.png'
import { type Activity, api, type Entry } from './api'
import { useStore } from './store'
import { ago, clock, describe, hashPath, Mono, parentOf, rupees } from './ui'

// Five places to work, then two quieter ones for money and preferences.
const NAV = [
  { id: 'overview', label: 'Overview', icon: House },
  { id: 'applications', label: 'Applications', icon: LayoutGrid },
  { id: 'projects', label: 'Projects', icon: Folder },
  { id: 'storage', label: 'Cloud Storage', icon: HardDrive },
  { id: 'renders', label: 'Renders', icon: Layers },
] as const
const MACHINE = [
  { id: 'resources', label: 'Resources', icon: Cpu },
  { id: 'network', label: 'Network', icon: Wifi },
] as const
const MORE = [
  { id: 'billing', label: 'Usage & Billing', icon: Wallet },
  { id: 'settings', label: 'Settings', icon: Settings },
] as const

export function Shell({ children }: { children: ReactNode }) {
  const { s, route, go, live, app, offlineSince, net } = useStore()
  const running = s.renders.filter((r) => r.state === 'rendering' || r.state === 'preparing').length
  const low = s.settings.low_balance_paise !== null && s.me.balance_paise < s.settings.low_balance_paise
  const quality = offlineSince || net.ping === null ? 'bad' : net.ping < 40 ? 'good' : net.ping < 80 ? 'warn' : 'bad'
  const link = (n: (typeof NAV)[number] | (typeof MACHINE)[number] | (typeof MORE)[number]) => (
    <button key={n.id} className={route[0] === n.id ? 'on' : ''} onClick={() => go(n.id)} title={n.label} aria-current={route[0] === n.id ? 'page' : undefined}>
      <n.icon size={18} />
      <span>{n.label}</span>
      {n.id === 'renders' && running > 0 && <em>{running}</em>}
    </button>
  )

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <img src={icon} alt="" />
          <strong>{brand.name}</strong>
        </div>
        <nav aria-label="Main">{NAV.map(link)}</nav>
        <span className="label nav-label">Cloud machine</span>
        <nav aria-label="Cloud machine">{MACHINE.map(link)}</nav>
        <div className="sidebar-foot">
          <button className={`wallet${low ? ' low' : ''}`} onClick={() => go('billing')} title="Credits">
            <span className="label">{low ? 'Credits low' : 'Credits'}</span>
            <strong>{rupees(s.me.balance_paise)}</strong>
          </button>
          <nav aria-label="Account">{MORE.map(link)}</nav>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <GlobalSearch />
          <span className="grow" />
          {live && (
            <button className="session-pill" onClick={() => go('overview')} title="Session details">
              <i />
              {app(live.app_id)?.name} {live.state === 'running' && live.started_at ? <Tick from={live.started_at} /> : 'starting'}
            </button>
          )}
          <Notifications low={low} />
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
      <Search size={16} />
      <input
        ref={input}
        value={q}
        placeholder="Search"
        aria-label="Search projects, apps and files"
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
          {projects.length + apps.length + files.length === 0 && <p className="hint" style={{ padding: '4px 10px 10px' }}>Nothing matches "{q}".</p>}
          {projects.length > 0 && <h4>Projects</h4>}
          {projects.map((p) => (
            <button key={p.id} onClick={() => pick(`projects/${p.id}`)}>
              <Mono name={app(p.app_id)?.name ?? p.name} size={24} dim /> {p.name}
            </button>
          ))}
          {apps.length > 0 && <h4>Apps</h4>}
          {apps.map((a) => (
            <button key={a.id} onClick={() => pick('applications')}>
              <Mono name={a.name} size={24} /> {a.name}
            </button>
          ))}
          {files.length > 0 && <h4>Files</h4>}
          {files.map((f) => (
            <button key={f.path} onClick={() => pick(`storage/${hashPath(parentOf(f.path))}`)}>
              <HardDrive size={15} /> {f.name} <small>{parentOf(f.path) || 'Drive'}</small>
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
    api<Activity[]>('/activity').then((a) => setItems(a.slice(0, 10)), () => setItems([]))
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open])

  return (
    <div className="menu" ref={ref}>
      <button className="icon" aria-label="Notifications" title="Notifications" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Bell size={18} />
        {(low || failed) && <b className="dot" />}
      </button>
      {open && (
        <div className="menu-list notes">
          <h4>Recent</h4>
          {low && (
            <button onClick={() => { setOpen(false); go('billing') }}>
              <span>Credits are low: {rupees(s.me.balance_paise)} left</span>
              <small>Add credits</small>
            </button>
          )}
          {failed && (
            <button onClick={() => { setOpen(false); go('renders') }}>
              <span>A render job failed</span>
              <small>Open Renders</small>
            </button>
          )}
          {items === null && <div className="skeleton" style={{ height: 40 }} />}
          {items?.length === 0 && !low && !failed && <p className="hint" style={{ padding: '0 10px 10px' }}>Nothing yet.</p>}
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
