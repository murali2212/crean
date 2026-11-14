import { Billing, Drive, Settings } from './pages/Account'
import { Applications, Home } from './pages/Home'
import { ControlCenter } from './pages/Machine'
import { AppWindow, LaunchDialog, LaunchFlow, Overlay, TrayPanel } from './pages/Panels'
import { ProjectDetail, Projects } from './pages/Projects'
import { Renders } from './pages/Renders'
import { Shell } from './Shell'
import { useStore } from './store'

export function App() {
  const { route, launching } = useStore()
  // Separate windows the background service opens. None of them ever hosts an app.
  if (route[0] === 'tray') return <TrayPanel />
  if (route[0] === 'overlay') return <Overlay />
  if (route[0] === 'appwindow') return <AppWindow />
  if (route[0] === 'launch') return <LaunchFlow />
  if (route[0] === 'control') return <ControlCenter />
  return (
    <>
      <Shell>
        {route[0] === 'projects' && route[1] && route[1] !== 'new' ? <ProjectDetail id={route[1]} />
          : route[0] === 'projects' ? <Projects />
            : route[0] === 'apps' ? <Applications />
              : route[0] === 'drive' ? <Drive />
                : route[0] === 'renders' ? <Renders />
                  : route[0] === 'billing' ? <Billing />
                    : route[0] === 'settings' ? <Settings />
                      : <Home />}
      </Shell>
      {launching && <LaunchDialog />}
    </>
  )
}
