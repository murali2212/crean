import { ChevronRight, MoreHorizontal, X } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { type Activity, type CloudApp, fileUrl, type Project } from './api'

// ---- formatting ---------------------------------------------------------------

export const rupees = (paise: number) =>
  '₹' + (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
/** Whole rupees when there are no paise: "₹60", "₹1,240.50". */
export const rupeesShort = (paise: number) =>
  '₹' + (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 })

export function bytes(n: number) {
  if (n < 1024) return `${n} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let v = n / 1024
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v >= 100 ? Math.round(v) : v.toFixed(1)} ${units[i]}`
}

export const dateTime = (t: number) => new Date(t * 1000).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export function ago(t: number | null) {
  if (!t) return 'Never'
  const s = Date.now() / 1000 - t
  if (s < 60) return 'Just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  if (s < 2 * 86400) return 'Yesterday'
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`
  return new Date(t * 1000).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

export function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds))
  const hh = String(Math.floor(s / 3600)).padStart(2, '0')
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0')
  const ss = String(s % 60).padStart(2, '0')
  return `${hh}:${mm}:${ss}`
}

/** "8 h 20 min" of an app at its hourly rate. */
export function runway(paise: number, ratePerHour: number | null | undefined) {
  if (!ratePerHour) return ''
  const minutes = Math.floor((paise / ratePerHour) * 60)
  const h = Math.floor(minutes / 60)
  return h ? `${h} h ${minutes % 60} min` : `${minutes} min`
}

export const join = (a: string, b: string) => (a ? `${a}/${b}` : b)
export const parentOf = (p: string) => p.split('/').slice(0, -1).join('/')
export const hashPath = (p: string) => p.split('/').filter(Boolean).map(encodeURIComponent).join('/')

const RENDER_ERRORS: Record<string, string> = {
  out_of_credits: 'credits ran out before it finished',
  spending_limit: 'your monthly spending limit was reached',
}
export const renderError = (code: string | null) => RENDER_ERRORS[code ?? ''] ?? 'the render machine stopped unexpectedly'

/** One line of plain English for an activity record. */
export function describe(a: Activity, apps: CloudApp[]): string {
  const d = a.detail
  const app = apps.find((x) => x.id === d.app)?.name ?? 'App'
  switch (a.event) {
    case 'credit':
      return `${rupeesShort(Number(d.amount_paise))} ${d.kind === 'trial' ? 'trial credits' : 'credits'} added`
    case 'session_launch':
      return `Opened ${app}`
    case 'session_stopped':
      return `${app} session ended · ${rupees(Number(d.charged_paise))}`
    case 'session_failed':
      return Number(d.charged_paise) > 0 ? `${app} stopped unexpectedly · ${rupees(Number(d.charged_paise))}` : `${app} could not start`
    case 'project_created':
      return d.copied_from ? `Duplicated "${d.copied_from}" as "${d.name}"` : `Created project "${d.name}"`
    case 'project_renamed':
      return `Renamed "${d.was}" to "${d.name}"`
    case 'project_deleted':
      return `Deleted project "${d.name}"`
    case 'project_restored':
      return `Restored project "${d.name}"`
    case 'file_uploaded':
      return `Uploaded ${String(d.path).split('/').pop()}`
    case 'render_submitted':
      return `Queued render "${d.name}" · ${d.frames} frames`
    case 'render_completed':
      return `Render "${d.name}" finished`
    case 'render_failed':
      return `Render "${d.name}" failed`
    case 'render_cancelled':
      return `Render "${d.name}" cancelled`
    default:
      return a.event.replace(/_/g, ' ')
  }
}

// ---- identity -------------------------------------------------------------------

/** "DaVinci Resolve" -> "Dr", "Blender" -> "Bl". */
export const abbr = (name: string) => {
  const words = name.trim().split(/\s+/)
  return words.length > 1 ? words[0][0].toUpperCase() + words[1][0].toLowerCase() : name[0].toUpperCase() + (name[1] ?? '').toLowerCase()
}

/** Gradient monogram. We never ship other companies' logos. */
export function AppIcon({ app, size = 48 }: { app?: Pick<CloudApp, 'id' | 'name'>; size?: number }) {
  const kind = app && ['blender', 'resolve', 'unreal'].includes(app.id) ? app.id : 'other'
  return (
    <span className={`appicon ${kind}`} style={{ width: size, height: size, borderRadius: size * 0.3, fontSize: size * 0.36 }} aria-hidden>
      {abbr(app?.name ?? '?')}
    </span>
  )
}

const THUMBS = [
  'radial-gradient(circle at 40% 75%, #ff7a2e 0, #e8441a 22%, transparent 55%), linear-gradient(160deg, #2b2623, #121112)',
  'radial-gradient(circle at 50% 50%, #fff 0 13%, #ffb27e 20%, transparent 46%), linear-gradient(180deg, #e9e3da, #d9cfc3)',
  'radial-gradient(circle at 75% 25%, #f7d9b9 0, transparent 30%), linear-gradient(180deg, #8f9bad, #2e3440)',
  'linear-gradient(90deg, #f0501a 0 33%, #ff8c4a 33% 66%, #ffd2a8 66%)',
  'radial-gradient(ellipse at 50% 110%, #e8641f 0, #f3b48a 30%, transparent 62%), linear-gradient(180deg, #ede7de, #e2d7ca)',
  'conic-gradient(from 230deg at 55% 50%, #2a2522, #7a3d1d, #f0501a, #f7f3ee, #2a2522)',
]
const hashOf = (s: string) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7)

export function Thumb({ project, children, className = '' }: { project: Project; children?: ReactNode; className?: string }) {
  return (
    <div className={`thumb ${className}`} style={project.thumb ? undefined : { background: THUMBS[hashOf(project.id) % THUMBS.length] }}>
      {project.thumb && <img src={fileUrl(project.thumb, true)} alt="" loading="lazy" />}
      {children}
    </div>
  )
}

// ---- pieces ---------------------------------------------------------------------

export type Tone = 'neutral' | 'ok' | 'warn' | 'bad' | 'live' | 'dashed'
export function Chip({ tone = 'neutral', dot, children, title }: { tone?: Tone; dot?: boolean; children: ReactNode; title?: string }) {
  return (
    <span className={`chip ${tone}`} title={title}>
      {(dot ?? tone !== 'neutral') && tone !== 'dashed' && <StatusDot live={tone === 'live'} />}
      {children}
    </span>
  )
}

export function StatusDot({ live, quality }: { live?: boolean; quality?: 'good' | 'fair' | 'poor' }) {
  return <i className={`dot${live ? ' live' : ''}${quality ? ` ${quality}` : ''}`} aria-hidden />
}

export function Bar({ value, tone, striped, label }: { value: number; tone?: 'ink' | 'bad'; striped?: boolean; label?: string }) {
  const pct = Math.max(0, Math.min(100, value * 100))
  return (
    <div className={`bar${tone ? ` ${tone}` : ''}${striped ? ' striped' : ''}`} role="progressbar" aria-label={label} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <i style={{ width: `${pct}%` }} />
    </div>
  )
}

export function Meter({ label, value, max, unit, percent }: { label: string; value: number; max?: number; unit?: string; percent?: boolean }) {
  const fraction = percent ? value / 100 : max ? value / max : 0
  return (
    <div className="meter">
      <span>{label}</span>
      <strong>{percent ? `${Math.round(value)}%` : `${value.toFixed(1)}${max ? ` / ${max}` : ''} ${unit ?? ''}`}</strong>
      <Bar value={fraction} tone={fraction > 0.9 ? 'bad' : undefined} label={label} />
    </div>
  )
}

export function Skeleton({ height = 20, width }: { height?: number; width?: number | string }) {
  return <div className="skeleton" style={{ height, width }} aria-hidden />
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon ?? <StatusDot live />}</div>
      <strong>{title}</strong>
      {children && <p>{children}</p>}
      {action && <div className="actions">{action}</div>}
    </div>
  )
}

/** The signature button: a black pill with a separate black circle holding a chevron. */
export function PillGo({ children, onClick, small, disabled, label }: { children: ReactNode; onClick: () => void; small?: boolean; disabled?: boolean; label?: string }) {
  return (
    <button className={`pillgo${small ? ' small' : ''}`} onClick={onClick} disabled={disabled} aria-label={label}>
      <span>{children}</span>
      <b aria-hidden><ChevronRight size={18} /></b>
    </button>
  )
}

export function Tabs<T extends string>({ tabs, value, onChange, labels, className = 'glass' }: { tabs: readonly T[]; value: T; onChange: (t: T) => void; labels?: Partial<Record<T, ReactNode>>; className?: string }) {
  return (
    <div className={`tabs ${className}`} role="tablist">
      {tabs.map((t) => (
        <button key={t} role="tab" aria-selected={t === value} className={t === value ? 'on' : ''} onClick={() => onChange(t)}>
          {labels?.[t] ?? t[0].toUpperCase() + t.slice(1)}
        </button>
      ))}
    </div>
  )
}

export function Dialog({ title, eyebrow, onClose, children, footer, wide, glow = true }: {
  title: ReactNode
  eyebrow?: ReactNode
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
  glow?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog ref={ref} className={`dialog${wide ? ' wide' : ''}`} onClose={onClose} onMouseDown={(e) => e.target === ref.current && onClose()}>
      {glow && <div className="ember-glow" />}
      <div className="dialog-inner">
        <header>
          <div>
            {eyebrow && <span className="label">{eyebrow}</span>}
            <h2>{title}</h2>
          </div>
          <button className="icon plain small" aria-label="Close" onClick={onClose}><X size={18} /></button>
        </header>
        {children}
        {footer && <footer>{footer}</footer>}
      </div>
    </dialog>
  )
}

export type MenuItem = { label: string; icon?: ReactNode; onClick: () => void; danger?: boolean } | null
export function Menu({ label, icon, items, className = 'icon small' }: { label: string; icon?: ReactNode; items: MenuItem[]; className?: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', away)
      document.removeEventListener('keydown', esc)
    }
  }, [open])
  return (
    <div className="menu" ref={ref}>
      <button className={className} aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open} onClick={(e) => { e.stopPropagation(); setOpen(!open) }}>
        {icon ?? <MoreHorizontal size={18} />}
      </button>
      {open && (
        <div className="popover" role="menu">
          {items.map((item, i) =>
            item ? (
              <button key={item.label} role="menuitem" className={item.danger ? 'danger-text' : ''} onClick={(e) => { e.stopPropagation(); setOpen(false); item.onClick() }}>
                {item.icon}
                {item.label}
              </button>
            ) : <hr key={i} />,
          )}
        </div>
      )}
    </div>
  )
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="setting">
      <span>
        <strong>{label}</strong>
        {hint && <small>{hint}</small>}
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  )
}

/** Whole rupees in, paise out. Empty means "none" when `optional`. */
export function MoneyInput({ paise, onCommit, optional, label }: { paise: number | null; onCommit: (paise: number | null) => void; optional?: boolean; label: string }) {
  const [text, setText] = useState(paise === null ? '' : String(paise / 100))
  useEffect(() => setText(paise === null ? '' : String(paise / 100)), [paise])
  function commit() {
    if (text.trim() === '') return optional ? onCommit(null) : setText(paise === null ? '' : String(paise / 100))
    onCommit(Math.round(Number(text)) * 100)
  }
  return (
    <span className="money-input compact">
      ₹
      <input
        aria-label={label}
        inputMode="numeric"
        value={text}
        placeholder={optional ? 'No limit' : '0'}
        onChange={(e) => setText(e.target.value.replace(/[^\d]/g, ''))}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
    </span>
  )
}

/** Windows file names: none of \ / : * ? " < > |, no leading or trailing dot or space. Returns an error or "". */
export function nameError(name: string, kind = 'Names') {
  const n = name.trim()
  if (!n) return ''
  if (/[\\/:*?"<>|]/.test(n)) return `${kind} can't contain \\ / : * ? " < > |`
  if (n.startsWith('.') || n.endsWith('.')) return `${kind} can't start or end with a dot.`
  if (n.length > 200) return 'That name is too long.'
  return ''
}
