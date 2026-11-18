import { ChevronRight, CloudUpload, Download, Eye, Folder, FolderInput, FolderPlus, Info, MonitorPlay, Pencil, Search, Trash2, Upload } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError, type Entry, explain, fileUrl, upload } from './api'
import { useStore } from './store'
import { ago, Bar, bytes, dateTime, Dialog, EmptyState, join, Menu, nameError, parentOf, Skeleton } from './ui'

/** Which cloud app opens a drive file with "Open in cloud" (plan S3). */
const OPENS_WITH: Record<string, string> = { blend: 'blender', drp: 'resolve', mp4: 'resolve', mov: 'resolve', mxf: 'resolve', braw: 'resolve', r3d: 'resolve', mkv: 'resolve' }
export const cloudAppFor = (name: string) => OPENS_WITH[name.split('.').pop()?.toLowerCase() ?? '']

const KINDS: Record<string, string[]> = {
  image: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg', 'exr', 'hdr', 'tif', 'tiff'],
  video: ['mp4', 'webm', 'mov', 'mkv', 'm4v'],
  audio: ['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac'],
  text: ['txt', 'md', 'json', 'csv', 'log', 'xml', 'yaml', 'yml', 'py', 'js', 'ts', 'html', 'css', 'ini'],
}
const ext = (name: string) => (name.includes('.') ? name.split('.').pop()!.toLowerCase() : '')
const kindOf = (name: string) => Object.keys(KINDS).find((k) => KINDS[k].includes(ext(name))) ?? 'other'
// Browsers can't show EXR, HDR or TIFF, so those get a "no preview" panel even though they are images.
const previewable = (name: string) => kindOf(name) !== 'other' && !['exr', 'hdr', 'tif', 'tiff'].includes(ext(name))

type Status = 'uploading' | 'verifying' | 'done' | 'moved' | 'kept' | 'failed'
type Transfer = { id: number; file: File; dest: string; mode: 'copy' | 'move'; progress: number; status: Status; note?: string }
const STATUS: Record<Status, string> = { uploading: 'Uploading', verifying: 'Verifying', done: 'In cloud', moved: 'Moved to cloud', kept: 'In cloud', failed: 'Failed' }
type DialogState =
  | { kind: 'folder' }
  | { kind: 'rename' | 'move' | 'preview' | 'details'; e: Entry }
  | { kind: 'mode'; files: File[] }
  | { kind: 'full'; files: File[]; need: number }
let transferSeq = 0

