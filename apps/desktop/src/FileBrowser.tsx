import { Box, ChevronRight, CloudUpload, Download, Eye, File, FileText, Film, Folder, FolderInput, FolderPlus, Image, Info, Music, Pencil, Search, Trash2, Upload } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError, type Entry, explain, fileUrl, upload } from './api'
import { useStore } from './store'
import { ago, bytes, dateTime, Empty, join, Menu, Modal, parentOf, Progress } from './ui'

const KINDS: Record<string, string[]> = {
  image: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg'],
  video: ['mp4', 'webm', 'mov', 'mkv', 'm4v'],
  audio: ['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac'],
  text: ['txt', 'md', 'json', 'csv', 'log', 'xml', 'yaml', 'yml', 'py', 'js', 'ts', 'html', 'css', 'ini'],
  model: ['blend', 'fbx', 'obj', 'glb', 'gltf', 'usd', 'usdz', 'abc', 'uasset', 'drp'],
}
const kindOf = (name: string) => {
  const ext = name.split('.').pop()?.toLowerCase() ?? ''
  return Object.keys(KINDS).find((k) => KINDS[k].includes(ext)) ?? 'other'
}
const ICONS: Record<string, typeof File> = { image: Image, video: Film, audio: Music, text: FileText, model: Box, other: File }
const PROJECT_FOLDERS = ['Assets', 'Textures', 'Models', 'Videos', 'Audio', 'Exports']

type Transfer = { id: number; name: string; progress: number; status: 'uploading' | 'verifying' | 'done' | 'moved' | 'kept' | 'failed'; note?: string }
const STATUS: Record<Transfer['status'], string> = { uploading: 'Uploading', verifying: 'Verifying', done: 'In cloud', moved: 'Moved to cloud', kept: 'In cloud', failed: 'Failed' }
type Dialog =
  | { kind: 'folder' }
  | { kind: 'rename' | 'move' | 'preview' | 'details'; e: Entry }
  | { kind: 'mode'; files: File[] }
let transferSeq = 0

