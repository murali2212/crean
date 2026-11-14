import { Check, Unlink } from 'lucide-react'
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { api, ApiError, type CloudApp, downloadMbps, explain, pingMs, type Project, type Session, type State } from './api'
import { Dialog, rupees, rupeesShort, runway, StatusDot } from './ui'

type Tone = 'ok' | 'bad'
type ToastAction = { label: string; run: () => void }
type Toast = { id: number; text: ReactNode; tone: Tone; action?: ToastAction }
type ConfirmOpts = { title: string; body: ReactNode; action: string; danger?: boolean; cancel?: string; typeToConfirm?: string }
type CreditsOpts = { need?: number; appId?: string; projectId?: string }

type Ctx = {
  s: State
  /** Epoch ms when the server stopped answering, or null while it is reachable. */
  offlineSince: number | null
  net: { ping: number | null; mbps: number | null }
  route: string[]
  go: (path: string) => void
  refresh: () => Promise<void>
  toast: (text: ReactNode, tone?: Tone, action?: ToastAction) => void
  confirm: (o: ConfirmOpts) => Promise<boolean>
  addCredits: (o?: CreditsOpts) => void
  live: Session | null
  app: (id: string) => CloudApp | undefined
  project: (id: string | null) => Project | undefined
  /** Launch an app, alone or with a project. It opens as its own window, never inside Cura. */
  open: (appId: string, projectId?: string) => Promise<void>
  stopSession: () => Promise<void>
  /** Bring the running app's window forward, or explain where it is when Cura runs in a browser. */
  showApp: () => void
  openControlCenter: (section?: string) => void
  /** The launch-progress dialog, used when there is no desktop shell to open a launch window. */
  launching: boolean
  setLaunching: (on: boolean) => void
}

const Store = createContext<Ctx | null>(null)
export const useStore = () => useContext(Store)!
let seq = 0

