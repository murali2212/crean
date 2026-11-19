/* Privacy notice under India's Digital Personal Data Protection Act, 2023 (s.5: itemised notice, how to
   withdraw consent, how to complain to the Board; available in English and Indian languages).
   shortcut: legal review. A lawyer must check both texts against the DPDP Rules before launch, and the
   bracketed contact details in brand/brand.json must be filled in. Add more languages in TEXT below. */
import { useState } from 'react'
import brand from '../../../../brand/brand.json'
import { css } from '../design'

export const POLICY_VERSION = '2026-11-19'
export type Lang = 'en' | 'hi'
export const LANGS: [Lang, string][] = [['en', 'English'], ['hi', 'हिन्दी']]

type Text = {
  title: string
  intro: string
  headers: [string, string, string]
  rows: [string, string, string][]
  sections: [string, string][]
}

const n = brand.name
const contact = `${brand.grievance_officer}, ${brand.privacy_email}, ${brand.postal_address}`

export const TEXT: Record<Lang, Text> = {
  en: {
    title: `How ${n} handles your personal data`,
    intro: `${brand.legal_name} ("we") runs ${n}. This notice explains what personal data we collect, why, and what you can do about it, as the Digital Personal Data Protection Act, 2023 requires. We collect only what we need, and use it only for the purposes below.`,
    headers: ['Data', 'Why we need it', 'How long we keep it'],
    rows: [
      ['Your email address', 'To sign you in, send sign-in codes, receipts and security notices', 'Until you delete your account'],
      ['Your name (if you add one)', 'To show it in the app', 'Until you change it or delete your account'],
      ['Your confirmation that you are 18 or older', 'The law protects children; we do not offer accounts to them', 'Until you delete your account'],
      ['Files you put on your cloud drive', 'To store them and open them in the cloud apps you choose', 'Until you delete them or your account'],
      ['Project names and app settings', 'To reopen your work the way you left it, on any cloud machine', 'Until you delete your account'],
      ['Payments and usage (amounts, dates, app, minutes)', 'To bill you and keep the records tax law requires', 'As long as tax law requires; your name and email are removed when you delete your account'],
      ['Your internet address (IP) during a session', 'To open the stream to your computer only', 'Only while the session runs'],
      ['Connection quality and machine readings', 'To show you speed, ping and resource use', 'Not stored after the session'],
      ['Your consent choices and privacy requests', 'To prove what you agreed to and to answer your requests', 'Until you delete your account; consent records stay anonymously'],
    ],
    sections: [
      ['Your choices', 'Using the service needs only your agreement to this notice. Marketing emails and anonymous usage statistics are separate, optional choices. They are off unless you turn them on, and you can turn them off at any time in Settings, Privacy, just as easily. We never use your data for advertising and never sell it.'],
      ['Who processes it for us, and where', 'Amazon Web Services in Mumbai (storage, email, cloud machines), GPU cloud providers in India such as IBEE (the machine your app runs on during a session), Razorpay (payments: we never see your UPI or card details) and Supabase (sign-in). They act only on our instructions. Your data is stored in India.'],
      ['Who can see your data', 'Only you. Every request is checked against your account. Cloud machines are fresh for each session and are destroyed afterwards.'],
      ['How long we keep it', `We delete your data when it is no longer needed. If you do not use ${n} for 3 years, we email you and delete your account 48 hours later unless you open the app.`],
      ['Children', `${n} is for people 18 or older. We do not create accounts for children, and we do no tracking or targeted advertising.`],
      ['How we protect it', 'Encryption in transit and at rest, access checks on every request, logs of access to your data, and fresh cloud machines for every session.'],
      ['Your rights', 'In Settings, Privacy you can: download a summary of your data and who processes it; correct your name and email; withdraw any consent (withdrawing consent to the service means deleting your account); delete your account; and nominate a person to exercise these rights if you die or cannot act.'],
      ['Complaints', `Raise a privacy complaint in Settings, Privacy. You get a ticket number and an answer within 30 days. You can also write to our Grievance Officer: ${contact}. If you are not satisfied with our answer, you can complain to the Data Protection Board of India.`],
      ['If something goes wrong', 'If a security breach affects your personal data, we tell you without delay in the app and by email, with what happened and what you can do, and we report it to the Data Protection Board of India.'],
      ['Changes to this notice', 'If we change this notice, we show you the new version in the app before it applies to you.'],
    ],
  },
  hi: {
    title: `${n} आपके व्यक्तिगत डेटा को कैसे संभालता है`,
    intro: `${brand.legal_name} ("हम") ${n} चलाते हैं। यह सूचना बताती है कि हम कौन-सा व्यक्तिगत डेटा लेते हैं, क्यों लेते हैं, और आप इसके बारे में क्या कर सकते हैं, जैसा कि डिजिटल व्यक्तिगत डेटा संरक्षण अधिनियम, 2023 में आवश्यक है। हम केवल उतना ही डेटा लेते हैं जितना ज़रूरी है, और उसका उपयोग केवल नीचे दिए गए उद्देश्यों के लिए करते हैं।`,
    headers: ['डेटा', 'हमें इसकी ज़रूरत क्यों है', 'हम इसे कब तक रखते हैं'],
    rows: [
      ['आपका ईमेल पता', 'आपको साइन इन कराने, साइन-इन कोड, रसीदें और सुरक्षा सूचनाएँ भेजने के लिए', 'जब तक आप अपना खाता नहीं हटाते'],
      ['आपका नाम (यदि आप जोड़ते हैं)', 'ऐप में दिखाने के लिए', 'जब तक आप इसे बदलते या खाता नहीं हटाते'],
      ['आपकी पुष्टि कि आपकी आयु 18 वर्ष या अधिक है', 'कानून बच्चों की रक्षा करता है; हम बच्चों के खाते नहीं बनाते', 'जब तक आप अपना खाता नहीं हटाते'],
      ['आपके क्लाउड ड्राइव पर रखी फ़ाइलें', 'उन्हें संग्रहीत करने और आपके चुने क्लाउड ऐप में खोलने के लिए', 'जब तक आप उन्हें या अपना खाता नहीं हटाते'],
      ['प्रोजेक्ट के नाम और ऐप सेटिंग्स', 'किसी भी क्लाउड मशीन पर आपका काम वैसे ही खोलने के लिए', 'जब तक आप अपना खाता नहीं हटाते'],
      ['भुगतान और उपयोग (राशि, तारीख, ऐप, मिनट)', 'बिलिंग और कर कानून के लिए आवश्यक रिकॉर्ड रखने के लिए', 'कर कानून जितने समय तक माँगे; खाता हटाने पर आपका नाम और ईमेल हटा दिए जाते हैं'],
      ['सत्र के दौरान आपका इंटरनेट पता (IP)', 'स्ट्रीम केवल आपके कंप्यूटर के लिए खोलने के लिए', 'केवल सत्र चलने तक'],
      ['कनेक्शन की गुणवत्ता और मशीन की रीडिंग', 'आपको स्पीड, पिंग और संसाधन उपयोग दिखाने के लिए', 'सत्र के बाद नहीं रखी जाती'],
      ['आपकी सहमति के विकल्प और गोपनीयता अनुरोध', 'यह साबित करने के लिए कि आपने किस पर सहमति दी, और आपके अनुरोधों का उत्तर देने के लिए', 'खाता हटाने तक; सहमति रिकॉर्ड बिना पहचान के रहते हैं'],
    ],
    sections: [
      ['आपके विकल्प', 'सेवा उपयोग करने के लिए केवल इस सूचना पर आपकी सहमति चाहिए। मार्केटिंग ईमेल और गुमनाम उपयोग आँकड़े अलग, वैकल्पिक विकल्प हैं। ये तब तक बंद रहते हैं जब तक आप इन्हें चालू न करें, और आप इन्हें Settings, Privacy में कभी भी उतनी ही आसानी से बंद कर सकते हैं। हम आपके डेटा का उपयोग विज्ञापन के लिए नहीं करते और इसे कभी नहीं बेचते।'],
      ['हमारे लिए इसे कौन संसाधित करता है, और कहाँ', 'मुंबई में Amazon Web Services (संग्रहण, ईमेल, क्लाउड मशीनें), भारत में GPU क्लाउड प्रदाता जैसे IBEE (सत्र के दौरान आपका ऐप चलाने वाली मशीन), Razorpay (भुगतान: हम आपका UPI या कार्ड विवरण कभी नहीं देखते) और Supabase (साइन इन)। ये केवल हमारे निर्देशों पर काम करते हैं। आपका डेटा भारत में संग्रहीत होता है।'],
      ['आपका डेटा कौन देख सकता है', 'केवल आप। हर अनुरोध की जाँच आपके खाते से की जाती है। हर सत्र के लिए नई क्लाउड मशीन होती है, जो बाद में नष्ट कर दी जाती है।'],
      ['हम इसे कब तक रखते हैं', `जब डेटा की ज़रूरत नहीं रहती, हम उसे हटा देते हैं। यदि आप 3 वर्ष तक ${n} का उपयोग नहीं करते, तो हम आपको ईमेल करते हैं और 48 घंटे बाद आपका खाता हटा देते हैं, जब तक कि आप ऐप न खोलें।`],
      ['बच्चे', `${n} 18 वर्ष या उससे अधिक आयु के लोगों के लिए है। हम बच्चों के खाते नहीं बनाते, और कोई ट्रैकिंग या लक्षित विज्ञापन नहीं करते।`],
      ['हम इसकी सुरक्षा कैसे करते हैं', 'भेजते और संग्रहीत करते समय एन्क्रिप्शन, हर अनुरोध पर पहुँच की जाँच, आपके डेटा तक पहुँच के लॉग, और हर सत्र के लिए नई क्लाउड मशीन।'],
      ['आपके अधिकार', 'Settings, Privacy में आप: अपने डेटा का सारांश और उसे संसाधित करने वालों की सूची डाउनलोड कर सकते हैं; अपना नाम और ईमेल सुधार सकते हैं; कोई भी सहमति वापस ले सकते हैं (सेवा की सहमति वापस लेने का अर्थ है खाता हटाना); अपना खाता हटा सकते हैं; और किसी व्यक्ति को नामित कर सकते हैं जो आपकी मृत्यु या असमर्थता की स्थिति में ये अधिकार उपयोग करे।'],
      ['शिकायतें', `Settings, Privacy में गोपनीयता शिकायत दर्ज करें। आपको एक टिकट नंबर मिलेगा और 30 दिनों के भीतर उत्तर मिलेगा। आप हमारे शिकायत अधिकारी को भी लिख सकते हैं: ${contact}। यदि आप हमारे उत्तर से संतुष्ट नहीं हैं, तो आप भारत के डेटा संरक्षण बोर्ड से शिकायत कर सकते हैं।`],
      ['यदि कुछ गलत हो जाए', 'यदि किसी सुरक्षा उल्लंघन से आपका व्यक्तिगत डेटा प्रभावित होता है, तो हम बिना देरी के ऐप में और ईमेल से आपको बताते हैं कि क्या हुआ और आप क्या कर सकते हैं, और भारत के डेटा संरक्षण बोर्ड को इसकी रिपोर्ट करते हैं।'],
      ['इस सूचना में बदलाव', 'यदि हम यह सूचना बदलते हैं, तो लागू होने से पहले ऐप में आपको नया संस्करण दिखाते हैं।'],
    ],
  },
}

