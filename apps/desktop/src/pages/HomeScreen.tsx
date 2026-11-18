/* Home, built from the design files: Main.dc.html (projects exist) and HomeStates.dc.html
   (no projects yet, low credit). Style strings are copied from those files; css() keeps them exact. */
import { type ReactNode, useState } from 'react'
import type { Activity, CloudApp } from '../api'
import { css, useLow, useNow } from '../design'
import { useStore } from '../store'
import { ago, bytes, clock, describe, parentOf, rupees, rupeesShort, runway } from '../ui'
import { useActivity } from './Home'

/** App tiles exactly as drawn in the design: gradient square with two letters. */
const APP_TILE: Record<string, { bg: string; fg: string; letters: string }> = {
  blender: { bg: 'radial-gradient(circle at 35% 35%, #FFD2A8, #FF7A2E 45%, #C2410C)', fg: '#1C1B1A', letters: 'Bl' },
  resolve: { bg: 'linear-gradient(160deg, #AEB9CB, #2B2E36)', fg: '#FBFAF7', letters: 'Dr' },
  unreal: { bg: 'linear-gradient(160deg, #E7E1D8, #9C948A)', fg: '#1C1B1A', letters: 'Ue' },
}
const tileFor = (a: CloudApp) => APP_TILE[a.id] ?? { bg: 'linear-gradient(160deg, #E7E1D8, #9C948A)', fg: '#1C1B1A', letters: a.name.slice(0, 2) }

