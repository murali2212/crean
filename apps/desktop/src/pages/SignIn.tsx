/* Sign-in: email, then a one-time code (plan B2). The design files have no sign-in screen, so this one
   is assembled from the design's own pieces: the page background and orbs from Main.dc.html, the .dlg
   card, .lbl, .field and the .go pill button. */
import { useState } from 'react'
import brand from '../../../../brand/brand.json'
import { ApiError, BASE, saveTokens, type Tokens } from '../api'
import { css } from '../design'
import { type Lang, LangSwitch, POLICY_VERSION, PrivacyPolicy } from './Privacy'

async function post<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(BASE + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const data = await r.json().catch(() => null)
  if (!r.ok) throw new ApiError(r.status, data)
  return data
}

const Arrow = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>

const NOTICE: Record<Lang, { head: string; items: string[]; agree: [string, string, string]; adult: string; marketing: string; analytics: string }> = {
  en: {
    head: 'What we collect and why',
    items: [
      'Your email: to sign you in and send receipts and security notices',
      'Your files and project names: to store them and open them in cloud apps',
      'Payments and usage: for billing and tax records',
      'Your IP address during a session: to stream to your computer only',
      'Withdraw consent or delete your account any time in Settings, Privacy. Complaints: Settings, Privacy, or the Data Protection Board of India',
    ],
    agree: ['I agree to the', 'Privacy Policy', ` and to ${brand.name} using my data as listed above.`],
    adult: 'I am 18 years of age or older.',
    marketing: 'Optional: send me emails about new apps and offers.',
    analytics: 'Optional: share anonymous usage statistics to improve the app.',
  },
  hi: {
    head: 'हम क्या लेते हैं और क्यों',
    items: [
      'आपका ईमेल: साइन इन कराने और रसीदें व सुरक्षा सूचनाएँ भेजने के लिए',
      'आपकी फ़ाइलें और प्रोजेक्ट के नाम: उन्हें संग्रहीत करने और क्लाउड ऐप में खोलने के लिए',
      'भुगतान और उपयोग: बिलिंग और कर रिकॉर्ड के लिए',
      'सत्र के दौरान आपका IP पता: स्ट्रीम केवल आपके कंप्यूटर पर भेजने के लिए',
      'सहमति वापस लें या खाता हटाएँ कभी भी Settings, Privacy में। शिकायत: Settings, Privacy, या भारत का डेटा संरक्षण बोर्ड',
    ],
    agree: ['मैं', 'गोपनीयता नीति', ` से और ऊपर बताए अनुसार ${brand.name} द्वारा मेरे डेटा के उपयोग से सहमत हूँ।`],
    adult: 'मेरी आयु 18 वर्ष या उससे अधिक है।',
    marketing: 'वैकल्पिक: मुझे नए ऐप और ऑफ़र के बारे में ईमेल भेजें।',
    analytics: 'वैकल्पिक: ऐप सुधारने के लिए गुमनाम उपयोग आँकड़े साझा करें।',
  },
}

export function SignIn({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [agreed, setAgreed] = useState(false)
  const [policy, setPolicy] = useState(false)
  const [adult, setAdult] = useState(false)
  const [marketing, setMarketing] = useState(false) // optional purposes: off unless the user ticks them
  const [analytics, setAnalytics] = useState(false)
  const [lang, setLang] = useState<Lang>('en')
  const ready = agreed && adult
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
      await saveTokens(await post<Tokens>('/auth/verify', { email: email.trim().toLowerCase(), code: code.trim(), consent: agreed, adult, marketing_email: marketing, product_analytics: analytics, policy_version: POLICY_VERSION }))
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
        <PrivacyPolicy onBack={() => setPolicy(false)} initialLang={lang} />
      </div>
    )
  }

  return (
    // The orbs sit in a fixed, clipped layer; the card scrolls on short windows instead of being cut off.
    <div style={{ ...css('position: relative; display: flex; align-items: center; justify-content: center; width: 100%; min-height: 100vh; overflow: hidden; background: #E7E1D8; font-family: Urbanist, system-ui, sans-serif; color: #1C1B1A; padding: 24px'), height: '100vh', overflowY: 'auto', alignItems: 'safe center' }}>
      <div aria-hidden style={{ position: 'fixed', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
        <div className="orb o-ember drift" style={css('width: 760px; height: 760px; right: -220px; top: -300px; opacity: .7')} />
        <div className="orb o-pearl drift2" style={css('width: 700px; height: 700px; left: 180px; bottom: -320px')} />
        <div className="orb o-dusk" style={css('width: 520px; height: 520px; right: 140px; bottom: -260px; opacity: .6')} />
      </div>
      <form className="dlg" style={{ ...css('width: 460px; max-width: 100%; display: flex; flex-direction: column; gap: 16px'), overflow: 'clip' }} onSubmit={(e) => { e.preventDefault(); if (!busy && ready) (sent ? verify() : validEmail && send()) }}>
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
        {/* DPDP Act s.5, s.6, s.9: an itemised notice before any account exists, the 18+ check, and each
            optional purpose asked for separately and left off. */}
        <div style={css('position: relative; padding: 12px 14px; border-radius: 18px; background: rgba(28,27,26,.05); font-size: 13px; line-height: 1.5')}>
          <div style={css('display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 6px')}>
            <span className="lbl">{NOTICE[lang].head}</span>
            <LangSwitch lang={lang} onChange={setLang} />
          </div>
          <ul lang={lang} style={css('margin: 0; padding-left: 18px')}>{NOTICE[lang].items.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
        {[
          [agreed, setAgreed, <>{NOTICE[lang].agree[0]} <a href="#" onClick={(e) => { e.preventDefault(); setPolicy(true) }} style={css('font-weight: 600; color: #B83A0B')}>{NOTICE[lang].agree[1]}</a>{NOTICE[lang].agree[2]}</>],
          [adult, setAdult, NOTICE[lang].adult],
          [marketing, setMarketing, NOTICE[lang].marketing],
          [analytics, setAnalytics, NOTICE[lang].analytics],
        ].map(([on, set, label], i) => (
          <label key={i} style={css('position: relative; display: flex; gap: 10px; align-items: flex-start; font-size: 13.5px; line-height: 1.5; cursor: pointer')}>
            <input type="checkbox" checked={on as boolean} onChange={(e) => (set as (v: boolean) => void)(e.target.checked)} style={css('width: 18px; height: 18px; margin-top: 2px; flex: 0 0 18px; accent-color: #1C1B1A')} />
            <span lang={lang}>{label as React.ReactNode}</span>
          </label>
        ))}
        {error && <p role="alert" style={css('position: relative; margin: 0; font-size: 13.5px; color: #A42710; font-weight: 600')}>{error}</p>}
        <div style={css('position: relative; display: flex; gap: 10px; align-items: center; justify-content: space-between; flex-wrap: wrap')}>
          {sent ? <button type="button" className="btn b-glass" onClick={() => { setSent(false); setCode(''); setError('') }}>Use another email</button> : <span className="muted" style={css('font-size: 13px')}>We'll email you a one-time code.</span>}
          <button type="submit" className="go" disabled={busy || !ready || (sent ? code.length < 4 : !validEmail)} style={{ opacity: busy || !ready || (sent ? code.length < 4 : !validEmail) ? 0.45 : 1 }}>
            <span className="t">{busy ? 'Please wait…' : sent ? 'Sign in' : 'Send code'}</span><span className="o"><Arrow /></span>
          </button>
        </div>
      </form>
    </div>
  )
}
