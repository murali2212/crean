import { AlertTriangle, Bell, ChevronLeft, ChevronRight, CreditCard, File, Folder, HardDrive, House, LayoutGrid, MonitorPlay, Search, Settings, Wallet } from 'lucide-react'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import brand from '../../../brand/brand.json'
import icon from '../../../brand/icon.png'
import { type Activity, api, type Entry } from './api'
import { useStore } from './store'
import { AppIcon, ago, Bar, bytes, Chip, clock, describe, hashPath, parentOf, rupees, runway, StatusDot } from './ui'
import { endedText } from './pages/Machine'

export const PAGES = [
  { id: 'home', label: 'Home', icon: House },
  { id: 'projects', label: 'My Projects', icon: Folder },
  { id: 'apps', label: 'Applications', icon: LayoutGrid },
  { id: 'drive', label: 'Cloud Drive', icon: HardDrive },
  { id: 'renders', label: 'Render Queue', icon: MonitorPlay },
  { id: 'billing', label: 'Credits & Billing', icon: CreditCard },
  { id: 'settings', label: 'Settings', icon: Settings },
] as const

/** Ember, white and dusk lights drifting behind every page. */
export const Glows = () => <div className="glows" aria-hidden><i /><i /><i /></div>

/** Re-renders itself every second so only this text updates, not the page. */
export function Tick({ from }: { from: number }) {
  const [, bump] = useState(0)
  useEffect(() => {
    const id = setInterval(() => bump((n) => n + 1), 1000)
    return () => clearInterval(id)
  }, [])
  return <>{clock(Date.now() / 1000 - from)}</>
}

export function useQuality(): { quality: 'good' | 'fair' | 'poor'; label: string } {
  const { net, offlineSince } = useStore()
  if (offlineSince || net.ping === null || (net.mbps !== null && net.mbps < 5) || net.ping > 120) return { quality: 'poor', label: 'Poor' }
  if (net.ping > 40 || (net.mbps !== null && net.mbps < 15)) return { quality: 'fair', label: 'Fair' }
  return { quality: 'good', label: 'Good' }
}

export function ConnectionIndicator() {
  const { net } = useStore()
  const q = useQuality()
  return (
    <div className="connection glass" title="Connection to Cura. Measured to the cloud machine itself once streaming is connected.">
      <StatusDot quality={q.quality} />
      {q.label}
      <span className="num">{net.mbps === null ? '—' : Math.round(net.mbps)} Mbps · {net.ping === null ? '—' : Math.round(net.ping)} ms</span>
    </div>
  )
}

