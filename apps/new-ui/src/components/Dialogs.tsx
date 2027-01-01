import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ARTS, DRIVE_FILES, DRIVE_FOLDERS, PROJECTS, RECENT_FILES, RENDERS, RULES, formatINR, hm, minutesOf, projectName } from '../data';
import { useStore, type StopReason } from '../store';
import { appById } from './Cards';
import { Icon, Sim } from './ui';

function Modal({ label, small, children }: { label: string; small?: boolean; children: ReactNode }) {
  const { closeDialog } = useStore();
  const box = useRef<HTMLDivElement>(null);
  // Move keyboard focus into the dialog, keep Tab inside it, give focus back on close.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const focusables = () => [...(box.current?.querySelectorAll<HTMLElement>('button, [href], input, [tabindex]:not([tabindex="-1"])') ?? [])];
    (focusables().find((el) => el.classList.contains('btn-primary')) ?? focusables()[0])?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDialog();
      if (e.key !== 'Tab') return;
      const list = focusables();
      if (!list.length) return;
      const first = list[0], last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); before?.focus?.(); };
  }, [closeDialog]);
  return (
    <div className="dim" onClick={closeDialog}>
      <div ref={box} className={'dialog' + (small ? ' small' : '')} role="dialog" aria-modal="true" aria-label={label} onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}

function Head({ kicker, title }: { kicker: string; title: string }) {
  const { closeDialog } = useStore();
  return (
    <div className="dialog-head">
      <div><span className="kicker">{kicker}</span><h2>{title}</h2></div>
      <span className="spacer" />
      <button className="icon-btn" aria-label="Close" onClick={closeDialog}><Icon name="close" size={16} /></button>
    </div>
  );
}

const AMOUNTS = [200, 500, 1000, 2000];
const METHODS = ['UPI', 'Card', 'Net banking'];