export function LangSwitch({ lang, onChange }: { lang: Lang; onChange: (l: Lang) => void }) {
  return (
    <span style={css('display: inline-flex; gap: 4px')}>
      {LANGS.map(([id, label]) => (
        <button key={id} className={`tab${id === lang ? ' on' : ''}`} onClick={() => onChange(id)} aria-pressed={id === lang}>{label}</button>
      ))}
    </span>
  )
}

export function PrivacyPolicy({ onBack, initialLang = 'en' }: { onBack?: () => void; initialLang?: Lang }) {
  const [lang, setLang] = useState<Lang>(initialLang)
  const t = TEXT[lang]
  const h2 = css('margin: 22px 0 8px; font-size: 18px; font-weight: 600')
  const p = css('margin: 0 0 10px; font-size: 14.5px; line-height: 1.6; color: #3A3632')
  return (
    <article className="paper" lang={lang} style={css('max-width: 860px; margin: 0 auto; padding: 32px; font-family: Urbanist, system-ui, sans-serif; color: #1C1B1A')}>
      <div style={css('display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 16px; flex-wrap: wrap')}>
        {onBack ? <button className="btn b-glass" onClick={onBack} style={css('height: 38px; font-size: 14px')}>Back</button> : <span />}
        <LangSwitch lang={lang} onChange={setLang} />
      </div>
      <span className="lbl">Privacy policy · version {POLICY_VERSION}</span>
      <h1 style={css('margin: 8px 0 14px; font-size: 32px; font-weight: 600; letter-spacing: -0.02em')}>{t.title}</h1>
      <p style={p}>{t.intro}</p>
      <div style={css('display: grid; grid-template-columns: 1.1fr 1.6fr 1.2fr; border-top: 1px solid rgba(28,27,26,.1); font-size: 14px; margin-top: 14px')}>
        {t.headers.map((x) => <div key={x} className="lbl" style={css('padding: 10px 8px; border-bottom: 1px solid rgba(28,27,26,.1)')}>{x}</div>)}
        {t.rows.flat().map((cell, i) => <div key={i} style={css('padding: 10px 8px; border-bottom: 1px solid rgba(28,27,26,.08); line-height: 1.5')}>{cell}</div>)}
      </div>
      {t.sections.map(([head, body]) => (
        <section key={head}>
          <h2 style={h2}>{head}</h2>
          <p style={p}>{body}</p>
        </section>
      ))}
    </article>
  )
}