export function Shell({ children }: { children: ReactNode }) {
  const { s, route, go, live, app, offlineSince, refresh, addCredits, openControlCenter } = useStore()
  const narrow = useNarrow(1100)
  const [manual, setManual] = useState(() => localStorage.getItem('sidebar') === 'collapsed')
  const collapsed = narrow || manual
  const page = PAGES.find((p) => p.id === route[0]) ?? PAGES[0]
  const running = s.renders.filter((r) => r.state === 'rendering' || r.state === 'preparing').length
  const low = s.settings.low_balance_paise !== null && s.me.balance_paise < s.settings.low_balance_paise
  const blender = app('blender')
  const { used_bytes, quota_bytes } = s.storage
  const [palette, setPalette] = useState(false)

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPalette(true)
      }
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])

  return (
    <>
      <Glows />
      <div className={`shell${collapsed ? ' collapsed' : ''}`}>
        <aside className="sidebar">
          <div className="logo">
            <img src={icon} alt="" />
            <div className="hide-collapsed"><strong>{brand.name}</strong><span className="label">Cloud studio</span></div>
          </div>
          <nav className="nav" aria-label="Main">
            {PAGES.map((n) => (
              <button key={n.id} className={route[0] === n.id ? 'on' : ''} onClick={() => go(n.id)} title={n.label} aria-current={route[0] === n.id ? 'page' : undefined}>
                <n.icon size={20} />
                <span className="hide-collapsed">{n.label}</span>
                {n.id === 'renders' && running > 0 && <em aria-label={`${running} running`}>{running}</em>}
              </button>
            ))}
          </nav>

          <div className="side-foot">
            <button className="side-card glass hide-collapsed" onClick={() => go('drive')} style={{ display: 'block', textAlign: 'left', minHeight: 0, borderRadius: 22 }}>
              <span className="row" style={{ justifyContent: 'space-between' }}><span className="label">Storage</span><span className="label">{Math.round((used_bytes / quota_bytes) * 100)}%</span></span>
              <span style={{ display: 'block', marginTop: 6 }}><strong>{bytes(used_bytes)}</strong> <span className="muted">of {bytes(quota_bytes)}</span></span>
              <Bar value={Math.max(used_bytes / quota_bytes, 0.02)} label="Storage used" />
            </button>
            <div className="balance-card dark hide-collapsed">
              <div className="ember-glow" />
              <span className="row" style={{ justifyContent: 'space-between' }}><span className="label">Balance</span>{low && <Chip tone="warn">Low</Chip>}</span>
              <strong>{rupees(s.me.balance_paise)}</strong>
              <small>≈ {runway(s.me.balance_paise, blender?.rate_paise_per_hour)} of Blender</small>
              <button className={low ? 'ember' : ''} onClick={() => addCredits()}>Add credits</button>
            </div>
            {collapsed && (
              <button className="icon round" title={`Balance ${rupees(s.me.balance_paise)}`} aria-label={`Balance ${rupees(s.me.balance_paise)}, add credits`} onClick={() => addCredits()} style={low ? { borderColor: 'var(--ember)' } : undefined}>
                <Wallet size={18} />
              </button>
            )}
            <button className="profile" onClick={() => go('settings/account')} title={s.me.email}>
              <span className="avatar">{s.me.name[0]?.toUpperCase()}</span>
              <span className="hide-collapsed" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
                <strong>{s.me.name}</strong>
                <small>{s.me.test_mode ? 'Test mode' : 'Prepaid wallet'}</small>
              </span>
            </button>
            {!narrow && (
              <button className="icon plain small collapse-btn" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => { localStorage.setItem('sidebar', manual ? 'open' : 'collapsed'); setManual(!manual) }}>
                {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
              </button>
            )}
          </div>
        </aside>

        <div className="main">
          <header className="topbar">
            <h1>{page.label}</h1>
            <button className="search-button" onClick={() => setPalette(true)} aria-label="Search projects, apps and files (Ctrl K)">
              <Search size={18} /> Search projects, apps, files <kbd>Ctrl K</kbd>
            </button>
            {live && (
              <button className="session-pill" onClick={() => openControlCenter()} title="Open the Control Center">
                <StatusDot live />
                <span className="hide-narrow">{app(live.app_id)?.name} {app(live.app_id)?.version}</span>
                <span className="num">{live.state === 'running' && live.started_at ? <Tick from={live.started_at} /> : 'Starting'}</span>
                <b aria-hidden><ChevronRight size={18} /></b>
              </button>
            )}
            <Notifications low={low} />
            <AccountMenu />
          </header>
          {offlineSince && (
            <div className="banner dark" role="alert">
              <StatusDot quality="poor" />
              <span><strong>You're offline.</strong> Opening apps and uploads are paused. Anything running in the cloud keeps running.</span>
              <button className="small" onClick={() => refresh()}>Try again</button>
            </div>
          )}
          <div className="page">
            <div key={route.join('/')} className="page-enter">{children}</div>
          </div>
        </div>
      </div>
      <ConnectionIndicator />
      {palette && <Palette onClose={() => setPalette(false)} />}
    </>
  )
}

