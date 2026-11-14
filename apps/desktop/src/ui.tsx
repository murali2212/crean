import { MoreHorizontal, X } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { type Activity, type CloudApp, fileUrl, type Project } from './api'

// ---- formatting ---------------------------------------------------------------

export const rupees = (paise: number) =>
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

export const dateTime = (t: number) => new Date(t * 1000).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })

export function ago(t: number | null) {
  if (!t) return 'Never'
  const s = Date.now() / 1000 - t
  if (s < 60) return 'Just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`
  return new Date(t * 1000).toLocaleDateString('en-IN', { dateStyle: 'medium' })
}

export function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds))
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0')
  const ss = String(s % 60).padStart(2, '0')
  return s >= 3600 ? `${Math.floor(s / 3600)}:${mm}:${ss}` : `${mm}:${ss}`
}

export const join = (a: string, b: string) => (a ? `${a}/${b}` : b)
export const parentOf = (p: string) => p.split('/').slice(0, -1).join('/')
export const hashPath = (p: string) => p.split('/').filter(Boolean).map(encodeURIComponent).join('/')

const RENDER_ERRORS: Record<string, string> = { out_of_credits: 'credits ran out', spending_limit: 'monthly spending limit reached' }
export const renderError = (code: string | null) => RENDER_ERRORS[code ?? ''] ?? 'the job stopped unexpectedly'

/** One line of plain English for an activity record. */
export function describe(a: Activity, apps: CloudApp[]): string {
  const d = a.detail
  const app = apps.find((x) => x.id === d.app)?.name ?? 'App'
  switch (a.event) {
    case 'credit':
      return `${rupees(Number(d.amount_paise))} ${d.kind === 'trial' ? 'trial credits' : 'credits'} added`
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
    case 'file_uploaded':
      return `Uploaded ${String(d.path).split('/').pop()}`
    case 'render_submitted':
      return `Queued render "${d.name}" · ${d.frames} frames`
    case 'render_completed':
      return `Render "${d.name}" finished`
    case 'render_failed':
      return `Render "${d.name}" failed: ${renderError(d.error as string | null)}`
    case 'render_cancelled':
      return `Render "${d.name}" cancelled`
    default:
      return a.event.replace(/_/g, ' ')
  }
}

// ---- pieces -------------------------------------------------------------------

/** "DaVinci Resolve" -> "DR", "Blender" -> "Bl". */
export const abbr = (name: string) => {
  const words = name.trim().split(/\s+/)
  return words.length > 1 ? (words[0][0] + words[1][0]).toUpperCase() : name[0].toUpperCase() + (name[1] ?? '').toLowerCase()
}

/** Monogram tile. We do not ship other companies' logos. */
export function Mono({ name, size = 44, dim }: { name: string; size?: number; dim?: boolean }) {
  return (
    <span className={`mono${dim ? ' dim' : ''}`} style={{ width: size, height: size, fontSize: size * 0.38, borderRadius: size * 0.3 }} aria-hidden>
      {abbr(name)}
    </span>
  )
}

export function Thumb({ project, app }: { project: Project; app?: CloudApp }) {
  // No picture in the project yet: a quiet hairline pattern, angled per project so cards differ.
  const angle = [...project.id].reduce((n, c) => n + c.charCodeAt(0), 0) % 180
  return (
    <div className="thumb" style={project.thumb ? undefined : { background: `repeating-linear-gradient(${angle}deg, rgb(28 27 26 / 0.07) 0 1px, transparent 1px 13px), #ece7df` }}>
      {project.thumb ? <img src={fileUrl(project.thumb, true)} alt="" loading="lazy" /> : <Mono name={app?.name ?? project.name} size={40} dim />}
    </div>
  )
}

type Tone = 'neutral' | 'good' | 'warn' | 'bad' | 'live'
export function Chip({ tone = 'neutral', children, title }: { tone?: Tone; children: ReactNode; title?: string }) {
  return (
    <span className={`chip ${tone}`} title={title}>
      {tone !== 'neutral' && <i />}
      {children}
    </span>
  )
}

export function Progress({ value, tone }: { value: number; tone?: 'warn' | 'bad' }) {
  const pct = Math.max(0, Math.min(100, value * 100))
  return (
    <div className={`progress ${tone ?? ''}`} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <div style={{ width: `${pct}%` }} />
    </div>
  )
}

export function Empty({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      {icon && <div className="empty-icon">{icon}</div>}
      <strong>{title}</strong>
      {children && <p>{children}</p>}
      {action}
    </div>
  )
}

export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog ref={ref} className={wide ? 'modal wide' : 'modal'} onClose={onClose} onMouseDown={(e) => e.target === ref.current && onClose()}>
      <header>
        <h3>{title}</h3>
        <button className="icon" aria-label="Close" onClick={onClose}>
          <X size={16} />
        </button>
      </header>
      <div className="modal-body">{children}</div>
      {footer && <footer>{footer}</footer>}
    </dialog>
  )
}

export type MenuItem = { label: string; icon?: ReactNode; onClick: () => void; danger?: boolean } | null
export function Menu({ label, icon, items, text }: { label: string; icon?: ReactNode; items: MenuItem[]; text?: ReactNode }) {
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
      <button
        className={text ? 'ghost' : 'icon'}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation()
          setOpen(!open)
        }}
      >
        {icon ?? (text ? null : <MoreHorizontal size={16} />)}
        {text}
      </button>
      {open && (
        <div className="menu-list" role="menu">
          {items.map((item, i) =>
            item ? (
              <button
                key={item.label}
                role="menuitem"
                className={item.danger ? 'danger' : ''}
                onClick={(e) => {
                  e.stopPropagation()
                  setOpen(false)
                  item.onClick()
                }}
              >
                {item.icon}
                {item.label}
              </button>
            ) : (
              <hr key={i} />
            ),
          )}
        </div>
      )}
    </div>
  )
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="row-setting">
      <span>
        <strong>{label}</strong>
        {hint && <small>{hint}</small>}
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  )
}

/** Whole rupees in, paise out. Empty means "none" when `optional`. */
export function RupeeInput({ paise, onCommit, optional, label }: { paise: number | null; onCommit: (paise: number | null) => void; optional?: boolean; label: string }) {
  const [text, setText] = useState(paise === null ? '' : String(paise / 100))
  useEffect(() => setText(paise === null ? '' : String(paise / 100)), [paise])
  function commit() {
    const n = Number(text)
    if (text.trim() === '' && optional) return onCommit(null)
    if (!Number.isFinite(n) || n < 0 || text.trim() === '') return setText(paise === null ? '' : String(paise / 100))
    onCommit(Math.round(n) * 100)
  }
  return (
    <span className="rupee-input">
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
