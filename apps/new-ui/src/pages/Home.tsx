import { useEffect, useRef, useState } from 'react';
import { APPS, ARTS, HERO_ART, PROJECTS, RECENT_FILES, RENDERS, appIdOf, type Project } from '../data';
import { clock, useStore } from '../store';
import { AppPoster, CoverCard, FileCard, RenderCard, Row, appById } from '../components/Cards';
import { Icon, Sim } from '../components/ui';
import { Preview } from '../components/Preview';

const SLIDES = PROJECTS.slice(0, 4); // most recent projects, newest first
const SLIDE_MS = 5000;

export default function Home() {
  const { s, go, openProject, launch } = useStore();
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const fill = useRef<HTMLSpanElement>(null);
  const p = SLIDES[i];
  const appId = appIdOf(p.app);
  const running = s.session?.appId === appId;
  const runningApp = s.session ? appById(s.session.appId) : null;

  // Streaming-style banner: the active dot fills from one end to the other, then the
  // next project slides in, looping forever. Driven by JS (not a CSS animation) so it
  // keeps running when Windows animation effects are off (the crossfade is kept too, see styles.css).
  // Pauses while keyboard focus is inside the banner or the window is hidden.
  useEffect(() => {
    let elapsed = 0;
    let last = performance.now();
    let raf = 0;
    const step = (now: number) => {
      if (!paused && !document.hidden) elapsed += now - last;
      last = now;
      if (fill.current) fill.current.style.width = Math.min(100, (elapsed / SLIDE_MS) * 100) + '%';
      if (elapsed >= SLIDE_MS) { setI((n) => (n + 1) % SLIDES.length); return; }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [i, paused]);

  const artOf = (x: Project, k: number) => (k === 0 || s.covers[x.id] == null ? HERO_ART : ARTS[s.covers[x.id]!]);

  return (
    <>
      <section
        className="hero"
        aria-roledescription="carousel"
        aria-label="Recent projects"
        style={{ minHeight: 'calc(var(--nav-h) + 565px)' }} // tall enough for a two-line title, so the rows below don't jump between slides
        onFocus={(e) => { if ((e.target as HTMLElement).matches(":focus-visible")) setPaused(true); }}
        onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setPaused(false); }}
      >
        {SLIDES.map((x, k) => (
          <div key={x.id} className={'hero-art slide' + (k === i ? ' on' : '')} style={{ background: artOf(x, k) }} aria-hidden="true">
            {x.preview && <Preview preview={x.preview} playing={k === i} />}
          </div>
        ))}
        {!p.preview && <div className="hero-glow" />}
        <div className="hero-shade" />
        <div className="hero-fade" />
        <div className="hero-text" key={p.id} style={{ paddingBottom: 112, width: 620 }} aria-live={paused ? 'polite' : 'off'}>
          <span className="kicker">{i === 0 ? 'Continue working' : 'Recent project'}</span>
          {p.preview && <span className="preview-label"><span className="dot" />{p.preview.label}<Sim /></span>}
          <h1 className="hero-title home">{p.name}</h1>
          <div className="facts"><span className="tag">{p.appVersion}</span><span>{p.size}</span><span>·</span><span>Opened {p.ago}</span><span>·</span><span>₹{p.rate}/h</span></div>
          <p className="hero-desc">{p.desc}</p>
          <div className="hero-actions">
            <button className="btn btn-primary btn-lg btn-flow" onClick={() => launch(appId, p.id)}><span className="btn-ico"><Icon name="play" size={14} /></span>{running ? `Show ${p.app} window` : `Open in ${p.app}`}</button>
            <button className="btn btn-grey btn-lg btn-flow" onClick={() => openProject(p.id)}><span className="btn-ico"><Icon name="info" size={16} /></span>Details</button>
          </div>
        </div>
        {s.session && runningApp && <span className="live-badge"><span className="dot" />{runningApp.name} running · {clock(s.session.seconds)}</span>}
        <div className="hero-arrows">
          <button className="icon-btn hero-arrow" aria-label="Previous project" title="Previous" onClick={() => setI((n) => (n - 1 + SLIDES.length) % SLIDES.length)}><Icon name="back" size={18} /></button>
          <button className="icon-btn hero-arrow" aria-label="Next project" title="Next" onClick={() => setI((n) => (n + 1) % SLIDES.length)}><Icon name="next" size={18} /></button>
        </div>
        <div className="pips" role="group" aria-label="Choose project">
          {SLIDES.map((x, k) => (
            <button key={x.id} className="pip" aria-label={`Show ${x.name}`} aria-current={k === i ? 'true' : undefined} onClick={() => setI(k)}>{k === i && <span ref={fill} className="pip-fill" />}</button>
          ))}
        </div>
      </section>

      <div className="rows">
        <Row title="Continue working" onSeeAll={() => go('projects')}>
          {PROJECTS.map((x) => <CoverCard key={x.id} p={x} />)}
        </Row>
        <Row title="Your apps">
          {APPS.map((a) => <AppPoster key={a.id} app={a} />)}
        </Row>
        <Row title="Renders" onSeeAll={() => go('renders')}>
          {RENDERS.map((r) => <RenderCard key={r.id} r={r} />)}
        </Row>
        <Row title="Recent files" onSeeAll={() => go('drive')}>
          {RECENT_FILES.map((f, i) => <FileCard key={f.name} f={f} hot={i % 3 === 0} />)}
        </Row>
      </div>
    </>
  );
}