export function useNarrow(px: number) {
  const [narrow, setNarrow] = useState(() => innerWidth < px)
  useEffect(() => {
    const mq = matchMedia(`(max-width: ${px - 1}px)`)
    const on = () => setNarrow(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [px])
  return narrow
}

type Hit = { key: string; group: 'Projects' | 'Applications' | 'Files'; title: string; sub: string; lead: ReactNode; go: () => void }

function Palette({ onClose }: { onClose: () => void }) {
  const { s, go, app, live, open } = useStore()
  const [q, setQ] = useState('')
  const [files, setFiles] = useState<Entry[]>([])
  const [at, setAt] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => input.current?.focus(), [])
  useEffect(() => {
    if (q.trim().length < 2) return setFiles([])
    const t = setTimeout(() => api<Entry[]>(`/drive/search?q=${encodeURIComponent(q)}`).then((r) => setFiles(r.slice(0, 6)), () => setFiles([])), 200)
    return () => clearTimeout(t)
  }, [q])

  const hits = useMemo<Hit[]>(() => {
    const needle = q.trim().toLowerCase()
    const match = (t: string) => !needle || t.toLowerCase().includes(needle)
    const projects = s.projects.filter((p) => match(p.name)).slice(0, 5).map<Hit>((p) => ({
      key: 'p' + p.id, group: 'Projects', title: p.name,
      sub: `${app(p.app_id)?.name} ${app(p.app_id)?.version ?? ''} · ${bytes(p.size_bytes)}${live?.project_id === p.id ? ' · Open now' : ''}`,
      lead: <AppIcon app={app(p.app_id)} size={44} />, go: () => go(`projects/${p.id}`),
    }))
    const apps = s.apps.filter((a) => a.status !== 'planned' && match(a.name)).map<Hit>((a) => ({
      key: 'a' + a.id, group: 'Applications', title: a.name,
      sub: `v${a.version} · ${a.rate_paise_per_hour ? `₹${a.rate_paise_per_hour / 100} / hour` : ''} · ${live?.app_id === a.id ? 'Running' : a.status === 'available' ? 'Available' : 'Coming soon'}`,
      lead: <AppIcon app={a} size={44} />, go: () => (a.status === 'available' ? open(a.id) : go('apps')),
    }))
    const found = files.map<Hit>((f) => ({
      key: 'f' + f.path, group: 'Files', title: f.name, sub: `${parentOf(f.path) || 'Cloud Drive'}${f.is_dir ? '' : ` · ${bytes(f.size)}`}`,
      lead: <span className="ftype">{f.is_dir ? <Folder size={16} /> : <File size={16} />}</span>, go: () => go(`drive/${hashPath(parentOf(f.path))}`),
    }))
    return [...projects, ...apps, ...found]
  }, [q, s, files, app, go, live, open])

  useEffect(() => setAt(0), [q])
  const pick = (h: Hit) => {
    onClose()
    h.go()
  }
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') onClose()
    if (e.key === 'ArrowDown') { e.preventDefault(); setAt((i) => Math.min(i + 1, hits.length - 1)) }
    if (e.key === 'ArrowUp') { e.preventDefault(); setAt((i) => Math.max(i - 1, 0)) }
    if (e.key === 'Enter' && hits[at]) pick(hits[at])
  }

  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette" role="dialog" aria-label="Search" onKeyDown={onKey}>
        <div className="ember-glow" />
        <div className="palette-input">
          <Search size={22} />
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search projects, applications and files" aria-label="Search" />
          <kbd>Esc</kbd>
        </div>
        <div className="palette-list" role="listbox">
          {hits.length === 0 && <div className="empty"><strong>Nothing matches "{q}"</strong><p>Try a project name, an app, or a file name.</p></div>}
          {hits.map((h, i) => (
            <div key={h.key}>
              {(i === 0 || hits[i - 1].group !== h.group) && <span className="label">{h.group}</span>}
              <button className={`palette-item${i === at ? ' on' : ''}`} role="option" aria-selected={i === at} onMouseEnter={() => setAt(i)} onClick={() => pick(h)}>
                {h.lead}
                <span><strong>{h.title}</strong><small>{h.sub}</small></span>
                <ChevronRight size={18} />
              </button>
            </div>
          ))}
        </div>
        <footer><span>↑ ↓ move</span><span>Enter open</span><span>Esc close</span></footer>
      </div>
    </div>
  )
}