/** Add credits. Payments are not wired up: the flow never shows a fake success. */
function AddCredits() {
  const { s, closeDialog } = useStore();
  const [amt, setAmt] = useState(1);
  const [method, setMethod] = useState(0);
  const [step, setStep] = useState<'pick' | 'sim'>('pick');
  return (
    <Modal label="Add credits">
      <Head kicker="Wallet" title="Add credits" />
      {step === 'pick' ? (
        <>
          <div className="amounts">
            {AMOUNTS.map((v, i) => (
              <button key={v} className="amount" aria-pressed={amt === i} onClick={() => setAmt(i)}>
                <strong>{formatINR(v)}</strong><span>≈ {hm(minutesOf(v, 60))} of Blender</span>
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span className="label">Pay with</span>
            <div style={{ display: 'flex', gap: 10 }}>
              {METHODS.map((m, i) => <button key={m} className="filter" aria-pressed={method === i} onClick={() => setMethod(i)}>{m}</button>)}
            </div>
          </div>
          <div className="notice"><Sim />Payments are not connected yet. Nothing will be charged.</div>
          <div className="dialog-foot">
            <span style={{ fontSize: 14, color: 'var(--muted)' }}>New balance after payment: <strong style={{ color: 'var(--text)' }}>{formatINR(s.balance + AMOUNTS[amt])}</strong></span>
            <span className="spacer" />
            <button className="btn btn-ghost" onClick={closeDialog}>Cancel</button>
            <button className="btn btn-primary" onClick={() => setStep('sim')}>Pay {formatINR(AMOUNTS[amt])}</button>
          </div>
        </>
      ) : (
        <>
          <div className="sim-box">
            <Sim />
            <strong style={{ fontSize: 18 }}>This is where the payment window opens.</strong>
            <span style={{ fontSize: 14, lineHeight: 1.55, color: 'var(--soft)' }}>
              In the real app, credits are added only after the payment provider confirms the payment. No credits were added and your balance is still {formatINR(s.balance)}.
            </span>
          </div>
          <div className="dialog-foot"><span className="spacer" /><button className="btn btn-ghost" onClick={() => setStep('pick')}>Back</button><button className="btn btn-primary" onClick={closeDialog}>Done</button></div>
        </>
      )}
    </Modal>
  );
}

const SOURCES = ['Use a render', 'Upload image', 'Grab a frame', 'Crean pattern'];

function Cover({ projectId }: { projectId: string }) {
  const { s, closeDialog, setCover } = useStore();
  const p = PROJECTS.find((x) => x.id === projectId)!;
  const [pick, setPick] = useState(s.covers[projectId] ?? 1);
  const [source, setSource] = useState(0);
  const [showTitle, setShowTitle] = useState(true);
  return (
    <Modal label="Project cover">
      <Head kicker="Project cover" title={p.name} />
      <div className="cover-grid">
        <div className="cover-preview" style={{ background: ARTS[pick] }}>
          <div className="scrim" style={{ position: 'absolute', inset: 0, background: 'linear-gradient(200deg, rgba(0,0,0,0) 38%, rgba(0,0,0,.72))' }} />
          {showTitle && <span>{p.name}</span>}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {SOURCES.map((l, i) => <button key={l} className="filter" aria-pressed={source === i} onClick={() => setSource(i)}>{l}</button>)}
          </div>
          {source === 1 ? (
            <div className="sim-box" style={{ alignItems: 'center', textAlign: 'center' }}>Drop an image here or browse<span className="mono">PNG or JPG · 1920×1080 or larger · max 10 MB</span></div>
          ) : (
            <div className="thumbs">
              {ARTS.map((a, k) => <button key={k} className="thumb" style={{ background: a }} aria-label={`Cover option ${k + 1}`} aria-pressed={pick === k} onClick={() => setPick(k)} />)}
            </div>
          )}
          <button className="toggle-line" onClick={() => setShowTitle(!showTitle)}>
            <span className="switch" role="switch" aria-checked={showTitle} aria-hidden="true" />Show project title on the cover
          </button>
        </div>
      </div>
      <div className="dialog-foot">
        <button className="danger-link" onClick={() => setCover(projectId, null)}>Remove cover</button>
        <span className="spacer" />
        <button className="btn btn-ghost" onClick={closeDialog}>Cancel</button>
        <button className="btn btn-primary" onClick={() => setCover(projectId, pick)}>Save cover</button>
      </div>
    </Modal>
  );
}

/** One app at a time: ask before stopping the running app. */
function SwitchApp({ appId, projectId }: { appId: string; projectId: string | null }) {
  const { s, closeDialog, forceStart } = useStore();
  const next = appById(appId);
  const running = appById(s.session!.appId);
  return (
    <Modal label="Switch app" small>
      <Head kicker="One app at a time" title={`Stop ${running.name} and launch ${next.name}?`} />
      <p style={{ margin: 0, fontSize: 15, lineHeight: 1.55, color: 'var(--text-2)' }}>
        {running.name} is still running. Save your work in it first: Crean closes its window and stops billing before {next.name} starts.
      </p>
      <div className="dialog-foot"><span className="spacer" /><button className="btn btn-ghost" onClick={closeDialog}>Keep {running.name}</button><button className="btn btn-primary" onClick={() => forceStart(appId, projectId)}>Stop and launch</button></div>
    </Modal>
  );
}

function LowCredit({ appId }: { appId: string }) {
  const { s, closeDialog, openDialog } = useStore();
  const app = appById(appId);
  const need = ((app.rate ?? 0) * RULES.minCreditMinutes) / 60;
  return (
    <Modal label="Not enough credit" small>
      <Head kicker="Credits" title="Not enough credit to open" />
      <p style={{ margin: 0, fontSize: 15, lineHeight: 1.55, color: 'var(--text-2)' }}>
        {app.name} needs at least {RULES.minCreditMinutes} minutes of credit ({formatINR(need)}). You have {formatINR(s.balance)}.
      </p>
      <div className="dialog-foot"><span className="spacer" /><button className="btn btn-ghost" onClick={closeDialog}>Cancel</button><button className="btn btn-primary" onClick={() => openDialog({ kind: 'credits' })}>Add credits</button></div>
    </Modal>
  );
}

const STOP_TEXT: Record<StopReason, string> = {
  credit: 'Your credits reached ₹0.',
  idle: `Nothing happened for ${RULES.idleStopMinutes} minutes.`,
  limit: `You reached your ${formatINR(RULES.monthlyLimit)} monthly spending limit.`,
  offline: `This PC was offline for ${RULES.offlineStopMinutes} minutes.`
};

/** Shown after a session stops on its own, so the user knows why and what it cost. */
function Stopped({ appId, reason, cost }: { appId: string; reason: StopReason; cost: number }) {
  const { closeDialog, openDialog, launch } = useStore();
  const app = appById(appId);
  return (
    <Modal label="Session stopped" small>
      <Head kicker="Session stopped" title={`${app.name} was stopped`} />
      <p style={{ margin: 0, fontSize: 15, lineHeight: 1.55, color: 'var(--text-2)' }}>
        {STOP_TEXT[reason]} Crean closed {app.name} and stopped billing. This session cost {formatINR(Math.round(cost * 100) / 100)}. Your files are saved on D:.
      </p>
      <div className="dialog-foot">
        <span className="spacer" />
        <button className="btn btn-ghost" onClick={closeDialog}>Close</button>
        {reason === 'credit' || reason === 'limit'
          ? <button className="btn btn-primary" onClick={() => openDialog({ kind: 'credits' })}>Add credits</button>
          : <button className="btn btn-primary" onClick={() => launch(appId)}>Open {app.name} again</button>}
      </div>
    </Modal>
  );
}

type Hit = { kind: 'Project' | 'Project file' | 'Cloud Drive' | 'Render'; title: string; sub: string; text: string; open: () => void };

/**
 * Search across projects, their files and versions, renders and every file on the Cloud Drive (D:).
 * shortcut: searches the mock data; the services layer (step 2) will search the real drive and projects.
 */
function Search() {
  const { go, openProject, dispatch, closeDialog } = useStore();
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const index: Hit[] = [];
  for (const p of PROJECTS) {
    index.push({ kind: 'Project', title: p.name, sub: `${p.app} · opened ${p.ago}`, text: `${p.desc} ${p.appVersion}`, open: () => openProject(p.id) });
    index.push({ kind: 'Project file', title: p.mainFile, sub: `D:\\Projects\\${p.name}`, text: p.name, open: () => { openProject(p.id); dispatch({ type: 'tab', tab: 'Files' }); } });
    for (const [v, note, when] of p.versions) {
      index.push({ kind: 'Project file', title: `${p.name} ${v}`, sub: `Version · ${note} · ${when}`, text: note, open: () => { openProject(p.id); dispatch({ type: 'tab', tab: 'Versions' }); } });
    }
  }
  for (const f of DRIVE_FILES) {
    const folder = DRIVE_FOLDERS.findIndex((d) => d.name === f.in);
    index.push({ kind: 'Cloud Drive', title: f.name, sub: `D:\\${f.in} · ${f.size} · ${f.modified}`, text: f.type, open: () => { go('drive'); dispatch({ type: 'driveFolder', index: Math.max(0, folder) }); } });
  }
  for (const f of RECENT_FILES) {
    if (!index.some((h) => h.title === f.name)) index.push({ kind: 'Cloud Drive', title: f.name, sub: `D: · recent · ${f.size}`, text: f.ext, open: () => go('drive') });
  }
  for (const r of RENDERS) {
    index.push({ kind: 'Render', title: r.name, sub: `${projectName(r.projectId)} · ${r.status} · ${r.frames} frames`, text: '', open: () => go('renders') });
  }

  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const score = (h: Hit) => {
    const title = h.title.toLowerCase(), all = `${title} ${h.sub} ${h.text} ${h.kind}`.toLowerCase();
    if (!words.every((w) => all.includes(w))) return -1;
    return words.reduce((n, w) => n + (title.startsWith(w) ? 3 : title.includes(w) ? 2 : 1), 0);
  };
  const hits = words.length
    ? index.map((h) => [h, score(h)] as const).filter(([, n]) => n >= 0).sort((a, b) => b[1] - a[1]).map(([h]) => h).slice(0, 12)
    : index.filter((h) => h.kind === 'Project').slice(0, 5);
  const pick = (h: Hit | undefined) => { if (!h) return; closeDialog(); h.open(); };

  // The highlight is one element that slides to the active row, so moving down glides instead of jumping.
  const listRef = useRef<HTMLDivElement>(null);
  const byKeyboard = useRef(false);
  const [mark, setMark] = useState<{ y: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const row = listRef.current?.querySelectorAll<HTMLElement>('.search-hit')[active];
    setMark(row ? { y: row.offsetTop, h: row.offsetHeight } : null);
    if (row && byKeyboard.current) row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    byKeyboard.current = false;
  }, [active, q, hits.length]);

  return (
    <Modal label="Search">
      <div className="search-box">
        <Icon name="search" size={18} />
        <input
          className="search-input" type="search" value={q} placeholder="Search projects, files and your Cloud Drive"
          aria-label="Search projects, files and your Cloud Drive" aria-controls="search-results"
          onChange={(e) => { setQ(e.target.value); setActive(0); }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); byKeyboard.current = true; setActive((a) => Math.min(a + 1, hits.length - 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); byKeyboard.current = true; setActive((a) => Math.max(a - 1, 0)); }
            if (e.key === 'Enter') { e.preventDefault(); pick(hits[active]); }
          }}
        />
        <span className="mono search-key">Esc</span>
      </div>
      <div id="search-results" ref={listRef} className="search-results" role="listbox" aria-label="Results">
        {mark && <span className="search-mark" aria-hidden="true" style={{ transform: `translateY(${mark.y}px)`, height: mark.h }} />}
        {!words.length && <span className="label">Recent projects</span>}
        {hits.map((h, k) => (
          <button key={h.kind + h.title + h.sub} role="option" aria-selected={k === active} className="search-hit" onMouseEnter={() => setActive(k)} onClick={() => pick(h)}>
            <span className="search-kind mono">{h.kind}</span>
            <span className="search-main"><strong>{h.title}</strong><span>{h.sub}</span></span>
          </button>
        ))}
        {words.length > 0 && hits.length === 0 && (
          <p className="search-empty">Nothing found for “{q}”. Search looks at project names, project files, renders and your Cloud Drive.</p>
        )}
      </div>
    </Modal>
  );
}

export function Dialogs() {
  const { s } = useStore();
  const d = s.dialog;
  if (!d) return null;
  if (d.kind === 'credits') return <AddCredits />;
  if (d.kind === 'cover') return <Cover projectId={d.projectId} />;
  if (d.kind === 'switch') return <SwitchApp appId={d.appId} projectId={d.projectId} />;
  if (d.kind === 'stopped') return <Stopped appId={d.appId} reason={d.reason} cost={d.cost} />;
  if (d.kind === 'search') return <Search />;
  return <LowCredit appId={d.appId} />;
}
