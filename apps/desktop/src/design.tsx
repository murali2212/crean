/* Shared shell built from the design files: Sidebar.dc.html, TopBar.dc.html and Conn.dc.html.
   Every style string is copied from those files; css() turns it into a React style object,
   so the values stay character for character the same as the design. */
import { type CSSProperties, useEffect, useMemo, useRef, useState } from 'react'
import brand from '../../../brand/brand.json'
import { type Activity, api, type Entry } from './api'
import { useStore } from './store'
import { ago, bytes, clock, describe, hashPath, parentOf, rupees, runway } from './ui'

const cache = new Map<string, CSSProperties>()
/** 'font-size: 14px; -webkit-backdrop-filter: blur(4px)' -> { fontSize: '14px', WebkitBackdropFilter: 'blur(4px)' } */
export function css(text: string): CSSProperties {
  const hit = cache.get(text)
  if (hit) return hit
  const out: Record<string, string> = {}
  // split on ';' that is not inside parentheses (gradients and urls contain ';'-free commas, but be safe)
  let depth = 0, start = 0
  const decls: string[] = []
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '(') depth++
    else if (c === ')') depth--
    else if (c === ';' && depth === 0) { decls.push(text.slice(start, i)); start = i + 1 }
  }
  decls.push(text.slice(start))
  for (const d of decls) {
    const at = d.indexOf(':')
    if (at < 0) continue
    const prop = d.slice(0, at).trim()
    const value = d.slice(at + 1).trim()
    if (!prop) continue
    const key = prop.startsWith('-webkit-') ? 'Webkit' + camel(prop.slice(8)) : camel(prop)
    out[key] = value
  }
  cache.set(text, out as CSSProperties)
  return out as CSSProperties
}
const camel = (p: string) => p.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())

export const pad2 = (n: number) => String(n).padStart(2, '0')
export const hms = (s: number) => clock(s)

/** Re-renders every second so a running timer stays live. */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(id)
  }, [ms])
  return now
}

// ---- Sidebar.dc.html ------------------------------------------------------------------------