const parseRoute = () => {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent)
  return parts.length ? parts : ['home']
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [s, setS] = useState<State | null>(null)
  const [offlineSince, setOfflineSince] = useState<number | null>(null)
  const [route, setRoute] = useState(parseRoute)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [ask, setAsk] = useState<(ConfirmOpts & { done: (ok: boolean) => void }) | null>(null)
  const [credits, setCredits] = useState<CreditsOpts | null>(null)
  const [net, setNet] = useState<Ctx['net']>({ ping: null, mbps: null })
  const [launching, setLaunching] = useState(false)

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

  const toast = useCallback((text: ReactNode, tone: Tone = 'ok', action?: ToastAction) => {
    const id = ++seq
    setToasts((t) => [...t.slice(-2), { id, text, tone, action }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), action ? 8000 : 5000)
  }, [])

  const value = useMemo<Ctx | null>(() => {
    if (!s) return null
    const live = s.session && (s.session.state === 'starting' || s.session.state === 'running') ? s.session : null
    const app = (id: string) => s.apps.find((a) => a.id === id)
    const go = (path: string) => {
      location.hash = '/' + path
    }
    const confirm = (o: ConfirmOpts) => new Promise<boolean>((done) => setAsk({ ...o, done }))
    const addCredits = (o: CreditsOpts = {}) => setCredits(o)
    const openControlCenter = (section = 'overview') => (window.desktop ? window.desktop.openControlCenter(section) : go(`control/${section}`))
    const showApp = () => {
      if (window.desktop) return window.desktop.showAppWindow()
      toast(`${app(live?.app_id ?? '')?.name ?? 'The app'} opens as its own window in the Cura desktop app. Here it is simulated.`)
    }

    async function stopSession() {
      if (!live) return
      try {
        await api(`/sessions/${live.id}/stop`, {})
      } catch (e) {
        toast(`${explain(e)} The session still stops by itself when idle or out of credits.`, 'bad')
      }
      await refresh()
    }

    async function open(appId: string, projectId?: string) {
      const target = app(appId)
      if (!target || target.status !== 'available') return
      if (live) {
        if (live.app_id === appId && (live.project_id ?? null) === (projectId ?? null)) {
          if (live.state === 'running') showApp()
          else if (!window.desktop) setLaunching(true)
          return
        }
        const ok = await confirm({
          title: `${app(live.app_id)?.name} is still open`,
          body: `Cura runs one cloud app at a time. Save and stop ${app(live.app_id)?.name}, then open ${target.name}? Your work is saved first.`,
          action: `Save and open ${target.name}`,
          cancel: `Keep ${app(live.app_id)?.name}`,
        })
        if (!ok) return
        await stopSession()
      }
      try {
        await api('/sessions', { app_id: appId, project_id: projectId ?? null })
        await refresh()
        if (!window.desktop) setLaunching(true) // the desktop shell opens its own launch window
      } catch (e) {
        if (e instanceof ApiError && e.message === 'insufficient_credits') addCredits({ need: Number(e.body?.need_paise), appId, projectId })
        else toast(explain(e), 'bad')
      }
    }

    return {
      s, offlineSince, net, route, go, refresh, toast, confirm, addCredits, live, app, open, stopSession, showApp, openControlCenter,
      launching, setLaunching, project: (id) => s.projects.find((p) => p.id === id),
    }
  }, [s, offlineSince, net, route, refresh, toast, launching])

  // Tell the user once when credits run low, and when a background render finishes or fails.
  const seen = useRef<Map<string, string> | null>(null)
  const warned = useRef(false)
  useEffect(() => {
    if (!s) return
    if (seen.current && s.settings.notify_render_done) {
      for (const r of s.renders) {
        const was = seen.current.get(r.id)
        if (!was || was === r.state) continue
        if (r.state === 'completed') toast(`Render "${r.name}" finished.`, 'ok', { label: 'View', run: () => (location.hash = '/renders') })
        if (r.state === 'failed') toast(`Render "${r.name}" failed.`, 'bad', { label: 'Details', run: () => (location.hash = '/renders') })
      }
    }
    seen.current = new Map(s.renders.map((r) => [r.id, r.state]))
    const low = s.settings.low_balance_paise !== null && s.me.balance_paise < s.settings.low_balance_paise
    if (low && !warned.current && s.settings.notify_low_balance) toast(`Credits are low: ${rupees(s.me.balance_paise)} left.`, 'bad', { label: 'Add credits', run: () => setCredits({}) })
    warned.current = low
  }, [s, toast])

  if (!value) {
    return (
      <div className="boot">
        <div className="skeleton" style={{ width: 180, height: 22 }} />
        <p>{offlineSince ? 'Can\'t reach Cura right now. Retrying…' : 'Loading Cura…'}</p>
      </div>
    )
  }
  return (
    <Store.Provider value={value}>
      {children}
      {credits && <AddCredits opts={credits} onClose={() => setCredits(null)} />}
      {ask && <Confirm ask={ask} onDone={(ok) => { ask.done(ok); setAsk(null) }} />}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.tone}`} role={t.tone === 'bad' ? 'alert' : 'status'}>
            <StatusDot />
            <span>{t.text}</span>
            {t.action && <button onClick={() => { t.action!.run(); setToasts((all) => all.filter((x) => x.id !== t.id)) }}>{t.action.label}</button>}
          </div>
        ))}
      </div>
    </Store.Provider>
  )
}

function Confirm({ ask, onDone }: { ask: ConfirmOpts; onDone: (ok: boolean) => void }) {
  const [typed, setTyped] = useState('')
  const ready = !ask.typeToConfirm || typed.trim() === ask.typeToConfirm
  return (
    <Dialog title={ask.title} onClose={() => onDone(false)}
      footer={<><button onClick={() => onDone(false)}>{ask.cancel ?? 'Cancel'}</button><button className={ask.danger ? 'danger' : 'primary'} disabled={!ready} onClick={() => onDone(true)}>{ask.action}</button></>}>
      <p className="muted">{ask.body}</p>
      {ask.typeToConfirm && (
        <label className="field" style={{ marginTop: 16 }}>
          Type {ask.typeToConfirm} to confirm
          <input className="text" autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} aria-label={`Type ${ask.typeToConfirm} to confirm`} />
        </label>
      )}
    </Dialog>
  )
}

function AddCredits({ opts, onClose }: { opts: CreditsOpts; onClose: () => void }) {
  const { s, refresh, toast, app, open } = useStore()
  const { me } = s
  const blender = app('blender')
  const target = opts.appId ? app(opts.appId) : blender
  const rate = target?.rate_paise_per_hour ?? blender?.rate_paise_per_hour ?? 6000
  // One key per opened dialog, so a double click can never credit twice.
  const idem = useRef(crypto.randomUUID())
  const [amount, setAmount] = useState(opts.need ? me.topup_amounts[0] : me.topup_amounts[2])
  const [custom, setCustom] = useState('')
  const [busy, setBusy] = useState(false)
  const [added, setAdded] = useState<number | null>(null)
  const paise = custom ? Number(custom) * 100 : amount
  const tooLow = custom !== '' && paise < me.topup_min
  const tooHigh = custom !== '' && paise > me.topup_max
  const valid = paise >= me.topup_min && paise <= me.topup_max
  const short = opts.need ? Math.max(0, opts.need - me.balance_paise) : 0

  async function pay() {
    setBusy(true)
    try {
      const r = await api<{ applied: boolean; balance_paise: number }>('/wallet/topup', { amount_paise: paise, idem_key: idem.current })
      await refresh()
      setAdded(r.balance_paise)
      if (opts.appId) {
        onClose()
        toast(`${rupeesShort(paise)} test credits added.`)
        open(opts.appId, opts.projectId)
      }
    } catch (e) {
      toast(`${explain(e)} Nothing was added.`, 'bad')
    } finally {
      setBusy(false)
    }
  }

  if (!me.test_mode) {
    return (
      <Dialog title="Payments aren't connected yet" onClose={onClose} glow={false} footer={<button className="primary" style={{ width: '100%' }} onClick={onClose}>Close</button>}>
        <div className="not-wired"><Unlink size={26} /></div>
        <p className="muted">You can't add credits from this build. Nothing will be charged, and Cura never shows a payment as successful unless the payment provider confirms it.</p>
      </Dialog>
    )
  }

  if (added !== null) {
    return (
      <Dialog title="" onClose={onClose} glow={false}>
        <div style={{ textAlign: 'center' }}>
          <div className="success-mark"><Check size={40} /></div>
          <h2 style={{ fontSize: 26, fontWeight: 500 }}>{rupees(paise)} test credits added</h2>
          <p className="muted" style={{ margin: '8px 0 20px' }}>Test mode · no payment was taken · new balance <span className="num">{rupees(added)}</span></p>
          <button className="primary" onClick={onClose}>Done</button>
        </div>
      </Dialog>
    )
  }

  const amounts = (
    <div className={`amounts${opts.need ? ' four' : ''}`}>
      {me.topup_amounts.map((a) => (
        <button key={a} className={`amount${!custom && amount === a ? ' on' : ''}`} onClick={() => { setAmount(a); setCustom('') }} aria-pressed={!custom && amount === a}>
          <strong>{rupeesShort(a)}</strong>
          {!opts.need && <small>≈ {runway(a, rate)}{a === me.topup_amounts[0] ? ` of ${target?.name}` : ''}</small>}
        </button>
      ))}
    </div>
  )

  return (
    <Dialog
      eyebrow={opts.need ? undefined : <>Prepaid wallet · <span className="num">{rupees(me.balance_paise)}</span> now</>}
      title={opts.need ? `Add credits to open ${target?.name}` : 'Add credits'}
      onClose={onClose}
      footer={opts.need ? (
        <><button onClick={onClose}>Cancel</button><button className="primary grow" disabled={!valid || busy} onClick={pay}>Add {valid ? rupeesShort(paise) : ''} and open</button></>
      ) : (
        <button className="primary" style={{ width: '100%' }} disabled={!valid || busy} onClick={pay}>{busy ? 'Adding…' : `Add ${valid ? rupees(paise) : ''} test credits`}</button>
      )}
    >
      {opts.need ? (
        <>
          <div className="need dark">
            <div className="ember-glow" />
            <p>To open {target?.name} you need enough for the first 15 minutes.</p>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <strong>{rupees(opts.need)}</strong>
              <span style={{ color: '#ff9a5c' }}>You have <span className="num">{rupees(me.balance_paise)}</span></span>
            </div>
            <div className="bar"><i style={{ width: `${Math.min(100, (me.balance_paise / opts.need) * 100)}%` }} /></div>
            <p style={{ marginTop: 10, fontSize: 14 }}>Add at least <strong className="num" style={{ display: 'inline', font: 'inherit', fontWeight: 700 }}>{rupees(short)}</strong> to continue.</p>
          </div>
          {amounts}
          <p className="muted">{rupeesShort(paise)} gives you about {runway(paise + me.balance_paise, rate)} of {target?.name}.</p>
        </>
      ) : (
        <>
          {amounts}
          <label className="field">
            Or enter an amount
            <span className={`money-input${tooLow || tooHigh ? ' invalid' : ''}`}>
              ₹
              <input inputMode="numeric" value={custom} placeholder={`${me.topup_min / 100} – ${(me.topup_max / 100).toLocaleString('en-IN')}`} aria-label="Custom amount in rupees" onChange={(e) => setCustom(e.target.value.replace(/[^\d]/g, ''))} />
            </span>
            {tooLow && <span className="error">The minimum is {rupeesShort(me.topup_min)}.</span>}
            {tooHigh && <span className="error">The maximum in one payment is {rupeesShort(me.topup_max)}.</span>}
          </label>
          {valid && (
            <div className="summary">
              <div className="row"><span>New balance</span><span className="num">{rupees(me.balance_paise + paise)}</span></div>
              About {runway(me.balance_paise + paise, rate)} of {target?.name}. Credits never expire. Billing is per minute, only while an app is open.
            </div>
          )}
        </>
      )}
      <p className="hint">Test mode: these are test credits and no payment is taken. UPI goes live once the payment provider is connected.</p>
    </Dialog>
  )
}
