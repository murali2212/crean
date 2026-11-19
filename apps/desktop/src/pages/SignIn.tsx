/* Sign-in: email, then a one-time code (plan B2). The design files have no sign-in screen, so this one
   is assembled from the design's own pieces: the page background and orbs from Main.dc.html, the .dlg
   card, .lbl, .field and the .go pill button. */
import { useState } from 'react'
import brand from '../../../../brand/brand.json'
import { ApiError, BASE, saveTokens, type Tokens } from '../api'
import { css } from '../design'
import { POLICY_VERSION, PrivacyPolicy } from './Privacy'

async function post<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(BASE + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const data = await r.json().catch(() => null)
  if (!r.ok) throw new ApiError(r.status, data)
  return data
}

const Arrow = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>

export function SignIn({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [agreed, setAgreed] = useState(false)
  const [policy, setPolicy] = useState(false)
  const validEmail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())

  async function send() {
    setBusy(true)
    setError('')
    try {
      await post('/auth/code', { email: email.trim().toLowerCase() })
      setSent(true)
    } catch (e) {
      setError(e instanceof ApiError && e.status !== 0 ? 'That email address could not be used. Check it and try again.' : 'Can\'t reach the server. Check your connection.')
    } finally {
      setBusy(false)
    }
  }

  async function verify() {
    setBusy(true)
    setError('')
    try {
      await saveTokens(await post<Tokens>('/auth/verify', { email: email.trim().toLowerCase(), code: code.trim(), consent: agreed, policy_version: POLICY_VERSION }))
      onDone()
    } catch (e) {
      setError(e instanceof ApiError && e.status === 401 ? 'That code is wrong or has expired. Check the latest email, or send a new code.' : 'Can\'t reach the server. Check your connection.')
    } finally {
      setBusy(false)
    }
  }

  if (policy) {
    return (
      <div style={css('min-height: 100vh; overflow-y: auto; background: #E7E1D8; padding: 32px 24px')}>
        <PrivacyPolicy onBack={() => setPolicy(false)} />
      </div>
    )
  }

  return (
    <div style={css('position: relative; display: flex; align-items: center; justify-content: center; width: 100%; min-height: 100vh; overflow: hidden; background: #E7E1D8; font-family: Urbanist, system-ui, sans-serif; color: #1C1B1A; padding: 24px')}>
      <div className="orb o-ember drift" style={css('width: 760px; height: 760px; right: -220px; top: -300px; opacity: .7')} />
      <div className="orb o-pearl drift2" style={css('width: 700px; height: 700px; left: 180px; bottom: -320px')} />
      <div className="orb o-dusk" style={css('width: 520px; height: 520px; right: 140px; bottom: -260px; opacity: .6')} />
      <form className="dlg" style={css('width: 420px; max-width: 100%; display: flex; flex-direction: column; gap: 16px')} onSubmit={(e) => { e.preventDefault(); if (!busy && agreed) (sent ? verify() : validEmail && send()) }}>
        <div className="orb o-ember breathe" style={css('width: 240px; height: 240px; right: -90px; top: -110px; filter: blur(24px); opacity: .6')} />
        <div style={css('position: relative; display: flex; align-items: center; gap: 12px')}>
          <div style={css('position: relative; width: 40px; height: 40px; flex: 0 0 40px; border-radius: 14px; background: #1C1B1A; overflow: hidden')}>
            <div style={css('position: absolute; left: 6px; top: 10px; width: 30px; height: 30px; border-radius: 50%; background: radial-gradient(circle at 40% 40%, #FFD2A8 0%, #FF7A2E 40%, #F0461A 75%); filter: blur(1px)')} />
          </div>
          <span style={css('font-size: 22px; font-weight: 600; letter-spacing: -0.02em')}>{brand.name}</span>
        </div>
        <div style={css('position: relative')}>
          <span className="lbl">{sent ? 'Check your email' : 'Sign in'}</span>
          <h3 style={css('margin: 8px 0 0; font-size: 24px; font-weight: 600; letter-spacing: -.01em')}>{sent ? `Enter the code sent to ${email.trim()}` : 'Sign in with your email'}</h3>
        </div>
        {!sent ? (
          <label style={css('position: relative; display: flex; flex-direction: column; gap: 8px')}>
            <span style={css('font-size: 14px; font-weight: 600')}>Email</span>
            <input className="field" type="email" autoComplete="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@studio.in" />
          </label>
        ) : (
          <label style={css('position: relative; display: flex; flex-direction: column; gap: 8px')}>
            <span style={css('font-size: 14px; font-weight: 600')}>Code</span>
            <input className="field mono" inputMode="numeric" autoComplete="one-time-code" autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/[^\d]/g, '').slice(0, 10))} placeholder="6-digit code" />
          </label>
        )}
        {/* DPDP Act: consent is asked before any account exists, and the notice is one click away. */}
        <label style={css('position: relative; display: flex; gap: 10px; align-items: flex-start; font-size: 13.5px; line-height: 1.5; cursor: pointer')}>
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} style={css('width: 18px; height: 18px; margin-top: 2px; accent-color: #1C1B1A')} />
          <span>I agree to the <a href="#" onClick={(e) => { e.preventDefault(); setPolicy(true) }} style={css('font-weight: 600; color: #B83A0B')}>Privacy Policy</a>, which explains what personal data {brand.name} collects and how it is used.</span>
        </label>
        {error && <p role="alert" style={css('position: relative; margin: 0; font-size: 13.5px; color: #A42710; font-weight: 600')}>{error}</p>}
        <div style={css('position: relative; display: flex; gap: 10px; align-items: center; justify-content: space-between; flex-wrap: wrap')}>
          {sent ? <button type="button" className="btn b-glass" onClick={() => { setSent(false); setCode(''); setError('') }}>Use another email</button> : <span className="muted" style={css('font-size: 13px')}>We'll email you a one-time code.</span>}
          <button type="submit" className="go" disabled={busy || !agreed || (sent ? code.length < 4 : !validEmail)} style={{ opacity: busy || !agreed || (sent ? code.length < 4 : !validEmail) ? 0.45 : 1 }}>
            <span className="t">{busy ? 'Please wait…' : sent ? 'Sign in' : 'Send code'}</span><span className="o"><Arrow /></span>
          </button>
        </div>
      </form>
    </div>
  )
}
