import { Plus, ShieldCheck, Trash2, Wallet as WalletIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import brand from '../../../../brand/brand.json'
import { api, explain, type Settings as SettingsData, type WalletData } from '../api'
import { FileBrowser } from '../FileBrowser'
import { useStore } from '../store'
import { bytes, Chip, clock, dateTime, Empty, hashPath, Mono, Progress, RupeeInput, rupees, Toggle } from '../ui'

export function Drive() {
  const { s, route, go } = useStore()
  const path = route.slice(1).join('/')
  const { used_bytes, quota_bytes, trash_bytes } = s.storage
  return (
    <>
      <div className="split-head">
        <p className="lead">Files here live in the cloud, not on this computer, and are the same files your cloud applications see.</p>
        <div className="usage" title={`${bytes(trash_bytes)} in trash`}>
          <small>{bytes(used_bytes)} of {bytes(quota_bytes)} used</small>
          <Progress value={used_bytes / quota_bytes} tone={used_bytes / quota_bytes > 0.9 ? 'bad' : undefined} />
        </div>
      </div>
      <FileBrowser path={path} onPath={(p) => go(`drive/${hashPath(p)}`)} />
    </>
  )
}

const KIND = { trial: 'Trial credits', topup: 'Credits added', usage: 'App session', render: 'Render' } as const
const BILLING_TABS = ['transactions', 'sessions', 'renders', 'payments'] as const

export function Billing() {
  const { s, route, go, addCredits, app, project } = useStore()
  const [data, setData] = useState<WalletData | null>(null)
  const tab = (BILLING_TABS as readonly string[]).includes(route[1]) ? route[1] : 'transactions'
  const { balance_paise, month_usage_paise } = s.me
  useEffect(() => {
    api<WalletData>('/wallet').then(setData, () => setData({ ledger: [], sessions: [] }))
  }, [balance_paise, s.session?.state])

  const limit = s.settings.spending_limit_paise
  const low = s.settings.low_balance_paise !== null && balance_paise < s.settings.low_balance_paise
  const payments = data?.ledger.filter((l) => l.kind === 'topup' || l.kind === 'trial') ?? []
  const billed = s.renders.filter((r) => r.charged_paise > 0)

  return (
    <>
      {low && <p className="banner warn">Credits are low. Running sessions stop safely when the balance reaches zero. <button className="link" onClick={() => addCredits()}>Add credits</button></p>}
      <div className="grid three">
        <div className="card balance">
          <small>Available balance</small>
          <strong>{rupees(balance_paise)}</strong>
          <button className="primary" onClick={() => addCredits()}><Plus size={15} /> Add credits</button>
          <p className="hint">Prepaid. The balance can never go below zero.</p>
        </div>
        <div className="card">
          <small>Used this month</small>
          <strong className="big">{rupees(month_usage_paise)}</strong>
          {limit !== null ? (
            <>
              <Progress value={limit ? month_usage_paise / limit : 1} tone={month_usage_paise >= limit ? 'bad' : month_usage_paise > limit * 0.8 ? 'warn' : undefined} />
              <p className="hint">of your {rupees(limit)} monthly limit. <button className="link" onClick={() => go('settings/billing')}>Change</button></p>
            </>
          ) : (
            <p className="hint">No monthly limit set. <button className="link" onClick={() => go('settings/billing')}>Set a limit</button></p>
          )}
        </div>
        <div className="card">
          <small>Prices</small>
          <dl className="facts tight">
            {s.apps.filter((a) => a.rate_paise_per_hour).map((a) => <span key={a.id} style={{ display: 'contents' }}><dt>{a.name}</dt><dd>{rupees(a.rate_paise_per_hour!)} / hour</dd></span>)}
            <dt>Rendering</dt><dd>{rupees(s.render_paise_per_frame)} / frame</dd>
          </dl>
          <p className="hint">Billed by the minute, only while an app is open. Starting up is free.{s.me.test_mode && ' Test prices.'}</p>
        </div>
      </div>

      <div className="tabs" role="tablist">
        {BILLING_TABS.map((t) => (
          <button key={t} role="tab" aria-selected={t === tab} className={t === tab ? 'on' : ''} onClick={() => go(`billing/${t}`)}>
            {{ transactions: 'Transactions', sessions: 'Session costs', renders: 'Render costs', payments: 'Payment history' }[t]}
          </button>
        ))}
      </div>

      {data === null ? <div className="skeleton" style={{ height: 160 }} /> : (
        <>
          {tab === 'transactions' && (data.ledger.length ? (
            <div className="table ledger">
              <div className="tr th"><span>Date</span><span>Type</span><span>Amount</span></div>
              {data.ledger.map((l) => (
                <div className="tr" key={l.id}>
                  <span>{dateTime(l.created_at)}</span>
                  <span>{KIND[l.kind]}{l.kind === 'topup' && s.me.test_mode && ' (test)'}</span>
                  <span className={l.amount_paise > 0 ? 'plus' : ''}>{l.amount_paise > 0 ? '+' : '−'}{rupees(Math.abs(l.amount_paise))}</span>
                </div>
              ))}
            </div>
          ) : <Empty icon={<WalletIcon size={20} />} title="No transactions yet" />)}

          {tab === 'sessions' && (data.sessions.length ? (
            <div className="table sessions">
              <div className="tr th"><span>Started</span><span>Application</span><span>Duration</span><span>Rate</span><span>Cost</span></div>
              {data.sessions.map((x) => (
                <div className="tr" key={x.id}>
                  <span>{dateTime(x.started_at!)}</span>
                  <span>{app(x.app_id)?.name}<small>{project(x.project_id)?.name ?? ''}</small></span>
                  <span>{x.ended_at ? clock(x.ended_at - x.started_at!) : <Chip tone="live">Running</Chip>}</span>
                  <span>{rupees(x.rate_paise_per_hour)} / h</span>
                  <span>{rupees(x.charged_paise)}</span>
                </div>
              ))}
            </div>
          ) : <Empty icon={<WalletIcon size={20} />} title="No sessions yet">Each cloud app session and what it cost is listed here.</Empty>)}

          {tab === 'renders' && (billed.length ? (
            <div className="table sessions">
              <div className="tr th"><span>Queued</span><span>Render</span><span>Frames</span><span>Estimate</span><span>Cost</span></div>
              {billed.map((r) => (
                <div className="tr" key={r.id}>
                  <span>{dateTime(r.created_at)}</span>
                  <span>{r.name}<small>{project(r.project_id)?.name ?? ''}</small></span>
                  <span>{r.frames_done} of {r.frames_total}</span>
                  <span>{rupees(r.est_paise)}</span>
                  <span>{rupees(r.charged_paise)}</span>
                </div>
              ))}
            </div>
          ) : <Empty icon={<WalletIcon size={20} />} title="No render charges yet">You are charged per finished frame.</Empty>)}

          {tab === 'payments' && (
            <>
              {s.me.test_mode && <p className="banner">Test mode: no real payments exist. The entries below are trial and test credits.</p>}
              {payments.length ? (
                <div className="table ledger">
                  <div className="tr th"><span>Date</span><span>Type</span><span>Amount</span></div>
                  {payments.map((l) => (
                    <div className="tr" key={l.id}>
                      <span>{dateTime(l.created_at)}</span>
                      <span>{l.kind === 'trial' ? 'Trial credits' : s.me.test_mode ? 'Test credits' : 'UPI payment'}</span>
                      <span className="plus">+{rupees(l.amount_paise)}</span>
                    </div>
                  ))}
                </div>
              ) : <Empty icon={<WalletIcon size={20} />} title="No payments yet" />}
            </>
          )}
        </>
      )}
    </>
  )
}

const SECTIONS = [
  ['general', 'General'], ['account', 'Account'], ['storage', 'Storage'], ['applications', 'Applications'],
  ['workspace', 'Workspace Preferences'], ['notifications', 'Notifications'], ['security', 'Security'], ['billing', 'Billing'],
] as const

export function Settings() {
  const { s, route, go, refresh, toast, confirm } = useStore()
  const section = SECTIONS.some(([id]) => id === route[1]) ? route[1] : 'general'
  const set = async (patch: Partial<SettingsData>) => {
    try {
      await api('/settings', patch)
      await refresh()
    } catch (e) {
      toast(explain(e), 'bad')
    }
  }
  const emptyTrash = async () => {
    if (await confirm({ title: 'Empty the trash?', body: `This permanently deletes ${bytes(s.storage.trash_bytes)} of deleted files. It can't be undone.`, action: 'Delete permanently', danger: true })) {
      try {
        await api('/drive/empty-trash', {})
        await refresh()
        toast('Trash emptied.')
      } catch (e) {
        toast(explain(e), 'bad')
      }
    }
  }
  const st = s.settings

  return (
    <div className="settings">
      <nav aria-label="Settings sections">
        {SECTIONS.map(([id, label]) => (
          <button key={id} className={id === section ? 'on' : ''} onClick={() => go(`settings/${id}`)}>{label}</button>
        ))}
      </nav>
      <div className="settings-body">
        {section === 'general' && (
          <div className="card">
            <h3>General</h3>
            <dl className="facts">
              <dt>Appearance</dt><dd>Dark</dd>
              <dt>Language</dt><dd>English (India)</dd>
              <dt>Currency</dt><dd>Indian rupee (₹)</dd>
              <dt>Mode</dt><dd>{s.me.test_mode ? 'Test mode: simulated cloud machines, test credits' : 'Live'}</dd>
            </dl>
            <p className="hint">{brand.name} stays in the system tray when you close the window, so a running cloud app is never cut off by accident.</p>
          </div>
        )}
        {section === 'account' && (
          <div className="card">
            <h3>Account</h3>
            <div className="list-row plain">
              <Mono name={s.me.name} size={40} dim />
              <span><strong>{s.me.name}</strong><small>{s.me.email}</small></span>
              <Chip>Pay as you go</Chip>
            </div>
            {s.me.test_mode && <p className="hint">This is the built-in test user. Real sign-in with email or Google replaces it before anyone else uses {brand.name}.</p>}
          </div>
        )}
        {section === 'storage' && (
          <div className="card">
            <h3>Storage</h3>
            <dl className="facts">
              <dt>Cloud drive</dt><dd>{bytes(s.storage.used_bytes)} of {bytes(s.storage.quota_bytes)}</dd>
              <dt>Projects</dt><dd>{s.projects.length}, using {bytes(s.projects.reduce((n, p) => n + p.size_bytes, 0))}</dd>
              <dt>Trash</dt><dd>{bytes(s.storage.trash_bytes)}</dd>
            </dl>
            <Progress value={s.storage.used_bytes / s.storage.quota_bytes} />
            <div className="actions">
              <button onClick={() => go('drive')}>Open Cloud Drive</button>
              <button className="danger" disabled={s.storage.trash_bytes === 0} onClick={emptyTrash}><Trash2 size={14} /> Empty trash</button>
            </div>
            <p className="hint">Deleted files and projects go to the trash and stay recoverable until you empty it.</p>
          </div>
        )}
        {section === 'applications' && (
          <div className="card flush">
            {s.apps.filter((a) => a.status === 'available').map((a) => (
              <div className="list-row" key={a.id}>
                <Mono name={a.name} size={34} />
                <span><strong>{a.name} {a.version}</strong><small>{a.requires} · {rupees(a.rate_paise_per_hour!)} / hour</small></span>
                <Chip tone="good">Cloud</Chip>
              </div>
            ))}
            <p className="hint pad">The machine for each application is chosen automatically. There is no GPU or region to pick.</p>
          </div>
        )}
        {section === 'workspace' && (
          <div className="card">
            <h3>Workspace Preferences</h3>
            <Toggle label="Show project files when a workspace opens" checked={st.ws_show_files} onChange={(v) => set({ ws_show_files: v })} />
            <Toggle label="Show the resource panel when a workspace opens" checked={st.ws_show_resources} onChange={(v) => set({ ws_show_resources: v })} />
            <Toggle label="Ask before leaving a workspace" hint="Off: leaving keeps the app running in the cloud." checked={st.ws_confirm_exit} onChange={(v) => set({ ws_confirm_exit: v })} />
            <dl className="facts">
              <dt>Idle stop</dt><dd>After 20 minutes with no input, unless a render or export is running</dd>
            </dl>
          </div>
        )}
        {section === 'notifications' && (
          <div className="card">
            <h3>Notifications</h3>
            <Toggle label="Tell me when a render finishes or fails" checked={st.notify_render_done} onChange={(v) => set({ notify_render_done: v })} />
            <Toggle label="Warn me when credits are low" checked={st.notify_low_balance} onChange={(v) => set({ notify_low_balance: v })} />
            <div className="row-setting">
              <span><strong>Low balance level</strong><small>Warnings start below this amount.</small></span>
              <RupeeInput label="Low balance level" paise={st.low_balance_paise} onCommit={(v) => set({ low_balance_paise: v ?? 0 })} />
            </div>
          </div>
        )}
        {section === 'security' && (
          <div className="card">
            <h3>Security</h3>
            <ul className="checks">
              <li><ShieldCheck size={14} /><span>The wallet can never go below zero</span><small>Enforced on the server</small></li>
              <li><ShieldCheck size={14} /><span>Uploads never overwrite an existing file</span><small>A numbered copy is made</small></li>
              <li><ShieldCheck size={14} /><span>Deleting moves files to the trash</span><small>Recoverable until emptied</small></li>
              <li><ShieldCheck size={14} /><span>Uploaded files can't run as web pages</span><small>Served as downloads or plain previews</small></li>
              <li className="off"><ShieldCheck size={14} /><span>Sign-in, passkeys and two-step verification</span><small>Not built yet</small></li>
              <li className="off"><ShieldCheck size={14} /><span>Signed-in devices</span><small>Not built yet</small></li>
            </ul>
          </div>
        )}
        {section === 'billing' && (
          <div className="card">
            <h3>Billing</h3>
            <div className="row-setting">
              <span><strong>Monthly spending limit</strong><small>Sessions and renders stop safely when this month's spend reaches it. Leave empty for no limit.</small></span>
              <RupeeInput label="Monthly spending limit" optional paise={st.spending_limit_paise} onCommit={(v) => set({ spending_limit_paise: v })} />
            </div>
            <dl className="facts">
              <dt>Used this month</dt><dd>{rupees(s.me.month_usage_paise)}</dd>
              <dt>Balance</dt><dd>{rupees(s.me.balance_paise)}</dd>
            </dl>
            <div className="actions"><button onClick={() => go('billing')}>Open Credits & Billing</button></div>
          </div>
        )}
      </div>
    </div>
  )
}
