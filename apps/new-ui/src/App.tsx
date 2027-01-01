import { useEffect, useRef, useState } from 'react';
import { StoreProvider, useStore } from './store';
import { TopNav, SessionBar } from './components/Shell';
import { Dialogs } from './components/Dialogs';
import Home from './pages/Home';
import Projects from './pages/Projects';
import ProjectPage from './pages/ProjectPage';
import { Billing, CloudDrive, Renders, Settings } from './pages/Other';

function Screen() {
  const { s } = useStore();
  const scroller = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const hasHero = s.page === 'home' || s.page === 'project';

  // New page starts at the top; the nav turns solid once you scroll past the banner.
  useEffect(() => { scroller.current?.scrollTo({ top: 0 }); setScrolled(false); }, [s.page, s.projectId]);

  const page = {
    home: <Home />, projects: <Projects />, project: <ProjectPage />,
    drive: <CloudDrive />, renders: <Renders />, billing: <Billing />, settings: <Settings />
  }[s.page];

  return (
    <div className="scroll" ref={scroller} onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 120)}>
      <TopNav overHero={hasHero && !scrolled} />
      <main className="app" key={s.page + s.projectId}>{page}</main>
      <SessionBar />
      <Dialogs />
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <Screen />
    </StoreProvider>
  );
}
