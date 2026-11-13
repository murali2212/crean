import '@fontsource-variable/urbanist'
import '@fontsource-variable/jetbrains-mono'
import { Component, type ReactNode, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import brand from '../../../brand/brand.json'
import { App } from './App'
import { StoreProvider } from './store'
import './styles.css'

/** A crash in any screen shows a way back instead of a blank window. A cloud session keeps running meanwhile. */
class Safety extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error: unknown) {
    console.error('screen crashed:', error)
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="boot">
        <strong>Something went wrong on this screen.</strong>
        <p>Your files and any running cloud session are not affected.</p>
        <button className="primary" onClick={() => location.reload()}>Reload {brand.name}</button>
      </div>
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
