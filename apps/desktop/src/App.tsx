import { Billing, Drive, Settings } from './pages/Account'
import { Applications } from './pages/Home'
import { Home } from './pages/HomeScreen'
import { PrivacyPolicy } from './pages/Privacy'
import { ControlCenter } from './pages/Machine'
import { AppWindow, LaunchDialog, LaunchFlow, Overlay, TrayPanel } from './pages/Panels'
import { ProjectDetail, Projects } from './pages/Projects'
import { Renders } from './pages/Renders'
import { Shell } from './Shell'
import { useStore } from './store'

export function App() {
  const { route, launching } = useStore()
  // Separate windows the background service opens. None of them ever hosts an app.
  // These windows are not rebuilt to the design files yet, so they keep the older styles.
  if (route[0] === 'tray') return <div className="legacy" style={{ height: '100%' }}><TrayPanel /></div>
  if (route[0] === 'overlay') return <div className="legacy" style={{ height: '100%' }}><Overlay /></div>
  if (route[0] === 'appwindow') return <div className="legacy" style={{ height: '100%' }}><AppWindow /></div>
  if (route[0] === 'launch') return <div className="legacy" style={{ height: '100%' }}><LaunchFlow /></div>
  if (route[0] === 'control') return <div className="legacy" style={{ height: '100%' }}><ControlCenter /></div>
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
                      : route[0] === 'privacy' ? <div style={{ padding: '4px 32px 40px' }}><PrivacyPolicy /></div>
                      : <Home />}
      </Shell>
      {launching && <div className="legacy"><LaunchDialog /></div>}
    </>
  )
}
