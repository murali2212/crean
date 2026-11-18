import '@fontsource-variable/urbanist'
import '@fontsource-variable/jetbrains-mono'
import { Component, type ReactNode, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import brand from '../../../brand/brand.json'
import { App } from './App'
import { StoreProvider } from './store'
import './styles.css'
import './theme.css'

/** A crash in any screen shows a way back instead of a blank window. A cloud session keeps running meanwhile. */
class Safety extends Component<{ children: ReactNode }, { failed: boolean; message: string }> {
  state = { failed: false, message: '' }
  static getDerivedStateFromError(error: unknown) {
    return { failed: true, message: error instanceof Error ? `${error.name}: ${error.message}` : String(error) }
  }
  componentDidCatch(error: unknown) {
    console.error('screen crashed:', error)
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="legacy" style={{ height: '100%' }}><div className="boot">
        <strong>Something went wrong on this screen.</strong>
        <p>Your files and any running cloud session are not affected.</p>
        {import.meta.env.DEV && <code style={{ font: '12px/1.4 var(--mono)', maxWidth: 640 }}>{this.state.message}</code>}
        <button className="primary" onClick={() => location.reload()}>Reload {brand.name}</button>
      </div></div>
    )
  }
}

document.title = brand.name
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Safety>
      <StoreProvider>
        <App />
      </StoreProvider>
    </Safety>
  </StrictMode>,
)
