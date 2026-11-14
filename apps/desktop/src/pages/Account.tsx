import { Plus, Trash2, Wallet as WalletIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import brand from '../../../../brand/brand.json'
import { api, explain, type Settings as SettingsData, type WalletData } from '../api'
import { FileBrowser } from '../FileBrowser'
import { useStore } from '../store'
import { bytes, dateTime, Empty, hashPath, Progress, RupeeInput, rupees, Toggle } from '../ui'
import { LiveCost } from './Machine'

export function Drive() {
  const { s, route, go } = useStore()
  const path = route.slice(1).join('/')
  const { used_bytes, quota_bytes } = s.storage
  return (
    <>
      <div className="row-head" style={{ marginTop: 0 }}>
        <h1 style={{ margin: 0 }}>Cloud Storage</h1>
        <div className="usage" style={{ margin: 0 }}>
          <span className="num">{bytes(used_bytes)} used · {bytes(Math.max(0, quota_bytes - used_bytes))} free</span>
          <Progress value={used_bytes / quota_bytes} tone={used_bytes / quota_bytes > 0.9 ? 'bad' : undefined} />
        </div>
      </div>
      <p className="lead">Files here live in the cloud, not on this computer. Your cloud apps see the same files.</p>
      <FileBrowser path={path} onPath={(p) => go(`storage/${hashPath(p)}`)} />
    </>
  )
}

const KIND = { trial: 'Trial credits', topup: 'Credits added', usage: 'App session', render: 'Render' } as const

export function Billing() {
  const { s, go, addCredits, app, project } = useStore()
  const [data, setData] = useState<WalletData | null>(null)
  const { balance_paise, month_usage_paise } = s.me
  useEffect(() => {
    api<WalletData>('/wallet').then(setData, () => setData({ ledger: [], sessions: [] }))
  }, [balance_paise, s.session?.state])

  const limit = s.settings.spending_limit_paise
  const low = s.settings.low_balance_paise !== null && balance_paise < s.settings.low_balance_paise
  // Name each line by what it paid for: the app session or the render, not just its kind.
  const what = (kind: keyof typeof KIND, ref: string | null) => {
    if (kind === 'usage') {
      const x = data?.sessions.find((v) => v.id === ref)
      return x ? `${app(x.app_id)?.name}${x.project_id ? ` · ${project(x.project_id)?.name ?? 'Deleted project'}` : ''}` : KIND.usage
    }
    if (kind === 'render') return `Render · ${s.renders.find((r) => r.id === ref)?.name ?? ''}`
    return KIND[kind] + (kind === 'topup' && s.me.test_mode ? ' (test)' : '')
  }

  return (
    <>
      <h1>Usage &amp; Billing</h1>
      <LiveCost />
      <div className="card balance">
        <div>
          <span className="label">{low ? 'Credits are low' : 'Available credits'}</span>
          <strong>{rupees(balance_paise)}</strong>
          <p>
            {rupees(month_usage_paise)} used this month{limit !== null && ` of your ${rupees(limit)} limit`}.{' '}
            <button className="link" onClick={() => go('settings')}>{limit === null ? 'Set a limit' : 'Change limit'}</button>
          </p>
        </div>
        <button className="primary" onClick={() => addCredits()}><Plus size={15} /> Add credits</button>
      </div>
      <p className="hint">Prepaid and billed by the minute, only while an app is open. Starting up is free and the balance never goes below zero.</p>

      <div className="row-head"><h2>History</h2></div>
      {data === null ? <div className="skeleton" style={{ height: 160 }} /> : data.ledger.length ? (
        <div className="table ledger">
          {data.ledger.map((l) => (
            <div className="tr" key={l.id}>
              <span>{what(l.kind, l.ref)}</span>
              <span><small>{dateTime(l.created_at)}</small></span>
              <span className={l.amount_paise > 0 ? 'plus' : ''}>{l.amount_paise > 0 ? '+' : '−'}{rupees(Math.abs(l.amount_paise))}</span>
            </div>
          ))}
        </div>
      ) : <Empty icon={<WalletIcon size={20} />} title="Nothing yet" />}
    </>
  )
}

export function Settings() {
  const { s, refresh, toast, confirm, go } = useStore()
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

  return (
    <div className="settings-list">
      <h1>Settings</h1>

      <div className="card">
        <h2>Apps</h2>
        <Toggle label="Ask before closing an app window" hint="When off, closing the window keeps the app running in the cloud." checked={st.ws_confirm_exit} onChange={(v) => set({ ws_confirm_exit: v })} />
        <Toggle label="Floating performance overlay" hint="Shows GPU, CPU, RAM, network and cost over your apps. Off by default." checked={st.overlay_enabled} onChange={(v) => set({ overlay_enabled: v })} />
        <Toggle label="Keep the overlay on top" checked={st.overlay_on_top} onChange={(v) => set({ overlay_on_top: v })} />
      </div>

      <div className="card">
        <h2>Money</h2>
        <div className="row-setting">
          <span><strong>Monthly spending limit</strong><small>Apps and renders stop safely when you reach it. Empty means no limit.</small></span>
          <RupeeInput label="Monthly spending limit" optional paise={st.spending_limit_paise} onCommit={(v) => set({ spending_limit_paise: v })} />
        </div>
        <div className="row-setting">
          <span><strong>Warn me below</strong><small>When credits drop under this amount.</small></span>
          <RupeeInput label="Low balance level" paise={st.low_balance_paise} onCommit={(v) => set({ low_balance_paise: v ?? 0 })} />
        </div>
        <Toggle label="Low credit warnings" checked={st.notify_low_balance} onChange={(v) => set({ notify_low_balance: v })} />
        <Toggle label="Tell me when a render finishes" checked={st.notify_render_done} onChange={(v) => set({ notify_render_done: v })} />
      </div>

      <div className="card">
        <h2>Storage</h2>
        <div className="row-setting">
          <span><strong className="num">{bytes(s.storage.used_bytes)} of {bytes(s.storage.quota_bytes)}</strong><small>Deleted files stay in the trash until you empty it.</small></span>
          <button onClick={() => go('storage')}>Open Cloud Storage</button>
        </div>
        <div className="row-setting">
          <span><strong>Trash</strong><small className="num">{bytes(s.storage.trash_bytes)}</small></span>
          <button className="danger" disabled={s.storage.trash_bytes === 0} onClick={emptyTrash}><Trash2 size={14} /> Empty trash</button>
        </div>
      </div>

      <div className="card">
        <h2>Account</h2>
        <div className="row-setting">
          <span><strong>{s.me.name}</strong><small>{s.me.email}</small></span>
        </div>
        {s.me.test_mode && <p className="hint">Test mode: cloud machines are simulated and credits are test credits. Real sign-in replaces this test user before anyone else uses {brand.name}.</p>}
      </div>
    </div>
  )
}