const NAV = [
  { id: 'home', label: 'Home', d: 'M3 11.5 12 4l9 7.5M5.5 10v9.5h13V10' },
  { id: 'projects', label: 'My Projects', d: 'M3 7.5A1.5 1.5 0 0 1 4.5 6H9l2 2h8.5A1.5 1.5 0 0 1 21 9.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z' },
  { id: 'apps', label: 'Applications', d: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z' },
  { id: 'drive', label: 'Cloud Drive', d: 'M3 15.5 6 5h12l3 10.5M3 15.5V19h18v-3.5M3 15.5h18M17 17.3h.01' },
  { id: 'renders', label: 'Render Queue', d: 'M4 5h16v11H4zM8 20h8M12 16v4M10.5 8.5l3.5 2-3.5 2z' },
  { id: 'billing', label: 'Credits & Billing', d: 'M3 7h18v12H3zM3 11h18M7 15h4' },
  { id: 'settings', label: 'Settings', d: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM4 12h2M18 12h2M12 4v2M12 18v2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M6.3 17.7l1.4-1.4M16.3 7.7l1.4-1.4' },
] as const
export const PAGE_TITLES: Record<string, string> = Object.fromEntries(NAV.map((n) => [n.id, n.label]))

export function useLow() {
  const { s } = useStore()
  return s.settings.low_balance_paise !== null && s.me.balance_paise < s.settings.low_balance_paise
}

export function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle?: () => void }) {
  const { s, route, go, app, addCredits } = useStore()
  const low = useLow()
  const rc = s.renders.filter((r) => r.state === 'rendering' || r.state === 'preparing' || r.state === 'queued').length
  const blender = app('blender')
  const { used_bytes, quota_bytes } = s.storage
  const share = quota_bytes ? used_bytes / quota_bytes : 0
  const pct = Math.round(share * 100)
  const initial = s.me.name[0]?.toUpperCase() ?? ''

  const rootStyle = 'position: relative; z-index: 5; box-sizing: border-box; display: flex; flex-direction: column; width: ' + (collapsed ? '84' : '248') + 'px; height: 100%; min-height: 100vh; padding: 18px ' + (collapsed ? '14' : '16') + 'px 18px; font-family: Urbanist, system-ui, sans-serif; color: #1C1B1A; background: rgba(251,250,247,0.42); -webkit-backdrop-filter: blur(28px); backdrop-filter: blur(28px); border-right: 1px solid rgba(255,255,255,0.7); transition: width .35s cubic-bezier(.2,.8,.2,1)'
  const glowStyle = 'position: absolute; right: -40px; top: -50px; width: 150px; height: 150px; border-radius: 50%; background: radial-gradient(circle, ' + (low ? '#FF3D00' : '#FF7A2E') + ' 0%, rgba(255,90,31,0) 68%); filter: blur(14px); opacity: ' + (low ? '1' : '.75') + '; animation: cBreathe 4s ease-in-out infinite'
  const addStyle = 'position: relative; display: flex; align-items: center; justify-content: center; height: 36px; border-radius: 99px; text-decoration: none; font-weight: 600; font-size: 14px; ' + (low ? 'background: linear-gradient(135deg,#FF7A2E,#F0461A); color: #fff' : 'background: rgba(255,255,255,0.12); color: #F4F1EC')
  const footStyle = 'display: flex; align-items: center; gap: 10px; margin-top: 10px; padding-top: 10px; border-top: 1px solid rgba(28,27,26,0.08); flex-direction: ' + (collapsed ? 'column' : 'row') + '; justify-content: space-between'
  const chevStyle = 'transition: transform .3s; transform: rotate(' + (collapsed ? '180' : '0') + 'deg)'

  return (
    <nav aria-label="Main" style={css(rootStyle)}>
      <div style={css('display: flex; align-items: center; gap: 12px; height: 56px; padding: 0 6px')}>
        <div style={css('position: relative; width: 40px; height: 40px; flex: 0 0 40px; border-radius: 14px; background: #1C1B1A; overflow: hidden')}>
          <div style={css('position: absolute; left: 6px; top: 10px; width: 30px; height: 30px; border-radius: 50%; background: radial-gradient(circle at 40% 40%, #FFD2A8 0%, #FF7A2E 40%, #F0461A 75%); filter: blur(1px)')} />
        </div>
        {!collapsed && (
          <div style={css('display: flex; flex-direction: column; line-height: 1.1')}>
            <span style={css('font-size: 22px; font-weight: 600; letter-spacing: -0.02em; color: #1C1B1A')}>{brand.name}</span>
            <span style={css("font-family: 'JetBrains Mono', monospace; font-size: 10.5px; letter-spacing: 0.08em; color: #5E5852")}>CLOUD STUDIO</span>
          </div>
        )}
      </div>

      <div style={css('display: flex; flex-direction: column; gap: 2px; margin-top: 12px')}>
        {NAV.map((n) => {
          const on = n.id === route[0]
          const hasBadge = n.id === 'renders' && rc > 0
          const style = 'position: relative; display: flex; align-items: center; gap: 12px; height: 42px; padding: 0 ' + (collapsed ? '0' : '14px') + '; justify-content: ' + (collapsed ? 'center' : 'flex-start') + '; border-radius: 16px; text-decoration: none; font-size: 15px; font-weight: ' + (on ? '600' : '500') + '; transition: background .25s, color .25s; ' + (on ? 'background: #1C1B1A; color: #FBFAF7; box-shadow: 0 12px 24px -14px rgba(28,27,26,.8);' : 'color: #3A3632; background: transparent;')
          const badgeStyle = collapsed
            ? 'position: absolute; top: 6px; right: 12px; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 99px; background: #F0461A; color: #fff; font-size: 11px; font-weight: 700; display: flex; align-items: center; justify-content: center; font-family: JetBrains Mono, monospace'
            : 'min-width: 24px; height: 22px; padding: 0 7px; border-radius: 99px; background: ' + (on ? '#FF6A2B' : '#F0461A') + '; color: ' + (on ? '#1C1B1A' : '#fff') + '; font-size: 12px; font-weight: 700; display: flex; align-items: center; justify-content: center; font-family: JetBrains Mono, monospace; animation: cPulse 1.8s ease-out infinite'
          return (
            <a key={n.id} href={`#/${n.id}`} aria-label={n.label} aria-current={on ? 'page' : undefined} style={css(style)} onClick={(e) => { e.preventDefault(); go(n.id) }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={css('flex: 0 0 20px')}><path d={n.d} /></svg>
              {!collapsed && <span style={css('flex: 1 1 auto')}>{n.label}</span>}
              {hasBadge && <span style={css(badgeStyle)}>{rc}</span>}
            </a>
          )
        })}
      </div>

      {collapsed && (
        <a href="#/drive" aria-label={`Storage: ${bytes(used_bytes)} of ${bytes(quota_bytes)}`} style={css('display: flex; justify-content: center; padding: 6px 0')} onClick={(e) => { e.preventDefault(); go('drive') }}>
          <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="16" fill="none" stroke="rgba(28,27,26,0.12)" strokeWidth="4" /><circle cx="20" cy="20" r="16" fill="none" stroke="#F0461A" strokeWidth="4" strokeLinecap="round" strokeDasharray={`${Math.max(share * 100.5, 6)} 100`} transform="rotate(-90 20 20)" /></svg>
        </a>
      )}

      {!collapsed && (
        <>
          {/* Pushes the balance and storage cards to the bottom. The file's fixed height 57px and width 215px
              (an editor drag) were removed on Murali's request, 2026-11-18. */}
          <div style={css('flex: 1 1 auto; min-height: 25px')} />
          <div style={css('position: relative; overflow: hidden; margin-top: 8px; padding: 14px; border-radius: 20px; background: #1C1B1A; color: #F4F1EC')}>
            <div style={css(glowStyle)} />
            <div style={css('position: relative; display: flex; justify-content: space-between; align-items: center')}>
              <span style={css("font-family: 'JetBrains Mono', monospace; font-size: 10.5px; letter-spacing: 0.08em; color: #B8B0A6")}>BALANCE</span>
              {low && <span style={css('font-size: 11.5px; font-weight: 700; padding: 3px 9px; border-radius: 99px; background: #FF6A2B; color: #1C1B1A')}>Low</span>}
            </div>
            <div style={css("position: relative; font-family: 'JetBrains Mono', monospace; font-size: 22px; font-weight: 500; margin: 4px 0 2px; letter-spacing: -0.02em")}>{rupees(s.me.balance_paise)}</div>
            <div style={css('position: relative; font-size: 12.5px; color: #B8B0A6; margin-bottom: 10px')}>≈ {runway(s.me.balance_paise, blender?.rate_paise_per_hour)} of Blender</div>
            <a href="#/billing" style={css(addStyle)} onClick={(e) => { e.preventDefault(); addCredits() }}>Add credits</a>
          </div>
        </>
      )}
      {collapsed && (
        <a href="#/billing" aria-label={`Credit balance ${rupees(s.me.balance_paise)}`} style={css('position: relative; display: flex; align-items: center; justify-content: center; width: 52px; height: 52px; margin: 8px auto 0; border-radius: 18px; background: #1C1B1A; color: #FBFAF7; text-decoration: none; font-weight: 700; font-size: 18px')} onClick={(e) => { e.preventDefault(); go('billing') }}>
          ₹{low && <span style={css('position: absolute; top: -3px; right: -3px; width: 13px; height: 13px; border-radius: 50%; background: #FF6A2B; border: 2px solid #E7E1D8')} />}
        </a>
      )}

      {!collapsed && (
        <a href="#/drive" style={css('display: block; text-decoration: none; color: #1C1B1A; padding: 12px 14px; border-radius: 18px; background: rgba(255,255,255,0.5); border: 1px solid rgba(255,255,255,0.8); height: 66px')} onClick={(e) => { e.preventDefault(); go('drive') }}>
          <div style={css('display: flex; justify-content: space-between; align-items: baseline')}>
            <span style={css("font-family: 'JetBrains Mono', monospace; font-size: 10.5px; letter-spacing: 0.08em; color: #5E5852")}>STORAGE</span>
            <span style={css("font-family: 'JetBrains Mono', monospace; font-size: 11px; color: #5E5852")}>{pct}%</span>
          </div>
          <div style={css('font-size: 14px; font-weight: 600; margin: 4px 0 8px')}>{bytes(used_bytes)} <span style={css('font-weight: 400; color: #5E5852')}>of {bytes(quota_bytes)}</span></div>
          <div style={css('height: 5px; border-radius: 99px; background: rgba(28,27,26,0.1); overflow: hidden')}><div style={{ ...css('min-width: 8px; height: 100%; border-radius: 99px; background: linear-gradient(90deg, #FFB27A, #F0461A)'), width: `${share * 100}%` }} /></div>
        </a>
      )}

      <div style={css(footStyle)}>
        <a href="#/settings/account" aria-label={`${s.me.name} — account settings`} style={css('display: flex; align-items: center; gap: 10px; text-decoration: none; color: #1C1B1A; min-width: 0')} onClick={(e) => { e.preventDefault(); go('settings/account') }}>
          <span style={css('width: 40px; height: 40px; flex: 0 0 40px; border-radius: 50%; background: radial-gradient(circle at 30% 30%, #FFE3C8, #FF8A45 55%, #C2410C); display: flex; align-items: center; justify-content: center; font-weight: 700; color: #1C1B1A')}>{initial}</span>
          {!collapsed && (
            <span style={css('display: flex; flex-direction: column; line-height: 1.2; min-width: 0')}>
              <span style={css('font-weight: 600; font-size: 14.5px')}>{s.me.name}</span>
              <span style={css('font-size: 12px; color: #5E5852')}>Prepaid wallet</span>
            </span>
          )}
        </a>
        {onToggle && (
          <button onClick={onToggle} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} style={css('width: 36px; height: 36px; flex: 0 0 36px; border-radius: 50%; border: 1px solid rgba(28,27,26,0.14); background: rgba(255,255,255,0.6); display: flex; align-items: center; justify-content: center; cursor: pointer; color: #1C1B1A')}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={css(chevStyle)}><path d="M15 6l-6 6 6 6" /></svg>
          </button>
        )}
      </div>
    </nav>
  )
}

