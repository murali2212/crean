/* Privacy notice under India's Digital Personal Data Protection Act, 2023. Shown before sign-in (consent)
   and from Settings. Plain words: what we collect, why, who processes it, how long, and the user's rights.
   shortcut: legal review. A lawyer must check this text against the DPDP Rules before launch, and the
   bracketed contact details in brand/brand.json must be filled in. */
import brand from '../../../../brand/brand.json'
import { css } from '../design'

export const POLICY_VERSION = '2026-11-19'

const ROWS: [string, string, string][] = [
  ['Your email address', 'To sign you in, send sign-in codes, receipts and security notices', 'Until you delete your account'],
  ['Files you put on your cloud drive', 'To store them and open them in the cloud apps you choose', 'Until you delete them or your account'],
  ['Project names and app settings', 'To reopen your work the way you left it, on any cloud machine', 'Until you delete your account'],
  ['Payments and usage (amounts, dates, app, minutes)', 'To bill you and keep the records the law requires', 'As long as tax and accounting law requires, with your identity removed after you delete your account'],
  ['Your internet address (IP) during a session', 'To open the stream to your computer only', 'Only while the session runs'],
  ['Connection quality and machine readings', 'To show you speed, ping and resource use', 'Not stored after the session'],
]

export function PrivacyPolicy({ onBack }: { onBack?: () => void }) {
  const h2 = css('margin: 22px 0 8px; font-size: 18px; font-weight: 600')
  const p = css('margin: 0 0 10px; font-size: 14.5px; line-height: 1.6; color: #3A3632')
  return (
    <article className="paper" style={css('max-width: 860px; margin: 0 auto; padding: 32px; font-family: Urbanist, system-ui, sans-serif; color: #1C1B1A')}>
      {onBack && <div style={css('margin-bottom: 16px')}><button className="btn b-glass" onClick={onBack} style={css('height: 38px; font-size: 14px')}>Back</button></div>}
      <span className="lbl">Privacy policy · version {POLICY_VERSION}</span>
      <h1 style={css('margin: 8px 0 14px; font-size: 32px; font-weight: 600; letter-spacing: -0.02em')}>How {brand.name} handles your personal data</h1>
      <p style={p}>{brand.legal_name} ("we") runs {brand.name}. This notice explains, in plain words, what personal data we collect, why, and what you can do about it, as the Digital Personal Data Protection Act, 2023 requires. We collect only what we need to run the service, and we use it only for the purposes below.</p>

      <h2 style={h2}>What we collect and why</h2>
      <div style={css('display: grid; grid-template-columns: 1.1fr 1.6fr 1.2fr; gap: 0; border-top: 1px solid rgba(28,27,26,.1); font-size: 14px')}>
        {['Data', 'Why we need it', 'How long we keep it'].map((t) => <div key={t} className="lbl" style={css('padding: 10px 8px; border-bottom: 1px solid rgba(28,27,26,.1)')}>{t}</div>)}
        {ROWS.flat().map((cell, i) => <div key={i} style={css('padding: 10px 8px; border-bottom: 1px solid rgba(28,27,26,.08); line-height: 1.5')}>{cell}</div>)}
      </div>
      <p style={{ ...p, marginTop: 12 }}>We never see or store your UPI or card details: payments happen on the payment provider's own page. We do not sell your data or use it for advertising.</p>

      <h2 style={h2}>Who processes it for us</h2>
      <p style={p}>Cloud storage and machines (Amazon Web Services and other GPU clouds in India), payments (Razorpay), sign-in (Supabase) and email delivery. They process data only on our instructions and only to run {brand.name}. Your files are stored in India.</p>

      <h2 style={h2}>Who can see your data</h2>
      <p style={p}>Only you. Every request is checked against your account, so no other user can reach your files, projects, sessions or payments. Cloud machines are fresh for each session and are destroyed afterwards.</p>

      <h2 style={h2}>Your rights</h2>
      <p style={p}>You can see your data in the app, correct your details, and withdraw your consent at any time by deleting your account (Settings, Account, Delete my account). Deleting removes your files, projects, settings, activity and sign-in account. Only the payment amounts and dates the law requires us to keep remain, with your identity removed. You can also nominate a person to exercise these rights for you, and contact us with a complaint.</p>

      <h2 style={h2}>If something goes wrong</h2>
      <p style={p}>If your personal data is ever affected by a security breach, we tell you without delay in the app and by email, with what happened, what was affected and what you can do, and we report it to the Data Protection Board of India.</p>

      <h2 style={h2}>Grievances and contact</h2>
      <p style={p}>Grievance Officer: {brand.grievance_officer}, {brand.privacy_email}, {brand.postal_address}. We reply within the time the law sets. If you are not satisfied, you can complain to the Data Protection Board of India.</p>
    </article>
  )
}
