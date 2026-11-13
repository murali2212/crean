import { Ban, FolderKanban, Info, Layers, Plus, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { api, ApiError, explain, type Render } from '../api'
import { useStore } from '../store'
import { ago, Chip, dateTime, Empty, hashPath, Modal, parentOf, Progress, renderError, rupees } from '../ui'

const TONE = { queued: 'neutral', preparing: 'warn', rendering: 'live', completed: 'good', failed: 'bad', cancelled: 'neutral' } as const
const LABEL = { queued: 'Queued', preparing: 'Preparing', rendering: 'Rendering', completed: 'Completed', failed: 'Failed', cancelled: 'Cancelled' } as const
const isActive = (r: Render) => r.state === 'queued' || r.state === 'preparing' || r.state === 'rendering'

export function NewRender({ projectId, onClose }: { projectId?: string; onClose: () => void }) {
  const { s, refresh, toast, addCredits } = useStore()
  const candidates = s.projects.filter((p) => p.app_id === 'blender')
  const [project, setProject] = useState(projectId ?? candidates[0]?.id ?? '')
  const [name, setName] = useState('')
  const [start, setStart] = useState('1')
  const [end, setEnd] = useState('120')
  const frames = Number(end) - Number(start) + 1
  const estimate = frames * s.render_paise_per_frame
  const valid = project && name.trim() && Number.isInteger(frames) && frames >= 1 && frames <= 10000
  const short = valid && estimate > s.me.balance_paise

  async function submit() {
    try {
      await api('/renders', { project_id: project, name: name.trim(), frame_start: Number(start), frame_end: Number(end) })
      await refresh()
      toast(`Render "${name.trim()}" added to the queue.`)
      onClose()
    } catch (e) {
      if (e instanceof ApiError && e.message === 'insufficient_credits') {
        onClose()
        addCredits(`This render is estimated at ${rupees(Number(e.body?.need_paise))}. Your credits must cover the estimate before it is queued.`)
      } else toast(explain(e), 'bad')
    }
  }

  return (
    <Modal title="New render" onClose={onClose}
      footer={<><button onClick={onClose}>Cancel</button><button className="primary" disabled={!valid} onClick={submit}>Add to queue</button></>}>
      {candidates.length === 0 ? (
        <Empty icon={<FolderKanban size={20} />} title="Create a Blender project first">Background rendering works on Blender projects.</Empty>
      ) : (
        <>
          <label className="field">Project
            <select value={project} onChange={(e) => setProject(e.target.value)}>
              {candidates.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className="field">Render name
            <input className="text" value={name} placeholder="e.g. final_v1" onChange={(e) => setName(e.target.value)} />
          </label>
          <div className="pair">
            <label className="field">First frame<input className="text" inputMode="numeric" value={start} onChange={(e) => setStart(e.target.value.replace(/[^\d]/g, ''))} /></label>
            <label className="field">Last frame<input className="text" inputMode="numeric" value={end} onChange={(e) => setEnd(e.target.value.replace(/[^\d]/g, ''))} /></label>
          </div>
          {valid ? (
            <p className={`banner${short ? ' warn' : ''}`}>
              {frames} {frames === 1 ? 'frame' : 'frames'} × {rupees(s.render_paise_per_frame)} = <strong>{rupees(estimate)}</strong> estimated. You are charged per finished frame.
              {short && ` You have ${rupees(s.me.balance_paise)}.`}
            </p>
          ) : (
            <p className="hint">Enter a name and a range of 1 to 10,000 frames to see the cost.</p>
          )}
          {s.me.test_mode && <p className="hint">Test mode: the render is simulated. Frames are counted and charged in test credits, but nothing is written to the output folder.</p>}
        </>
      )}
    </Modal>
  )
}

export function RenderTable({ renders, showProject = true }: { renders: Render[]; showProject?: boolean }) {
  const { s, go, refresh, toast, project, app } = useStore()
  const [detail, setDetail] = useState<string | null>(null)
  const act = async (r: Render, what: 'cancel' | 'retry') => {
    try {
      await api(`/renders/${r.id}/${what}`, {})
      await refresh()
    } catch (e) {
      toast(e instanceof ApiError && e.message === 'insufficient_credits' ? `Retrying needs ${rupees(Number(e.body?.need_paise))} in credits for the remaining frames.` : explain(e), 'bad')
    }
  }
  const shown = s.renders.find((r) => r.id === detail)
  const shownProject = shown && project(shown.project_id)

  return (
    <>
      <div className="table renders">
        <div className="tr th">
          <span>Render</span><span>Progress</span><span>Status</span><span>Cost</span><span>Started</span><span />
        </div>
        {renders.map((r) => (
          <div className="tr" key={r.id}>
            <span>
              <strong>{r.name}</strong>
              <small>{showProject ? `${project(r.project_id)?.name ?? 'Deleted project'} · ` : ''}{app('blender')?.name}</small>
            </span>
            <span>
              <Progress value={r.frames_done / r.frames_total} tone={r.state === 'failed' ? 'bad' : undefined} />
              <small>{r.frames_done} of {r.frames_total} frames</small>
            </span>
            <span><Chip tone={TONE[r.state]}>{LABEL[r.state]}</Chip></span>
            <span>{rupees(r.charged_paise)}<small>of {rupees(r.est_paise)} est.</small></span>
            <span>{r.started_at ? ago(r.started_at) : '—'}</span>
            <span className="row-actions">
              {isActive(r) && <button className="icon" title="Cancel" aria-label={`Cancel ${r.name}`} onClick={() => act(r, 'cancel')}><Ban size={15} /></button>}
              {(r.state === 'failed' || r.state === 'cancelled') && <button className="icon" title="Retry" aria-label={`Retry ${r.name}`} onClick={() => act(r, 'retry')}><RotateCcw size={15} /></button>}
              <button className="icon" title="Details" aria-label={`Details for ${r.name}`} onClick={() => setDetail(r.id)}><Info size={15} /></button>
            </span>
          </div>
        ))}
      </div>
      {shown && (
        <Modal title={shown.name} onClose={() => setDetail(null)}
          footer={<button onClick={() => { setDetail(null); go(`drive/${hashPath(parentOf(shown.output))}`) }}>Open output folder</button>}>
          <dl className="facts">
            <dt>Status</dt><dd><Chip tone={TONE[shown.state]}>{LABEL[shown.state]}</Chip></dd>
            {shown.error && <><dt>Reason</dt><dd>{renderError(shown.error)}. Retry keeps the frames already done.</dd></>}
            <dt>Project</dt><dd>{shownProject?.name ?? 'Deleted project'}</dd>
            <dt>Application</dt><dd>{app('blender')?.name} {app('blender')?.version}</dd>
            <dt>Frames</dt><dd>{shown.frames_done} of {shown.frames_total}</dd>
            <dt>Cost</dt><dd>{rupees(shown.charged_paise)} charged · {rupees(shown.est_paise)} estimated</dd>
            <dt>Queued</dt><dd>{dateTime(shown.created_at)}</dd>
            {shown.started_at && <><dt>Started</dt><dd>{dateTime(shown.started_at)}</dd></>}
            {shown.ended_at && <><dt>Ended</dt><dd>{dateTime(shown.ended_at)}</dd></>}
            <dt>Output</dt><dd>{shown.output}</dd>
          </dl>
          {s.me.test_mode && <p className="hint">Test mode: this job is simulated, so the output folder stays empty.</p>}
        </Modal>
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
      <div className="split-head">
        <p className="lead">Background renders run on their own machines, separate from your editing session. You can close the app while they work.</p>
        <button className="primary" onClick={() => setCreating(true)}><Plus size={15} /> New render</button>
      </div>
      {!s.me.test_mode && <p className="banner warn">Render machines are not connected yet. Jobs wait in the queue until they are.</p>}
      <h4 className="label">In progress</h4>
      {active.length ? <RenderTable renders={active} /> : <Empty icon={<Layers size={20} />} title="Nothing rendering">Queue a render from a Blender project and follow it here.</Empty>}
      <h4 className="label">History</h4>
      {history.length ? <RenderTable renders={history} /> : <p className="hint">Finished, failed and cancelled jobs are kept here.</p>}
      {creating && <NewRender onClose={() => setCreating(false)} />}
    </>
  )
}