// ---- TopBar.dc.html -------------------------------------------------------------------------

type Hit = { key: string; group: 'PROJECTS' | 'APPLICATIONS' | 'FILES'; name: string; meta: string; dot: string; go: () => void }
const dot = (c: string) => 'width: 34px; height: 34px; flex: 0 0 34px; border-radius: 12px; background: ' + c
const APP_DOT: Record<string, string> = {
  blender: dot('radial-gradient(circle, #FFB27A, #F0461A)'),
  resolve: dot('radial-gradient(circle, #E9E3DA, #8C8379)'),
}
const PROJECT_DOT: Record<string, string> = {
  blender: dot('radial-gradient(circle at 30% 70%, #FF7A2E, #2A2520 70%)'),
  resolve: dot('linear-gradient(160deg, #B9C3D3, #1C1B1A)'),
}

export function TopBar({ title }: { title: string }) {
  const { s, go, app, live, open, addCredits, openControlCenter, refresh } = useStore()
  const low = useLow()
  const now = useNow()
  const [menu, setMenu] = useState<'none' | 'notif' | 'account' | 'search'>('none')
  const [items, setItems] = useState<Activity[] | null>(null)
  const [readUpTo, setReadUpTo] = useState(() => Number(localStorage.getItem('notes-read') ?? 0))
  const [signNote, setSignNote] = useState(false)
  const version = s.renders.length + s.projects.length + (s.session?.state ?? '') + s.me.balance_paise

  useEffect(() => {
    api<Activity[]>('/activity').then((a) => setItems(a.slice(0, 8)), () => setItems([]))
  }, [version])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setMenu('search') }
      if (e.key === 'Escape') setMenu('none')
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])

  const failed = s.renders.filter((r) => r.state === 'failed').slice(0, 2)
  const ended = s.session && s.session.ended_at ? s.session : null
  const unread = s.notices.length > 0 || low || failed.length > 0 || (items ?? []).some((a) => a.id > readUpTo)
  const markRead = () => {
    const top = Math.max(0, ...(items ?? []).map((a) => a.id))
    localStorage.setItem('notes-read', String(top))
    setReadUpTo(top)
  }
  const pick = (f: () => void) => { setMenu('none'); f() }
  const sessionApp = live ? `${app(live.app_id)?.name ?? ''} ${app(live.app_id)?.version ?? ''}`.trim() : ''
  const timer = live?.state === 'running' && live.started_at ? hms(now / 1000 - live.started_at) : '00:00:00'
  const blender = app('blender')
  const initial = s.me.name[0]?.toUpperCase() ?? ''

  return (
    <header style={css('position: relative; z-index: 30; box-sizing: border-box; display: flex; align-items: center; gap: 14px; height: 80px; padding: 0 32px; font-family: Urbanist, system-ui, sans-serif; color: #1C1B1A')}>
      <h1 style={css('margin: 0; font-size: 28px; font-weight: 600; letter-spacing: -0.02em; flex: 0 0 auto; white-space: nowrap')}>{title}</h1>
      <div style={css('flex: 1 1 auto; min-width: 0; display: flex; justify-content: center')}>
        <button onClick={() => setMenu('search')} aria-label="Search projects, applications and files (Ctrl+K)" style={css('width: 100%; max-width: 440px; height: 44px; border-radius: 999px; border: 1px solid rgba(255,255,255,0.85); background: rgba(255,255,255,0.55); -webkit-backdrop-filter: blur(18px); backdrop-filter: blur(18px); display: flex; align-items: center; gap: 10px; padding: 0 8px 0 16px; color: #5E5852; font: inherit; font-size: 14.5px; cursor: pointer; box-shadow: 0 10px 30px -20px rgba(80,50,20,.4)')}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          <span style={css('flex: 1 1 auto; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis')}>Search projects, apps, files</span>
          <kbd style={css("font-family: 'JetBrains Mono', monospace; font-size: 11.5px; padding: 5px 9px; border-radius: 99px; background: rgba(28,27,26,0.07); color: #3A3632")}>Ctrl K</kbd>
        </button>
      </div>

      {live && (
        <a href="#/control" aria-label={`Session running: ${sessionApp}, ${timer}. Open Control Center`} style={css('display: flex; align-items: center; gap: 10px; height: 44px; padding: 0 8px 0 14px; border-radius: 999px; background: #1C1B1A; color: #FBFAF7; text-decoration: none; font-size: 14px; font-weight: 600; white-space: nowrap; box-shadow: 0 14px 28px -16px rgba(240,70,26,.8)')} onClick={(e) => { e.preventDefault(); openControlCenter() }}>
          <span style={css('width: 9px; height: 9px; border-radius: 50%; background: #FF6A2B; animation: cPulse 1.6s ease-out infinite')} />
          <span>{sessionApp}</span>
          <span style={css("font-family: 'JetBrains Mono', monospace; font-weight: 500; color: #FFB27A")}>{live.state === 'running' ? timer : 'Starting'}</span>
          <span style={css('width: 30px; height: 30px; border-radius: 50%; background: rgba(255,255,255,0.12); display: flex; align-items: center; justify-content: center')}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg></span>
        </a>
      )}

      <button onClick={() => setMenu(menu === 'notif' ? 'none' : 'notif')} aria-label="Notifications" aria-expanded={menu === 'notif'} style={css('position: relative; width: 44px; height: 44px; flex: 0 0 44px; border-radius: 50%; border: 1px solid rgba(28,27,26,0.12); background: rgba(255,255,255,0.6); display: flex; align-items: center; justify-content: center; cursor: pointer; color: #1C1B1A')}>
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0" /></svg>
        {unread && <span style={css('position: absolute; top: 9px; right: 10px; width: 9px; height: 9px; border-radius: 50%; background: #F0461A; border: 2px solid #FBFAF7')} />}
      </button>
      <button onClick={() => setMenu(menu === 'account' ? 'none' : 'account')} aria-label="Account menu" aria-expanded={menu === 'account'} style={css('width: 44px; height: 44px; flex: 0 0 44px; border-radius: 50%; border: 0; padding: 0; cursor: pointer; background: radial-gradient(circle at 30% 30%, #FFE3C8, #FF8A45 55%, #C2410C); font: inherit; font-weight: 700; color: #1C1B1A')}>{initial}</button>

      {(menu === 'notif' || menu === 'account') && (
        <button onClick={() => setMenu('none')} aria-label="Close menu" style={css('position: fixed; inset: 0; z-index: 40; border: 0; background: transparent; cursor: default')} />
      )}

      {menu === 'notif' && (
        <div role="dialog" aria-label="Notifications" style={css('position: absolute; z-index: 50; top: 72px; right: 84px; width: 380px; border-radius: 28px; background: rgba(251,250,247,0.92); -webkit-backdrop-filter: blur(24px); backdrop-filter: blur(24px); border: 1px solid rgba(255,255,255,0.9); box-shadow: 0 40px 80px -30px rgba(60,40,20,.45); padding: 10px; animation: cRise .35s cubic-bezier(.2,.8,.2,1) both')}>
          <div style={css('display: flex; align-items: center; justify-content: space-between; padding: 10px 12px 8px')}>
            <span style={css('font-weight: 600; font-size: 16px')}>Notifications</span>
            <button onClick={markRead} style={css('border: 0; background: transparent; font: inherit; font-size: 13px; font-weight: 600; color: #B83A0B; cursor: pointer; padding: 6px 8px')}>Mark all read</button>
          </div>
          {s.notices.map((n) => (
            <div key={n.id} style={css('display: flex; gap: 12px; padding: 12px; border-radius: 20px; color: #1C1B1A; background: rgba(196,47,18,0.08)')}>
              <span style={css('width: 36px; height: 36px; flex: 0 0 36px; border-radius: 50%; background: rgba(196,47,18,0.12); color: #A42710; display: flex; align-items: center; justify-content: center')}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 7v6M12 17h.01" /></svg></span>
              <span style={{ ...css('display: flex; flex-direction: column; gap: 2px; font-size: 13.5px'), whiteSpace: 'pre-line' }}><strong style={css('font-weight: 600')}>{n.title}</strong><span style={css('color: #5E5852')}>{n.body}</span>
                <button onClick={async () => { await api(`/notices/${n.id}/read`, {}); refresh() }} style={css('align-self: flex-start; border: 0; background: transparent; font: inherit; font-size: 13px; font-weight: 600; color: #B83A0B; cursor: pointer; padding: 6px 0')}>I've read this</button></span>
            </div>
          ))}
          {low && (
            <a href="#/billing" style={css('display: flex; gap: 12px; padding: 12px; border-radius: 20px; text-decoration: none; color: #1C1B1A; background: linear-gradient(135deg, rgba(255,122,46,0.16), rgba(240,70,26,0.06))')} onClick={(e) => { e.preventDefault(); pick(() => addCredits()) }}>
              <span style={css('width: 36px; height: 36px; flex: 0 0 36px; border-radius: 50%; background: radial-gradient(circle, #FF7A2E, #F0461A); display: flex; align-items: center; justify-content: center; color: #fff; font-weight: 700')}>₹</span>
              <span style={css('display: flex; flex-direction: column; gap: 2px; font-size: 13.5px')}><strong style={css('font-weight: 600')}>Credits are running low</strong><span style={css('color: #5E5852')}>{rupees(s.me.balance_paise)} left — about {runway(s.me.balance_paise, blender?.rate_paise_per_hour)} of Blender. Add credits to keep sessions running.</span></span>
            </a>
          )}
          {failed.map((r) => (
            <a key={r.id} href="#/renders" style={css('display: flex; gap: 12px; padding: 12px; border-radius: 20px; text-decoration: none; color: #1C1B1A')} onClick={(e) => { e.preventDefault(); pick(() => go('renders')) }}>
              <span style={css('width: 36px; height: 36px; flex: 0 0 36px; border-radius: 50%; background: rgba(196,47,18,0.12); color: #A42710; display: flex; align-items: center; justify-content: center')}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 7v6M12 17h.01" /></svg></span>
              <span style={css('display: flex; flex-direction: column; gap: 2px; font-size: 13.5px')}><strong style={css('font-weight: 600')}>Render failed · {r.name}</strong><span style={css('color: #5E5852')}>Stopped at frame {r.frames_done} of {r.frames_total}. Finished frames are kept — retry to continue.</span>{r.ended_at && <span style={css("font-family: 'JetBrains Mono', monospace; font-size: 11px; color: #5E5852")}>{ago(r.ended_at)}</span>}</span>
            </a>
          ))}
          {ended && (
            <a href="#/billing" style={css('display: flex; gap: 12px; padding: 12px; border-radius: 20px; text-decoration: none; color: #1C1B1A')} onClick={(e) => { e.preventDefault(); pick(() => go('billing')) }}>
              <span style={css('width: 36px; height: 36px; flex: 0 0 36px; border-radius: 50%; background: rgba(28,27,26,0.07); display: flex; align-items: center; justify-content: center')}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2" /></svg></span>
              <span style={css('display: flex; flex-direction: column; gap: 2px; font-size: 13.5px')}><strong style={css('font-weight: 600')}>Session ended · {app(ended.app_id)?.name}</strong><span style={css('color: #5E5852')}>{ended.started_at && ended.ended_at ? `${duration(ended.ended_at - ended.started_at)} · ` : ''}{rupees(ended.charged_paise)} charged</span><span style={css("font-family: 'JetBrains Mono', monospace; font-size: 11px; color: #5E5852")}>{ago(ended.ended_at!)}</span></span>
            </a>
          )}
          {!low && failed.length === 0 && !ended && (items ?? []).slice(0, 3).map((a) => (
            <div key={a.id} style={css('display: flex; gap: 12px; padding: 12px; border-radius: 20px; color: #1C1B1A')}>
              <span style={css('width: 36px; height: 36px; flex: 0 0 36px; border-radius: 50%; background: rgba(28,27,26,0.07); display: flex; align-items: center; justify-content: center')} />
              <span style={css('display: flex; flex-direction: column; gap: 2px; font-size: 13.5px')}><strong style={css('font-weight: 600')}>{describe(a, s.apps)}</strong><span style={css("font-family: 'JetBrains Mono', monospace; font-size: 11px; color: #5E5852")}>{ago(a.at)}</span></span>
            </div>
          ))}
          <a href="#/home" style={css('display: block; text-align: center; padding: 12px; font-size: 13.5px; font-weight: 600; color: #1C1B1A; text-decoration: none')} onClick={(e) => { e.preventDefault(); pick(() => go('home')) }}>See all activity</a>
        </div>
      )}

      {menu === 'account' && (
        <div role="dialog" aria-label="Account" style={css('position: absolute; z-index: 50; top: 72px; right: 32px; width: 280px; border-radius: 28px; background: rgba(251,250,247,0.94); -webkit-backdrop-filter: blur(24px); backdrop-filter: blur(24px); border: 1px solid rgba(255,255,255,0.9); box-shadow: 0 40px 80px -30px rgba(60,40,20,.45); padding: 10px; animation: cRise .35s cubic-bezier(.2,.8,.2,1) both')}>
          <div style={css('display: flex; gap: 12px; align-items: center; padding: 12px')}>
            <span style={css('width: 44px; height: 44px; border-radius: 50%; background: radial-gradient(circle at 30% 30%, #FFE3C8, #FF8A45 55%, #C2410C); display: flex; align-items: center; justify-content: center; font-weight: 700')}>{initial}</span>
            <span style={css('display: flex; flex-direction: column; font-size: 13.5px')}><strong style={css('font-weight: 600; font-size: 15px')}>{s.me.name}</strong><span style={css('color: #5E5852')}>{s.me.email}</span></span>
          </div>
          <div style={css('margin: 0 12px 8px; display: inline-flex; font-size: 12px; font-weight: 600; padding: 4px 10px; border-radius: 99px; background: rgba(28,27,26,0.07)')}>Prepaid wallet · ₹ INR</div>
          <a href="#/settings/account" style={css('display: block; padding: 12px; border-radius: 16px; text-decoration: none; color: #1C1B1A; font-size: 14.5px; font-weight: 500')} onClick={(e) => { e.preventDefault(); pick(() => go('settings/account')) }}>Account settings</a>
          <a href="#/billing" style={css('display: block; padding: 12px; border-radius: 16px; text-decoration: none; color: #1C1B1A; font-size: 14.5px; font-weight: 500')} onClick={(e) => { e.preventDefault(); pick(() => go('billing')) }}>Credits &amp; Billing</a>
          <button onClick={() => setSignNote(true)} style={css('display: block; width: 100%; text-align: left; padding: 12px; border-radius: 16px; border: 0; background: transparent; font: inherit; font-size: 14.5px; font-weight: 500; color: #A42710; cursor: pointer')}>Sign out</button>
          {signNote && <div style={css('margin: 0 12px 10px; font-size: 12.5px; color: #5E5852')}>Sign-out comes with real accounts. This build has one local user.</div>}
        </div>
      )}

      {menu === 'search' && <Search onClose={() => setMenu('none')} open={open} />}
    </header>
  )
}