const hhmm = (t: number) => new Date(t * 1000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
const longDate = (d: Date) => `${d.toLocaleDateString('en-GB', { weekday: 'long' })}, ${d.getDate()} ${d.toLocaleDateString('en-GB', { month: 'long' })}`
const short = (name: string) => name.replace('DaVinci ', '')

const Arrow = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>

export function Home() {
  const { s, go, open, live, app, project, showApp, openControlCenter, addCredits } = useStore()
  const now = useNow()
  const today = new Date(now)
  const hour = today.getHours()
  const low = useLow()
  const blender = app('blender')
  const activity = useActivity(undefined, 4)
  const [switchTo, setSwitchTo] = useState<CloudApp | null>(null)

  const recent = s.projects[0]
  const recentApp = recent && app(recent.app_id)
  const isOpen = !!recent && live?.project_id === recent.id
  const rendering = s.renders.filter((r) => r.state === 'rendering' || r.state === 'preparing')
  const queued = s.renders.filter((r) => r.state === 'queued')
  const jobs = rendering.length + queued.length
  const first = rendering[0]
  const share = s.storage.quota_bytes ? s.storage.used_bytes / s.storage.quota_bytes : 0
  const liveApp = live ? app(live.app_id) : undefined
  const elapsed = live?.state === 'running' && live.started_at ? clock(now / 1000 - live.started_at) : '00:00:00'
  const month = today.toLocaleDateString('en-GB', { month: 'long' })

  const lowBanner = low && (
    <div role="status" className="rise" style={css('position: relative; overflow: hidden; display: flex; align-items: center; gap: 14px; flex-wrap: wrap; padding: 16px 16px 16px 20px; border-radius: 24px; background: linear-gradient(110deg, #FFE1CC 0%, #FFD0B0 60%, #FFC39C 100%); border: 1px solid rgba(255,255,255,.7)')}>
      <span className="orb o-ember breathe" style={css('width: 160px; height: 160px; left: -40px; top: -60px; filter: blur(16px)')} />
      <span style={css('position: relative; flex: 1 1 320px; font-size: 14.5px')}><strong style={css('font-weight: 700')}>{rupees(s.me.balance_paise)} left — about {runway(s.me.balance_paise, blender?.rate_paise_per_hour)} of Blender.</strong> <span style={css('color: #5A2A10')}>Sessions stop and save by themselves at ₹0. Your wallet never goes below zero.</span></span>
      <a className="btn b-ink" href="#/billing" style={css('position: relative')} onClick={(e) => { e.preventDefault(); addCredits() }}>Add credits</a>
    </div>
  )

  if (!recent) return <HomeEmpty lowBanner={lowBanner} />

  const quick = ['blender', 'resolve', 'unreal'].map((id) => app(id)).filter((a): a is CloudApp => a !== undefined)
  const acts = (activity ?? []).map((a) => activityRow(a))
  const allToday = acts.length > 0 && acts.every((x) => new Date(x.at * 1000).toDateString() === today.toDateString())

  function activityRow(a: Activity) {
    const d = a.detail
    const where = a.project_id ? project(a.project_id)?.name : undefined
    const meta = (x?: string | null) => [x, hhmm(a.at)].filter(Boolean).join(' · ')
    const base = { id: a.id, at: a.at, title: describe(a, s.apps), meta: meta(where), amt: '', amtStyle: ROW_NONE, dot: rowDot('rgba(28,27,26,.07)') }
    const render = s.renders.find((r) => r.project_id === a.project_id && r.name === d.name)
    switch (a.event) {
      case 'session_launch':
        return { ...base, title: `Opened ${app(String(d.app))?.name ?? 'app'}`, amt: live && live.app_id === d.app && live.project_id === a.project_id ? 'Running' : '', dot: rowDot('radial-gradient(circle, #FFB27A, #E8441A)') }
      case 'session_stopped':
      case 'session_failed':
        return { ...base, title: `${app(String(d.app))?.name ?? 'App'} session ended`, amt: Number(d.charged_paise) ? `−${rupees(Number(d.charged_paise))}` : '', amtStyle: ROW_NEG }
      case 'render_completed':
        return { ...base, title: `Render finished · ${d.name}`, meta: meta(render ? `${render.frames_total} frames` : where), amt: render ? `−${rupees(render.charged_paise)}` : '', amtStyle: ROW_NEG, dot: rowDot('rgba(47,143,91,.18)') }
      case 'render_failed':
        return { ...base, title: `Render failed · ${d.name}`, meta: meta(render ? `Stopped at frame ${render.frames_done}` : where), amt: render && render.charged_paise ? `−${rupees(render.charged_paise)}` : '', amtStyle: ROW_NEG, dot: rowDot('rgba(210,54,27,.16)') }
      case 'file_uploaded': {
        const path = String(d.path)
        return { ...base, title: `Uploaded ${path.split('/').pop()}`, meta: meta(parentOf(path).replace(/^Projects\//, '').replace(/\//g, ' / ') || 'Cloud Drive'), amt: d.size != null ? bytes(Number(d.size)) : '' }
      }
      case 'credit':
        return { ...base, title: d.kind === 'trial' ? 'Trial credits added' : 'Credits added', amt: `+${rupees(Number(d.amount_paise))}`, amtStyle: ROW_POS, dot: rowDot('rgba(47,143,91,.18)') }
      default:
        return base
    }
  }

  return (
    <>
      {/* Fills the window: this part grows with the window height (continue card and tiles get taller),
          so there is no empty band at the bottom. Not in the design file, which has a fixed 900px frame. */}
      <main style={{ ...css('padding: 28px 32px 18px; display: flex; flex-direction: column; gap: 22px'), flex: '1 1 auto' }}>
        {lowBanner}
        <section className="rise" style={css('display: flex; align-items: center; justify-content: space-between; gap: 24px; flex-wrap: wrap')}>
          <div style={css('font-size: 40px; line-height: 1.1; font-weight: 300; letter-spacing: -0.03em')}>Good {hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}, {s.me.name} <span style={css('color: rgb(156, 148, 138)')}>·<br />{' '}{longDate(today)}</span></div>
          <div style={css('display: flex; gap: 10px')}>
            <a className="btn b-glass" href="#/projects/new" onClick={(e) => { e.preventDefault(); go('projects/new') }}>New project</a>
            <a className="btn b-glass" href="#/drive" onClick={(e) => { e.preventDefault(); go('drive') }}>Upload files</a>
          </div>
        </section>

        <section style={{ ...css('display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 20px'), flex: '1 1 auto' }}>
          <article className="glass rise" style={css('position: relative; overflow: hidden; padding: 16px; display: grid; grid-template-columns: 200px minmax(0, 1fr); gap: 18px; animation-delay: .08s')}>
            <div style={css('position: relative; height: 100%; min-height: 170px; border-radius: 20px; overflow: hidden; background: linear-gradient(170deg, #2A2520 0%, #121110 100%)')}>
              <div className="breathe" style={css('position: absolute; left: 30px; bottom: -60px; width: 220px; height: 220px; border-radius: 50%; background: radial-gradient(circle, #FFB27A 0%, #FF5A1F 35%, rgba(255,90,31,0) 70%); filter: blur(6px)')} />
              <div style={css('position: absolute; inset: 0; background: linear-gradient(90deg, rgba(255,255,255,.06) 1px, transparent 1px) 0 0/24px 24px')} />
              {isOpen && <span className="chip live" style={css('position: absolute; left: 12px; top: 12px; background: rgba(255,255,255,.14)')}><span className="pulse" style={css('width: 7px; height: 7px; border-radius: 50%; background: #FF6A2B')} />Open now</span>}
            </div>
            <div style={css('display: flex; flex-direction: column; gap: 10px; min-width: 0')}>
              <span className="lbl">Continue working</span>
              <h2 style={css('margin: 0; font-size: 28px; font-weight: 600; letter-spacing: -0.02em')}>{recent.name}</h2>
              <div style={css('display: flex; flex-wrap: wrap; gap: 8px')}>
                <span className="chip">{recentApp?.name} {recentApp?.version}</span><span className="chip">{bytes(recent.size_bytes)}</span><span className="chip">{recent.last_opened_at ? `Opened ${ago(recent.last_opened_at).toLowerCase()}` : `Created ${ago(recent.created_at).toLowerCase()}`}</span>
              </div>
              <div style={css('flex: 1 1 auto')} />
              <div style={css('display: flex; gap: 10px; align-items: center; flex-wrap: wrap')}>
                {isOpen
                  ? <a className="go" href="#" onClick={(e) => { e.preventDefault(); showApp() }}><span className="t">Show {recentApp?.name} window</span><span className="o"><Arrow /></span></a>
                  : <a className="go" href="#" onClick={(e) => { e.preventDefault(); if (live && recentApp) setSwitchTo(recentApp); else open(recent.app_id, recent.id) }}><span className="t">Open in {recentApp?.name}</span><span className="o"><Arrow /></span></a>}
                <a className="btn b-glass" href={`#/projects/${recent.id}`} onClick={(e) => { e.preventDefault(); go(`projects/${recent.id}`) }}>Details</a>
              </div>
            </div>
          </article>

          <div style={css('display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px')}>
            <a href="#/drive" className="glass lift rise" style={css('padding: 14px 16px; text-decoration: none; color: #1C1B1A; display: flex; flex-direction: column; gap: 4px; animation-delay: .14s')} onClick={(e) => { e.preventDefault(); go('drive') }}>
              <span className="lbl">Cloud storage</span>
              <span className="mono" style={css('font-size: 22px; font-weight: 500; letter-spacing: -.02em')}>{bytes(s.storage.used_bytes)}</span>
              <span className="muted" style={css('font-size: 13px')}>of {bytes(s.storage.quota_bytes)} · {s.projects.length} {s.projects.length === 1 ? 'project' : 'projects'}</span>
              <span className="bar" style={css('margin-top: auto')}><i style={{ width: `${share * 100}%`, minWidth: '10px' }} /></span>
            </a>
            <a href="#/billing" className="glass lift rise" style={css('padding: 14px 16px; text-decoration: none; color: #1C1B1A; display: flex; flex-direction: column; gap: 4px; animation-delay: .2s')} onClick={(e) => { e.preventDefault(); go('billing') }}>
              <span className="lbl">Credits</span>
              <span className="mono" style={css('font-size: 22px; font-weight: 500; letter-spacing: -.02em')}>{rupees(s.me.balance_paise)}</span>
              <span className="muted" style={css('font-size: 13px')}>{rupees(s.me.month_usage_paise)} spent in {month}</span>
              <span className="muted mono" style={css('margin-top: auto; font-size: 11.5px')}>≈ {runway(s.me.balance_paise, blender?.rate_paise_per_hour)} of Blender</span>
            </a>
            {live ? (
              <a href="#/control" className="ink lift rise" style={css('position: relative; overflow: hidden; padding: 14px 16px; text-decoration: none; color: #F4F1EC; display: flex; flex-direction: column; gap: 4px; animation-delay: .26s')} onClick={(e) => { e.preventDefault(); openControlCenter() }}>
                <span className="orb o-ember breathe" style={css('width: 200px; height: 200px; right: -70px; bottom: -90px; filter: blur(18px)')} />
                <span className="lbl" style={css('position: relative; color: #B8B0A6')}>Active session</span>
                <span className="mono" style={css('position: relative; font-size: 22px; font-weight: 500; letter-spacing: -.02em')}>{live.state === 'running' ? elapsed : 'Starting'}</span>
                <span style={css('position: relative; font-size: 13px; color: #CFC7BC')}>{liveApp?.name}{live.project_id ? ` · ${project(live.project_id)?.name ?? ''}` : ''}</span>
                <span style={css('position: relative; margin-top: auto; font-size: 12.5px; font-weight: 600; color: #FFB27A')}>{rupees(live.charged_paise)} so far · {rupeesShort(live.rate_paise_per_hour)}/h</span>
              </a>
            ) : (
              <a href="#/apps" className="glass lift rise" style={css('padding: 14px 16px; text-decoration: none; color: #1C1B1A; display: flex; flex-direction: column; gap: 4px; animation-delay: .26s')} onClick={(e) => { e.preventDefault(); go('apps') }}>
                <span className="lbl">Active session</span>
                <span style={css('font-size: 22px; font-weight: 600')}>None</span>
                <span className="muted" style={css('font-size: 13px')}>Open an app to start</span>
              </a>
            )}
            <a href="#/renders" className="glass lift rise" style={css('padding: 14px 16px; text-decoration: none; color: #1C1B1A; display: flex; flex-direction: column; gap: 4px; animation-delay: .32s')} onClick={(e) => { e.preventDefault(); go('renders') }}>
              <span className="lbl">Render queue</span>
              <span className="mono" style={css('font-size: 22px; font-weight: 500; letter-spacing: -.02em')}>{jobs} {jobs === 1 ? 'job' : 'jobs'}</span>
              <span className="muted" style={css('font-size: 13px')}>{jobs ? `${rendering.length} rendering · ${queued.length} queued` : 'Nothing rendering'}</span>
              {first && <span className="bar" style={css('margin-top: auto')}><i style={{ width: `${(first.frames_done / Math.max(first.frames_total, 1)) * 100}%` }} /></span>}
            </a>
          </div>
        </section>
      </main>
      {/* Grows with the window too (the top row and this row share the extra height), so the cards stretch
          instead of leaving an empty band. The design file has align-items: start in a fixed 900px frame. */}
      <section style={{ ...css('display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 20px; align-items: start; padding: 0 32px 24px'), alignItems: 'stretch', flex: '1 1 auto' }}>
        <div style={css('display: flex; flex-direction: column; gap: 10px')}>
          <div style={css('display: flex; justify-content: space-between; align-items: center')}>
            <h2 style={css('margin: 0; font-size: 18px; font-weight: 600')}>Quick launch</h2>
            <a href="#/apps" style={css('font-size: 14px; font-weight: 600; text-decoration: none')} onClick={(e) => { e.preventDefault(); go('apps') }}>All applications</a>
          </div>
          <div style={{ ...css('display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px'), flex: '1 1 auto' }}>
            {quick.map((a, i) => {
              const t = tileFor(a)
              const running = live?.app_id === a.id
              const available = a.status === 'available'
              return (
                <article key={a.id} className={`paper${available ? ' lift' : ''} rise`} style={{ ...css('position: relative; overflow: hidden; padding: 14px; display: flex; flex-direction: column; gap: 8px'), animationDelay: `${(0.38 + i * 0.06).toFixed(2)}s` }}>
                  <div style={css('display: flex; justify-content: space-between; align-items: flex-start')}>
                    <span style={{ ...css('width: 40px; height: 40px; border-radius: 14px; display: flex; align-items: center; justify-content: center; font-weight: 700'), background: t.bg, color: t.fg }}>{t.letters}</span>
                    {running ? <span className="chip live"><span className="pulse" style={css('width: 7px; height: 7px; border-radius: 50%; background: #FF6A2B')} />Running</span>
                      : available ? <span className="chip ok">Cloud</span> : <span className="chip dim">Coming soon</span>}
                  </div>
                  <div><div style={css('font-weight: 600; font-size: 17px')}>{a.name}</div><div className="muted mono" style={css('font-size: 12px')}>v{a.version} · {a.rate_paise_per_hour ? rupeesShort(a.rate_paise_per_hour) : ''} / hour</div></div>
                  {running ? <button className="btn b-ink" onClick={showApp} style={{ marginTop: 'auto', ...css('height: 38px; font-size: 14px') }}>Show window</button>
                    : !available ? <div className="muted" style={{ marginTop: 'auto', ...css('height: 38px; display: flex; align-items: center; font-size: 13px') }}>Not launchable yet</div>
                      : live ? <button className="btn b-glass" onClick={() => setSwitchTo(a)} style={{ marginTop: 'auto', ...css('height: 38px; font-size: 14px') }}>Open</button>
                        : <button className="btn b-ink" onClick={() => open(a.id)} style={{ marginTop: 'auto', ...css('height: 38px; font-size: 14px') }}>Open</button>}
                </article>
              )
            })}
          </div>
        </div>

        <div className="glass rise" style={css('padding: 14px 16px; animation-delay: .4s')}>
          <div style={css('display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px')}>
            <h2 style={css('margin: 0; font-size: 18px; font-weight: 600')}>Recent activity</h2>
            <span className="lbl">{allToday ? 'Today' : 'Latest'}</span>
          </div>
          {activity === null && <div className="shim" style={css('height: 100px')} />}
          {activity?.length === 0 && <div className="muted" style={css('padding: 6px; font-size: 13.5px')}>Sessions, uploads, renders and payments will show up here.</div>}
          {acts.map((a) => (
            <div key={a.id} className="row" style={css('display: flex; align-items: center; gap: 12px; padding: 6px 6px; border-radius: 14px')}>
              <span style={css(a.dot)} />
              <span style={css('flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column')}><span style={css('font-size: 14px; font-weight: 600')}>{a.title}</span><span className="muted" style={css('font-size: 12.5px')}>{a.meta}</span></span>
              <span className="mono" style={css(a.amtStyle)}>{a.amt}</span>
            </div>
          ))}
        </div>
      </section>

      {switchTo && live && (
        <div style={css('position: fixed; inset: 0; z-index: 70; display: flex; align-items: center; justify-content: center; padding: 16px')}>
          <button className="scrim" onClick={() => setSwitchTo(null)} aria-label="Cancel" />
          <div className="dlg" role="dialog" aria-label="Only one app at a time" style={css('width: 460px')}>
            <div className="orb o-ember breathe" style={css('width: 240px; height: 240px; right: -90px; top: -110px; filter: blur(24px); opacity: .6')} />
            <div style={css('position: relative')}>
              <span className="lbl">One app at a time</span>
              <h3 style={css('margin: 8px 0 10px; font-size: 24px; font-weight: 600; letter-spacing: -.01em')}>Save and stop {liveApp?.name} to open {switchTo.name}?</h3>
              <p className="muted" style={css('margin: 0 0 22px; font-size: 14.5px; line-height: 1.55')}>{liveApp?.name} is running{live.project_id ? ` ${project(live.project_id)?.name ?? ''}` : ''} ({elapsed}, {rupees(live.charged_paise)} so far). We'll save the project, stop billing for {liveApp?.name}, then start {short(switchTo.name)}. Starting up is free.</p>
              <div style={css('display: flex; gap: 10px; justify-content: flex-end')}>
                <button className="btn b-glass" onClick={() => setSwitchTo(null)}>Cancel</button>
                <button className="btn b-ink" onClick={() => { const a = switchTo; setSwitchTo(null); open(a.id, recent.app_id === a.id ? recent.id : undefined, true) }}>Save, stop and open {short(switchTo.name)}</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

const ROW_NEG = 'font-size: 13px; color: #1C1B1A; white-space: nowrap'
const ROW_POS = 'font-size: 13px; color: #1D6640; white-space: nowrap'
const ROW_NONE = 'font-size: 12px; color: #5E5852; white-space: nowrap'
const rowDot = (bg: string) => 'width: 28px; height: 28px; flex: 0 0 28px; border-radius: 50%; background: ' + bg

/** HomeStates.dc.html: an account with no projects yet. */
function HomeEmpty({ lowBanner }: { lowBanner: ReactNode }) {
  const { s, go, open, live, app } = useStore()
  const now = useNow(60_000)
  const today = new Date(now)
  const low = useLow()
  const rendering = s.renders.filter((r) => r.state === 'rendering' || r.state === 'preparing').length
  const queued = s.renders.filter((r) => r.state === 'queued').length
  const quick = ['blender', 'resolve', 'unreal'].map((id) => app(id)).filter((a): a is CloudApp => a !== undefined)
  const activity = useActivity(undefined, 4)
  return (
    <main style={css('padding: 4px 24px 64px; display: flex; flex-direction: column; gap: 22px')}>
      {lowBanner}
      <section className="rise">
        <div style={css('font-size: 46px; line-height: 1; font-weight: 300; letter-spacing: -0.03em')}>Welcome, {s.me.name}</div>
        <div style={css('font-size: 46px; line-height: 1.05; font-weight: 300; letter-spacing: -0.03em; color: #9C948A')}>{longDate(today)}</div>
      </section>

      <section className="glass rise" style={css('position: relative; overflow: hidden; padding: 40px 32px; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 12px; animation-delay: .1s')}>
        <div style={css('position: relative; width: 140px; height: 140px; margin-bottom: 6px')}>
          <div className="breathe" style={css('position: absolute; inset: 0; border-radius: 46px; background: linear-gradient(180deg, #2A2520 0%, #8A5A3A 55%, #FFE8D2 100%)')} />
          <div className="spin" style={css('position: absolute; inset: 38px; border-radius: 50%; border: 2px dashed rgba(255,255,255,.55); animation-duration: 9s')} />
        </div>
        <span className="lbl">Continue working</span>
        <h2 style={css('margin: 0; font-size: 28px; font-weight: 600; letter-spacing: -.02em')}>No projects yet</h2>
        <p className="muted" style={css('margin: 0; max-width: 440px; font-size: 15px; line-height: 1.55')}>A project keeps your files, the app it opens with and its render history together. We'll set up Assets, Textures, Models, Videos, Audio and Exports folders for you.</p>
        <a className="go" href="#/projects/new" style={css('margin-top: 8px')} onClick={(e) => { e.preventDefault(); go('projects/new') }}><span className="t">Create a project</span><span className="o"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 6v12M6 12h12" /></svg></span></a>
      </section>

      <section style={css('display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px')}>
        <a href="#/drive" className="glass lift" style={css('padding: 16px; text-decoration: none; color: #1C1B1A; display: flex; flex-direction: column; gap: 6px')} onClick={(e) => { e.preventDefault(); go('drive') }}><span className="lbl">Storage</span><span className="mono" style={css('font-size: 22px')}>{bytes(s.storage.used_bytes)}</span><span className="muted" style={css('font-size: 12.5px')}>of {bytes(s.storage.quota_bytes)}</span></a>
        <a href="#/billing" className="glass lift" style={css('padding: 16px; text-decoration: none; color: #1C1B1A; display: flex; flex-direction: column; gap: 6px')} onClick={(e) => { e.preventDefault(); go('billing') }}><span className="lbl">Credits</span><span className="mono" style={{ ...css('font-size: 22px'), color: low ? '#B83A0B' : undefined }}>{rupees(s.me.balance_paise)}</span><span className="muted" style={css('font-size: 12.5px')}>{rupees(s.me.month_usage_paise)} spent this month</span></a>
        <a href="#/apps" className="glass lift" style={css('padding: 16px; text-decoration: none; color: #1C1B1A; display: flex; flex-direction: column; gap: 6px')} onClick={(e) => { e.preventDefault(); go('apps') }}><span className="lbl">Active session</span><span style={css('font-size: 22px; font-weight: 600')}>{live ? app(live.app_id)?.name : 'None'}</span><span className="muted" style={css('font-size: 12.5px')}>{live ? `${rupees(live.charged_paise)} so far` : 'Open an app to start'}</span></a>
        <a href="#/renders" className="glass lift" style={css('padding: 16px; text-decoration: none; color: #1C1B1A; display: flex; flex-direction: column; gap: 6px')} onClick={(e) => { e.preventDefault(); go('renders') }}><span className="lbl">Render queue</span><span className="mono" style={css('font-size: 22px')}>{rendering + queued} jobs</span><span className="muted" style={css('font-size: 12.5px')}>{rendering + queued ? `${rendering} rendering · ${queued} queued` : 'Nothing rendering'}</span></a>
      </section>

      <section style={css('display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 16px; align-items: start')}>
        <div style={css('display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px')}>
          {quick.map((a) => {
            const t = tileFor(a)
            const available = a.status === 'available'
            return (
              <article key={a.id} className={available ? 'paper lift' : 'paper'} style={css('padding: 16px; display: flex; flex-direction: column; gap: 10px')}>
                <div style={css('display: flex; justify-content: space-between')}><span style={{ ...css('width: 44px; height: 44px; border-radius: 15px; display: flex; align-items: center; justify-content: center; font-weight: 700'), background: t.bg, color: t.fg }}>{t.letters}</span>{available ? <span className="chip ok">Cloud</span> : <span className="chip dim">Coming soon</span>}</div>
                <div><div style={css('font-weight: 600')}>{a.name}</div><div className="muted mono" style={css('font-size: 11.5px')}>v{a.version} · {a.rate_paise_per_hour ? rupeesShort(a.rate_paise_per_hour) : ''}/h</div></div>
                {available ? <button className="btn b-ink" onClick={() => open(a.id)} style={css('height: 40px; font-size: 14px')}>Open</button>
                  : <div className="muted" style={css('height: 40px; display: flex; align-items: center; font-size: 13px')}>Not launchable yet</div>}
              </article>
            )
          })}
        </div>
        {activity && activity.length > 0 ? (
          <div className="glass" style={css('padding: 22px; display: flex; flex-direction: column; gap: 8px; min-height: 196px')}>
            {activity.map((a) => <div key={a.id} style={css('font-size: 13.5px')}>{describe(a, s.apps)} <span className="muted mono" style={css('font-size: 11.5px')}>{ago(a.at)}</span></div>)}
          </div>
        ) : (
          <div className="glass" style={css('padding: 22px; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 8px; min-height: 196px; justify-content: center')}>
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#9C948A" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M4 12h4l2-5 4 10 2-5h4" /></svg>
            <strong style={css('font-weight: 600')}>No activity yet</strong>
            <span className="muted" style={css('font-size: 13.5px')}>Sessions, uploads, renders and payments will show up here.</span>
          </div>
        )}
      </section>
    </main>
  )
}
