import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { api, ApiError, type CloudApp, downloadMbps, explain, pingMs, type Project, type Session, type State } from './api'
import { Modal, renderError, rupees } from './ui'

type Tone = 'ok' | 'bad'
type Toast = { id: number; text: string; tone: Tone }
type ConfirmOpts = { title: string; body: ReactNode; action: string; danger?: boolean }

type Ctx = {
  s: State
  /** Epoch ms when the server stopped answering, or null while it is reachable. */
  offlineSince: number | null
  net: { ping: number | null; mbps: number | null }
  route: string[]
  go: (path: string) => void
  refresh: () => Promise<void>
  toast: (text: string, tone?: Tone) => void
  confirm: (o: ConfirmOpts) => Promise<boolean>
  addCredits: (notice?: string) => void
  live: Session | null
  app: (id: string) => CloudApp | undefined
  project: (id: string | null) => Project | undefined
  /** Launch an app, alone or with a project. It opens in its own window, never inside Cura. */
  open: (appId: string, projectId?: string) => Promise<void>
  stopSession: () => Promise<void>
}

const Store = createContext<Ctx | null>(null)
export const useStore = () => useContext(Store)!
let seq = 0

const parseRoute = () => {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent)
  return parts.length ? parts : ['overview']
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [s, setS] = useState<State | null>(null)
  const [offlineSince, setOfflineSince] = useState<number | null>(null)
  const [route, setRoute] = useState(parseRoute)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [ask, setAsk] = useState<(ConfirmOpts & { done: (ok: boolean) => void }) | null>(null)
  const [credits, setCredits] = useState<{ notice?: string } | null>(null)
  const [net, setNet] = useState<Ctx['net']>({ ping: null, mbps: null })

  const refresh = useCallback(async () => {
    try {
      setS(await api<State>('/state'))
      setOfflineSince(null)
    } catch {
      setOfflineSince((t) => t ?? Date.now())
    }
  }, [])

  useEffect(() => {
    refresh()
    const id = setInterval(refresh, 2000)
    return () => clearInterval(id)
  }, [refresh])

  useEffect(() => {
    const on = () => setRoute(parseRoute())
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])

  useEffect(() => {
    const p = () => pingMs().then((ping) => setNet((n) => ({ ...n, ping })), () => setNet((n) => ({ ...n, ping: null })))
    // Only a visible window measures speed, so a hidden tray panel never downloads test data.
    const m = () => document.visibilityState === 'visible' && downloadMbps().then((mbps) => setNet((n) => ({ ...n, mbps })), () => setNet((n) => ({ ...n, mbps: null })))
    p()
    m()
    const a = setInterval(p, 5000)
    const b = setInterval(m, 30000)
    return () => {
      clearInterval(a)
      clearInterval(b)
    }
  }, [])

  const toast = useCallback((text: string, tone: Tone = 'ok') => {
    const id = ++seq
    setToasts((t) => [...t, { id, text, tone }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5500)
  }, [])

  // Tell the user when a background render finishes or fails, and once when credits run low.
  const seen = useRef<Map<string, string> | null>(null)
  const warned = useRef(false)
  useEffect(() => {
    if (!s) return
    if (seen.current && s.settings.notify_render_done) {
      for (const r of s.renders) {
        const was = seen.current.get(r.id)
        if (!was || was === r.state) continue
        if (r.state === 'completed') toast(`Render "${r.name}" finished.`)
        if (r.state === 'failed') toast(`Render "${r.name}" failed: ${renderError(r.error)}.`, 'bad')
      }
    }
    seen.current = new Map(s.renders.map((r) => [r.id, r.state]))
    const low = s.settings.low_balance_paise !== null && s.me.balance_paise < s.settings.low_balance_paise
    if (low && !warned.current && s.settings.notify_low_balance) toast(`Credits are low: ${rupees(s.me.balance_paise)} left.`, 'bad')
    warned.current = low
  }, [s, toast])

  const value = useMemo<Ctx | null>(() => {
    if (!s) return null
    const live = s.session && (s.session.state === 'starting' || s.session.state === 'running') ? s.session : null
    const app = (id: string) => s.apps.find((a) => a.id === id)
    const go = (path: string) => {
      location.hash = '/' + path
    }
    const confirm = (o: ConfirmOpts) => new Promise<boolean>((done) => setAsk({ ...o, done }))
    const addCredits = (notice?: string) => setCredits({ notice })

    async function stopSession() {
      if (!live) return
      try {
        await api(`/sessions/${live.id}/stop`, {})
      } catch (e) {
        toast(`${explain(e)} The session will still stop by itself when idle or out of credits.`, 'bad')
      }
      await refresh()
    }

    async function open(appId: string, projectId?: string) {
      const target = app(appId)
      if (!target || target.status !== 'available') return
      if (live) {
        if (live.app_id === appId && (live.project_id ?? null) === (projectId ?? null)) {
          if (window.desktop && live.state === 'running') window.desktop.showAppWindow()
          else toast(`${target.name} is ${live.state === 'running' ? 'already running' : 'starting'}.`)
          return
        }
        const ok = await confirm({
          title: `${app(live.app_id)?.name} is still running`,
          body: `One cloud app runs at a time. Save and stop it to open ${target.name}?`,
          action: 'Save and stop',
        })
        if (!ok) return
        await stopSession()
      }
      try {
        await api('/sessions', { app_id: appId, project_id: projectId ?? null })
        await refresh()
        toast(window.desktop ? `Starting ${target.name}. It opens in its own window when ready.` : `Starting ${target.name} in the cloud.`)
      } catch (e) {
        if (e instanceof ApiError && e.message === 'insufficient_credits') {
          addCredits(`${target.name} needs at least ${rupees(Number(e.body?.need_paise))} in credits to start. That covers the first 15 minutes.`)
        } else toast(explain(e), 'bad')
      }
    }

    return {
      s, offlineSince, net, route, go, refresh, toast, confirm, addCredits, live, app, open, stopSession,
      project: (id) => s.projects.find((p) => p.id === id),
    }
  }, [s, offlineSince, net, route, refresh, toast])

  if (!value) {
    return (
      <div className="boot">
        <div className="skeleton" style={{ width: 180, height: 22 }} />
        <p>{offlineSince ? 'Can\'t reach the server. Retrying…' : 'Loading Cura…'}</p>
      </div>
    )
  }
  return (
    <Store.Provider value={value}>
      {children}
      {credits && <AddCredits notice={credits.notice} onClose={() => setCredits(null)} />}
      {ask && (
        <Modal
          title={ask.title}
          onClose={() => {
            ask.done(false)
            setAsk(null)
          }}
          footer={
            <>
              <button onClick={() => { ask.done(false); setAsk(null) }}>Cancel</button>
              <button className={ask.danger ? 'primary danger' : 'primary'} onClick={() => { ask.done(true); setAsk(null) }}>{ask.action}</button>
            </>
          }
        >
          <p>{ask.body}</p>
        </Modal>
      )}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.tone}`} role={t.tone === 'bad' ? 'alert' : 'status'}>{t.text}</div>
        ))}
      </div>
    </Store.Provider>
  )
}

function AddCredits({ notice, onClose }: { notice?: string; onClose: () => void }) {
  const { s, refresh, toast } = useStore()
  const { me } = s
  // One key per opened dialog, so a double click can never credit twice.
  const idem = useRef(crypto.randomUUID())
  const [amount, setAmount] = useState(me.topup_amounts[1])
  const [custom, setCustom] = useState('')
  const [busy, setBusy] = useState(false)
  const paise = custom ? Number(custom) * 100 : amount
  const valid = paise >= me.topup_min && paise <= me.topup_max

  async function add() {
    setBusy(true)
    try {
      await api('/wallet/topup', { amount_paise: paise, idem_key: idem.current })
      await refresh()
      toast(`${rupees(paise)} test credits added. No payment was taken.`)
      onClose()
    } catch (e) {
      toast(`${explain(e)} Nothing was added.`, 'bad')
      setBusy(false)
    }
  }

  return (
    <Modal
      title="Add credits"
      onClose={onClose}
      footer={
        me.test_mode ? (
          <>
            <button onClick={onClose}>Cancel</button>
            <button className="primary" disabled={!valid || busy} onClick={add}>Add {valid ? rupees(paise) : ''} test credits</button>
          </>
        ) : (
          <button onClick={onClose}>Close</button>
        )
      }
    >
      {notice && <p className="banner warn">{notice}</p>}
      {me.test_mode ? (
        <>
          <div className="amounts">
            {me.topup_amounts.map((a) => (
              <button key={a} className={!custom && amount === a ? 'on' : ''} onClick={() => { setAmount(a); setCustom('') }}>{rupees(a)}</button>
            ))}
          </div>
          <label className="field">
            Custom amount
            <span className="rupee-input wide">
              ₹
              <input inputMode="numeric" value={custom} placeholder={`${me.topup_min / 100} to ${me.topup_max / 100}`} onChange={(e) => setCustom(e.target.value.replace(/[^\d]/g, ''))} />
            </span>
          </label>
          {custom && !valid && <p className="hint bad">Enter between {rupees(me.topup_min)} and {rupees(me.topup_max)}.</p>}
          <p className="hint">Test mode: these are test credits and no payment is taken. UPI payments go live once the payment provider is connected.</p>
        </>
      ) : (
        <p>Payments are not connected yet, so credits can't be added from here.</p>
      )}
    </Modal>
  )
}
