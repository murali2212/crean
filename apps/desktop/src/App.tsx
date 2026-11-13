import { Billing, Drive, Settings } from './pages/Account'
import { Applications, Home } from './pages/Home'
import { ProjectDetail, Projects } from './pages/Projects'
import { Renders } from './pages/Renders'
import { Workspace } from './pages/Workspace'
import { Shell } from './Shell'
import { useStore } from './store'

export function App() {
  const { route } = useStore()
  // The workspace takes the whole window: no sidebar, like an application rather than a dashboard page.
  if (route[0] === 'workspace') return <Workspace />
  return (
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
  )
}
