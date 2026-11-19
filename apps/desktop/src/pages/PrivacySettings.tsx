/* Settings, Privacy: every right the DPDP Act gives the user, in one place.
   s.6 choices (withdraw as easily as given) · s.11 download my data · s.12 correct details ·
   s.13 complaints with a ticket and a deadline · s.14 nominee · erasure (Delete my account). */
import { Fragment, useEffect, useState } from 'react'
import brand from '../../../../brand/brand.json'
import { api, BASE, explain, saveTokens, type Tokens } from '../api'
import { useStore } from '../store'
import { Chip, dateTime, Toggle } from '../ui'
import { POLICY_VERSION } from './Privacy'

type Complaint = { id: string; created_at: number; topic: string; message: string; status: 'open' | 'answered' | 'closed'; due_at: number; answer: string | null }
type Overview = {
  consents: Record<string, boolean>
  purposes: Record<string, string>
  required: string[]
  nominee: { name: string; email: string; relation: string } | null
  complaints: Complaint[]
  processors: { name: string; for: string; where: string }[]
  complaint_days: number
}

const OPTIONAL_LABELS: Record<string, string> = { marketing_email: 'Marketing emails', product_analytics: 'Anonymous usage statistics' }

export function PrivacySettings() {
  const { s, go, toast, refresh } = useStore()
  const [o, setO] = useState<Overview | null>(null)
  const load = () => api<Overview>('/privacy').then(setO, (e) => toast(explain(e), 'bad'))
  useEffect(() => {
    load()
  }, [])

  const [name, setName] = useState(s.me.name)
  const [newEmail, setNewEmail] = useState('')
  const [emailCode, setEmailCode] = useState('')
  const [codeSent, setCodeSent] = useState(false)
  const [nom, setNom] = useState({ name: '', email: '', relation: '' })
  const [topic, setTopic] = useState('')
  const [message, setMessage] = useState('')
  useEffect(() => {
    if (o?.nominee) setNom(o.nominee)
  }, [o?.nominee?.email])

  const run = async (f: () => Promise<unknown>, ok: string) => {
    try {
      await f()
      toast(ok)
      await load()
      await refresh()
    } catch (e) {
      toast(explain(e), 'bad')
    }
  }

  async function download() {
    try {
      const data = await api<unknown>('/privacy/export')
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
      Object.assign(document.createElement('a'), { href: url, download: `my-data-${new Date().toISOString().slice(0, 10)}.json` }).click()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    } catch (e) {
      toast(explain(e), 'bad')
    }
  }

  async function sendEmailCode() {
    const r = await fetch(BASE + '/auth/code', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: newEmail.trim().toLowerCase() }) })
    if (!r.ok) return toast(r.status === 404 ? 'Email sign-in is off in this test setup.' : 'That email address could not be used.', 'bad')
    setCodeSent(true)
  }

  async function changeEmail() {
    try {
      const tokens = await api<Tokens>('/privacy/email', { email: newEmail.trim().toLowerCase(), code: emailCode.trim() })
      await saveTokens(tokens)
      setCodeSent(false)
      setNewEmail('')
      setEmailCode('')
      await refresh()
      toast('Email address changed.')
    } catch (e) {
      toast(explain(e), 'bad')
    }
  }

  if (!o) return <p className="muted">Loading…</p>
  const optional = Object.keys(o.purposes).filter((p) => !o.required.includes(p))

  return (
    <>
      <h2>Privacy</h2>
      <p className="lead">Your rights under the Digital Personal Data Protection Act, 2023. <button className="link" onClick={() => go('privacy')}>Read the privacy policy</button></p>

      <h3 style={{ marginTop: 22 }}>Your choices</h3>
      <p className="muted" style={{ margin: '4px 0 8px' }}>Turn any of these off as easily as you turned them on. Off means we stop at once.</p>
      <Toggle checked label="Run my account (required)" hint={o.purposes.service + '. To withdraw this, delete your account.'} onChange={() => go('settings/account')} />
      {optional.map((p) => (
        <Toggle key={p} checked={o.consents[p]} label={OPTIONAL_LABELS[p] ?? p} hint={o.purposes[p]}
          onChange={(v) => run(() => api('/privacy/consents', { purpose: p, granted: v, policy_version: POLICY_VERSION }), v ? 'Turned on.' : 'Turned off.')} />
      ))}

      <h3 style={{ marginTop: 22 }}>Your data</h3>
      <p className="muted" style={{ margin: '4px 0 8px' }}>A file with everything we hold about you, what we use it for, and who processes it for us. Stored in India.</p>
      <button onClick={download}>Download my data</button>
      <dl className="facts" style={{ marginTop: 12 }}>
        {o.processors.map((p) => <Fragment key={p.name}><dt>{p.name}</dt><dd>{p.for} · {p.where}</dd></Fragment>)}
      </dl>

      <h3 style={{ marginTop: 22 }}>Correct your details</h3>
      <label className="field" style={{ marginTop: 8 }}>
        Name
        <span className="row"><input className="text" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          <button disabled={!name.trim() || name.trim() === s.me.name} onClick={() => run(() => api('/privacy/profile', { display_name: name }), 'Name saved.')}>Save</button></span>
      </label>
      <label className="field" style={{ marginTop: 8 }}>
        Email ({s.me.email})
        <span className="row">
          <input className="text" type="email" placeholder="New email address" value={newEmail} onChange={(e) => { setNewEmail(e.target.value); setCodeSent(false) }} />
          {!codeSent && <button disabled={!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(newEmail.trim())} onClick={sendEmailCode}>Send code</button>}
        </span>
      </label>
      {codeSent && (
        <label className="field" style={{ marginTop: 8 }}>
          Code sent to {newEmail.trim()}
          <span className="row"><input className="text" inputMode="numeric" value={emailCode} onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, ''))} />
            <button className="primary" disabled={emailCode.length < 4} onClick={changeEmail}>Change email</button></span>
        </label>
      )}

      <h3 style={{ marginTop: 22 }}>Nominee</h3>
      <p className="muted" style={{ margin: '4px 0 8px' }}>Someone who can exercise these rights for you if you die or cannot act yourself.</p>
      <div className="row wrap" style={{ gap: 8 }}>
        <input className="text" placeholder="Name" value={nom.name} onChange={(e) => setNom({ ...nom, name: e.target.value })} style={{ flex: '1 1 160px' }} />
        <input className="text" type="email" placeholder="Email" value={nom.email} onChange={(e) => setNom({ ...nom, email: e.target.value })} style={{ flex: '1 1 200px' }} />
        <input className="text" placeholder="Relation" value={nom.relation} onChange={(e) => setNom({ ...nom, relation: e.target.value })} style={{ flex: '1 1 120px' }} />
      </div>
      <div className="row" style={{ marginTop: 8, gap: 8 }}>
        <button disabled={!nom.name.trim() || !nom.email.includes('@') || !nom.relation.trim()} onClick={() => run(() => api('/privacy/nominee', nom), 'Nominee saved.')}>{o.nominee ? 'Update nominee' : 'Save nominee'}</button>
        {o.nominee && <button className="ghost" onClick={() => run(async () => { await api('/privacy/nominee/remove', {}); setNom({ name: '', email: '', relation: '' }) }, 'Nominee removed.')}>Remove</button>}
      </div>

      <h3 style={{ marginTop: 22 }}>Raise a privacy complaint</h3>
      <p className="muted" style={{ margin: '4px 0 8px' }}>You get a ticket number and an answer within {o.complaint_days} days. Grievance Officer: {brand.grievance_officer}, {brand.privacy_email}.</p>
      <input className="text" placeholder="Topic" value={topic} maxLength={120} onChange={(e) => setTopic(e.target.value)} />
      <textarea className="text" placeholder="What happened?" value={message} maxLength={5000} rows={4} onChange={(e) => setMessage(e.target.value)} style={{ marginTop: 8, width: '100%' }} />
      <button style={{ marginTop: 8 }} disabled={topic.trim().length < 3 || message.trim().length < 10}
        onClick={() => run(async () => { await api('/privacy/complaints', { topic, message }); setTopic(''); setMessage('') }, 'Complaint sent.')}>Send complaint</button>
      {o.complaints.map((c) => (
        <div key={c.id} className="list-row" style={{ marginTop: 10, alignItems: 'flex-start' }}>
          <span className="grow"><strong>{c.topic}</strong><small>{c.id} · sent {dateTime(c.created_at)} · {c.status === 'open' ? `answer due by ${dateTime(c.due_at)}` : 'answered'}</small>
            {c.answer && <p style={{ marginTop: 6 }}>{c.answer}</p>}</span>
          <Chip tone={c.status === 'open' ? 'warn' : 'ok'}>{c.status === 'open' ? 'Open' : 'Answered'}</Chip>
        </div>
      ))}
      <p className="muted" style={{ marginTop: 12 }}>Not satisfied with our answer? You can complain to the Data Protection Board of India.</p>

      <h3 style={{ marginTop: 22 }}>Delete my account</h3>
      <p className="muted" style={{ margin: '4px 0 8px' }}>Withdraws your consent and erases your data. It's in Account.</p>
      <button className="danger" onClick={() => go('settings/account')}>Go to Delete my account</button>
    </>
  )
}
