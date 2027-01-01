import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { PROJECTS, RULES, formatINR, type Page } from '../data';
import { clock, minutesLeft, useStore } from '../store';
import { appById } from './Cards';
import { Icon, Sim } from './ui';

const NAV: [string, Page][] = [['Home', 'home'], ['Projects', 'projects'], ['Cloud Drive', 'drive'], ['Renders', 'renders']];

export function TopNav({ overHero }: { overHero: boolean }) {
  const { s, go, openDialog } = useStore();
  // Ctrl+K or / opens search from anywhere (not while typing in a field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest?.('input, textarea, [contenteditable]');
      if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) { e.preventDefault(); openDialog({ kind: 'search' }); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openDialog]);
  const current = s.page === 'project' ? 'projects' : s.page;

  // One red underline that glides to the current tab, instead of each tab drawing its own.
  const linksRef = useRef<HTMLElement>(null);
  const [ink, setInk] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const el = linksRef.current?.querySelector<HTMLElement>('.nav-link[aria-current="page"]');
      setInk(el ? { x: el.offsetLeft, w: el.offsetWidth } : null);
    };
    measure();
    document.fonts?.ready.then(measure);
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [current]);

  return (
    <header className={'nav ' + (overHero ? 'over' : 'solid')}>
      <button className="logo" onClick={() => go('home')} aria-label="Crean home">crean<i /></button>
      <nav className="nav-links" aria-label="Main" ref={linksRef}>
        {NAV.map(([label, page]) => (
          <button key={page} className="nav-link" data-label={label} aria-current={current === page ? 'page' : undefined} onClick={() => go(page)}>{label}</button>
        ))}
        <span className="nav-ink" aria-hidden="true" style={ink ? { transform: `translateX(${ink.x}px)`, width: ink.w, opacity: 1 } : { opacity: 0 }} />
      </nav>
      <span className="spacer" />
      <button className="icon-btn" aria-label="Search (Ctrl+K)" title="Search (Ctrl+K)" onClick={() => openDialog({ kind: 'search' })}><Icon name="search" /></button>
      <button className={'credits-pill' + (s.page === 'billing' ? ' active' : '')} onClick={() => go('billing')} aria-label={`Credits ${formatINR(s.balance)}, open billing`}>{formatINR(s.balance)}</button>
      <button className="icon-btn" aria-label="Notifications"><Icon name="bell" /></button>
      <button className={'avatar' + (s.page === 'settings' ? ' active' : '')} onClick={() => go('settings')} aria-label="Account and settings">M</button>
    </header>
  );
}

export function SessionBar() {
  const { s, stop, openDialog } = useStore();
  if (!s.session) return null;
  const left = minutesLeft(s);
  const low = s.toggles.warn && left <= RULES.minCreditMinutes;
  const app = appById(s.session.appId);
  const projName = PROJECTS.find((p) => p.id === s.session?.projectId)?.name;
  const proj = projName ? ' · ' + projName : '';
  return (
    <div className="session-bar" role="status" aria-label="Running session">
      <span className="dot" />
      <span style={{ fontSize: 14, fontWeight: 600 }}>{app.name}{proj}</span>
      <span className="mono">{clock(s.session.seconds)} · {formatINR(Math.round(s.session.cost * 100) / 100)} · ₹{app.rate}/h</span>
      <Sim />
      {low && <span className="low-credit">{left} min of credit left</span>}
      <span className="spacer" />
      {low && <button className="btn btn-ghost" onClick={() => openDialog({ kind: 'credits' })}>Add credits</button>}
      <button className="btn btn-primary">Show window</button>
      <button className="btn btn-ghost" onClick={stop}>Stop</button>
    </div>
  );
}

export function PageHead({ kicker, title, sub, actions }: { kicker: string; title: string; sub: string; actions?: ReactNode }) {
  return (
    <section className="page-head">
      <div>
        <span className="kicker">{kicker}</span>
        <h1>{title}</h1>
        <p>{sub}</p>
      </div>
      <span className="spacer" />
      {actions}
    </section>
  );
}