/** Browse, upload and manage files under `base`. Used by Cloud Drive, a project's Files tab, and the workspace sidebar. */
export function FileBrowser({ base = '', path: controlled, onPath, compact, rootLabel = 'Cloud Drive' }: {
  base?: string
  path?: string
  onPath?: (p: string) => void
  compact?: boolean
  rootLabel?: string
}) {
  const { refresh, toast, confirm } = useStore()
  const [inner, setInner] = useState(base)
  const path = controlled ?? inner
  const setPath = onPath ?? setInner
  const [entries, setEntries] = useState<Entry[] | null>(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<Entry[] | null>(null)
  const [recent, setRecent] = useState<Entry[] | null>(null)
  const [transfers, setTransfers] = useState<Transfer[]>([])
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [over, setOver] = useState(false)
  const picker = useRef<HTMLInputElement>(null)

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
    setRecent(null)
    load()
  }, [load])

  useEffect(() => {
    if (!query.trim()) return setFound(null)
    const t = setTimeout(
      () => api<Entry[]>(`/drive/search?q=${encodeURIComponent(query)}&path=${encodeURIComponent(base)}`).then(setFound, () => setFound([])),
      250,
    )
    return () => clearTimeout(t)
  }, [query, base])

  const showRecent = () => api<Entry[]>(`/drive/recent?path=${encodeURIComponent(base)}`).then(setRecent, () => setRecent([]))

  async function run(action: () => Promise<unknown>, done?: string) {
    try {
      await action()
      if (done) toast(done)
      setDialog(null)
      await load()
      refresh()
    } catch (e) {
      toast(explain(e), 'bad')
    }
  }

  async function addFiles(files: File[], mode: 'copy' | 'move') {
    setDialog(null)
    for (const file of files) {
      const id = ++transferSeq
      const patch = (p: Partial<Transfer>) => setTransfers((t) => t.map((x) => (x.id === id ? { ...x, ...p } : x)))
      setTransfers((t) => [{ id, name: file.name, progress: 0, status: 'uploading' }, ...t])
      try {
        const saved = await upload(join(path, file.name), file, (progress) => patch({ progress }))
        patch({ progress: 1, status: 'verifying' })
        if (saved.size !== file.size) throw new Error('size mismatch')
        if (mode === 'move' && window.desktop) {
          // The desktop app re-hashes the local file and only then sends it to the Recycle Bin.
          const r = await window.desktop.offload(file, saved.sha256)
          patch(r.ok ? { status: 'moved', note: 'Original sent to the Recycle Bin' } : { status: 'kept', note: `Original kept on this PC: ${r.error}` })
        } else patch({ status: 'done' })
      } catch (e) {
        patch({ status: 'failed', note: e instanceof ApiError ? explain(e) : 'The cloud copy did not match the original. Nothing was removed from this PC.' })
      }
    }
    await load()
    refresh()
  }

  function choose(list: FileList | File[] | null) {
    const files = [...(list ?? [])]
    if (!files.length) return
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
      setRecent(null)
      setPath(e.path)
    } else setDialog({ kind: 'preview', e })
  }
  const remove = async (e: Entry) => {
    if (await confirm({ title: `Delete "${e.name}"?`, body: 'It moves to the drive trash and stays recoverable until you empty the trash in Settings.', action: 'Move to trash', danger: true })) {
      run(() => api('/drive/delete', { path: e.path }), 'Moved to trash.')
    }
  }
  const menuFor = (e: Entry) => [
    e.is_dir ? null : { label: 'Preview', icon: <Eye size={14} />, onClick: () => setDialog({ kind: 'preview', e }) },
    e.is_dir ? null : { label: 'Download', icon: <Download size={14} />, onClick: () => Object.assign(document.createElement('a'), { href: fileUrl(e.path) }).click() },
    { label: 'Rename', icon: <Pencil size={14} />, onClick: () => setDialog({ kind: 'rename', e }) },
    { label: 'Move', icon: <FolderInput size={14} />, onClick: () => setDialog({ kind: 'move', e }) },
    { label: 'Details', icon: <Info size={14} />, onClick: () => setDialog({ kind: 'details', e }) },
    { label: 'Delete', icon: <Trash2 size={14} />, onClick: () => remove(e), danger: true },
  ].filter((x) => x !== null)

  // In the workspace sidebar the standard project folders are already listed as shortcuts above the files.
  const shortcuts = compact && base && path === base
  const rows = found ?? recent ?? (shortcuts ? entries?.filter((e) => !(e.is_dir && PROJECT_FOLDERS.includes(e.name))) ?? null : entries)
  const crumbs = path.slice(base.length).split('/').filter(Boolean)
  const flat = found !== null || recent !== null

  return (
    <div
      className={`files${compact ? ' compact' : ''}${over ? ' over' : ''}`}
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}
      onDrop={onDrop}
    >
      <div className="files-bar">
        <div className="crumbs">
          <button onClick={() => { setQuery(''); setRecent(null); setPath(base) }}>{rootLabel}</button>
          {crumbs.map((c, i) => (
            <span key={i}>
              <ChevronRight size={13} />
              <button onClick={() => setPath(join(base, crumbs.slice(0, i + 1).join('/')))}>{c}</button>
            </span>
          ))}
        </div>
        <div className="files-actions">
          <label className="inline-search">
            <Search size={14} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search files" aria-label="Search files" />
          </label>
          <button className={compact ? 'icon' : ''} onClick={() => setDialog({ kind: 'folder' })} title="New folder" aria-label="New folder">
            <FolderPlus size={15} /> {!compact && 'New folder'}
          </button>
          <button className={compact ? 'icon' : 'primary'} onClick={() => picker.current?.click()} title="Upload files" aria-label="Upload files">
            <Upload size={15} /> {!compact && 'Upload'}
          </button>
          <input ref={picker} type="file" multiple hidden onChange={(e) => { choose(e.target.files); e.target.value = '' }} />
        </div>
      </div>

      {compact && (
        <div className="quick">
          {base && PROJECT_FOLDERS.map((f) => (
            <button key={f} className={path === join(base, f) && !flat ? 'on' : ''} onClick={() => { setQuery(''); setRecent(null); setPath(join(base, f)) }}>{f}</button>
          ))}
          <button className={recent !== null ? 'on' : ''} onClick={showRecent}>Recent Files</button>
        </div>
      )}

      {error && <p className="banner bad">{error}</p>}
      {rows === null ? (
        <div className="file-list">{[0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 38 }} />)}</div>
      ) : rows.length === 0 ? (
        <Empty icon={<CloudUpload size={22} />} title={found ? 'No files match' : recent ? 'No files yet' : 'This folder is empty'}>
          {!flat && (shortcuts ? 'Drop files here, or pick a folder above.' : 'Drop files here or use Upload. They are stored in the cloud, not on this computer.')}
        </Empty>
      ) : (
        <div className="file-list" role="list">
          {!compact && (
            <div className="file-head">
              <span>Name</span>
              <span>Size</span>
              <span>Modified</span>
              <span>Status</span>
              <span />
            </div>
          )}
          {rows.map((e) => {
            const Icon = e.is_dir ? Folder : ICONS[kindOf(e.name)]
            return (
              <div key={e.path} className="file-row" role="listitem" tabIndex={0} onDoubleClick={() => openEntry(e)} onKeyDown={(k) => k.key === 'Enter' && openEntry(e)} title={flat ? e.path : e.name}>
                <span className="file-name">
                  <Icon size={16} />
                  <span>{e.name}</span>
                  {flat && !compact && <small>{parentOf(e.path)}</small>}
                </span>
                {!compact && <span>{e.is_dir ? '—' : bytes(e.size)}</span>}
                {!compact && <span>{ago(e.modified)}</span>}
                {!compact && <span className="in-cloud">In cloud</span>}
                <Menu label={`Actions for ${e.name}`} items={menuFor(e)} />
              </div>
            )
          })}
        </div>
      )}

      {transfers.length > 0 && (
        <div className="transfers">
          <header>
            <strong>Transfers</strong>
            <button className="ghost" onClick={() => setTransfers((t) => t.filter((x) => x.status === 'uploading' || x.status === 'verifying'))}>Clear finished</button>
          </header>
          {transfers.map((t) => (
            <div key={t.id} className={`transfer ${t.status}`}>
              <span>{t.name}</span>
              <small>{STATUS[t.status]}{t.status === 'uploading' && ` ${Math.round(t.progress * 100)}%`}</small>
              {(t.status === 'uploading' || t.status === 'verifying') && <Progress value={t.progress} />}
              {t.note && <em>{t.note}</em>}
            </div>
          ))}
        </div>
      )}
      {over && <div className="drop-hint"><CloudUpload size={26} /> Drop to add to {crumbs.at(-1) ?? rootLabel}</div>}

      {dialog?.kind === 'folder' && <NameDialog title="New folder" action="Create" onClose={() => setDialog(null)} onSubmit={(name) => run(() => api('/drive/folder', { path: join(path, name) }))} />}
      {dialog?.kind === 'rename' && (
        <NameDialog title={`Rename "${dialog.e.name}"`} action="Rename" initial={dialog.e.name} onClose={() => setDialog(null)}
          onSubmit={(name) => run(() => api('/drive/move', { src: dialog.e.path, dst: join(parentOf(dialog.e.path), name) }))} />
      )}
      {dialog?.kind === 'move' && (
        <MoveDialog entry={dialog.e} base={base} rootLabel={rootLabel} onClose={() => setDialog(null)}
          onMove={(to) => run(() => api('/drive/move', { src: dialog.e.path, dst: join(to, dialog.e.name) }), 'Moved.')} />
      )}
      {dialog?.kind === 'preview' && <Preview e={dialog.e} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'details' && (
        <Modal title="Details" onClose={() => setDialog(null)}>
          <dl className="facts">
            <dt>Name</dt><dd>{dialog.e.name}</dd>
            <dt>Location</dt><dd>{parentOf(dialog.e.path) || 'Cloud Drive'}</dd>
            <dt>Type</dt><dd>{dialog.e.is_dir ? 'Folder' : kindOf(dialog.e.name)}</dd>
            {!dialog.e.is_dir && <><dt>Size</dt><dd>{bytes(dialog.e.size)}</dd></>}
            <dt>Modified</dt><dd>{dateTime(dialog.e.modified)}</dd>
            <dt>Status</dt><dd>In cloud</dd>
          </dl>
        </Modal>
      )}
      {dialog?.kind === 'mode' && (
        <Modal title={`Add ${dialog.files.length} ${dialog.files.length === 1 ? 'file' : 'files'} to the cloud`} onClose={() => setDialog(null)}>
          <div className="choices">
            <button onClick={() => addFiles(dialog.files, 'copy')}>
              <strong>Copy to cloud</strong>
              <small>Upload and keep the originals on this PC.</small>
            </button>
            <button onClick={() => addFiles(dialog.files, 'move')}>
              <strong>Move to cloud</strong>
              <small>Upload, check the cloud copy matches, then send the originals to the Recycle Bin to free space. Nothing is permanently deleted.</small>
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}

function NameDialog({ title, action, initial = '', onSubmit, onClose }: { title: string; action: string; initial?: string; onSubmit: (name: string) => void; onClose: () => void }) {
  const [name, setName] = useState(initial)
  const ok = name.trim() !== '' && name.trim() !== initial
  return (
    <Modal title={title} onClose={onClose} footer={<><button onClick={onClose}>Cancel</button><button className="primary" disabled={!ok} onClick={() => onSubmit(name.trim())}>{action}</button></>}>
      <input className="text" autoFocus value={name} aria-label="Name" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ok && onSubmit(name.trim())} />
    </Modal>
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
    <Modal title={`Move "${entry.name}"`} onClose={onClose}
      footer={<><button onClick={onClose}>Cancel</button><button className="primary" disabled={at === parentOf(entry.path)} onClick={() => onMove(at)}>Move here</button></>}>
      <div className="crumbs">
        <button onClick={() => setAt(base)}>{rootLabel}</button>
        {at.slice(base.length).split('/').filter(Boolean).map((c, i, all) => (
          <span key={i}><ChevronRight size={13} /><button onClick={() => setAt(join(base, all.slice(0, i + 1).join('/')))}>{c}</button></span>
        ))}
      </div>
      <div className="picker">
        {folders === null && <div className="skeleton" style={{ height: 34 }} />}
        {folders?.length === 0 && <p className="hint">No folders in here.</p>}
        {folders?.map((f) => (
          <button key={f.path} onClick={() => setAt(f.path)}><Folder size={15} /> {f.name}</button>
        ))}
      </div>
    </Modal>
  )
}

function Preview({ e, onClose }: { e: Entry; onClose: () => void }) {
  const kind = kindOf(e.name)
  const [text, setText] = useState<string | null>(null)
  useEffect(() => {
    if (kind !== 'text') return
    fetch(fileUrl(e.path, true), { headers: { range: 'bytes=0-199999' } }).then((r) => r.text()).then(setText, () => setText('This file could not be read.'))
  }, [e.path, kind])
  return (
    <Modal title={e.name} onClose={onClose} wide footer={<a className="button" href={fileUrl(e.path)}><Download size={15} /> Download</a>}>
      <div className="preview">
        {kind === 'image' && <img src={fileUrl(e.path, true)} alt={e.name} />}
        {kind === 'video' && <video src={fileUrl(e.path, true)} controls />}
        {kind === 'audio' && <audio src={fileUrl(e.path, true)} controls />}
        {kind === 'text' && (text === null ? <div className="skeleton" style={{ height: 120 }} /> : <pre>{text}</pre>)}
        {(kind === 'model' || kind === 'other') && <Empty icon={<File size={22} />} title="No preview for this file type">{bytes(e.size)} · open it in its application, or download it.</Empty>}
      </div>
    </Modal>
  )
}
