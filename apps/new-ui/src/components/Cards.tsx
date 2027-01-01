import type { ReactNode } from 'react';
import { Preview } from './Preview';
import { APPS, ARTS, EMPTY_ART, projectName, type CloudApp, type Project, type RenderJob } from '../data';
import { useStore } from '../store';
import { Icon } from './ui';

export function Row({ title, onSeeAll, children }: { title: string; onSeeAll?: () => void; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <div className="row-head">
        <h2 className="row-title">{title}</h2>
        {onSeeAll && <button className="link-btn" onClick={onSeeAll}>See all ›</button>}
      </div>
      <div className="row-cards">{children}</div>
    </section>
  );
}

/** Project cover card: art + project name written on the cover, like a poster. */
export function CoverCard({ p, w = 256, h = 144, showProgress = true }: { p: Project; w?: number | string; h?: number; showProgress?: boolean }) {
  const { s, openProject } = useStore();
  const cover = s.covers[p.id];
  const empty = cover == null;
  return (
    <div
      className={'card' + (empty ? ' empty' : '')}
      style={{ width: w, height: h }}
      role="button"
      tabIndex={0}
      aria-label={`${p.name}, ${p.app}, ${p.ago}`}
      onClick={() => openProject(p.id)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openProject(p.id); } }}
    >
      <div className="art" style={{ background: empty ? EMPTY_ART : ARTS[cover] }} />
      {p.preview && <div className="card-preview"><Preview preview={p.preview} playing /></div>}
      {!empty && <div className="scrim" />}
      <div className="cap">
        <strong className="cover-title" style={(typeof w === 'string' || w >= 300) && !empty ? { fontSize: 28 } : undefined}>{p.name}</strong>
        <span className="meta">{p.app} · {p.ago}</span>
      </div>
      {showProgress && <div className="track"><span style={{ width: p.progress + '%' }} /></div>}
    </div>
  );
}

/** App poster on Home. Available apps launch from here (one-app and credit rules apply); the rest say when. */
export function AppPoster({ app, w = 210, h = 280 }: { app: CloudApp; w?: number; h?: number }) {
  const { s, launch } = useStore();
  const running = s.session?.appId === app.id;
  const planned = app.status === 'Planned';
  const badge = running ? 'Running' : app.status;
  return (
    <div className={'card app-card' + (planned ? ' planned' : '')} style={{ width: w, height: h }} aria-label={`${app.name}, ${badge}`} role="group">
      <div className="art" style={{ background: app.art }} />
      <div className="scrim" />
      <span className="pill-badge">{badge}</span>
      <div className="cap">
        <strong style={{ fontSize: 20, fontWeight: 900, letterSpacing: '-0.02em', color: planned ? 'var(--grey-text)' : undefined }}>{app.name}</strong>
        <span className="meta">{app.rate ? `₹${app.rate}/h · billed per minute` : app.status}</span>
        {app.rate != null && (
          <button className={'btn btn-sm' + (running ? '' : ' btn-primary')} style={{ marginTop: 10, alignSelf: 'flex-start' }}
            onClick={() => { if (!running) launch(app.id); }} aria-label={running ? `Show ${app.name} window` : `Launch ${app.name}`}>
            {running ? 'Show window' : <><Icon name="play" size={12} />Launch</>}
          </button>
        )}
        {app.status === 'Coming soon' && <button className="btn btn-sm" style={{ marginTop: 10, alignSelf: 'flex-start' }}>Notify me</button>}
      </div>
    </div>
  );
}

export function RenderCard({ r }: { r: RenderJob }) {
  const { go } = useStore();
  return (
    <button className="card" style={{ width: 300, height: 124 }} onClick={() => go('renders')} aria-label={`${r.name}, ${r.status}`}>
      <div className="art" style={{ background: ARTS[r.art] }} />
      <div className="scrim" />
      <span className="pill-badge">{r.status}</span>
      <div className="cap"><strong style={{ fontSize: 15, fontWeight: 800 }}>{r.name}</strong><span className="meta mono">{projectName(r.projectId)} · {r.frames} frames</span></div>
      <div className="track"><span style={{ width: r.progress + '%' }} /></div>
    </button>
  );
}

export function FileCard({ f, hot }: { f: { ext: string; name: string; size: string }; hot: boolean }) {
  const { go } = useStore();
  return (
    <button className="card file-card" onClick={() => go('drive')} aria-label={f.name}>
      <span className={'ext' + (hot ? ' hot' : '')}>{f.ext}</span>
      <div className="cap"><span className="name">{f.name}</span><span className="mono" style={{ fontSize: 11.5 }}>{f.size}</span></div>
    </button>
  );
}

export const appById = (id: string) => APPS.find((a) => a.id === id)!;