function duration(sec: number) {
  const m = Math.max(1, Math.round(sec / 60))
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`
}

function Search({ onClose, open }: { onClose: () => void; open: (appId: string) => Promise<void> }) {
  const { s, go, app, live } = useStore()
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
    const projects = s.projects.map<Hit>((p) => ({
      key: 'p' + p.id, group: 'PROJECTS', name: p.name,
      meta: `${app(p.app_id)?.name ?? ''} ${app(p.app_id)?.version ?? ''} · ${bytes(p.size_bytes)}${live?.project_id === p.id ? ' · Open now' : ''}`,
      dot: PROJECT_DOT[p.app_id] ?? dot('rgba(28,27,26,0.08)'), go: () => go(`projects/${p.id}`),
    })).filter((h) => match(h.name + ' ' + h.meta)).slice(0, 5)
    const apps = s.apps.filter((a) => a.status !== 'planned').map<Hit>((a) => ({
      key: 'a' + a.id, group: 'APPLICATIONS', name: a.name,
      meta: `v${a.version} · ${a.rate_paise_per_hour ? `₹${a.rate_paise_per_hour / 100} / hour` : ''} · ${live?.app_id === a.id ? 'Running' : a.status === 'available' ? 'Available' : 'Coming soon'}`,
      dot: APP_DOT[a.id] ?? dot('radial-gradient(circle, #E7E1D8, #9C948A)'), go: () => (a.status === 'available' ? void open(a.id) : go('apps')),
    })).filter((h) => match(h.name + ' ' + h.meta))
    const found = files.map<Hit>((f) => ({
      key: 'f' + f.path, group: 'FILES', name: f.name, meta: `${(parentOf(f.path) || 'Cloud Drive').replace(/^Projects\//, '').replace(/\//g, ' / ')}${f.is_dir ? '' : ` · ${bytes(f.size)}`}`,
      dot: dot('rgba(28,27,26,0.08)'), go: () => go(`drive/${hashPath(parentOf(f.path))}`),
    }))
    return [...projects, ...apps, ...found]
  }, [q, s, files, app, go, live, open])
  useEffect(() => setAt(0), [q])
  const pick = (h: Hit) => { onClose(); h.go() }
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setAt((i) => Math.min(i + 1, hits.length - 1)) }
    if (e.key === 'ArrowUp') { e.preventDefault(); setAt((i) => Math.max(i - 1, 0)) }
    if (e.key === 'Enter' && hits[at]) pick(hits[at])
  }
  const groups = (['PROJECTS', 'APPLICATIONS', 'FILES'] as const).map((g) => ({ name: g, items: hits.filter((h) => h.group === g) })).filter((g) => g.items.length)

  return (
    <div style={css('position: fixed; inset: 0; z-index: 60; display: flex; justify-content: center; align-items: flex-start; padding-top: 96px')}>
      <button onClick={onClose} aria-label="Close search" style={css('position: absolute; inset: 0; border: 0; background: rgba(40,30,20,0.28); -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px); cursor: default')} />
      <div role="dialog" aria-label="Search" onKeyDown={onKey} style={css('position: relative; width: 640px; max-width: calc(100% - 32px); border-radius: 32px; background: rgba(251,250,247,0.95); border: 1px solid rgba(255,255,255,0.9); box-shadow: 0 50px 100px -30px rgba(60,40,20,.55); overflow: hidden; animation: cRise .35s cubic-bezier(.2,.8,.2,1) both')}>
        <div style={css('position: absolute; right: -80px; top: -120px; width: 260px; height: 260px; border-radius: 50%; background: radial-gradient(circle, #FF7A2E, rgba(255,90,31,0) 68%); filter: blur(30px); opacity: .5; pointer-events: none')} />
        <label style={css('position: relative; display: flex; align-items: center; gap: 12px; padding: 20px 24px; border-bottom: 1px solid rgba(28,27,26,0.08)')}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#5E5852" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          <span style={css('position: absolute; left: -9999px')}>Search {brand.name}</span>
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search projects, applications and files" style={css('flex: 1 1 auto; border: 0; background: transparent; outline: none; font: inherit; font-size: 18px; color: #1C1B1A')} />
          <kbd style={css("font-family: 'JetBrains Mono', monospace; font-size: 11px; padding: 5px 9px; border-radius: 99px; background: rgba(28,27,26,0.07)")}>Esc</kbd>
        </label>
        <div style={css('position: relative; max-height: 420px; overflow: auto; padding: 8px 12px 12px')}>
          {groups.map((g) => (
            <div key={g.name}>
              <div style={css("padding: 12px 12px 6px; font-family: 'JetBrains Mono', monospace; font-size: 11px; letter-spacing: .08em; color: #5E5852")}>{g.name}</div>
              {g.items.map((r) => (
                <a key={r.key} href="#" onClick={(e) => { e.preventDefault(); pick(r) }} onMouseEnter={() => setAt(hits.indexOf(r))} style={{ ...css('display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 16px; text-decoration: none; color: #1C1B1A'), background: hits[at] === r ? 'rgba(28,27,26,0.06)' : undefined }}>
                  <span style={css(r.dot)} />
                  <span style={css('flex: 1 1 auto; display: flex; flex-direction: column; font-size: 14.5px')}><span style={css('font-weight: 600')}>{r.name}</span><span style={css('font-size: 12.5px; color: #5E5852')}>{r.meta}</span></span>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#5E5852" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
                </a>
              ))}
            </div>
          ))}
          {groups.length === 0 && <div style={css('padding: 36px 12px; text-align: center; color: #5E5852; font-size: 14.5px')}>No matches for “{q}”. Try a project name, an application or a file name.</div>}
        </div>
        <div style={css("position: relative; display: flex; gap: 18px; padding: 12px 24px; border-top: 1px solid rgba(28,27,26,0.08); font-family: 'JetBrains Mono', monospace; font-size: 11px; color: #5E5852")}><span>↑ ↓ move</span><span>Enter open</span><span>Esc close</span></div>
      </div>
    </div>
  )
}

