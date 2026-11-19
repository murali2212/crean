import { type ReactNode, useEffect, useState } from 'react'
import { Conn, css, PAGE_TITLES, Sidebar, TopBar } from './design'
import { api, type Notice } from './api'
import { useStore } from './store'
import { clock } from './ui'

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

/** Layout from the design files: root, drifting orbs, Sidebar.dc.html, a column holding TopBar.dc.html
    and the screen, and Conn.dc.html fixed bottom right. Screens not yet rebuilt render inside .legacy. */
export function Shell({ children }: { children: ReactNode }) {
  const { s, route, net, offlineSince, refresh } = useStore()
  const [reading, setReading] = useState<Notice | null>(null)
  const breach = s.notices.find((n) => n.kind === 'breach')
  const narrow = useNarrow(1100)
  const [manual, setManual] = useState(() => localStorage.getItem('sidebar') === 'collapsed')
  const collapsed = narrow || manual
  const q = useQuality()
  // Screens built from the design files render directly; the rest keep the older styles inside .legacy.
  const home = route[0] === 'home' || route[0] === 'privacy' || !PAGE_TITLES[route[0]]
  const title = route[0] === 'privacy' ? 'Privacy' : PAGE_TITLES[route[0]] ?? 'Home'
  // Main.dc.html also had padding-top/bottom 92px (an editor drag). Murali asked for it removed on 2026-11-18.
  const column = 'position: relative; z-index: 1; flex: 1 1 0; min-width: 0; display: flex; flex-direction: column'
  // Not in the design files, which are pages that scroll as a whole: in a desktop window the root is
  // exactly the window, the sidebar always fills its height, and only the content column scrolls.
  const fit = { height: '100vh', minHeight: 0 }
  const scroll = { position: 'relative' as const, zIndex: 1, flex: '1 1 0', minWidth: 0, height: '100vh', overflowY: 'auto' as const }

  return (
    <div style={css('height: 100vh; overflow: hidden')}>
      <div style={{ ...css('position: relative; display: flex; width: 100%; min-height: 100vh; overflow: hidden; background: #E7E1D8; font-family: Urbanist, system-ui, sans-serif; color: #1C1B1A'), ...fit }}>
        <div className="orb o-ember drift" style={css('width: 760px; height: 760px; right: -220px; top: -300px; opacity: .7')} />
        <div className="orb o-pearl drift2" style={css('width: 700px; height: 700px; left: 180px; bottom: -320px')} />
        <div className="orb o-dusk" style={css('width: 520px; height: 520px; right: 140px; bottom: -260px; opacity: .6')} />
        <Sidebar collapsed={collapsed} onToggle={narrow ? undefined : () => { localStorage.setItem('sidebar', manual ? 'open' : 'collapsed'); setManual(!manual) }} />
        <div style={scroll}>
        <div style={{ ...css(column), minHeight: '100%' }}>
          {offlineSince && (
            <div role="alert" style={css('display: flex; align-items: center; gap: 12px; margin: 16px 24px 0; padding: 10px 10px 10px 18px; border-radius: 999px; background: #1C1B1A; color: #F4F1EC; font-size: 14px; animation: cRise .5s both')}>
              <span style={css('width: 9px; height: 9px; border-radius: 50%; background: #E5391B; animation: cBlink 1.2s infinite')} />
              <span style={css('flex: 1 1 auto')}><strong style={css('font-weight: 600')}>You're offline.</strong> <span style={css('color: #CFC7BC')}>Opening apps and uploads are paused. Anything running in the cloud keeps running.</span></span>
              <button className="btn" onClick={() => refresh()} style={css('height: 36px; padding: 0 16px; font-size: 13.5px; background: rgba(255,255,255,.14); color: #fff')}>Try again</button>
            </div>
          )}
          {breach && (
            <div role="alert" style={css('display: flex; align-items: center; gap: 12px; margin: 16px 24px 0; padding: 10px 10px 10px 18px; border-radius: 999px; background: #1C1B1A; color: #F4F1EC; font-size: 14px; animation: cRise .5s both')}>
              <span style={css('width: 9px; height: 9px; border-radius: 50%; background: #E5391B')} />
              <span style={css('flex: 1 1 auto')}><strong style={css('font-weight: 600')}>{breach.title}.</strong> <span style={css('color: #CFC7BC')}>Please read what happened and what you can do.</span></span>
              <button className="btn" onClick={() => setReading(breach)} style={css('height: 36px; padding: 0 16px; font-size: 13.5px; background: rgba(255,255,255,.14); color: #fff')}>Read</button>
            </div>
          )}
          <TopBar title={title} />
          {home ? children : <div className="legacy" style={{ padding: '4px 32px 90px' }}><div key={route.join('/')} className="page-enter">{children}</div></div>}
        </div>
        </div>
        {reading && (
          <div style={css('position: fixed; inset: 0; z-index: 70; display: flex; align-items: center; justify-content: center; padding: 16px')}>
            <button className="scrim" onClick={() => setReading(null)} aria-label="Close" />
            <div className="dlg" role="dialog" aria-label={reading.title} style={css('width: 560px; max-height: 80vh; overflow: auto')}>
              <span className="lbl">Security notice · {new Date(reading.created_at * 1000).toLocaleDateString('en-IN')}</span>
              <h3 style={css('margin: 8px 0 10px; font-size: 24px; font-weight: 600; letter-spacing: -.01em')}>{reading.title}</h3>
              <p className="muted" style={{ ...css('margin: 0 0 22px; font-size: 14.5px; line-height: 1.55'), whiteSpace: 'pre-line' }}>{reading.body}</p>
              <div style={css('display: flex; gap: 10px; justify-content: flex-end')}>
                <button className="btn b-ink" onClick={async () => { await api(`/notices/${reading.id}/read`, {}); setReading(null); refresh() }}>I've read this</button>
              </div>
            </div>
          </div>
        )}
        <div style={css('position: fixed; right: 20px; bottom: 18px; z-index: 60')}><Conn quality={q.quality} mbps={net.mbps} ping={net.ping} /></div>
      </div>
    </div>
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

