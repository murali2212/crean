import { Billing, Drive, Settings } from './pages/Account'
import { Applications } from './pages/Home'
import { Network, Overview, Resources } from './pages/Machine'
import { AppWindow, Overlay, TrayPanel } from './pages/Panels'
import { ProjectDetail, Projects } from './pages/Projects'
import { Renders } from './pages/Renders'
import { Shell } from './Shell'
import { useStore } from './store'

export function App() {
  const { route } = useStore()
  // Small windows the background service opens. None of them ever hosts an app.
  if (route[0] === 'tray') return <TrayPanel />
  if (route[0] === 'overlay') return <Overlay />
  if (route[0] === 'appwindow') return <AppWindow />
  return (
    <Shell>
      {route[0] === 'projects' && route[1] && route[1] !== 'new' ? <ProjectDetail id={route[1]} />
        : route[0] === 'projects' ? <Projects />
          : route[0] === 'applications' ? <Applications />
            : route[0] === 'storage' ? <Drive />
              : route[0] === 'renders' ? <Renders />
                : route[0] === 'resources' ? <Resources />
                  : route[0] === 'network' ? <Network />
                    : route[0] === 'billing' ? <Billing />
                      : route[0] === 'settings' ? <Settings />
                        : <Overview />}
    </Shell>
  )
}