/** Browse, upload and manage files under `base`. Used by Cloud Drive and a project's Files tab. */
export function FileBrowser({ base = '', path: controlled, onPath, rootLabel = 'Cloud Drive' }: {
  base?: string
  path?: string
  onPath?: (p: string) => void
  rootLabel?: string
}) {
  const { s, refresh, toast, confirm, app, open } = useStore()
  const [inner, setInner] = useState(base)
  const path = controlled ?? inner
  const setPath = onPath ?? setInner
  const [entries, setEntries] = useState<Entry[] | null>(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<Entry[] | null>(null)
  const [transfers, setTransfers] = useState<Transfer[]>([])
  const [dialog, setDialog] = useState<DialogState | null>(null)
  const [over, setOver] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const free = s.storage.quota_bytes - s.storage.used_bytes

  const load = useCallback(async () => {
    try {
      setEntries(await api<Entry[]>(`/drive?path=${encodeURIComponent(path)}`))
      setError('')
    } catch (e) {
      setEntries([])
      setError(explain(e))
    }
  }, [path])
  useEffect(() => {
    setEntries(null)
    load()
  }, [load])
  useEffect(() => {
    if (!query.trim()) return setFound(null)
    const t = setTimeout(() => api<Entry[]>(`/drive/search?q=${encodeURIComponent(query)}&path=${encodeURIComponent(base)}`).then(setFound, () => setFound([])), 250)
    return () => clearTimeout(t)
  }, [query, base])

  async function run(action: () => Promise<unknown>, done?: string) {
    try {
      await action()
      if (done) toast(done)
      setDialog(null)
      await load()
      refresh()
      return true
    } catch (e) {
      toast(explain(e), 'bad')
      return false
    }
  }

  async function send(t: Transfer) {
    const patch = (p: Partial<Transfer>) => setTransfers((all) => all.map((x) => (x.id === t.id ? { ...x, ...p } : x)))
    patch({ status: 'uploading', progress: 0, note: undefined })
    try {
      const saved = await upload(t.dest, t.file, (progress) => patch({ progress }))
      patch({ progress: 1, status: 'verifying' })
      if (saved.size !== t.file.size) throw new Error('size mismatch')
      if (t.mode === 'move' && window.desktop) {
        // The desktop app re-hashes the local file and only then sends it to the Recycle Bin.
        const r = await window.desktop.offload(t.file, saved.sha256)
        patch(r.ok ? { status: 'moved', note: 'Original sent to the Recycle Bin' } : { status: 'kept', note: `Original kept on this PC: ${r.error}` })
      } else patch({ status: 'done' })
    } catch (e) {
      patch({ status: 'failed', note: e instanceof ApiError ? explain(e) : 'The connection dropped or the cloud copy did not match. Nothing was removed from this PC.' })
    }
  }

  async function addFiles(files: File[], mode: 'copy' | 'move') {
    setDialog(null)
    const fresh = files.map<Transfer>((file) => ({ id: ++transferSeq, file, dest: join(path, file.name), mode, progress: 0, status: 'uploading' }))
    setTransfers((t) => [...fresh, ...t])
    for (const t of fresh) await send(t)
    await load()
    refresh()
    const ok = fresh.length
    toast(`${ok} ${ok === 1 ? 'file is' : 'files are'} in the cloud`, 'ok', { label: 'View', run: () => setPath(path) })
  }

  function choose(list: FileList | File[] | null) {
    const files = [...(list ?? [])]
    if (!files.length) return
    const need = files.reduce((n, f) => n + f.size, 0)
    if (need > free) return setDialog({ kind: 'full', files, need })
    if (window.desktop) setDialog({ kind: 'mode', files })
    else addFiles(files, 'copy')
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault()
    setOver(false)
    if ([...e.dataTransfer.items].some((i) => i.webkitGetAsEntry?.()?.isDirectory)) return toast('Folders can\'t be dropped yet. Drop the files inside instead.', 'bad')
    choose(e.dataTransfer.files)
  }

  const openEntry = (e: Entry) => {
    if (e.is_dir) {
      setQuery('')
      setPath(e.path)
    } else setDialog({ kind: 'preview', e })
  }
  const remove = async (e: Entry) => {
    const ok = await confirm({ title: `Delete "${e.name}"?`, body: 'It moves to the trash. You can undo this, and it stays recoverable until you empty the trash in Settings.', action: 'Move to trash', danger: true })
    if (!ok) return
    try {
      const r = await api<{ undo: string }>('/drive/delete', { path: e.path })
      await load()
      refresh()
      toast(`"${e.name}" moved to the trash.`, 'ok', { label: 'Undo', run: () => run(() => api('/drive/restore', { entry: r.undo }), `"${e.name}" restored.`) })
    } catch (err) {
      toast(explain(err), 'bad')
    }
  }
  const menuFor = (e: Entry) => [
    !e.is_dir && cloudAppFor(e.name) ? { label: `Open in cloud (${app(cloudAppFor(e.name)!)?.name})`, icon: <MonitorPlay size={16} />, onClick: () => open(cloudAppFor(e.name)!, undefined, false, e.path) } : null,
    e.is_dir ? null : { label: 'Preview', icon: <Eye size={16} />, onClick: () => setDialog({ kind: 'preview', e }) },
    e.is_dir ? null : { label: 'Download', icon: <Download size={16} />, onClick: () => Object.assign(document.createElement('a'), { href: fileUrl(e.path) }).click() },
    { label: 'Rename', icon: <Pencil size={16} />, onClick: () => setDialog({ kind: 'rename', e }) },
    { label: 'Move', icon: <FolderInput size={16} />, onClick: () => setDialog({ kind: 'move', e }) },
    { label: 'Details', icon: <Info size={16} />, onClick: () => setDialog({ kind: 'details', e }) },
    null,
    { label: 'Delete', icon: <Trash2 size={16} />, onClick: () => remove(e), danger: true },
  ].filter((x, i, all) => x !== null || (i > 0 && all[i - 1] !== null))

  const rows = found ?? entries
  const crumbs = path.slice(base.length).split('/').filter(Boolean)
  const names = new Set((entries ?? []).map((e) => e.name.toLowerCase()))

  return (
    <div className="files" onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)} onDrop={onDrop}>
      <div className="files-bar">
        <nav className="crumbs grow" aria-label="Folder path">
          <button onClick={() => { setQuery(''); setPath(base) }}>{rootLabel}</button>
          {crumbs.map((c, i) => (
            <span key={i}><ChevronRight size={15} /><button onClick={() => setPath(join(base, crumbs.slice(0, i + 1).join('/')))}>{c}</button></span>
          ))}
        </nav>
        <label className="search-field"><Search size={16} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search the drive" aria-label="Search files" /></label>
        <button onClick={() => setDialog({ kind: 'folder' })}><FolderPlus size={17} /> New folder</button>
        <button className="primary" onClick={() => picker.current?.click()}><Upload size={17} /> Upload</button>
        <input ref={picker} type="file" multiple hidden onChange={(e) => { choose(e.target.files); e.target.value = '' }} />
      </div>

      {error && <div className="banner warn"><span>{error}</span></div>}
      <div className="card glass table files-table">
        {rows === null ? (
          <div style={{ padding: 20, display: 'grid', gap: 10 }}>{[0, 1, 2].map((i) => <Skeleton key={i} height={40} />)}</div>
        ) : rows.length === 0 ? (
          <EmptyState icon={<CloudUpload size={26} />} title={found ? 'No files match' : 'This folder is empty'} action={!found && <button className="primary" onClick={() => picker.current?.click()}>Upload files</button>}>
            {found ? 'Try another name.' : 'Drop files here or use Upload. They are stored in the cloud, not on this computer.'}
          </EmptyState>
        ) : (
          <div className="table-scroll" role="list">
            <div className="tr th"><span>Name</span><span>Size</span><span>Modified</span><span>Status</span><span /></div>
            {rows.map((e) => (
              <div key={e.path} className="tr file-row" role="listitem" tabIndex={0} onDoubleClick={() => openEntry(e)} onKeyDown={(k) => k.key === 'Enter' && openEntry(e)} title={found ? e.path : e.name}>
                <span className="file-name">
                  <span className={`ftype${e.is_dir ? ' folder' : ''}`} style={{ overflow: 'visible' }}>{e.is_dir ? <Folder size={17} /> : (ext(e.name).slice(0, 4).toUpperCase() || 'FILE')}</span>
                  <span>{e.name}{found && <small style={{ display: 'block' }}>{parentOf(e.path) || rootLabel}</small>}</span>
                </span>
                <span className="num">{e.is_dir ? '—' : bytes(e.size)}</span>
                <span><small className="num">{ago(e.modified)}</small></span>
                <span className="in-cloud"><i className="dot good" /> In cloud</span>
                <Menu label={`Actions for ${e.name}`} items={menuFor(e)} />
              </div>
            ))}
          </div>
        )}
      </div>

      {transfers.length > 0 && (
        <div className="card glass transfers">
          <header><h3>Transfers</h3><button className="ghost small" onClick={() => setTransfers((t) => t.filter((x) => x.status === 'uploading' || x.status === 'verifying' || x.status === 'failed'))}>Clear finished</button></header>
          {transfers.map((t) => (
            <div key={t.id} className="transfer">
              <span>{t.file.name}</span>
              <span className="row">
                <small className={t.status === 'failed' ? 'error' : ''} style={t.status === 'done' || t.status === 'moved' ? { color: 'var(--ok)' } : undefined}>
                  {STATUS[t.status]}{t.status === 'uploading' && ` ${Math.round(t.progress * 100)}%`}
                </small>
                {t.status === 'failed' && <button className="small" onClick={() => send(t).then(load)}>Retry</button>}
              </span>
              {(t.status === 'uploading' || t.status === 'verifying') && <Bar value={t.progress} striped label={`${t.file.name} upload`} />}
              {t.note && <em className={t.status === 'failed' ? 'error' : ''}>{t.note}</em>}
            </div>
          ))}
        </div>
      )}
      {over && <div className="drop-hint"><CloudUpload size={32} /> Drop to add to {crumbs.at(-1) ?? rootLabel}</div>}

      {dialog?.kind === 'folder' && (
        <NameDialog title="New folder" action="Create" taken={names} onClose={() => setDialog(null)} onSubmit={(name) => run(() => api('/drive/folder', { path: join(path, name) }), `Folder "${name}" created.`)} />
      )}
      {dialog?.kind === 'rename' && (
        <NameDialog title="Rename" action="Rename" initial={dialog.e.name} taken={names} onClose={() => setDialog(null)}
          onSubmit={(name) => run(() => api('/drive/move', { src: dialog.e.path, dst: join(parentOf(dialog.e.path), name) }))} />
      )}
      {dialog?.kind === 'move' && (
        <MoveDialog entry={dialog.e} base={base} rootLabel={rootLabel} onClose={() => setDialog(null)}
          onMove={(to) => run(() => api('/drive/move', { src: dialog.e.path, dst: join(to, dialog.e.name) }), `Moved to ${to.split('/').pop() || rootLabel}.`)} />
      )}
      {dialog?.kind === 'preview' && <Preview e={dialog.e} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'details' && (
        <Dialog title={dialog.e.name} onClose={() => setDialog(null)} glow={false}>
          <dl className="facts">
            <dt>Location</dt><dd>{rootLabel === 'Cloud Drive' ? 'Cloud Drive' : rootLabel} / {parentOf(dialog.e.path).replace(/\//g, ' / ') || '—'}</dd>
            <dt>Type</dt><dd>{dialog.e.is_dir ? 'Folder' : `${ext(dialog.e.name).toUpperCase() || 'Unknown'} file`}</dd>
            {!dialog.e.is_dir && <><dt>Size</dt><dd className="num">{bytes(dialog.e.size)}</dd></>}
            <dt>Modified</dt><dd className="num">{dateTime(dialog.e.modified)}</dd>
            <dt>Status</dt><dd>In cloud · also at D:\{dialog.e.path.replace(/\//g, '\\')}</dd>
          </dl>
        </Dialog>
      )}
      {dialog?.kind === 'mode' && (
        <Dialog eyebrow={`${dialog.files.length} ${dialog.files.length === 1 ? 'file' : 'files'} · ${bytes(dialog.files.reduce((n, f) => n + f.size, 0))}`} title="Add to the cloud" onClose={() => setDialog(null)}>
          <div className="choices">
            <button className="choice" onClick={() => addFiles(dialog.files, 'copy')}><strong>Copy to cloud</strong><span>Keep the originals on this computer.</span></button>
            <button className="choice on" onClick={() => addFiles(dialog.files, 'move')}><strong>Move to cloud</strong><span>Upload, verify, then send the originals to the Recycle Bin. Nothing is permanently deleted.</span></button>
          </div>
        </Dialog>
      )}
      {dialog?.kind === 'full' && (
        <Dialog title="Not enough space for these files" eyebrow={<span className="row" style={{ justifyContent: 'space-between' }}>{bytes(s.storage.used_bytes)} of {bytes(s.storage.quota_bytes)}</span>} onClose={() => setDialog(null)}
          footer={<>
            <button onClick={() => setDialog(null)}>Cancel upload</button>
            {s.storage.trash_bytes > 0 && <button className="primary" onClick={() => run(() => api('/drive/empty-trash', {}), 'Trash emptied.')}>Empty trash</button>}
          </>}>
          <Bar value={s.storage.used_bytes / s.storage.quota_bytes} tone="bad" label="Storage used" />
          <p className="muted" style={{ marginTop: 14 }}>
            They need {bytes(dialog.need)} and {bytes(Math.max(0, free))} is free. Free up space by {s.storage.trash_bytes > 0 ? `emptying the trash (${bytes(s.storage.trash_bytes)}) or ` : ''}deleting files you no longer need.
          </p>
        </Dialog>
      )}
    </div>
  )
}

function NameDialog({ title, action, initial = '', taken, onSubmit, onClose }: { title: string; action: string; initial?: string; taken: Set<string>; onSubmit: (name: string) => void; onClose: () => void }) {
  const [name, setName] = useState(initial)
  const n = name.trim()
  const error = nameError(n) || (n && n.toLowerCase() !== initial.toLowerCase() && taken.has(n.toLowerCase()) ? `There's already something called "${n}" here.` : '')
  const ok = n !== '' && n !== initial && !error
  return (
    <Dialog title={title} onClose={onClose} footer={<><button onClick={onClose}>Cancel</button><button className="primary" disabled={!ok} onClick={() => onSubmit(n)}>{action}</button></>}>
      <label className="field">Name
        <input className={`text${error ? ' invalid' : ''}`} autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ok && onSubmit(n)} aria-invalid={!!error} />
        {error && <span className="error">{error}</span>}
      </label>
    </Dialog>
  )
}

function MoveDialog({ entry, base, rootLabel, onMove, onClose }: { entry: Entry; base: string; rootLabel: string; onMove: (to: string) => void; onClose: () => void }) {
  const [at, setAt] = useState(parentOf(entry.path))
  const [folders, setFolders] = useState<Entry[] | null>(null)
  useEffect(() => {
    setFolders(null)
    api<Entry[]>(`/drive?path=${encodeURIComponent(at)}`).then((list) => setFolders(list.filter((e) => e.is_dir && e.path !== entry.path)), () => setFolders([]))
  }, [at, entry.path])
  return (
    <Dialog title={`Move "${entry.name}" to…`} onClose={onClose} glow={false}
      footer={<><button onClick={onClose}>Cancel</button><button className="primary" disabled={at === parentOf(entry.path)} onClick={() => onMove(at)}>Move here</button></>}>
      <div className="picker">
        <button className={at === base ? 'on' : ''} onClick={() => setAt(base)}><span className="ftype folder"><Folder size={15} /></span>{rootLabel}</button>
        {at !== base && <button className="on"><span className="ftype folder"><Folder size={15} /></span>{at.split('/').pop()}</button>}
        {folders === null && <Skeleton height={36} />}
        {folders?.map((f) => (
          <button key={f.path} onClick={() => setAt(f.path)} style={{ paddingLeft: 34 }}><span className="ftype folder"><Folder size={15} /></span>{f.name}</button>
        ))}
        {folders?.length === 0 && <small style={{ padding: 10 }}>No folders inside.</small>}
      </div>
      <p className="hint num">→ {rootLabel}{at.slice(base.length) ? ' / ' + at.slice(base.length).split('/').filter(Boolean).join(' / ') : ''}</p>
    </Dialog>
  )
}

function Preview({ e, onClose }: { e: Entry; onClose: () => void }) {
  const kind = previewable(e.name) ? kindOf(e.name) : 'other'
  const [text, setText] = useState<string | null>(null)
  useEffect(() => {
    if (kind !== 'text') return
    fetch(fileUrl(e.path, true), { headers: { range: 'bytes=0-199999' } }).then((r) => r.text()).then(setText, () => setText('This file could not be read.'))
  }, [e.path, kind])
  return (
    <Dialog title={e.name} onClose={onClose} wide glow={false} footer={<a className="button" href={fileUrl(e.path)}><Download size={16} /> Download</a>}>
      <div className="preview">
        {kind === 'image' && <img src={fileUrl(e.path, true)} alt={e.name} />}
        {kind === 'video' && <video src={fileUrl(e.path, true)} controls />}
        {kind === 'audio' && <audio src={fileUrl(e.path, true)} controls />}
        {kind === 'text' && (text === null ? <Skeleton height={140} width="100%" /> : <pre>{text}</pre>)}
        {kind === 'other' && (
          <EmptyState icon={<span className="num" style={{ fontSize: 13 }}>{ext(e.name).toUpperCase() || 'FILE'}</span>} title={`No preview for .${ext(e.name) || 'this file'}`}>
            {bytes(e.size)} · open it in its application, or download it.
          </EmptyState>
        )}
      </div>
    </Dialog>
  )
}
