import { Check, Minus, Plus, Trash2, Wallet as WalletIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import brand from '../../../../brand/brand.json'
import { api, explain, saveTokens, type Settings as SettingsData, type WalletData } from '../api'
import { FileBrowser } from '../FileBrowser'
import { PrivacySettings } from './PrivacySettings'
import { useStore } from '../store'
import { AppIcon, Bar, bytes, Chip, clock, dateTime, EmptyState, hashPath, MoneyInput, rupees, rupeesShort, runway, Skeleton, Tabs, Toggle } from '../ui'

export function Drive() {
  const { s, route, go } = useStore()
  const path = route.slice(1).join('/')
  const { used_bytes, quota_bytes } = s.storage
  return (
    <>
      <div className="section-head" style={{ marginTop: 0, alignItems: 'flex-start' }}>
        <p className="lead" style={{ margin: 0 }}>Your files live here and show up as the <strong>Crean (D:)</strong> drive in File Explorer. Apps you open in the cloud see the same files.</p>
        <div className="card glass" style={{ padding: '14px 20px', minWidth: 260 }}>
          <div className="row" style={{ justifyContent: 'space-between' }}><strong className="num">{bytes(used_bytes)} used</strong><small>of {bytes(quota_bytes)}</small></div>
          <div style={{ marginTop: 10 }}><Bar value={Math.max(used_bytes / quota_bytes, 0.02)} tone={used_bytes / quota_bytes > 0.95 ? 'bad' : undefined} label="Storage used" /></div>
        </div>
      </div>
      <FileBrowser path={path} onPath={(p) => go(`drive/${hashPath(p)}`)} />
      {s.me.test_mode && <p className="hint">Simulated: in this build the drive is stored on the dev server, and the D: drive letter in File Explorer is not built yet.</p>}
    </>
  )
}

const BILLING_TABS = ['transactions', 'sessions', 'renders', 'payments'] as const
type BillingTab = (typeof BILLING_TABS)[number]
const KIND = { trial: 'Trial credits', topup: 'Credits added', usage: 'App session', render: 'Render' } as const

export function Billing() {
  const { s, route, go, addCredits, app, project, live } = useStore()
  const [data, setData] = useState<WalletData | null>(null)
  const tab: BillingTab = (BILLING_TABS as readonly string[]).includes(route[1]) ? (route[1] as BillingTab) : 'transactions'
  const { balance_paise, month_usage_paise } = s.me
  useEffect(() => {
    api<WalletData>('/wallet').then(setData, () => setData({ ledger: [], sessions: [] }))
  }, [balance_paise, s.session?.state])
  const limit = s.settings.spending_limit_paise
  const low = s.settings.low_balance_paise !== null && balance_paise < s.settings.low_balance_paise
  const blender = app('blender')
  const what = (kind: keyof typeof KIND, ref: string | null) => {
    if (kind === 'usage') {
      const x = data?.sessions.find((v) => v.id === ref)
      return x ? `${app(x.app_id)?.name}${x.project_id ? ` · ${project(x.project_id)?.name ?? 'Deleted project'}` : ''}` : KIND.usage
    }
    if (kind === 'render') return `Render · ${s.renders.find((r) => r.id === ref)?.name ?? ''}`
    return KIND[kind] + (kind === 'topup' && s.me.test_mode ? ' (test)' : '')
  }
  const payments = data?.ledger.filter((l) => l.kind === 'topup' || l.kind === 'trial') ?? []
  const billed = s.renders.filter((r) => r.charged_paise > 0)

  return (
    <>
      {low && (
        <div className="banner ember">
          <span><strong>Credits are low.</strong> Sessions save and stop by themselves at ₹0. Your wallet never goes below zero.</span>
          <button className="primary small" onClick={() => addCredits()}>Add credits</button>
        </div>
      )}
      <div className="three">
        <article className="card dark balance-hero rise">
          <div className="ember-glow" />
          <span className="label">Available balance</span>
          <div><strong>{rupees(balance_paise)}</strong><p className="muted num" style={{ marginTop: 8 }}>≈ {runway(balance_paise, blender?.rate_paise_per_hour)} of Blender</p></div>
          <button className="ember" onClick={() => addCredits()}><Plus size={18} /> Add credits</button>
        </article>
        <article className="card glass rise" style={{ animationDelay: '60ms' }}>
          <span className="label">Used this month</span>
          <strong className="num" style={{ display: 'block', fontSize: 32, fontWeight: 500, margin: '10px 0 12px' }}>{rupees(month_usage_paise)}</strong>
          {limit !== null ? (
            <>
              <Bar value={limit ? month_usage_paise / limit : 1} tone={month_usage_paise >= limit ? 'bad' : undefined} label="Spending limit used" />
              <p className="hint">of your {rupeesShort(limit)} monthly limit. <button className="link" onClick={() => go('settings/billing')}>Change</button></p>
            </>
          ) : <p className="hint">No monthly limit. <button className="link" onClick={() => go('settings/billing')}>Set a spending limit</button></p>}
          {live?.state === 'running' && <p className="hint">{app(live.app_id)?.name} is running: <span className="num">{rupees(live.charged_paise)}</span> so far.</p>}
        </article>
        <article className="card glass rise" style={{ animationDelay: '120ms' }}>
          <span className="label">Prices</span>
          <div style={{ marginTop: 10 }}>
            {s.apps.filter((a) => a.rate_paise_per_hour).map((a) => (
              <div className="list-row" key={a.id} style={{ padding: '8px 0' }}>
                <AppIcon app={a} size={30} />
                <span>{a.name}{a.status !== 'available' && <small>Coming soon</small>}</span>
                <span className="num" style={{ flex: 'none' }}>{rupeesShort(a.rate_paise_per_hour!)}/h</span>
              </div>
            ))}
            <div className="list-row" style={{ padding: '8px 0' }}><span>Rendering</span><span className="num" style={{ flex: 'none' }}>{rupees(s.render_paise_per_frame)}/frame</span></div>
          </div>
          <p className="hint">Per minute, only while an app is open. Starting up is free.</p>
        </article>
      </div>

      <div style={{ marginTop: 26 }}>
        <Tabs tabs={BILLING_TABS} value={tab} onChange={(t) => go(`billing/${t}`)} labels={{ transactions: 'Transactions', sessions: 'Session costs', renders: 'Render costs', payments: 'Payment history' }} />
      </div>
      {data === null ? <Skeleton height={160} /> : (
        <>
          {tab === 'transactions' && (data.ledger.length ? (
            <div className="card glass table ledger"><div className="table-scroll">
              <div className="tr th"><span>Date</span><span>What</span><span className="money">Amount</span></div>
              {data.ledger.map((l) => (
                <div className="tr" key={l.id}>
                  <span className="num">{dateTime(l.created_at)}</span>
                  <span>{what(l.kind, l.ref)}</span>
                  <span className={`money${l.amount_paise > 0 ? ' plus' : ''}`}>{l.amount_paise > 0 ? '+' : '−'}{rupees(Math.abs(l.amount_paise))}</span>
                </div>
              ))}
            </div></div>
          ) : <div className="card glass"><EmptyState icon={<WalletIcon size={24} />} title="No transactions yet">Credits you add and everything you spend shows up here.</EmptyState></div>)}

          {tab === 'sessions' && (data.sessions.length ? (
            <div className="card glass table sessions-table"><div className="table-scroll">
              <div className="tr th"><span>Started</span><span>Application</span><span>Duration</span><span>Rate</span><span className="money">Cost</span></div>
              {data.sessions.map((x) => (
                <div className="tr" key={x.id}>
                  <span className="num">{dateTime(x.started_at!)}</span>
                  <span>{app(x.app_id)?.name}<small>{project(x.project_id)?.name ?? ''}</small></span>
                  <span className="num">{x.ended_at ? clock(x.ended_at - x.started_at!) : <Chip tone="live">Running</Chip>}</span>
                  <span className="num">{rupeesShort(x.rate_paise_per_hour)}/h</span>
                  <span className="money">{rupees(x.charged_paise)}</span>
                </div>
              ))}
            </div></div>
          ) : <div className="card glass"><EmptyState title="No sessions yet">Each time you open an app, its duration and cost are listed here.</EmptyState></div>)}

          {tab === 'renders' && (billed.length ? (
            <div className="card glass table sessions-table"><div className="table-scroll">
              <div className="tr th"><span>Queued</span><span>Render</span><span>Frames</span><span>Estimate</span><span className="money">Cost</span></div>
              {billed.map((r) => (
                <div className="tr" key={r.id}>
                  <span className="num">{dateTime(r.created_at)}</span>
                  <span>{r.name}<small>{project(r.project_id)?.name ?? ''}</small></span>
                  <span className="num">{r.frames_done} / {r.frames_total}</span>
                  <span className="num">{rupees(r.est_paise)}</span>
                  <span className="money">{rupees(r.charged_paise)}</span>
                </div>
              ))}
            </div></div>
          ) : <div className="card glass"><EmptyState title="No render costs yet">Renders are charged per finished frame.</EmptyState></div>)}

          {tab === 'payments' && (
            <>
              {s.me.test_mode && <div className="banner warn"><span>Payments aren't connected yet. These are trial and test credits; no money was taken.</span></div>}
              {payments.length ? (
                <div className="card glass table ledger"><div className="table-scroll">
                  <div className="tr th"><span>Date</span><span>Method</span><span className="money">Amount</span></div>
                  {payments.map((l) => (
                    <div className="tr" key={l.id}>
                      <span className="num">{dateTime(l.created_at)}</span>
                      <span>{l.kind === 'trial' ? 'Trial credits' : s.me.test_mode ? 'Test credits' : 'UPI'}</span>
                      <span className="money plus">+{rupees(l.amount_paise)}</span>
                    </div>
                  ))}
                </div></div>
              ) : <div className="card glass"><EmptyState title="No payments yet" /></div>}
            </>
          )}
        </>
      )}
    </>
  )
}

const SECTIONS = [
  ['general', 'General'], ['account', 'Account'], ['storage', 'Storage'], ['applications', 'Applications'],
  ['apps-overlay', 'Apps & Overlay'], ['notifications', 'Notifications'], ['security', 'Security'], ['privacy', 'Privacy'], ['billing', 'Billing'],
] as const

export function Settings() {
  const { s, route, go, refresh, toast, confirm, app } = useStore()
  const section = SECTIONS.some(([id]) => id === route[1]) ? route[1] : 'general'
  const st = s.settings
  const set = async (patch: Partial<SettingsData>) => {
    try {
      await api('/settings', patch)
      await refresh()
    } catch (e) {
      toast(explain(e), 'bad')
    }
  }
  const emptyTrash = async () => {
    const ok = await confirm({ title: 'Empty the trash?', body: `This permanently deletes ${bytes(s.storage.trash_bytes)} of deleted files and projects. It can't be undone.`, action: 'Empty trash', danger: true, typeToConfirm: 'EMPTY' })
    if (!ok) return
    try {
      await api('/drive/empty-trash', {})
      await refresh()
      toast('Trash emptied.')
    } catch (e) {
      toast(explain(e), 'bad')
    }
  }
  // DPDP Act right to erasure: everything goes, on the server and on this computer.
  const deleteAccount = async () => {
    const ok = await confirm({
      title: 'Delete your account?',
      body: `This permanently deletes your files (${bytes(s.storage.used_bytes + s.storage.trash_bytes)}), projects, settings, activity and sign-in account, and stops any running app. Unused credits are lost. Only payment amounts and dates that tax law requires stay, without your name or email. This can't be undone.`,
      action: 'Delete my account', danger: true, typeToConfirm: 'DELETE',
    })
    if (!ok) return
    try {
      await api('/account/delete', { confirm: 'DELETE' })
    } catch (e) {
      return toast(`${explain(e)} Nothing was deleted.`, 'bad')
    }
    if (window.desktop) await window.desktop.wipeLocal()
    try {
      localStorage.clear()
      sessionStorage.clear()
    } catch {
      /* nothing stored */
    }
    await saveTokens(null)
    location.hash = '/home'
    location.reload()
  }
  const security: [string, string, boolean][] = [
    ['Your wallet can never go below zero', 'Enforced on the server', true],
    ['Deleting moves files to the trash', 'Recoverable until you empty it', true],
    ['Uploads never overwrite an existing file', 'A numbered copy is made', true],
    ['Move to cloud checks the copy before removing anything', 'Originals go to the Recycle Bin', true],
    ['Uploaded files can\'t run as web pages', 'Shown as downloads or plain previews', true],
    ['Sign-in with passkeys and two-step verification', '', false],
    ['Signed-in devices you can revoke', '', false],
  ]

  return (
    <div className="settings">
      <nav className="glass" aria-label="Settings sections">
        {SECTIONS.map(([id, label]) => <button key={id} className={id === section ? 'on' : ''} onClick={() => go(`settings/${id}`)}>{label}</button>)}
      </nav>
      <div className="settings-body card glass page-enter" key={section}>
        {section === 'general' && (
          <>
            <h2>General</h2>
            <p className="lead">How {brand.name} looks and behaves on this computer.</p>
            <dl className="facts">
              <dt>Appearance</dt><dd>Light, with dark panels for the tray and Control Center</dd>
              <dt>Language</dt><dd>English (India)</dd>
              <dt>Currency</dt><dd>Indian rupee (₹)</dd>
              <dt>Mode</dt><dd>{s.me.test_mode ? <Chip tone="warn">Simulated: test machines and test credits</Chip> : 'Live'}</dd>
            </dl>
          </>
        )}
        {section === 'privacy' && <PrivacySettings />}
        {section === 'account' && (
          <>
            <h2>Account</h2>
            <div className="list-row" style={{ marginTop: 10 }}>
              <span className="avatar">{s.me.name[0]?.toUpperCase()}</span>
              <span><strong>{s.me.name}</strong><small>{s.me.email}</small></span>
              <Chip>Prepaid wallet</Chip>
            </div>
            {s.me.test_mode && <p className="hint">This is the built-in test user. Sign-in with email or Google is not built yet.</p>}
            <h3 style={{ marginTop: 26 }}>Your data</h3>
            <p className="muted" style={{ margin: '6px 0 12px' }}>See what {brand.name} collects about you, why, and how long it is kept.</p>
            <button onClick={() => go('privacy')}>Read the privacy policy</button>
            <h3 style={{ marginTop: 26 }}>Delete my account</h3>
            <p className="muted" style={{ margin: '6px 0 12px' }}>Removes your files, projects, settings, activity and sign-in account from {brand.name}'s servers and this computer.</p>
            <button className="danger" onClick={deleteAccount}><Trash2 size={16} /> Delete my account</button>
          </>
        )}
        {section === 'storage' && (
          <>
            <h2>Storage</h2>
            <p className="lead">Cloud Drive is shown as D: in File Explorer.</p>
            <Bar value={s.storage.used_bytes / s.storage.quota_bytes} label="Storage used" />
            <dl className="facts" style={{ marginTop: 18 }}>
              <dt>Used</dt><dd className="num">{bytes(s.storage.used_bytes)} of {bytes(s.storage.quota_bytes)}</dd>
              <dt>Projects</dt><dd className="num">{s.projects.length} · {bytes(s.projects.reduce((n, p) => n + p.size_bytes, 0))}</dd>
              <dt>Trash</dt><dd className="num">{bytes(s.storage.trash_bytes)}</dd>
            </dl>
            <div className="actions">
              <button onClick={() => go('drive')}>Open Cloud Drive</button>
              <button className="danger" disabled={s.storage.trash_bytes === 0} onClick={emptyTrash}><Trash2 size={16} /> Empty trash</button>
            </div>
          </>
        )}
        {section === 'applications' && (
          <>
            <h2>Applications</h2>
            <p className="lead">The machine for each app is chosen automatically. There is no GPU or region to pick.</p>
            {s.apps.filter((a) => a.status !== 'planned').map((a) => (
              <div className="list-row" key={a.id}>
                <AppIcon app={a} size={44} />
                <span><strong>{a.name} {a.version}</strong><small>{a.requires} · {rupeesShort(a.rate_paise_per_hour ?? 0)}/h</small></span>
                {a.status === 'available' ? <Chip tone="ok" dot={false}>Available</Chip> : <Chip tone="dashed">Coming soon</Chip>}
              </div>
            ))}
          </>
        )}
        {section === 'apps-overlay' && (
          <>
            <h2>Apps &amp; Overlay</h2>
            <p className="lead">Cloud apps open as their own windows on your desktop. These control what {brand.name} does around them.</p>
            <Toggle label="Performance overlay" hint="A small floating panel with GPU, CPU, RAM, network and cost over your apps. Off by default." checked={st.overlay_enabled} onChange={(v) => set({ overlay_enabled: v })} />
            <Toggle label="Keep the overlay always on top" checked={st.overlay_on_top} onChange={(v) => set({ overlay_on_top: v })} />
            <Toggle label={`Keep ${brand.name} in the tray`} hint={`Closing the ${brand.name} window leaves it running in the tray, so a running app is never cut off.`} checked={st.keep_in_tray} onChange={(v) => set({ keep_in_tray: v })} />
            <Toggle label="Ask before stopping when an app window closes" hint="When off, closing the window keeps the app running in the cloud." checked={st.ws_confirm_exit} onChange={(v) => set({ ws_confirm_exit: v })} />
            <div className="setting"><span><strong>Idle stop</strong><small>After 20 minutes with no input a session saves and stops, unless a render or export is running. You get a warning at 18 minutes.</small></span></div>
          </>
        )}
        {section === 'notifications' && (
          <>
            <h2>Notifications</h2>
            <Toggle label="Tell me when a render finishes or fails" checked={st.notify_render_done} onChange={(v) => set({ notify_render_done: v })} />
            <Toggle label="Warn me when credits are low" checked={st.notify_low_balance} onChange={(v) => set({ notify_low_balance: v })} />
            <div className="setting">
              <span><strong>Low balance amount</strong><small>Warnings start below this.</small></span>
              <MoneyInput label="Low balance amount" paise={st.low_balance_paise} onCommit={(v) => set({ low_balance_paise: v ?? 0 })} />
            </div>
          </>
        )}
        {section === 'security' && (
          <>
            <h2>Security</h2>
            <ul className="checks" style={{ marginTop: 10 }}>
              {security.map(([label, note, done]) => (
                <li key={label}>
                  {done ? <Check size={18} className="ok" /> : <Minus size={18} className="off" />}
                  <span>{label}{note && <small style={{ display: 'block' }}>{note}</small>}</span>
                  {done ? <Chip tone="ok">In place</Chip> : <Chip tone="dashed">Not built yet</Chip>}
                </li>
              ))}
            </ul>
          </>
        )}
        {section === 'billing' && (
          <>
            <h2>Billing</h2>
            <div className="setting">
              <span><strong>Monthly spending limit</strong><small>Apps and renders stop safely when this month's spend reaches it. Leave empty for no limit.</small></span>
              <MoneyInput label="Monthly spending limit" optional paise={st.spending_limit_paise} onCommit={(v) => set({ spending_limit_paise: v })} />
            </div>
            <dl className="facts" style={{ marginTop: 14 }}>
              <dt>Used this month</dt><dd className="num">{rupees(s.me.month_usage_paise)}</dd>
              <dt>Balance</dt><dd className="num">{rupees(s.me.balance_paise)} · ≈ {runway(s.me.balance_paise, app('blender')?.rate_paise_per_hour)} of Blender</dd>
            </dl>
            <div className="actions"><button onClick={() => go('billing')}>Open Credits &amp; Billing</button></div>
          </>
        )}
      </div>
    </div>
  )
}