function Notifications({ low }: { low: boolean }) {
  const { s, go, app, addCredits } = useStore()
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<Activity[] | null>(null)
  const [readUpTo, setReadUpTo] = useState(() => Number(localStorage.getItem('notes-read') ?? 0))
  const ref = useRef<HTMLDivElement>(null)
  const failed = s.renders.filter((r) => r.state === 'failed').slice(0, 2)
  const last = s.session
  const ended = last && last.ended_at && Date.now() / 1000 - last.ended_at < 3600 ? last : null
  const version = s.renders.length + s.projects.length + (s.session?.state ?? '') + s.me.balance_paise

  useEffect(() => {
    api<Activity[]>('/activity').then((a) => setItems(a.slice(0, 8)), () => setItems([]))
  }, [version])
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open])

  const unread = (items ?? []).some((a) => a.id > readUpTo)
  const markAll = () => {
    const top = Math.max(0, ...(items ?? []).map((a) => a.id))
    localStorage.setItem('notes-read', String(top))
    setReadUpTo(top)
  }
  const goto = (path: string) => {
    setOpen(false)
    go(path)
  }

  return (
    <div className="menu" ref={ref}>
      <button className="icon round glass" aria-label={`Notifications${unread || low ? ', unread' : ''}`} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Bell size={20} />
        {(unread || low || failed.length > 0) && <b className="unread" />}
      </button>
      {open && (
        <div className="popover notes" role="dialog" aria-label="Notifications">
          <header><h3>Notifications</h3><button className="link small" onClick={markAll} disabled={!unread}>Mark all read</button></header>
          {low && (
            <div className="note unseen">
              <span className="noteicon warn"><Wallet size={16} /></span>
              <div className="grow"><p><strong>Credits are low</strong> · <span className="num">{rupees(s.me.balance_paise)}</span> left</p><button className="link" onClick={() => { setOpen(false); addCredits() }}>Add credits</button></div>
            </div>
          )}
          {failed.map((r) => (
            <div key={r.id} className="note unseen">
              <span className="noteicon bad"><AlertTriangle size={16} /></span>
              <div className="grow"><p><strong>Render failed</strong> · {r.name}</p><button className="link" onClick={() => goto('renders')}>Open Render Queue</button></div>
            </div>
          ))}
          {ended && (
            <div className="note">
              <span className="noteicon"><MonitorPlay size={16} /></span>
              <div className="grow"><p><strong>{app(ended.app_id)?.name} session ended</strong></p><small>{endedText(ended)} · {rupees(ended.charged_paise)}</small></div>
            </div>
          )}
          {items === null && <div className="skeleton" style={{ height: 50, margin: 10 }} />}
          {items?.length === 0 && !low && failed.length === 0 && <p className="muted" style={{ padding: 10 }}>Nothing yet. Activity on your account shows up here.</p>}
          {items?.map((a) => (
            <div key={a.id} className={`note${a.id > readUpTo ? ' unseen' : ''}`}>
              <span className="noteicon"><i className="dot" style={{ background: 'var(--ember)' }} /></span>
              <div className="grow"><p>{describe(a, s.apps)}</p><small>{ago(a.at)}</small></div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function AccountMenu() {
  const { s, go, addCredits, openControlCenter } = useStore()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open])
  const pick = (f: () => void) => {
    setOpen(false)
    f()
  }
  return (
    <div className="menu" ref={ref}>
      <button className="avatar" style={{ border: 0, minHeight: 0, padding: 0, width: 52, height: 52, fontSize: 18 }} aria-label="Account menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        {s.me.name[0]?.toUpperCase()}
      </button>
      {open && (
        <div className="popover" role="menu">
          <header style={{ display: 'flex', gap: 12, justifyContent: 'flex-start' }}>
            <span className="avatar">{s.me.name[0]?.toUpperCase()}</span>
            <span><strong>{s.me.name}</strong><br /><small>{s.me.email}</small></span>
          </header>
          <span className="chip" style={{ margin: '0 10px 8px' }}>Prepaid wallet · <span className="num">{rupees(s.me.balance_paise)}</span></span>
          <hr />
          <button role="menuitem" onClick={() => pick(() => go('settings/account'))}>Account settings</button>
          <button role="menuitem" onClick={() => pick(() => go('billing'))}>Credits &amp; Billing</button>
          <button role="menuitem" onClick={() => pick(() => addCredits())}>Add credits</button>
          <button role="menuitem" onClick={() => pick(() => openControlCenter())}>Control Center</button>
        </div>
      )}
    </div>
  )
}