// ---- Conn.dc.html ---------------------------------------------------------------------------

export function Conn({ quality, mbps, ping, dark = false }: { quality: 'good' | 'fair' | 'poor'; mbps: number | null; ping: number | null; dark?: boolean }) {
  const c = { good: '#2F9E63', fair: '#E0A100', poor: '#E5391B' }[quality]
  const label = { good: 'Good', fair: 'Fair', poor: 'Poor' }[quality]
  const m = mbps === null ? '—' : Math.round(mbps)
  const p = ping === null ? '—' : Math.round(ping)
  const dotStyle = 'width: 9px; height: 9px; border-radius: 50%; background: ' + c + '; box-shadow: 0 0 0 4px ' + c + '33; animation: cBlink 2.4s ease-in-out infinite'
  const root = 'box-sizing: border-box; display: inline-flex; align-items: center; gap: 8px; height: 36px; padding: 0 14px; border-radius: 999px; font-family: Urbanist, system-ui, sans-serif; font-size: 13px; white-space: nowrap; ' + (dark ? 'background: rgba(20,19,18,0.7); color: #EDE8E1; border: 1px solid rgba(255,255,255,0.1);' : 'background: rgba(251,250,247,0.75); color: #1C1B1A; border: 1px solid rgba(255,255,255,0.9); box-shadow: 0 12px 30px -18px rgba(60,40,20,.5);') + ' -webkit-backdrop-filter: blur(18px); backdrop-filter: blur(18px)'
  return (
    <div role="status" aria-label={`Connection ${label}, ${m} megabits per second, ${p} milliseconds ping`} style={css(root)}>
      <span style={css(dotStyle)} />
      <span style={css('font-weight: 600')}>{label}</span>
      <span style={css("font-family: 'JetBrains Mono', monospace; font-size: 11.5px; opacity: .8")}>{m} Mbps · {p} ms</span>
    </div>
  )
}
