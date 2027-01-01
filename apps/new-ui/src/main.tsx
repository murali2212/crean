// Fonts are bundled so the app looks right offline.
import '@fontsource-variable/archivo';
import '@fontsource-variable/jetbrains-mono';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

// Home banner buttons: a soft light follows the cursor across the button (see .btn-flow in styles.css).
document.addEventListener('pointermove', (e) => {
  const b = (e.target as HTMLElement | null)?.closest?.('.btn-flow') as HTMLElement | null;
  if (!b) return;
  const r = b.getBoundingClientRect();
  b.style.setProperty('--mx', `${e.clientX - r.left}px`);
  b.style.setProperty('--my', `${e.clientY - r.top}px`);
});
