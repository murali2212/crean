import { Ban, Clock, Info, Plus, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { api, ApiError, explain, type Render } from '../api'
import { useStore } from '../store'
import { ago, Bar, Chip, dateTime, Dialog, EmptyState, hashPath, parentOf, renderError, rupees, type Tone } from '../ui'

const TONE: Record<Render['state'], Tone> = { queued: 'neutral', preparing: 'warn', rendering: 'live', completed: 'ok', failed: 'bad', cancelled: 'neutral' }
const LABEL: Record<Render['state'], string> = { queued: 'Queued', preparing: 'Preparing', rendering: 'Rendering', completed: 'Completed', failed: 'Failed', cancelled: 'Cancelled' }
const isActive = (r: Render) => r.state === 'queued' || r.state === 'preparing' || r.state === 'rendering'

export function NewRender({ projectId, onClose }: { projectId?: string; onClose: () => void }) {
  const { s, refresh, toast, addCredits } = useStore()
  const candidates = s.projects.filter((p) => p.app_id === 'blender')
  const [project, setProject] = useState(projectId ?? candidates[0]?.id ?? '')
  const [name, setName] = useState('')
  const [start, setStart] = useState('1')
  const [end, setEnd] = useState('240')
  const frames = Number(end) - Number(start) + 1
  const perFrame = s.render_paise_per_frame
  const estimate = frames * perFrame
  const framesOk = start !== '' && end !== '' && Number.isInteger(frames) && frames >= 1 && frames <= 10000
  const short = framesOk && estimate > s.me.balance_paise
  const valid = project && name.trim() && framesOk && !short

  async function submit() {
    try {
      await api('/renders', { project_id: project, name: name.trim(), frame_start: Number(start), frame_end: Number(end) })
      await refresh()
      toast(`"${name.trim()}" added to the render queue.`)
      onClose()
    } catch (e) {
      toast(e instanceof ApiError && e.message === 'insufficient_credits' ? `This render needs ${rupees(Number(e.body?.need_paise))} in credits.` : explain(e), 'bad')
    }
  }

  return (
    <Dialog title="New render" onClose={onClose}
      footer={<><button onClick={onClose}>Cancel</button>{short ? <button className="primary" onClick={() => { onClose(); addCredits() }}>Add credits</button> : <button className="primary" disabled={!valid} onClick={submit}>Start render</button>}</>}>
      {candidates.length === 0 ? (
        <EmptyState title="Create a Blender project first">Background rendering works on Blender projects.</EmptyState>
      ) : (
        <>
          <label className="field">Project
            <select value={project} onChange={(e) => setProject(e.target.value)} style={{ width: '100%' }}>
              {candidates.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className="field">Render name
            <input className="text" value={name} placeholder="e.g. Hero shot 4K master" onChange={(e) => setName(e.target.value)} />
          </label>
          <div className="pair">
            <label className="field">First frame<input className="text num" inputMode="numeric" value={start} onChange={(e) => setStart(e.target.value.replace(/[^\d]/g, ''))} /></label>
            <label className="field">Last frame<input className="text num" inputMode="numeric" value={end} onChange={(e) => setEnd(e.target.value.replace(/[^\d]/g, ''))} /></label>
          </div>
          {framesOk ? (
            <div className={`estimate${short ? ' bad' : ''}`}>
              <div className="row" style={{ justifyContent: 'space-between' }}><span className="label" style={{ color: 'inherit' }}>Estimate</span><span className="num">{frames} × {rupees(perFrame)}</span></div>
              <strong>{rupees(estimate)}</strong>
              {short
                ? <small style={{ color: 'inherit' }}>Not covered: your balance is {rupees(s.me.balance_paise)}. Add {rupees(estimate - s.me.balance_paise)} or render fewer frames.</small>
                : <small>Charged per finished frame. Cancel any time and you pay only for frames already done.</small>}
            </div>
          ) : <p className="error">The range must cover 1 to 10,000 frames.</p>}
          {s.me.test_mode && <p className="hint">Simulated: frames are counted and charged in test credits, but nothing is written to the output folder.</p>}
        </>
      )}
    </Dialog>
  )
}

export function RenderTable({ renders, showProject = true }: { renders: Render[]; showProject?: boolean }) {
  const { s, go, refresh, toast, project, app, confirm, addCredits } = useStore()
  const [detail, setDetail] = useState<string | null>(null)
  const perFrame = s.render_paise_per_frame
  async function cancel(r: Render) {
    const ok = await confirm({
      title: `Cancel "${r.name}"?`,
      body: r.frames_done
        ? `${r.frames_done} finished ${r.frames_done === 1 ? 'frame stays' : 'frames stay'} in Exports and you're charged ${rupees(r.frames_done * perFrame)} for them. You can retry later from frame ${r.frames_done + 1}.`
        : 'Nothing has rendered yet, so nothing is charged.',
      action: 'Cancel render',
      cancel: 'Keep rendering',
      danger: true,
    })
    if (ok) await act(r, 'cancel')
  }
  async function act(r: Render, what: 'cancel' | 'retry') {
    try {
      await api(`/renders/${r.id}/${what}`, {})
      await refresh()
      if (what === 'retry') toast(`"${r.name}" is back in the queue. Finished frames are kept.`)
    } catch (e) {
      if (e instanceof ApiError && e.message === 'insufficient_credits') {
        toast(`Retrying needs ${rupees(Number(e.body?.need_paise))} for the remaining frames.`, 'bad', { label: 'Add credits', run: () => addCredits() })
      } else toast(explain(e), 'bad')
    }
  }
  const shown = s.renders.find((r) => r.id === detail)

  return (
    <>
      <div className="card glass table renders-table">
        <div className="table-scroll">
          <div className="tr th"><span>Render</span><span>Progress</span><span>Status</span><span>Cost</span><span>Started</span><span /></div>
          {renders.map((r) => (
            <div className="tr" key={r.id}>
              <span><strong>{r.name}</strong><small>{showProject ? `${project(r.project_id)?.name ?? 'Deleted project'} · ` : ''}{app('blender')?.name} {app('blender')?.version}</small></span>
              <span>
                <Bar value={r.frames_done / r.frames_total} striped={r.state === 'rendering'} tone={r.state === 'failed' ? 'bad' : r.state === 'completed' ? 'ink' : undefined} label={`${r.name} progress`} />
                <small className="num">{r.frames_done} / {r.frames_total} frames</small>
              </span>
              <span><Chip tone={TONE[r.state]}>{LABEL[r.state]}</Chip></span>
              <span className="money"><span>{rupees(r.charged_paise)}</span><small>of {rupees(r.est_paise)}</small></span>
              <span><small className="num">{r.started_at ? ago(r.started_at) : 'Not yet'}</small></span>
              <span className="row-actions">
                {isActive(r) && <button className="icon small plain" title="Cancel" aria-label={`Cancel ${r.name}`} onClick={() => cancel(r)}><Ban size={17} /></button>}
                {(r.state === 'failed' || r.state === 'cancelled') && <button className="icon small plain" title="Retry" aria-label={`Retry ${r.name}`} onClick={() => act(r, 'retry')}><RotateCcw size={17} /></button>}
                <button className="icon small plain" title="Details" aria-label={`Details for ${r.name}`} onClick={() => setDetail(r.id)}><Info size={17} /></button>
              </span>
            </div>
          ))}
        </div>
      </div>
      {shown && (
        <Dialog title={<>{shown.name}</>} onClose={() => setDetail(null)}
          footer={<>
            <button onClick={() => { setDetail(null); go(`drive/${hashPath(parentOf(shown.output))}`) }}>Open output folder</button>
            {(shown.state === 'failed' || shown.state === 'cancelled') && <button className="primary" onClick={() => { setDetail(null); act(shown, 'retry') }}>Retry</button>}
          </>}>
          <div style={{ marginBottom: 14 }}><Chip tone={TONE[shown.state]}>{LABEL[shown.state]}</Chip></div>
          {shown.error && <div className="reason"><strong>Why it failed:</strong> {renderError(shown.error)}. Retry keeps the {shown.frames_done} finished {shown.frames_done === 1 ? 'frame' : 'frames'} and renders the rest.</div>}
          <dl className="facts">
            <dt>Project</dt><dd>{project(shown.project_id)?.name ?? 'Deleted project'}</dd>
            <dt>Application</dt><dd>{app('blender')?.name} {app('blender')?.version}</dd>
            <dt>Frames</dt><dd className="num">{shown.frames_done} of {shown.frames_total}</dd>
            <dt>Cost</dt><dd className="num">{rupees(shown.charged_paise)} of {rupees(shown.est_paise)}</dd>
            <dt>Queued</dt><dd className="num">{dateTime(shown.created_at)}</dd>
            {shown.started_at && <><dt>Started</dt><dd className="num">{dateTime(shown.started_at)}</dd></>}
            {shown.ended_at && <><dt>Ended</dt><dd className="num">{dateTime(shown.ended_at)}</dd></>}
            <dt>Output</dt><dd className="num">{shown.output.replace(/^Projects\//, '').replace(/\//g, ' / ')}</dd>
          </dl>
          {s.me.test_mode && <p className="hint">Simulated render: the output folder stays empty in this build.</p>}
        </Dialog>
      )}
    </>
  )
}

export function Renders() {
  const { s } = useStore()
  const [creating, setCreating] = useState(false)
  const active = s.renders.filter(isActive)
  const history = s.renders.filter((r) => !isActive(r))
  return (
    <>
      <div className="section-head" style={{ marginTop: 0 }}>
        <p className="lead" style={{ margin: 0 }}>Renders run on their own cloud machines, separate from any app you have open. Keep working, or close Crean; they carry on.</p>
        <button className="primary" onClick={() => setCreating(true)}><Plus size={18} /> New render</button>
      </div>
      {!s.me.test_mode && <div className="banner warn"><span>Render machines are not built yet. Jobs wait in the queue until they are.</span></div>}
      <div className="section-head"><h2>In progress</h2>{active.length > 0 && <span className="label">{active.length} {active.length === 1 ? 'job' : 'jobs'}</span>}</div>
      {active.length ? <RenderTable renders={active} /> : (
        <div className="card glass"><EmptyState title="Nothing rendering" action={<button className="primary" onClick={() => setCreating(true)}>New render</button>}>Start a render and it will run here while you keep working.</EmptyState></div>
      )}
      <div className="section-head"><h2>History</h2></div>
      {history.length ? <RenderTable renders={history} /> : (
        <div className="card glass"><EmptyState icon={<Clock size={24} />} title="No finished renders yet">Completed, failed and cancelled renders are kept here.</EmptyState></div>
      )}
      {creating && <NewRender onClose={() => setCreating(false)} />}
    </>
  )
}
